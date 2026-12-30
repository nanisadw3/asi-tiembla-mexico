"""Servicio de sismos: escucha G.UNM en vivo, corre el detector y entrega datos a la pagina.

No es una alerta sismica.
"""
import asyncio, gzip, io, json, pathlib, re, socket, sys, threading, time, urllib.request, xml.etree.ElementTree as ET
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import numpy as np, torch
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from obspy import UTCDateTime as T, read
from obspy.geodetics import gps2dist_azimuth, kilometer2degrees
from obspy.signal.filter import bandpass
from obspy.taup import TauPyModel

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "modelo"))
from entrenar import Detector, HZ, L, normaliza, puntaje
torch.set_num_threads(2)
LAT, LON = 19.329662, -99.178065
FDSN = ["https://ws.ipgp.fr", "https://service.earthscope.org"]
CANALES = ("Z", "N", "E")
abrir = lambda u, t=30, d=None: urllib.request.urlopen(urllib.request.Request(u, data=d, headers={"User-Agent": "sismos-mx"}), timeout=t).read()

def carga_modelos():
    ms = []
    for f in sorted((RAIZ / "modelo").glob("detector_*.pt")):
        m = Detector(); m.load_state_dict(torch.load(f)["sd"]); ms.append(m.eval())
    return ms
MODELOS = carga_modelos()
CONF = RAIZ / "modelo/umbral.json"
UMBRAL = json.loads(CONF.read_text())["umbral"] if CONF.exists() else 0.8
prob = lambda v: np.mean([puntaje(m, torch.from_numpy(normaliza(v).astype("float32"))) for m in MODELOS], 0)

def filtra(x):
    n = np.arange(x.shape[-1]); out = []
    for c in x:
        c = c - np.polyval(np.polyfit(n, c, 1), n); w = min(100, len(c) // 20); r = np.ones(len(c)); r[:w] = np.linspace(0, 1, w)
        out.append(bandpass(c * r, .5, 8., HZ, corners=4))
    return np.stack(out)

class Memoria:
    """Ultimos 40 minutos de señal, indexados por muestra absoluta."""
    N = 40 * 60 * HZ
    def __init__(s): s.x = np.full((3, s.N), np.nan); s.fin = 0; s.lock = threading.Lock(); s.p = []; s.llego = 0
    def pon(s, tr):
        c = CANALES.index({"1": "N", "2": "E"}.get(tr.stats.channel[-1], tr.stats.channel[-1]))
        i = round(tr.stats.starttime.timestamp * HZ); d = tr.data[-s.N:].astype(float); i += len(tr.data) - len(d)
        if abs(i / HZ - time.time()) > 7200: return
        with s.lock:
            f = i + len(d)
            if s.fin and f > s.fin: s.x[:, np.arange(max(s.fin, f - s.N), f) % s.N] = np.nan
            if f <= max(s.fin, f) - s.N: return
            s.x[c, np.arange(i, f) % s.N] = d; s.fin = max(s.fin, f); s.llego = time.time()
    def lee(s, fin, n):
        with s.lock: y = s.x[:, np.arange(fin - n, fin) % s.N].copy()
        return y
    def completo(s):
        """Ultima muestra que ya tienen los tres canales."""
        with s.lock:
            k = np.arange(s.fin - 1200, s.fin); ok = ~np.isnan(s.x[:, k % s.N]).any(0)
        return int(k[ok][-1]) + 1 if s.fin and ok.any() else 0
MEM = Memoria()

def rellena(seg):
    """Pide el archivo reciente para tapar huecos de la señal en vivo."""
    for h in FDSN[::-1]:
        try:
            a, b = T() - seg, T()
            for tr in read(io.BytesIO(abrir(f"{h}/fdsnws/dataselect/1/query?net=G&sta=UNM&loc=00&cha=BH?&start={a.strftime('%Y-%m-%dT%H:%M:%S')}&end={b.strftime('%Y-%m-%dT%H:%M:%S')}"))): MEM.pon(tr)
            return
        except Exception as e: print("relleno", h, repr(e), flush=True)

def repara():
    while True:
        time.sleep(12); f = MEM.completo()
        if f and np.isnan(MEM.lee(f, L + 200)).any(): rellena(400)

def escucha():
    while True:
        try:
            rellena(1500)
            s = socket.create_connection(("rtserver.ipgp.fr", 18000), 15); s.settimeout(90)
            for c in ("HELLO", "STATION UNM G", "SELECT 00BH?.D", "DATA"):
                s.sendall(c.encode() + b"\r"); r = s.recv(300)
                if c != "HELLO" and not r.startswith(b"OK"): raise RuntimeError(f"{c}: {r[:40]}")
            s.sendall(b"END\r"); b = b""
            while True:
                d = s.recv(4096)
                if not d: raise ConnectionError("cerrada")
                b += d
                while len(b) >= 520:
                    p, b = b[:520], b[520:]
                    if p[:2] != b"SL": raise RuntimeError("trama")
                    if p[2:6] == b"INFO": continue
                    for tr in read(io.BytesIO(p[8:])): MEM.pon(tr)
        except Exception as e: print("señal:", repr(e), flush=True); time.sleep(10)

def vigila():
    ult = 0
    while True:
        try:
            f = MEM.completo()
            if MODELOS and f and f - ult >= 5 * HZ:
                f -= f % (5 * HZ)
                y = MEM.lee(f, L + 200)
                if not np.isnan(y).any():
                    MEM.p = (MEM.p + [[f / HZ, round(float(prob(filtra(y)[None, :, -L:])[0]), 3)]])[-480:]
                ult = f
        except Exception as e: print("modelo:", repr(e), flush=True)
        time.sleep(1)

SIS = {"ssn": [], "usgs": [], "hist": [], "act": 0}
GUARDADO = RAIZ / "datos/catalogo.json"
if GUARDADO.exists(): SIS.update(json.loads(GUARDADO.read_text()))
def lee_ssn():
    g = "{http://www.w3.org/2003/01/geo/wgs84_pos#}"; out = []
    for i in ET.fromstring(abrir("http://www.ssn.unam.mx/rss/ultimos-sismos.xml")).iter("item"):
        t, d = i.findtext("title"), i.findtext("description"); m = re.match(r"\s*([\d.]+)\s*,\s*(.*)", t); f = re.search(r"Fecha:\s*([\d-]+ [\d:]+)", d); z = re.search(r"Profundidad:\s*([\d.]+)", d)
        if not (m and f): continue
        u = datetime.fromisoformat(f[1]).replace(tzinfo=timezone(timedelta(hours=-6))).timestamp()
        out.append(dict(id=f"ssn{int(u)}", t=u, mag=float(m[1]), lugar=re.sub(r"\s+", " ", m[2]).strip(), lat=float(i.findtext(g + "lat")), lon=float(i.findtext(g + "long")), z=float(z[1]) if z else 10., fuente="SSN"))
    return out
def lee_ssn_pagina():
    """Lista de los ultimos dias en la pagina del SSN: su canal RSS solo trae 15 sismos."""
    h = abrir("http://www.ssn.unam.mx/sismicidad/ultimos/", 40).decode("utf-8", "replace"); c = {}
    for k, d, n, v in re.findall(r'id="(mag|date|time|epi|lat|lon|prof)_(\d+)_(\d+)"[^>]*>([^<]*)<', h): c.setdefault((d, n), {})[k] = v.strip()
    out = {}
    for q in c.values():
        try: u = datetime.strptime(f"{q['date']} {q['time']}", "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone(timedelta(hours=-6))).timestamp(); out[int(u)] = dict(id=f"ssn{int(u)}", t=u, mag=float(q["mag"]), lugar=re.sub(r"\s+", " ", q["epi"]).strip(), lat=float(q["lat"]), lon=float(q["lon"]), z=float(re.match(r"[\d.]+", q["prof"])[0]), fuente="SSN")
        except (KeyError, ValueError, TypeError): continue
    return list(out.values())
def junta_ssn(nuevos):
    """Lo recien leido sustituye a lo guardado en su mismo tramo, porque el SSN corrige sus reportes."""
    if len(nuevos) < 5: raise ValueError("lista incompleta")
    a, b = min(e["t"] for e in nuevos), max(e["t"] for e in nuevos)
    v = [e for e in SIS["ssn"] if time.time() - 40 * 86400 < e["t"] and not a <= e["t"] <= b]
    return sorted(nuevos + v, key=lambda e: -e["t"])
def lee_usgs(a=None, m=4):
    a = a or (datetime.now(timezone.utc) - timedelta(days=365)).date()
    j = json.loads(abrir(f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minlatitude=13&maxlatitude=33&minlongitude=-118&maxlongitude=-86&minmagnitude={m}&starttime={a}", 60))
    return [dict(id=e["id"], t=e["properties"]["time"] / 1000, mag=round(e["properties"]["mag"], 1), lugar=e["properties"]["place"], lat=round(e["geometry"]["coordinates"][1], 3), lon=round(e["geometry"]["coordinates"][0], 3), z=max(e["geometry"]["coordinates"][2] or 0, 0), fuente="USGS") for e in j["features"]]
def catalogos():
    n = 0
    while True:
        antes = SIS["act"]
        for k, f, c in (("ssn", lambda: junta_ssn(lee_ssn_pagina()), 15), ("ssn", lambda: junta_ssn(lee_ssn()), 1), ("usgs", lee_usgs, 60), ("hist", lambda: lee_usgs("1900-01-01", 7), 1440)):
            if n % c == 0 or not SIS[k]:
                try: SIS[k] = f(); SIS["act"] = time.time()
                except Exception as e: print(k, repr(e), flush=True)
        if SIS["act"] != antes:
            t = GUARDADO.with_suffix(".tmp"); t.write_text(json.dumps(SIS)); t.replace(GUARDADO)
        n += 1; time.sleep(60)

TAUP, SEM = TauPyModel("iasp91"), threading.Semaphore(2)
FILA = threading.BoundedSemaphore(10)   # analisis en curso o esperando; los demas reciben 425 y la pagina reintenta sola
def onda(e):
    arch = RAIZ / f"datos/ondas/{e['id']}.json"
    if arch.exists(): return arch.read_text()
    if not FILA.acquire(blocking=False): raise HTTPException(425, "Hay mucha gente viendo sismos. La señal todavía está llegando")
    try: return analiza(e, arch)
    finally: FILA.release()
def analiza(e, arch):
    if e["t"] < 640000000: raise HTTPException(404, "La estación todavía no existía cuando ocurrió este sismo")
    with SEM:
        if arch.exists(): return arch.read_text()
        d = gps2dist_azimuth(e["lat"], e["lon"], LAT, LON)[0] / 1000
        tt = TAUP.get_travel_times(max(e["z"], 0), kilometer2degrees(d), ["P", "p", "Pn", "Pg"])
        if not tt: raise HTTPException(422, "No se pudo calcular la llegada de la onda")
        p = e["t"] + min(a.time for a in tt); a, b = T(p - 130), T(p + 240)
        if b.timestamp > time.time() - 20: raise HTTPException(425, "La señal de este sismo todavía está llegando")
        for h in FDSN[::-1]:
            try: s = read(io.BytesIO(abrir(f"{h}/fdsnws/dataselect/1/query?net=G&sta=UNM&loc=00&cha=BH?&start={a.strftime('%Y-%m-%dT%H:%M:%S')}&end={b.strftime('%Y-%m-%dT%H:%M:%S')}"))); break
            except Exception as x: print("onda", h, repr(x), flush=True)
        else: raise HTTPException(503, "La estación no entregó la señal")
        s.merge(fill_value="interpolate"); i = max(t.stats.starttime for t in s); n = int((min(t.stats.endtime for t in s) - i) * HZ); c = {t.stats.channel[-1]: t for t in s}
        if len(c) < 3 or n < 250 * HZ: raise HTTPException(404, "La estación no tiene señal completa de este sismo")
        y = filtra(np.stack([c[q].slice(i).data[:n] for q in ("ZNE" if "N" in c else "Z12")]).astype(float)); i = i.timestamp
        pr = []
        if MODELOS:
            fines = range(L, n + 1, 5 * HZ); q = prob(np.stack([y[:, f - L:f] for f in fines])); pr = [[round(i + f / HZ, 2), round(float(v), 3)] for f, v in zip(fines, q)]
        k = int((p - 30 - i) * HZ); z = y[0, k:]; m = float(np.abs(z).max()) or 1.
        det = next((t for t, v in pr if v >= UMBRAL and t > p), None)
        txt = json.dumps(dict(id=e["id"], t0=i + k / HZ, hz=HZ, p=p, dist=round(d), max=round(m), z=[round(v / m, 3) for v in z], prob=pr, umbral=UMBRAL, detectado=det))
        arch.write_text(txt); return txt

@asynccontextmanager
async def vida(_):
    for f in (escucha, repara, vigila, catalogos): threading.Thread(target=f, daemon=True).start()
    yield
app = FastAPI(lifespan=vida, docs_url=None, redoc_url=None, openapi_url=None)

@app.get("/api/estado")
def estado():
    f = MEM.completo(); return dict(ahora=time.time(), senal=f / HZ, viva=bool(f) and time.time() - f / HZ < 60, umbral=UMBRAL, modelo=bool(MODELOS), prob=MEM.p[-1] if MEM.p else None)
LIMPIA, CANDADO = [0, 0, []], threading.Lock()
def limpia(f, n):
    """La señal filtrada se calcula una vez por tramo nuevo, no una vez por visitante."""
    with CANDADO:
        if LIMPIA[0] != f or time.time() - LIMPIA[1] > 10:
            y = MEM.lee(f, n + 600); y = np.where(np.isnan(y), np.nanmedian(y, 1, keepdims=True), y); LIMPIA[:] = [f, time.time(), [round(float(v), 1) for v in filtra(y)[0, 600:]]]
        return LIMPIA[2]
@app.get("/api/senal")
def senal(desde: float = 0):
    f = MEM.completo()
    if not f: raise HTTPException(503, "Todavía no llega señal")
    n = 240 * HZ; z = limpia(f, n)
    i = max(0, min(n, int(round(desde * HZ)) - (f - n)))
    return dict(ahora=time.time(), t0=(f - n + i) / HZ, hz=HZ, z=z[i:], prob=[q for q in MEM.p if q[0] > f / HZ - 240], umbral=UMBRAL)
TODOS = [None, []]
def todos():
    if TODOS[0] != SIS["act"]: a = SIS["act"]; TODOS[:] = [a, une()]
    return TODOS[1]
def une():
    s = SIS["ssn"]; v = s + [u for u in SIS["usgs"] if not any(abs(u["t"] - x["t"]) < 40 for x in s)]
    ya = {x["id"] for x in v}; return v + [h for h in SIS["hist"] if h["id"] not in ya]
PAQ = [None, b"", b""]
@app.get("/api/sismos")
def sismos(q: Request):
    if PAQ[0] != SIS["act"]: a = SIS["act"]; b = json.dumps(dict(act=a, sismos=todos()), ensure_ascii=False).encode(); PAQ[:] = [a, b, gzip.compress(b, 6)]
    z = "gzip" in q.headers.get("accept-encoding", ""); return Response(PAQ[2] if z else PAQ[1], media_type="application/json", headers={"Cache-Control": "public, max-age=30", "Vary": "Accept-Encoding", **({"Content-Encoding": "gzip"} if z else {})})
@app.get("/api/onda/{ident}")
def una(ident: str):
    e = next((x for x in todos() if x["id"] == ident), None)
    if not e: raise HTTPException(404, "Ese sismo no está en el catálogo")
    return Response(onda(e), media_type="application/json", headers={"Cache-Control": "public, max-age=3600"})
@app.get("/api/duelo")
def duelo():
    f = RAIZ / "datos/duelo.json"
    if not f.exists(): raise HTTPException(404, "El examen todavía no está listo")
    return Response(f.read_text(), media_type="application/json")

# La pagina ya construida. Va al final para no tapar las rutas de /api.
WEB = RAIZ / "web/dist"
if WEB.exists(): app.mount("/", StaticFiles(directory=WEB, html=True))

"""Baja sismos (USGS) y ruido de G.UNM (GEOSCOPE, via EarthScope) para entrenar el detector.

Ventanas de 240 s: el sismo empieza (P teorica) a los 60 s. El ruido evita sismos conocidos.
"""
import concurrent.futures as cf, io, json, pathlib, pickle, random, sys, time, urllib.request
import numpy as np
from obspy import UTCDateTime as T, read
from obspy.geodetics import gps2dist_azimuth, kilometer2degrees
from obspy.taup import TauPyModel

LAT, LON, HZ, DUR, ANTES = 19.329662, -99.178065, 20, 240, 60
D = pathlib.Path(__file__).resolve().parent.parent / "datos"
f = lambda t: t.strftime("%Y-%m-%dT%H:%M:%S")

def catalogo():
    ev = []
    for a in range(2012, 2027):
        u = (f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude={LAT}&longitude={LON}"
             f"&maxradiuskm=900&minmagnitude=3.8&starttime={a}-01-01&endtime={a+1}-01-01")
        ev += json.load(urllib.request.urlopen(u, timeout=60))["features"]
    m = TauPyModel("iasp91"); out = []
    for e in ev:
        lo, la, z = e["geometry"]["coordinates"]; p = e["properties"]
        d = gps2dist_azimuth(la, lo, LAT, LON)[0] / 1000; t = T(p["time"] / 1000)
        tt = m.get_travel_times(max(z or 0, 0), kilometer2degrees(d), ["P", "p", "Pn", "Pg"])
        if tt: out.append(dict(tipo=1, t=t.timestamp, p=(t + min(x.time for x in tt)).timestamp, mag=p["mag"], d=d, z=z, lugar=p["place"]))
    return out

def ruido(ev, n):
    ocupados = np.sort([e["p"] for e in ev]); rng = random.Random(7); out = []
    a, b = T(2012, 1, 2).timestamp, T(2026, 12, 28).timestamp
    while len(out) < n:
        p = rng.uniform(a, b); i = np.searchsorted(ocupados, p)
        if min(abs(ocupados[max(i-1, 0)] - p), abs(ocupados[min(i, len(ocupados)-1)] - p)) > 1200:
            out.append(dict(tipo=0, p=p))
    return out

SERVIDORES = ["https://ws.ipgp.fr", "https://service.earthscope.org"]

def lote(xs, srv):
    cuerpo = "\n".join(f"G UNM 00 BH? {f(T(x['p'])-ANTES-5)} {f(T(x['p'])-ANTES+DUR+5)}" for x in xs)
    for intento in range(3):
        try:
            r = urllib.request.Request(srv + "/fdsnws/dataselect/1/query", data=cuerpo.encode())
            b = urllib.request.urlopen(r, timeout=120).read(); break
        except Exception as e:
            err = e; time.sleep(3 * (intento + 1))
    else: return [], str(err)
    if not b: return [], None
    s = read(io.BytesIO(b)); res = []
    for x in xs:
        i = T(x["p"]) - ANTES; w = s.slice(i - 4, i + DUR + 4).copy()
        try:
            w.merge(); comp = {}
            if len(w) != 3 or any(np.ma.is_masked(tr.data) for tr in w): continue
            w.detrend("linear"); w.taper(0.01); w.filter("bandpass", freqmin=0.5, freqmax=8.0, corners=4)
            for tr in w:
                tr.interpolate(HZ, starttime=i, npts=DUR * HZ); comp[tr.stats.channel[-1]] = tr.data
            k = ["Z", "N", "E"] if "N" in comp else ["Z", "1", "2"]
            res.append((x, np.stack([comp[c] for c in k]).astype("float32")))
        except Exception: continue
    return res, None

def tarea(a):
    n, xs = a; dest = D / f"partes/{n:04d}.pkl"
    if dest.exists(): return 0
    r, e = lote(xs, SERVIDORES[n % 2])
    if e: return 1
    tmp = dest.with_suffix(".tmp"); pickle.dump(r, open(tmp, "wb")); tmp.rename(dest); return 0

if __name__ == "__main__":
    c = D / "lista.pkl"
    if not c.exists():
        ev = catalogo(); todo = sorted(ev + ruido(ev, len(ev)), key=lambda x: x["p"])
        pickle.dump(todo, open(c, "wb"))
    todo = pickle.load(open(c, "rb"))
    L = list(enumerate(todo[i:i+25] for i in range(0, len(todo), 25))); random.Random(3).shuffle(L); t0 = time.time()
    # Un grupo de 4 conexiones por servidor, para no saturar a ninguno.
    with cf.ThreadPoolExecutor(4) as a, cf.ThreadPoolExecutor(4) as b:
        fs = [(b if n % 2 else a).submit(tarea, (n, x)) for n, x in L]; malos = 0
        for k, q in enumerate(cf.as_completed(fs), 1):
            malos += q.result()
            if k % 10 == 0: print(k, len(L), "fallidos", malos, f"{time.time()-t0:.0f}s", flush=True)
    print("LISTO fallidos", malos, f"{time.time()-t0:.0f}s", flush=True)

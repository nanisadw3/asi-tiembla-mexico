"""Prueba con dias completos, como en vivo (una revision cada 5 s).

El umbral se fija con dias de 2025 y se comprueba con dias de 2026 que no intervienen en la eleccion.
"""
import concurrent.futures as cf, io, json, pickle, random, sys, pathlib, time, urllib.request
import numpy as np, torch
from obspy import UTCDateTime as T, read
from obspy.signal.filter import bandpass
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from entrenar import *
CAT = np.sort([e["p"] for e in pickle.load(open(R / "datos/lista.pkl", "rb")) if e["tipo"]]); rng = random.Random(11)
DIAS = [(a, T(a, 1, 1) + 86400 * d) for a in (2025, 2026) for d in sorted(rng.sample(range(360), 10))]

def baja(q):
    a, d = q; f = R / f"datos/dias/{d.date}.npy"
    if f.exists(): return
    for k, h in enumerate(("https://service.earthscope.org", "https://ws.ipgp.fr") * 2):
        try:
            b = urllib.request.urlopen(f"{h}/fdsnws/dataselect/1/query?net=G&sta=UNM&loc=00&cha=BH?&start={d.strftime('%Y-%m-%dT%H:%M:%S')}&end={(d+86400).strftime('%Y-%m-%dT%H:%M:%S')}", timeout=60).read()
            s = read(io.BytesIO(b)); s.merge(); c = {t.stats.channel[-1]: t for t in s}; x = np.full((3, 86400 * HZ), np.nan, "float32")
            for j, n in enumerate("ZNE" if "N" in c else "Z12"):
                t = c[n]; i = round((t.stats.starttime - d) * HZ); v = np.ma.filled(t.data.astype("float32"), np.nan); i0 = max(i, 0); v = v[i0 - i:][:86400 * HZ - i0]; x[j, i0:i0 + len(v)] = v
            np.save(f, x); return
        except Exception as e: err = e
    print("sin datos", d.date, repr(err)[:80], flush=True)

def puntos(q):
    a, d = q; f = R / f"datos/dias/{d.date}.npy"; g = f.with_suffix(".p.npy")
    if not f.exists(): return None
    x = np.load(f); malo = np.isnan(x).any(0); y = np.where(np.isnan(x), 0, x - np.nanmedian(x, 1, keepdims=True)); y = np.stack([bandpass(c, .5, 8., HZ, corners=4) for c in y]).astype("float32"); cm = np.r_[0, np.cumsum(malo)]
    ini = [i for i in range(0, y.shape[1] - L, 5 * HZ) if cm[i + L] == cm[i]]; ps = []
    for k in range(0, len(ini), 512):
        v = torch.from_numpy(normaliza(np.stack([y[:, i:i + L] for i in ini[k:k + 512]])).astype("float32")); ps.append(np.mean([puntaje(m, v) for m in MS], 0))
    return d.timestamp + np.array(ini) / HZ + L / HZ, np.concatenate(ps)

def cuenta(D, u):
    falsas = ok = 0; horas = 0; lista = []
    for t, p in D:
        horas += len(t) * 5 / 3600; ult = -999
        for a, q in zip(t, p):
            if q >= u:
                if a - ult > 120:
                    if ((CAT > a - 200) & (CAT < a + 10)).any(): ok += 1
                    else: falsas += 1; lista.append((a, round(float(q), 2)))
                ult = a
    return falsas, ok, horas, lista

if __name__ == "__main__":
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(baja, DIAS))
    if sys.argv[1:] == ["baja"]: sys.exit()
    torch.set_num_threads(8); MS = []
    for f in sorted((R / "modelo").glob("detector_*.pt")): m = Detector(); m.load_state_dict(torch.load(f)["sd"]); MS.append(m.eval())
    D = {a: [z for q in DIAS if q[0] == a and (z := puntos(q)) is not None] for a in (2025, 2026)}
    for u in (.6, .65, .7, .75, .8, .85, .9, .95): print(u, "2025:", [round(v, 1) for v in cuenta(D[2025], u)[:3]], flush=True)
    # Como maximo una alarma sin sismo conocido por dia en 2025.
    u = next((u for u in np.arange(.6, .985, .01) if (c := cuenta(D[2025], u))[0] <= c[2] / 24), .98); u = round(float(u), 2)
    f, ok, h, l = cuenta(D[2026], u); print("ELEGIDO", u, "| 2026: sin sismo conocido", f, "con sismo", ok, "en", round(h / 24, 1), "dias"); print([(str(T(a))[:19], q) for a, q in l])
    (R / "modelo/umbral.json").write_text(json.dumps(dict(umbral=u, criterio="maximo una alarma sin sismo conocido por dia, en dias completos de 2025", dias_2026=round(h / 24, 1), alarmas_2026=f)))

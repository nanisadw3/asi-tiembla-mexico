"""Examen con 2026: guarda cada sismo y si el modelo lo reconocio. El umbral sale de umbral.json."""
import json, pickle, sys, pathlib, numpy as np, torch
from datetime import datetime, timezone
sys.path.insert(0, str(pathlib.Path(__file__).parent)); from entrenar import *
ini = datetime(2026, 1, 1, tzinfo=timezone.utc).timestamp(); P = [q for f in sorted((R / "datos/partes").glob("*.pkl")) for q in pickle.load(open(f, "rb")) if q[0]["p"] >= ini]
X = np.stack([q[1] for q in P]); M = [q[0] for q in P]; y = np.array([m["tipo"] for m in M]); x = cortes(X, y, np.arange(len(P))); ps = []
for f in sorted((R / "modelo").glob("detector_*.pt")):
    m = Detector(); m.load_state_dict(torch.load(f)["sd"]); ps.append(puntaje(m, x))
p = np.mean(ps, 0); c = R / "modelo/umbral.json"; u = json.loads(c.read_text())["umbral"] if c.exists() else .8
partes = len(list((R / "datos/partes").glob("*.pkl"))); total = -(-len(pickle.load(open(R / "datos/lista.pkl", "rb"))) // 25)
cj = json.loads(c.read_text()) if c.exists() else {}
d = dict(dias=cj.get('dias_2026'), alarmas=cj.get('alarmas_2026'), umbral=u, preliminar=partes < total, ruido=int((y == 0).sum()), falsas=int((p[y == 0] >= u).sum()), sismos=[dict(t=round(m["t"]), mag=round(m["mag"], 1), d=round(m["d"]), lugar=m["lugar"], ok=bool(q >= u)) for m, q, k in zip(M, p, y) if k])
(R / "datos/duelo.json").write_text(json.dumps(d, ensure_ascii=False)); s = d["sismos"]
print(dict(partes=f"{partes}/{total}", umbral=u, reconocidos=sum(q["ok"] for q in s), sismos=len(s), falsas=d["falsas"], ruido=d["ruido"], hasta500=[sum(q["ok"] for q in s if q["d"] < 500), sum(q["d"] < 500 for q in s)], M45=[sum(q["ok"] for q in s if q["mag"] >= 4.5), sum(q["mag"] >= 4.5 for q in s)]))

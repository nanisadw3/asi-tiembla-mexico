"""Entrena el detector (sismo / no sismo) con cortes de 120 s y lo examina con 2026, que nunca ve.

Entrenamiento: 2012-2024. Validacion (elige epoca y umbral): 2025. Examen: 2026.
"""
import json, pathlib, pickle, sys, time
import numpy as np, torch, torch.nn as nn
from datetime import datetime, timezone

R = pathlib.Path(__file__).resolve().parent.parent; HZ, L = 20, 120 * 20

class Detector(nn.Module):
    def __init__(s, c=(16, 24, 32, 48, 64, 64)):
        super().__init__(); m = []; a = 3
        for b in c:
            m += [nn.Conv1d(a, b, 7, padding=3, bias=False), nn.BatchNorm1d(b), nn.ReLU(), nn.MaxPool1d(2)]; a = b
        s.f = nn.Sequential(*m); s.d = nn.Dropout(0.3); s.o = nn.Linear(2 * a, 1)
    def forward(s, x):
        h = s.f(x); return s.o(s.d(torch.cat([h.mean(-1), h.amax(-1)], 1))).squeeze(1)

def normaliza(x):
    x = x - x.mean(-1, keepdims=True)
    return x / (x.std(axis=(-1, -2), keepdims=True) + 1e-9)

def cortes(X, y, idx, rng=None):
    """Sismo: el corte incluye la P (seg 60) y al menos 40 s posteriores."""
    out = np.empty((len(idx), 3, L), "float32")
    for k, i in enumerate(idx):
        if rng is None: a = 30
        elif y[i]: a = rng.uniform(0, 55)
        else: a = rng.uniform(0, 120)
        a = int(a * HZ); out[k] = X[i, :, a:a + L]
    return torch.from_numpy(normaliza(out).astype("float32"))

def puntaje(m, x):
    m.eval()
    with torch.no_grad(): return torch.cat([torch.sigmoid(m(b)) for b in x.split(256)]).numpy()

if __name__ == "__main__":
    sem = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    torch.set_num_threads(8); torch.manual_seed(sem); rng = np.random.default_rng(sem)
    P_ = [q for f in sorted((R / "datos/partes").glob("*.pkl")) for q in pickle.load(open(f, "rb"))]
    X = np.stack([q[1] for q in P_]); M = [q[0] for q in P_]
    y = np.array([m["tipo"] for m in M]); an = np.array([datetime.fromtimestamp(m["p"], timezone.utc).year for m in M])
    tr, va, te = (np.where(c)[0] for c in (an <= 2024, an == 2025, an == 2026))
    xv, xt = cortes(X, y, va), cortes(X, y, te)
    m = Detector(); o = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=1e-2); EP = 25
    sch = torch.optim.lr_scheduler.OneCycleLR(o, 4e-3, total_steps=EP * (len(tr) // 64 + 1)); mejor = (-1, None); t0 = time.time()
    def rec(p, yy, fpr=0.01):
        u = np.quantile(p[yy == 0], 1 - fpr); return (p[yy == 1] > u).mean(), u
    for e in range(EP):
        m.train(); P = rng.permutation(tr)
        for i in range(0, len(P), 64):
            b = P[i:i + 64]; x = cortes(X, y, b, rng)
            if rng.random() < .5: x = -x
            l = nn.functional.binary_cross_entropy_with_logits(m(x), torch.tensor(y[b], dtype=torch.float32) * .95 + .025)
            o.zero_grad(); l.backward(); o.step(); sch.step()
        r, u = rec(puntaje(m, xv), y[va])
        if r > mejor[0]: mejor = (r, u, e, {k: v.clone() for k, v in m.state_dict().items()})
    r, u, e, sd = mejor; m.load_state_dict(sd); p = puntaje(m, xt); yt = y[te]
    mag = np.array([M[i].get("mag", 0) for i in te]); d = np.array([M[i].get("d", 0) for i in te])
    res = dict(semilla=sem, parametros=sum(q.numel() for q in m.parameters()), n=[len(tr), len(va), len(te)], epoca=e, umbral=float(u),
        val_recall=float(r), examen_recall=float((p[yt == 1] > u).mean()), examen_falsas=float((p[yt == 0] > u).mean()),
        por_mag={f"{a}-{b}": [int((p[g] > u).sum()), int(g.sum())] for a, b in ((3.8, 4.2), (4.2, 4.5), (4.5, 5), (5, 9)) if (g := (yt == 1) & (mag >= a) & (mag < b)).any()},
        por_dist={f"{a}-{b}km": [int((p[g] > u).sum()), int(g.sum())] for a, b in ((0, 300), (300, 500), (500, 700), (700, 900)) if (g := (yt == 1) & (d >= a) & (d < b)).any()}, seg=round(time.time() - t0))
    torch.save(dict(sd=sd, umbral=float(u)), R / f"modelo/detector_{sem}.pt"); print(json.dumps(res, ensure_ascii=False))

"""Mide cuanto cuesta la IA y el servicio en esta maquina. Uso: python servidor/mide.py (con el servicio andando)."""
import json, pathlib, sys, time, urllib.request, numpy as np, torch
R = pathlib.Path(__file__).resolve().parent.parent; sys.path.insert(0, str(R / "modelo"))
from entrenar import Detector, L
torch.set_num_threads(1); M = []
for f in sorted((R / "modelo").glob("detector_*.pt")): m = Detector(); m.load_state_dict(torch.load(f)["sd"]); M.append(m.eval())
v = torch.randn(1, 3, L)
with torch.no_grad():
    for m in M: m(v)
    t = time.perf_counter(); [m(v) for _ in range(30) for m in M]
print(f"IA, 3 redes y 1 nucleo: {(time.perf_counter() - t) / 30 * 1000:.1f} ms por revision (cada 5000 ms)")
def pide(r):
    t = time.perf_counter(); b = urllib.request.urlopen("http://127.0.0.1:8095" + r, timeout=90).read(); return time.perf_counter() - t, json.loads(b)
P = (R / "datos/servidor.pid").read_text().strip(); cpu = lambda: sum(map(int, open(f"/proc/{P}/stat").read().rsplit(")", 1)[1].split()[11:13])) / 100
a, t = cpu(), time.time(); time.sleep(25); print(f"servicio en reposo: {(cpu() - a) / (time.time() - t) * 100:.1f} % de un nucleo")
s = pide("/api/sismos")[1]["sismos"]; e = next(x for x in s if x["id"] == "us7000rm3k")
d, o = pide("/api/onda/" + e["id"]); print(f"primer analisis de un sismo: {d:.1f} s | repetido: {pide('/api/onda/' + e['id'])[0] * 1000:.0f} ms | aviso a los {o['detectado'] - o['p']:.0f} s")
for r in ("/api/sismos", "/api/senal?desde=0"): print(r, f"{np.median([pide(r)[0] for _ in range(8)]) * 1000:.0f} ms")
q = pide("/api/estado")[1]; print("señal con", round(q["ahora"] - q["senal"]), "s de retraso, seguridad", q["prob"])
print([l.strip() for l in open(f"/proc/{P}/status") if l.startswith(("VmRSS", "VmHWM"))])

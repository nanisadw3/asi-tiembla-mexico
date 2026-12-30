"""Cuantas consultas por segundo aguanta el servicio. Uso: python servidor/carga.py"""
import http.client, json, threading, time
def prueba(ruta, seg=7, hilos=12):
    n, mal, tt, fin = [0], [0], [], time.time() + seg
    def uno():
        c = http.client.HTTPConnection("127.0.0.1", 8095, timeout=20)
        while time.time() < fin:
            t = time.perf_counter()
            try: c.request("GET", ruta(), headers={"Accept-Encoding": "gzip"}); r = c.getresponse(); r.read(); n[0] += 1; mal[0] += r.status != 200; tt.append(time.perf_counter() - t)
            except Exception: mal[0] += 1; c = http.client.HTTPConnection("127.0.0.1", 8095, timeout=20)
    h = [threading.Thread(target=uno) for _ in range(hilos)]; [x.start() for x in h]; [x.join() for x in h]; tt.sort()
    return f"{n[0] / seg:.0f} por segundo, la mas lenta de cada 20: {tt[int(len(tt) * .95)] * 1000:.0f} ms, errores {mal[0]}"
print("señal en vivo:", prueba(lambda: f"/api/senal?desde={time.time() - 14:.2f}")); print("catalogo:", prueba(lambda: "/api/sismos"))

# Así tiembla México

Una red neuronal entrenada desde cero escucha en vivo un sismómetro de Ciudad Universitaria, desde
una Raspberry Pi. Un mapa 3D muestra cada sismo a su profundidad real y te deja escucharlo.

**En vivo: [sismos.inakisobera.me](https://sismos.inakisobera.me)** · [Video (7 min)](https://youtu.be/20wAMk9Y5WI)

> **Esto no es una alerta sísmica.** La señal llega con varios segundos de retraso. Ante un sismo,
> sigue los avisos oficiales.

[![Mapa 3D de México con los sismos del último año](docs/captura.jpg)](https://sismos.inakisobera.me)

## Qué hace

- **Mapa 3D** con filtros por ciudad, periodo, profundidad y magnitud.
- **Sonido** de cada sismo, a partir de la señal que registró la estación.
- **Señal en vivo** y la opinión de la IA cada cinco segundos.
- **Comparación** entre lo que la IA reconoció y lo que reportan los catálogos, con sus errores.

## Resultados

Entrenado con 2012 a 2024, ajustado con 2025 y examinado con 2026, que el modelo nunca vio:

| Prueba | Resultado |
|---|---|
| Sismos a menos de 500 km de la capital | 63 de 64 reconocidos |
| Todos los sismos del examen, hasta 900 km | 149 de 340 reconocidos |
| Tramos sin sismos conocidos | 2 falsas alarmas en 332 |
| 10 días completos de señal | 13 avisos sin un sismo en el catálogo |
| Tiempo por revisión en una Raspberry Pi 4 | unos 26 ms |

Con una sola estación, el modelo puede decir que tembló, pero no dónde ni de qué magnitud. Esos datos
vienen de los reportes sísmicos.

## Cómo está hecho

```
sismómetro G.UNM ──SeedLink──▶ servidor/app.py ──▶ página (three.js)
                                 │  filtro de 0.5 a 8 Hz
SSN y USGS ──catálogos──────────▶│  3 redes de ~70 mil parámetros, promediadas
```

| Carpeta | Qué hay |
|---|---|
| `modelo/` | Descarga de datos, entrenamiento, umbral, examen y los pesos (`detector_*.pt`) |
| `servidor/` | Servicio FastAPI, pruebas de carga y unidades de systemd |
| `web/` | Página con Vite y three.js |
| `datos/duelo.json` | Resultado del examen que muestra la página |

## Correrlo

Necesitas Python 3.12 y Node.js 22 o más reciente.

```bash
git clone https://github.com/nanisadw3/asi-tiembla-mexico.git
cd asi-tiembla-mexico
python -m venv .venv && .venv/bin/pip install -r requirements.txt
(cd web && npm ci && npm run build)
.venv/bin/uvicorn servidor.app:app --port 8095
```

Abre <http://127.0.0.1:8095>. Al empezar tarda un poco en reunir señal y catálogos.

## Entrenarlo de nuevo

Los pesos ya vienen incluidos. Para repetir el proceso (baja cerca de 900 MB de señal):

```bash
.venv/bin/python modelo/bajar.py                                  # sismos y ruido
for s in 0 1 2; do .venv/bin/python modelo/entrenar.py $s; done   # tres modelos
.venv/bin/python modelo/dias.py                                   # umbral con días completos de 2025
.venv/bin/python modelo/examen.py                                 # examen con 2026
```

## Datos y créditos

- **Señal:** red [GEOSCOPE](https://geoscope.ipgp.fr), IPGP y EOST, estación UNM (CC BY 4.0), filtrada.
- **Sismos:** [Servicio Sismológico Nacional](http://www.ssn.unam.mx), Instituto de Geofísica, UNAM, y
  [USGS](https://earthquake.usgs.gov).
- **Mapa:** Natural Earth. **Relieve:** ETOPO1 (NOAA) y SRTM (NASA), por medio de Mapzen.
- **Placas:** PB2002, Bird (2003).

Proyecto independiente y sin fines de lucro de [Iñaki Sobera](https://inakisobera.me). No pertenece al
SSN ni a la UNAM.

## Licencia

El código y los pesos del modelo están bajo la [licencia MIT](LICENSE). Los datos de terceros (señal,
catálogos, mapa, relieve y placas) conservan las condiciones de sus fuentes, citadas arriba.

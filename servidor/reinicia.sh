#!/bin/bash
# Reinicia el servicio local de la pagina.
cd "$(dirname "$0")/.."; [ -f datos/servidor.pid ] && kill "$(cat datos/servidor.pid)" 2>/dev/null; sleep 1
setsid nohup .venv/bin/uvicorn servidor.app:app --host 127.0.0.1 --port 8095 > datos/servidor.log 2>&1 < /dev/null & echo $! > datos/servidor.pid; disown

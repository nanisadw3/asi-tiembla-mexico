import { anima, lienzo, pide, hora } from './util.js'
const VENTANA = 90, COLCHON = 16
export function creaPulso(c, veredicto, vivo, siente) {
  let avisado = 0
  let z = [], t0 = 0, hz = 20, prob = [], u = 1, des = 0, esc = 1, falla = false
  async function trae() {
    try {
      const fin = z.length ? t0 + z.length / hz : 0, d = await pide('/api/senal?desde=' + fin); hz = d.hz; u = d.umbral; des = d.ahora - Date.now() / 1000
      const j = Math.round((d.t0 - t0) * hz); if (!z.length || j > z.length + 1 || j < 0) { z = d.z; t0 = d.t0 } else z = z.slice(0, j).concat(d.z)
      const s = z.length - 200 * hz; if (s > 0) { z = z.slice(s); t0 += s / hz }
      prob = d.prob; falla = false; const r = d.ahora - (t0 + z.length / hz), p = prob.at(-1); vivo.className = r < 60 ? 'vivo si' : 'vivo'
      vivo.lastElementChild.textContent = r < 60 ? `Escuchando, con ${Math.round(r)} s de retraso` : `Sin señal desde las ${hora(t0 + z.length / hz)}`
      const fresca = p && d.ahora - p[0] < 60; veredicto.className = fresca && p[1] >= u ? 'veredicto si' : 'veredicto'
      veredicto.textContent = r >= 60 ? 'La estación dejó de enviar datos. La página sigue intentando.' : !fresca ? 'La IA está juntando dos minutos de señal para empezar.' : p[1] >= u ? 'La IA cree que es un sismo. Falta que lo confirme un reporte oficial.' : 'Todo tranquilo: para la IA, esto es ruido normal de la ciudad.'
      if (fresca && p[1] >= u && r < 60 && d.ahora - avisado > 300) { avisado = d.ahora; siente?.() }
      const B = document.getElementById('barra-ia'), M = document.getElementById('medida'); B.style.setProperty('--p', fresca ? p[1] : 0); B.style.setProperty('--u', u); B.classList.toggle('si', !!fresca && p[1] >= u)
      M.textContent = fresca ? `Seguridad de que sea un sismo: ${Math.round(p[1] * 100)} %. Avisa cuando llega a ${Math.round(u * 100)} %.` : ''
    } catch { if (!falla) { falla = true; vivo.className = 'vivo'; vivo.lastElementChild.textContent = 'Sin conexión, reintentando' ; if (!z.length) veredicto.textContent = 'No hay conexión con la Raspberry. La página lo intenta de nuevo sola.' } }
    setTimeout(trae, document.hidden ? 15000 : 2000)
  }
  trae()
  anima(c, () => {
    const [x, w, h] = lienzo(c); if (!z.length) return
    const fin = Date.now() / 1000 + des - COLCHON, ini = fin - VENTANA, m = h / 2, a = Math.max(0, ((ini - t0) * hz) | 0), b = Math.min(z.length, ((fin - t0) * hz) | 0)
    let q = 0; for (let i = a; i < b; i++) q = Math.max(q, Math.abs(z[i])); esc += ((q || 1) - esc) * (esc === 1 ? 1 : .05)
    const X = t => (t - ini) / VENTANA * w; x.fillStyle = 'rgba(240,40,140,.18)'; for (const [t, p] of prob) if (p >= u) x.fillRect(X(t - 5), 0, 5 / VENTANA * w + 1, h)
    x.lineJoin = 'round'; x.lineWidth = 1.5; x.strokeStyle = '#f7c948'; x.beginPath(); for (let i = a; i < b; i++) x[i > a ? 'lineTo' : 'moveTo'](X(t0 + i / hz), m - z[i] / esc * h * .4); x.stroke()
    if (b > a) { x.fillStyle = '#fff'; x.beginPath(); x.arc(X(t0 + (b - 1) / hz) - 4, m - z[b - 1] / esc * h * .4, 4, 0, 7); x.fill() }
  })
}

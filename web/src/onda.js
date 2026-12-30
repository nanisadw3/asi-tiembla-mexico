import { hora, lienzo, quieto } from './util.js'
export const RAPIDO = 60
let ctx, fuente
const TONO = 5
/** Conserva el ritmo del sismo (60x) y sube el tono 5 veces más con granos cortos, para que se oiga en cualquier bocina. */
export function sonido(o, sr) {
  const n = Math.floor(o.z.length / o.hz / RAPIDO * sr), d = new Float32Array(n), G = Math.round(sr * .07), H = G >> 2, k = o.hz * RAPIDO / sr, z = o.z
  for (let g = -G; g < n; g += H) { const c = (g + G / 2) * k; for (let j = 0; j < G; j++) { const i = g + j; if (i < 0 || i >= n) continue; const x = c + (j - G / 2) * k * TONO, q = Math.floor(x), f = x - q; if (q < 0 || q + 1 >= z.length) continue; d[i] += (z[q] * (1 - f) + z[q + 1] * f) * (.5 - .5 * Math.cos(2 * Math.PI * j / G)) } }
  let m = 0; for (const v of d) m = Math.max(m, Math.abs(v))
  for (let i = 0; i < n; i++) { const v = d[i] / (m || 1); d[i] = Math.sign(v) * Math.tanh(3.2 * Math.abs(v) ** .75) * .7 * Math.min(1, i / 400, (n - i) / 2000) }
  return d
}
/** Convierte el movimiento del suelo en sonido, 60 veces más rápido para que el oído lo alcance. */
export async function suena(o, fin) {
  ctx ??= new AudioContext(); await ctx.resume(); calla()
  const d = sonido(o, ctx.sampleRate), c = ctx.createBuffer(1, d.length, ctx.sampleRate); c.copyToChannel(d, 0)
  fuente = ctx.createBufferSource(); fuente.buffer = c; fuente.connect(ctx.destination)
  const t = ctx.currentTime, f = fuente; f.onended = () => { if (fuente === f) { fuente = null; fin() } }; f.start()
  return () => fuente === f ? (ctx.currentTime - t) * RAPIDO : null
}
export const calla = () => { const f = fuente; fuente = null; f?.stop() }
export function pinta(c, o, col, seg, prog) {
  const [x, w, h] = lienzo(c), T = o.z.length / o.hz, X = s => s / T * w, ch = w < 560, m = h * .29, hondo = h * .2, base = h - 28, tope = h * .67, Y = v => base - v * (base - tope), p = o.p - o.t0
  const N = Math.min(o.z.length, Math.floor(o.z.length * prog)), paso = o.z.length / w, F = (n, g = 500) => { x.font = `${g} ${n}px "Instrument Sans Variable",sans-serif` }
  const rotulo = (t, px, y, f) => { x.fillStyle = f; const l = x.measureText(t).width; x.textAlign = 'left'; x.fillText(t, Math.max(0, Math.min(px, w - l)), y) }
  F(15, 600); rotulo('Lo que se movió el suelo', 0, 16, '#eaf1ec'); rotulo(ch ? '¿Es un sismo? Lo que cree la IA' : '¿Es un sismo? Qué tan segura está la IA', 0, tope - 16, '#eaf1ec')
  x.strokeStyle = 'rgba(157,181,181,.2)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, m); x.lineTo(w, m); x.moveTo(0, base); x.lineTo(w, base); x.stroke()
  x.strokeStyle = col; x.lineWidth = 1.2; x.beginPath()
  for (let i = 0; i < w && i * paso < N; i++) { let a = 1, b = -1; for (let k = i * paso | 0; k <= (i + 1) * paso && k < N; k++) { a = Math.min(a, o.z[k]); b = Math.max(b, o.z[k]) } x.moveTo(i + .5, m - b * hondo - .5); x.lineTo(i + .5, m - a * hondo + .5) } x.stroke()
  // Barras: grises mientras duda, color maíz cuando rebasa el nivel de aviso.
  const an = 5 / T * w; for (const [t, v] of o.prob) { const q = t - o.t0; if (q < 0 || q > T * prog) continue; x.fillStyle = v >= o.umbral ? '#f7c948' : 'rgba(169,191,191,.45)'; x.fillRect(X(q) - an + 1, Y(v), an - 1.5, base - Y(v)) }
  x.setLineDash([5, 5]); x.strokeStyle = '#eaf1ec'; x.beginPath(); x.moveTo(0, Y(o.umbral)); x.lineTo(w, Y(o.umbral)); x.stroke(); x.setLineDash([])
  F(13); const av = `Avisa desde ${Math.round(o.umbral * 100)} %`; rotulo(av, w, tope - 16, '#a9bfbf')
  x.strokeStyle = '#eaf1ec'; x.beginPath(); x.moveTo(X(p), 34); x.lineTo(X(p), tope - 34); x.moveTo(X(p), tope - 8); x.lineTo(X(p), base); x.stroke(); rotulo('Llega la onda', X(p) + 7, 44, '#eaf1ec')
  if (o.detectado && o.detectado - o.t0 <= T * prog) { const a = X(o.detectado - o.t0); x.strokeStyle = '#f7c948'; x.lineWidth = 2; x.beginPath(); x.moveTo(a, m + hondo + 8); x.lineTo(a, tope - 34); x.moveTo(a, tope - 8); x.lineTo(a, base); x.stroke(); F(14, 600); const t = 'La IA avisa'; x.fillStyle = '#f7c948'; x.fillRect(a, m + hondo + 8, x.measureText(t).width + 16, 24); x.fillStyle = '#10262c'; x.fillText(t, a + 8, m + hondo + 25) }
  x.fillStyle = '#a9bfbf'; F(13); const g = ch ? 120 : 60; for (let s = 0; s < T - 20; s += g) { x.textAlign = s ? 'center' : 'left'; x.fillText(hora(o.t0 + s), X(s), h - 7) }
  if (seg != null) { x.fillStyle = '#fff'; x.fillRect(X(seg) - 1, 26, 2, base - 26) }
}
/** El resultado de la IA en una frase. */
export function veredicto(o, aprendio) {
  const mx = Math.round(Math.max(0, ...o.prob.filter(v => v[0] > o.p).map(v => v[1])) * 100), s = Math.max(1, Math.round(o.detectado - o.p))
  const nota = aprendio ? ' Este sismo es de los años con los que aprendió, así que no cuenta como acierto.' : ''
  return o.detectado ? ['si', 'La IA lo reconoció', `Avisó ${s} segundos después de que la onda debía llegar a Ciudad Universitaria.${nota}`]
    : ['no', 'A la IA se le escapó', `Llegó a ${mx} % de seguridad y solo avisa desde ${Math.round(o.umbral * 100)} %. ${o.dist > 500 ? `Ocurrió a ${o.dist} km, y desde tan lejos la señal suele perderse en el ruido de la ciudad.` : 'La señal no le pareció suficiente para distinguirlo del ruido.'}`]
}
/** Las letras se ensanchan con la amplitud real del sismo. */
export function creaTitulo(h) {
  const ls = []; h.querySelectorAll('span').forEach(s => { const t = s.textContent; s.textContent = ''; for (const c of t) { const i = document.createElement('i'); i.textContent = c; if (c === ' ') i.className = 'esp'; s.append(i); ls.push(i) } })
  const pon = (o, seg) => ls.forEach((l, i) => { const k = ((seg - i * 1.6) * o.hz) | 0; let a = 0; for (let j = Math.max(0, k - 12); j < k + 12; j++) a = Math.max(a, Math.abs(o.z[j] ?? 0)); l.style.setProperty('--w', 88 + (innerWidth < 800 ? 17 : 62) * Math.sqrt(a)) })
  return { pon: (o, s) => quieto || pon(o, s), suelta: () => ls.forEach(l => l.style.removeProperty('--w')) }
}

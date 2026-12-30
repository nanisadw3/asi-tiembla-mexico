import '@fontsource-variable/anybody/standard.css'
import '@fontsource-variable/instrument-sans'
import './estilo.css'
import { creaMapa } from './mapa.js'
import { creaHoy } from './hoy.js'
import { creaExplora } from './explora.js'
import { creaPulso } from './pulso.js'
import { creaDuelo } from './duelo.js'
import { calla, creaTitulo, pinta, suena, veredicto, RAPIDO } from './onda.js'
import { fecha, hora, lugar, pide, quieto, rgb } from './util.js'
const $ = i => document.getElementById(i), titulo = creaTitulo($('titulo'))
let sis = [], sel = null, onda = null, cuadro = 0, turno = 0, llego = false
const pone = (e, p) => { e.style.transform = `translate(${p[0]}px,${p[1]}px)` }
let mapa, explora
const hoy = creaHoy({ elige: s => { elige(s, true); $('ficha').scrollIntoView() }, verMapa: () => { explora.hoy(); $('mapa').scrollIntoView() } })
const marcas = [...document.querySelectorAll('.etiquetas b')], globo = $('globo-mapa'), nada = () => {}
async function arma() {
  try {
    mapa = await creaMapa($('lienzo'), { elige: s => elige(s, true), llega: () => { llego = true; if (!vista) dibuja(true) },
      encima: (s, p) => { globo.hidden = !s; if (s) { globo.textContent = `Magnitud ${s.mag.toFixed(1)}. ${lugar(s.lugar)}. ${fecha(s.t)}.`; globo.style.left = Math.min(Math.max(p[0], 120), innerWidth - 120) + 'px'; globo.style.top = p[1] + 'px' } },
      etiqueta: (cu, s, a, m, z) => {
        pone($('et-cu'), cu); m.forEach((p, i) => pone(marcas[i], p)); $('et-cerca').hidden = !z; const e = $('et-sismo'); e.hidden = !s
        if (s) { pone(e, s); e.classList.toggle('izq', s[0] > $('lienzo').clientWidth - (innerWidth < 800 ? 230 : 620)); e.textContent = `${a.mag.toFixed(1)}, a ${Math.round(a.z)} km de profundidad` }
      } })
  } catch (e) { console.warn(e); $('mapa').classList.add('sin3d'); mapa = { pon: nada, filtra: nada, hasta: nada, acerca: nada, vuela: nada, enfoca() { llego = true } } }
  explora = creaExplora(mapa, elige); sismos()
}
// El mapa se pausa fuera de pantalla: si la gráfica ya está a la vista, no espera a que la onda llegue en el mapa.
let vista = false
new IntersectionObserver(([e]) => { vista = e.isIntersecting; if (vista && !llego) dibuja(true) }).observe($('onda'))
/** Dibuja la onda y, cuando llega a la estación, hace vibrar el título una vez. */
function dibuja(entra) {
  if (!onda || !(llego || vista)) return
  cancelAnimationFrame(cuadro); const o = onda, c = rgb(sel.z), t0 = performance.now(), T = o.z.length / o.hz
  const paso = t => { const k = entra && !quieto ? Math.min(1, (t - t0) / 4000) : 1; pinta($('onda'), o, c, null, k); if (k < 1) { titulo.pon(o, k * T); cuadro = requestAnimationFrame(paso) } else titulo.suelta() }
  cuadro = requestAnimationFrame(paso)
}
const boton = (t, on) => { $('oir').querySelector('path').setAttribute('d', t === 'Detener' ? 'M6 6h12v12H6z' : 'M7 4.5v15l12-7.5z'); $('oir').lastElementChild.textContent = t; $('oir').disabled = !on }
async function elige(s, baja) {
  const n = ++turno; sel = s; onda = null; llego = false; calla(); cancelAnimationFrame(cuadro); titulo.suelta(); mapa.enfoca(s.id); explora.marca(s); $('compartir').hidden = false; $('compartir').textContent = 'Copiar enlace a este sismo'
  $('f-tit').textContent = `Magnitud ${s.mag.toFixed(1)}`; $('f-res').textContent = lugar(s.lugar) + '. ' + (s.nota ?? ''); $('f-nota').textContent = ''; $('ficha').style.setProperty('--c', rgb(s.z))
  const dl = xs => $('f-dl').replaceChildren(...xs.flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d] }))
  const base = [['Fecha', `${fecha(s.t)}, ${hora(s.t)}`], ['Profundidad', `${Math.round(s.z)} km`], ['Reportó', s.fuente]]; dl(base)
  $('f-ia').hidden = true; boton('Trayendo la señal', false); $('onda').classList.add('carga')
  try {
    const o = await pide('/api/onda/' + s.id); if (n !== turno) return; onda = o
    dl([...base, ['Distancia a la estación', `${o.dist} km`]])
    const [cl, t1, t2] = veredicto(o, s.t < Date.UTC(2026, 0, 1) / 1000); $('f-ia').className = 'f-ia ' + cl; $('f-ia').hidden = false; $('f-ia').firstElementChild.textContent = t1; $('f-ia').lastElementChild.textContent = t2
    boton('Escuchar el sismo', true); $('f-nota').textContent = `Suena ${RAPIDO} veces más rápido y con un tono más agudo, para que el oído lo alcance.`; dibuja(true)
  } catch (e) { if (n === turno) { boton('Sin sonido', false); $('f-nota').textContent = e.message + '.'; if (/está llegando/.test(e.message)) setTimeout(() => { if (n === turno) elige(s) }, 20000); const x = $('onda').getContext('2d'); x.clearRect(0, 0, 9999, 9999) } }
  finally { if (n === turno) $('onda').classList.remove('carga') }
}
$('oir').onclick = async () => {
  if ($('oir').dataset.on) { calla(); return fin() }
  const o = onda, c = rgb(sel.z); cancelAnimationFrame(cuadro); $('oir').dataset.on = 1; boton('Detener', true); const seg = await suena(o, fin)
  const paso = () => { const s = seg(); if (s == null) return; pinta($('onda'), o, c, s, 1); titulo.pon(o, s); cuadro = requestAnimationFrame(paso) }; paso()
}
$('compartir').onclick = async () => {
  const u = new URL(location.pathname + '?sismo=' + sel.id, location.origin).href
  try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `Sismo de magnitud ${sel.mag.toFixed(1)}`, url: u }); else { await navigator.clipboard.writeText(u); $('compartir').textContent = 'Enlace copiado' } } catch (e) { if (e.name !== 'AbortError') $('compartir').textContent = 'No se pudo copiar. Usa la dirección del navegador.' }
}
function fin() { delete $('oir').dataset.on; if (onda) { boton('Escuchar el sismo', true); llego = true; dibuja(false) } titulo.suelta() }
new ResizeObserver(() => { if (!$('oir').dataset.on) dibuja(false) }).observe($('onda'))
/** Para empezar: el más fuerte de los últimos 30 días a menos de unos 600 km de la capital. */
function primero() {
  const c = sis.filter(s => Date.now() / 1000 - s.t < 30 * 86400 && Date.now() / 1000 - s.t > 600 && Math.hypot((s.lon + 99.18) * 105, (s.lat - 19.33) * 111) < 600)
  const m = c.filter(s => s.mag >= 4).sort((a, b) => b.mag - a.mag)[0]; if (m) m.nota = 'Es el más fuerte del último mes a menos de 600 km de la capital.'; return m ?? sis[0]
}
async function sismos() {
  try {
    const d = (await pide('/api/sismos')).sismos
    if (d.length) { const nuevo = sis[0]?.id !== d[0].id || sis.length !== d.length; sis = d; if (nuevo) { mapa.pon(sis); explora.pon(sis) } hoy.pon(sis); if (!sel) elige(sis.find(s => s.id === new URLSearchParams(location.search).get('sismo')) ?? primero()) }
  } catch { if (!sis.length) $('resumen').textContent = 'El catálogo no está disponible. La página lo intenta de nuevo en unos segundos.' }
  setTimeout(sismos, sis.length ? 60000 : 8000)
}
arma(); creaPulso($('vivo-lienzo'), $('veredicto'), $('vivo'), hoy.siente); creaDuelo($('grafica'), $('d-res'), $('globo'))

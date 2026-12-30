import { hace, hora, lugar, rgb } from './util.js'
const $ = i => document.getElementById(i), DIA = 86400, N = 'http://www.w3.org/2000/svg', FUERTE = 4
const el = (k, a, t) => { const e = document.createElementNS(N, k); for (const i in a) e.setAttribute(i, a[i]); if (t != null) e.textContent = t; return e }
const ya = () => Date.now() / 1000, guarda = v => { try { localStorage.setItem('avisos', v) } catch {} }, guardado = () => { try { return localStorage.getItem('avisos') === '1' } catch { return false } }
/** Lo mas reciente: tarjeta del ultimo sismo, resumen de 24 horas y avisos de sismos nuevos. */
export function creaHoy({ elige, verMapa }) {
  let dia = [], ult = null, vistos = null, cierra = 0, avisos = false
  const puede = 'Notification' in window && isSecureContext
  function aviso(tit, txt, boton, f, dura = 20000) {
    clearTimeout(cierra); const c = $('nuevo'); c.hidden = false; $('n-tit').textContent = tit; $('n-txt').textContent = txt; $('n-ver').textContent = boton
    $('n-ver').onclick = () => { c.hidden = true; f() }; if (dura) cierra = setTimeout(() => { c.hidden = true }, dura)
  }
  $('n-cierra').onclick = () => { $('nuevo').hidden = true }
  async function notifica(tit, body, u, tag) {
    if (!avisos || !document.hidden) return
    const o = { body, tag, icon: '/icono.svg', data: { u } }
    try { const r = await navigator.serviceWorker?.getRegistration(); if (r) await r.showNotification(tit, o); else new Notification(tit, o) } catch (e) { console.warn(e) }
  }
  const pintaBoton = () => { $('avisar').textContent = avisos ? 'Dejar de avisarme' : 'Avisarme cuando haya otro'; $('avisar').setAttribute('aria-pressed', avisos) }
  const nota = t => { $('a-nota').textContent = t }
  const explica = () => nota(avisos ? `Listo. Mientras esta página siga abierta, te aviso de sismos de magnitud ${FUERTE} o más. El aviso llega minutos después: no es una alerta.` : 'El aviso llega minutos después del sismo, cuando ya hay un reporte. No es una alerta.')
  async function prende() { await navigator.serviceWorker?.register('/sw.js').catch(() => {}); avisos = true; guarda(1); pintaBoton(); explica() }
  $('avisar').onclick = async () => {
    if (avisos) { avisos = false; guarda(0); pintaBoton(); return explica() }
    if (!puede) return nota('Este navegador no permite avisos. Si dejas la página abierta, verás aquí mismo los sismos nuevos.')
    if (await Notification.requestPermission() === 'granted') prende(); else nota('El navegador tiene bloqueados los avisos de esta página. Puedes permitirlos en la configuración del sitio.')
  }
  if (puede && guardado() && Notification.permission === 'granted') prende(); else { pintaBoton(); explica() }

  function grafica() {
    const g = $('h-graf'), W = g.clientWidth, H = g.clientHeight; if (!W) return; const fin = ya(), ini = fin - DIA, L = 30, B = 34, ch = W < 620, X = t => L + (t - ini) / DIA * (W - L - 26), mx = Math.max(5, ...dia.map(s => s.mag + .6)), Y = m => H - B - Math.max(0, m - 1) / (mx - 1) * (H - B - 26)
    g.replaceChildren(); g.setAttribute('viewBox', `0 0 ${W} ${H}`)
    for (let m = 1; m <= mx; m++) g.append(el('line', { x1: L, x2: W, y1: Y(m), y2: Y(m), class: 'g' }), el('text', { x: L - 12, y: Y(m) + 5, 'text-anchor': 'end' }, m))
    for (let k = 24; k >= 0; k -= ch ? 12 : 6) g.append(el('text', { x: X(fin - k * 3600), y: H - 6, 'text-anchor': k === 24 ? 'start' : k ? 'middle' : 'end', dx: k ? 0 : 26 }, k ? `hace ${k} h` : 'ahora'))
    const top = [...new Set([dia.reduce((a, s) => !a || s.mag > a.mag ? s : a, null), ult])].filter(s => dia.includes(s)), puestos = []
    for (const s of [...dia].sort((a, b) => a.mag - b.mag)) {
      const r = 3.5 + Math.max(0, s.mag - 1) ** 1.5 * 1.7, c = el('circle', { cx: X(s.t), cy: Y(s.mag), r, fill: rgb(s.z), stroke: rgb(s.z), class: s === ult ? 'ev ult' : 'ev', tabindex: 0, role: 'button', 'aria-label': `Magnitud ${s.mag.toFixed(1)}, ${lugar(s.lugar)}, ${hace(s.t)}` })
      c.append(el('title', {}, `Magnitud ${s.mag.toFixed(1)}. ${lugar(s.lugar)}. ${hora(s.t)}`)); c.onclick = () => elige(s, true); c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elige(s, true) } }; g.append(c)
    }
    for (const s of top) { const x = X(s.t), d = x > W * .55, y = Y(s.mag) + 5; if (puestos.some(q => Math.abs(q[1] - y) < 20 && Math.abs(q[0] - x) < 200)) continue; puestos.push([x, y]); g.append(el('text', { x: x + (d ? -20 : 20), y, 'text-anchor': d ? 'end' : 'start', class: 'eti' }, `${s.mag.toFixed(1)}, ${lugar(s.lugar).split(', ').at(-1)}`)) }
  }
  function pinta() {
    if (!ult) return; const n = dia.length, x = dia.reduce((a, s) => !a || s.mag > a.mag ? s : a, null), reciente = ya() - ult.t < 3600 && ult.mag >= FUERTE, m4 = dia.filter(s => s.mag >= FUERTE).length
    $('u-que').textContent = reciente ? 'Acaba de temblar' : 'El último sismo'; $('ultimo').classList.toggle('fresco', reciente); $('u-mag').textContent = ult.mag.toFixed(1); $('ultimo').style.setProperty('--c', rgb(ult.z)); $('u-lug').textContent = lugar(ult.lugar); $('u-cu').textContent = `${hace(ult.t)}, a las ${hora(ult.t).replace(/:\d\d(?= )/, '')}`; $('ultimo').hidden = false
    $('h-tit').textContent = n ? `${n === 1 ? 'Un sismo' : n + ' sismos'} en las últimas 24 horas` : 'Sin sismos reportados en 24 horas'
    $('h-res').textContent = n ? `El más fuerte fue de magnitud ${x.mag.toFixed(1)}: ${lugar(x.lugar)}, ${hace(x.t)}. ${m4 ? `${m4 === 1 ? 'Solo uno llegó' : m4 + ' llegaron'} a magnitud ${FUERTE}.` : `Ninguno llegó a magnitud ${FUERTE}.`} Los más pequeños casi nunca se sienten, y pueden tardar horas en publicarse.` : 'El catálogo no tiene reportes nuevos. Puede tardar unos minutos en actualizarse.'
    $('h-mapa').hidden = !n; grafica()
  }
  $('ultimo').onclick = () => elige(ult, true); $('h-mapa').onclick = verMapa
  new ResizeObserver(grafica).observe($('h-graf')); setInterval(pinta, 30000)
  return {
    pon(sis) {
      const t = ya(), rec = sis.filter(s => s.t > t - 40 * DIA).sort((a, b) => b.t - a.t); dia = rec.filter(s => s.t > t - DIA); ult = rec[0] ?? null
      // Un reporte corregido cambia de hora o magnitud: solo es nuevo si no habia otro casi al mismo tiempo.
      if (vistos) { const n = dia.filter(s => s.mag >= 3 && s.t > t - 7200 && !vistos.some(v => Math.abs(v - s.t) < 60)).sort((a, b) => b.mag - a.mag)[0]
        if (n) { const d = `${lugar(n.lugar)}, ${hace(n.t)}. Reportó: ${n.fuente}.`; aviso(`Nuevo sismo de magnitud ${n.mag.toFixed(1)}`, d, 'Verlo llegar', () => elige(n, true)); if (n.mag >= FUERTE) notifica(`Sismo de magnitud ${n.mag.toFixed(1)}`, d + ' No es una alerta.', '/?sismo=' + n.id, n.id) } }
      vistos = [...(vistos ?? []).filter(v => v > t - 3 * DIA), ...rec.filter(s => s.t > t - 3 * DIA).map(s => s.t)]; pinta()
    },
    siente() { aviso('La IA reconoce un posible sismo', 'Todavía no hay un reporte que lo confirme. A veces se equivoca.', 'Ver la señal', () => $('pulso').scrollIntoView(), 30000) },
  }
}

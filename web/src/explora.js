import CIUDADES from './ciudades.js'
import { fecha, hace, lienzo, lugar, rgb, quieto } from './util.js'
const $ = i => document.getElementById(i), DIA = 86400, CERCA = 300
const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)) }
/** Filtros, lista y línea de tiempo del mapa. */
export function creaExplora(mapa, elige) {
  let todos = [], ver = [], sel = null, fuertes = false, ini = 0, fin = 1, corre = 0
  CIUDADES.forEach((c, i) => $('cerca').append(new Option('Cerca de ' + c[0], i)))
  const hist = () => $('periodo').querySelector(':checked').value === 'hist', ciudad = () => CIUDADES[$('cerca').value === '' ? -1 : +$('cerca').value]
  function filtra() {
    const p = $('periodo').querySelector(':checked').value, hoy = Date.now() / 1000, c = ciudad(), m = +$('mag').value, pr = new Set([...$('prof').querySelectorAll(':checked')].map(x => +x.value))
    $('mag').disabled = hist(); $('mag-v').textContent = hist() ? '7.0' : m.toFixed(1); fin = hoy; ini = p === 'hist' ? Date.UTC(1900, 0, 1) / 1000 : hoy - p * DIA
    ver = todos.filter(s => s.t >= ini && s.mag >= (p === 'hist' ? 7 : m) - .001 && pr.has(s.z <= 40 ? 0 : s.z <= 100 ? 1 : 2) && (!c || km(s.lat, s.lon, c[2], c[1]) <= CERCA))
    mapa.filtra(new Set(ver.map(s => s.id))); para(); cursor(1000); lista()
  }
  function lista() {
    const n = ver.length, x = ver.reduce((a, s) => !a || s.mag > a.mag ? s : a, null), c = ciudad()
    $('resumen').textContent = n ? `${n === 1 ? 'Un sismo' : n.toLocaleString('es-MX') + ' sismos'}${c ? ` a menos de ${CERCA} km de ${c[0]}` : ''}. El más fuerte fue de magnitud ${x.mag.toFixed(1)}.` : 'Ningún sismo coincide. Amplía el periodo o baja la magnitud mínima.'
    $('orden').hidden = n < 2; $('orden').textContent = fuertes ? 'Ver primero los más recientes' : 'Ver primero los más fuertes'
    $('lista').replaceChildren(...[...ver].sort((a, b) => fuertes ? b.mag - a.mag : b.t - a.t).slice(0, 60).map(s => {
      const l = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.dataset.id = s.id; b.setAttribute('aria-pressed', s.id === sel); b.style.setProperty('--c', rgb(s.z))
      for (const [k, t] of [['mag', s.mag.toFixed(1)], ['lug', lugar(s.lugar)], ['cu', fin - s.t < 30 * DIA ? hace(s.t) : fecha(s.t)]]) { const q = document.createElement('span'); q.className = k; q.textContent = t; b.append(q) }
      b.onclick = () => elige(s, true); l.append(b); return l
    })); $('lista').scrollTop = 0; barras()
  }
  function barras() {
    const [x, w, h] = lienzo($('historia')); if (!w) return; const N = Math.max(20, Math.min(90, w / 9 | 0)), b = Array.from({ length: N }, () => []); for (const s of ver) b[Math.min(N - 1, (s.t - ini) / (fin - ini) * N | 0)]?.push(s)
    const M = Math.max(1, ...b.map(q => q.length)), a = $('cursor').value / 1000
    b.forEach((q, i) => { q.sort((c, d) => c.z - d.z); let y = h; const u = Math.min(h * .25, h / M); for (const s of q) { x.globalAlpha = (i + .5) / N <= a ? 1 : .22; x.fillStyle = rgb(s.z); x.fillRect(i * w / N + 1, y - u, w / N - 2, Math.max(u - (u > 4 ? 1 : 0), .5)); y -= u } }); x.globalAlpha = 1
  }
  function cursor(v, k) { $('cursor').value = v; const t = ini + (fin - ini) * v / 1000; mapa.hasta(v >= 1000 ? fin + DIA : t, (fin - ini) / 90, k); $('t-ini').textContent = hist() ? '1900' : fecha(ini); $('t-fin').textContent = 'Hoy'; $('t-hoy').textContent = v >= 1000 ? '' : hist() ? new Date(t * 1000).getUTCFullYear() : fecha(t); barras() }
  const icono = on => { $('play').querySelector('path').setAttribute('d', on ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4.5v15l12-7.5z'); $('play').setAttribute('aria-label', on ? 'Pausar' : 'Reproducir los sismos en orden') }
  function para() { cancelAnimationFrame(corre); corre = 0; icono(false) }
  $('play').onclick = () => {
    if (corre) return para(); let v = +$('cursor').value; if (v >= 1000) v = 0; const t0 = performance.now() - v / 1000 * 18000; icono(true)
    const paso = t => { const q = Math.min(1000, Math.max(0, (t - t0) / 18)); cursor(q, q < 1000 && !quieto); if (q < 1000) corre = requestAnimationFrame(paso); else para() }; corre = requestAnimationFrame(paso)
  }
  $('cursor').oninput = () => { para(); cursor(+$('cursor').value, true) }
  $('filtros').oninput = ev => { if (ev.target.name === 'p') { const m = $('mag'); if (ev.target.value === '1') m.value = 1; else if (+m.value < 3) m.value = 4 } if (ev.target.id === 'cerca') mapa.vuela(ciudad()); filtra() }; $('filtros').onsubmit = ev => ev.preventDefault()
  $('orden').onclick = () => { fuertes = !fuertes; lista() }; $('mas').onclick = () => mapa.acerca(.72); $('menos').onclick = () => mapa.acerca(1.38); new ResizeObserver(barras).observe($('historia'))
  return { hoy() { $('periodo').querySelector('[value="1"]').checked = true; $('mag').value = 1; $('cerca').value = ''; $('prof').querySelectorAll('input').forEach(i => i.checked = true); mapa.vuela(null); filtra() }, pon(x) { todos = x; const p = corre; if (!p) filtra() }, marca(s) { sel = s.id; if (!ver.some(x => x.id === sel) && todos.length) { if (s.mag >= 7 && Date.now() / 1000 - s.t > 365 * DIA) $('periodo').querySelector('[value=hist]').checked = true; else { $('mag').value = Math.min($('mag').value, Math.floor(s.mag * 10) / 10) } $('cerca').value = ''; mapa.vuela(null); $('prof').querySelectorAll('input').forEach(i => i.checked = true); filtra() } $('lista').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === sel)) } }
}

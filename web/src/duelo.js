import { pide, fecha } from './util.js'
const N = 'http://www.w3.org/2000/svg', el = (k, a, t) => { const e = document.createElementNS(N, k); for (const i in a) e.setAttribute(i, a[i]); if (t) e.textContent = t; return e }
export async function creaDuelo(svg, res, globo) {
  let d; try { d = await pide('/api/duelo') } catch (e) { res.textContent = e.message + '.'; svg.closest('figure').hidden = true; return }
  const s = d.sismos, ok = s.filter(x => x.ok).length, c = s.filter(x => x.d < 500), co = c.filter(x => x.ok).length
  res.textContent = `Examen con sismos de 2026 que la IA nunca había visto: reconoció ${ok} de ${s.length}. A menos de 500 km de la capital fueron ${co} de ${c.length}. En ${d.ruido} tramos sin sismos conocidos dio ${d.falsas === 1 ? 'una falsa alarma' : d.falsas + ' falsas alarmas'}.${d.dias ? ` En ${Math.round(d.dias)} días completos de señal avisó ${d.alarmas} veces sin que hubiera un sismo en el catálogo; algunas podrían ser temblores pequeños.` : ''}${d.preliminar ? ' Resultado preliminar: el entrenamiento sigue en curso.' : ''}`
  const pinta = () => {
    const W = svg.clientWidth, H = svg.clientHeight, L = 46, B = 46, X = v => L + v / 900 * (W - L - 14), mx = Math.max(6, ...s.map(x => x.mag)) + .2, Y = m => H - B - (m - 3.7) / (mx - 3.7) * (H - B - 36); svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    for (let m = 4; m <= mx; m++) svg.append(el('line', { x1: L, x2: W - 14, y1: Y(m), y2: Y(m), class: 'g' }), el('text', { x: L - 10, y: Y(m) + 5, 'text-anchor': 'end' }, m))
    for (let k = 0; k <= 900; k += W < 520 ? 300 : 150) svg.append(el('text', { x: X(k), y: H - B + 22, 'text-anchor': k ? 'middle' : 'start' }, k))
    svg.append(el('text', { x: W - 14, y: H - 3, 'text-anchor': 'end' }, 'Kilómetros hasta Ciudad Universitaria'), el('text', { x: 0, y: 12 }, 'Magnitud'))
    for (const x of [...s].sort((a, b) => b.ok - a.ok)) { const q = el('circle', { cx: X(x.d), cy: Y(x.mag + ((x.t % 9) - 4) * .008), r: x.ok ? 5 : 5.5, class: x.ok ? 'si' : 'no' }); q.onpointerenter = () => { globo.hidden = false; globo.textContent = `Magnitud ${x.mag}, a ${x.d} km. ${fecha(x.t)}. ${x.ok ? 'La IA lo reconoció.' : 'A la IA se le escapó.'}`; globo.style.left = Math.min(Math.max(X(x.d), 120), W - 120) + 'px'; globo.style.top = Y(x.mag) + 'px' }; q.onpointerleave = () => globo.hidden = true; svg.append(q) }
  }
  new ResizeObserver(pinta).observe(svg)
}

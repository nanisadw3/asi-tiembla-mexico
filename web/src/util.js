export const API = import.meta.env.VITE_API ?? ''
export const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches
export async function pide(r) {
  const x = await fetch(API + r)
  if (!x.ok) throw new Error((await x.json().catch(() => ({}))).detail ?? 'El servicio no respondió')
  return x.json()
}
const P = [[0, [247, 201, 72]], [60, [240, 40, 140]], [130, [176, 82, 214]], [250, [124, 131, 255]]]
export function color(z) {
  for (let i = 1; i < P.length; i++) if (z <= P[i][0]) {
    const f = (z - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1].map((a, k) => a + (P[i][1][k] - a) * f)
  }
  return P.at(-1)[1]
}
export const rgb = z => `rgb(${color(z).map(Math.round)})`
const H = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: 'numeric', minute: '2-digit', second: '2-digit' })
const D = new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric' })
export const hora = t => H.format(t * 1000)
export const fecha = t => D.format(t * 1000)
export function hace(t) {
  const m = Math.round((Date.now() / 1000 - t) / 60)
  return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`
}
const MIN = new Set(['al', 'de', 'del', 'la', 'las', 'los', 'el', 'y', 'km', 'en'])
const R = { N: 'norte', S: 'sur', E: 'este', W: 'oeste', NE: 'noreste', NW: 'noroeste', SE: 'sureste', SW: 'suroeste', NNE: 'nornoreste', ENE: 'estenoreste', ESE: 'estesureste', SSE: 'sursureste', SSW: 'sursuroeste', WSW: 'oestesuroeste', WNW: 'oestenoroeste', NNW: 'nornoroeste' }
const es = s => s.replace(/^([\d.]+) km ([NSEW]+) of /, (_, k, d) => `${k} km al ${R[d] ?? d} de `).replace(/^near the coast of /i, 'Cerca de la costa de ').replace(/^offshore /i, 'Frente a la costa de ').replace(/^off the coast of /i, 'Frente a la costa de ').replace(/Mexico$/, 'México').replace(/ region$/i, '').replace(/^0 km al \S+ de /, '').replace(/^2017 Tehuantepec.*/, 'Golfo de Tehuantepec').replace(/^\d{4} (.*), M[eé]xico Earthquake$/, '$1, México').replace('Michoacan', 'Michoacán').replace('Revilla Gigedo Islands', 'Islas Revillagigedo').replace('Gulf of California', 'Golfo de California').replace(/^The 2010 Sierra El Mayor.*/, 'Sierra El Mayor, Baja California').replace(/^2017 Tehuantepec.*/, 'Golfo de Tehuantepec')
const EDO = { CHIS: 'Chiapas', JAL: 'Jalisco', MICH: 'Michoacán', BCS: 'Baja California Sur', BC: 'Baja California', OAX: 'Oaxaca', GRO: 'Guerrero', COL: 'Colima', VER: 'Veracruz', PUE: 'Puebla', SON: 'Sonora', SIN: 'Sinaloa', NAY: 'Nayarit', MEX: 'Estado de México', CDMX: 'Ciudad de México', TAB: 'Tabasco', MOR: 'Morelos', NL: 'Nuevo León', COAH: 'Coahuila', CHIH: 'Chihuahua', TAMS: 'Tamaulipas', SLP: 'San Luis Potosí', GTO: 'Guanajuato', QRO: 'Querétaro', HGO: 'Hidalgo', TLAX: 'Tlaxcala', ZAC: 'Zacatecas', DGO: 'Durango', AGS: 'Aguascalientes', CAMP: 'Campeche', YUC: 'Yucatán', QR: 'Quintana Roo' }
export const lugar = s => baja(es(s).replace(/, ([A-Z]{2,4})$/, (t, e) => ', ' + (EDO[e] ?? e)))
const RUMBO = /^(NORTE|SUR|ESTE|OESTE|NORESTE|NOROESTE|SURESTE|SUROESTE)$/
const baja = s => s.split(' ').map((p, i) => /^\d/.test(p) || MIN.has(p.toLowerCase()) || RUMBO.test(p) ? p.toLowerCase() : p.length > 1 && p === p.toUpperCase() ? p[0] + p.slice(1).toLowerCase() : p).join(' ')
export function lienzo(c) {
  const r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2), w = Math.round(r.width * d), h = Math.round(r.height * d)
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, r.width, r.height); return [x, r.width, r.height]
}
/** Llama a f en cada cuadro solo mientras el elemento está a la vista. */
export function anima(el, f) {
  let id = 0; const paso = t => { f(t); id = requestAnimationFrame(paso) }
  new IntersectionObserver(([e]) => { cancelAnimationFrame(id); if (e.isIntersecting) id = requestAnimationFrame(paso) }).observe(el)
}

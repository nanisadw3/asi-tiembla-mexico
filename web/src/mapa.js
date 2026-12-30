import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { anima, color, quieto } from './util.js'
// 1 unidad = 100 km. La profundidad de los sismos no se exagera; solo la altura del relieve.
const K = 1.1119, C = Math.cos(23 * Math.PI / 180), CU = [-99.178065, 19.329662], ALTO = 9 / 100000
const xz = (lon, lat) => [(lon + 101.5) * K * C, -(lat - 21.5) * K]
export const VEL = 25 // la onda viaja 25 veces más rápido que en la realidad
export async function creaMapa(lienzo, { elige, etiqueta, llega, encima }) {
  const r = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2))
  const e = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, .1, 300), o = new OrbitControls(cam, lienzo)
  o.enableZoom = o.enablePan = false; o.enableDamping = true; o.minPolarAngle = .35; o.maxPolarAngle = 1.62; o.minAzimuthAngle = -1.4; o.maxAzimuthAngle = 1.4
  lienzo.style.touchAction = 'pan-y'
  const [m, R, H] = await Promise.all([fetch('/mexico.json').then(x => x.json()), fetch('/relieve.json').then(x => x.json()), fetch('/relieve.bin').then(x => x.arrayBuffer()).then(b => new Int16Array(b))])
  const alt = (lon, lat) => { const x = Math.min(R.nx - 1.001, Math.max(0, (lon - R.lon[0]) / (R.lon[1] - R.lon[0]) * (R.nx - 1))), y = Math.min(R.ny - 1.001, Math.max(0, (lat - R.lat[0]) / (R.lat[1] - R.lat[0]) * (R.ny - 1))), i = x | 0, j = y | 0, u = x - i, v = y - j, a = j * R.nx + i; return ((H[a] * (1 - u) + H[a + 1] * u) * (1 - v) + (H[a + R.nx] * (1 - u) + H[a + R.nx + 1] * u) * v) * ALTO }
  // Máscara de México, para que el país resalte sobre sus vecinos.
  const mc = document.createElement('canvas'); mc.width = 1024; mc.height = 704; const mx = mc.getContext('2d'); mx.fillStyle = '#fff'
  for (const l of m.pais) { mx.beginPath(); for (const p of l) mx.lineTo((p[0] - R.lon[0]) / (R.lon[1] - R.lon[0]) * 1024, (1 - (p[1] - R.lat[0]) / (R.lat[1] - R.lat[0])) * 704); mx.fill() }
  {
    const s = innerWidth < 800 ? 2 : 1, nx = Math.floor((R.nx - 1) / s) + 1, ny = Math.floor((R.ny - 1) / s) + 1, p = new Float32Array(nx * ny * 3), h = new Float32Array(nx * ny), uv = new Float32Array(nx * ny * 2), ix = new Uint32Array((nx - 1) * (ny - 1) * 6)
    let q = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, u = i * s / (R.nx - 1), v = j * s / (R.ny - 1), [x, z] = xz(R.lon[0] + u * (R.lon[1] - R.lon[0]), R.lat[0] + v * (R.lat[1] - R.lat[0])); h[k] = H[j * s * R.nx + i * s]; p.set([x, h[k] * ALTO, z], k * 3); uv.set([u, v], k * 2); if (i < nx - 1 && j < ny - 1) { ix.set([k, k + 1, k + nx, k + 1, k + nx + 1, k + nx], q); q += 6 } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setAttribute('h', new T.BufferAttribute(h, 1)); g.setIndex(new T.BufferAttribute(ix, 1)); g.computeVertexNormals()
    const t = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, uniforms: { mk: { value: new T.CanvasTexture(mc) } },
      vertexShader: 'attribute float h; varying float a; varying vec2 u; varying vec3 n; void main(){ a=h; u=uv; n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D mk; varying float a; varying vec2 u; varying vec3 n; void main(){
        vec3 q=normalize(n); q=q.y<0.?-q:q; float l=dot(q,normalize(vec3(-.62,.62,-.48))); float s=clamp(.62+(l-.62)*1.45,.12,1.35);
        vec3 mar=mix(vec3(.035,.085,.115),vec3(.085,.235,.275),smoothstep(-5200.,-100.,a)); vec3 t=mix(vec3(.15,.36,.36),vec3(.42,.58,.5),smoothstep(0.,1500.,a)); t=mix(t,vec3(.9,.92,.84),smoothstep(1400.,3600.,a));
        float M=texture2D(mk,u).r, L=smoothstep(-15.,15.,a); vec3 c=mix(mar,mix(t*.36,t,M),L)*s; vec2 b=smoothstep(vec2(0.),vec2(.1,.13),u)*smoothstep(vec2(0.),vec2(.1,.13),1.-u);
        gl_FragColor=vec4(c,b.x*b.y*mix(.72,mix(.7,.9,M),L));
        }` })); t.renderOrder = 0; e.add(t)
  }
  const lin = (ls, col, op, sube) => {
    const p = []; for (const l of ls) for (let i = 1; i < l.length; i++) { const f = q => { const [x, z] = xz(...q); return [x, sube(q), z] }; p.push(...f(l[i - 1]), ...f(l[i])) }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); const q = new T.LineSegments(g, new T.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false, depthWrite: false })); q.renderOrder = 1; e.add(q)
  }
  const piso = q => Math.max(0, alt(...q)) + .015
  lin(m.estados, '#10262c', .5, piso); lin(m.pais, '#ffffff', .75, piso); lin(m.vecinos, '#a9bfbf', .16, piso); lin(m.placas, '#f7c948', .5, q => alt(...q) + .02)
  // Regla de profundidad frente a la costa de Guerrero.
  const REG = [-103.2, 14.6], [rx, rz] = xz(...REG), rp = [rx, 0, rz, rx, -3, rz]; for (let k = 0; k <= 300; k += 50) rp.push(rx, -k / 100, rz, rx + (k % 100 ? .15 : .32), -k / 100, rz)
  { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(rp, 3)); const l = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#a9bfbf', transparent: true, opacity: .7, depthTest: false })); l.renderOrder = 1; e.add(l) }

  const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { t: { value: 0 }, px: { value: 1 }, sel: { value: -1 }, hoy: { value: 1e9 }, eco: { value: 1 }, corre: { value: 0 } },
    vertexShader: `attribute float tam,vis,n,dia; attribute vec3 col; uniform float px,t,sel,hoy,eco,corre; varying vec3 c; varying float s,f;
      void main(){ c=col; s=step(abs(n-sel),.5); float ed=hoy-dia; float v=vis*step(0.,ed)*smoothstep(0.,1.,t*1.6-fract(n*.6180339)*.7); f=corre*exp(-ed/eco);
      vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=tam*v*(1.+s*.8+f*1.5)*px*32./-m.z; gl_Position=v<.02?vec4(9.):projectionMatrix*m; }`,
    fragmentShader: `varying vec3 c; varying float s,f; void main(){ float d=length(gl_PointCoord-.5)*2.; float w=fwidth(d); float a=1.-smoothstep(1.-w*1.5,1.,d);
      if(a<.01) discard; float b=smoothstep(.66,.82,d); vec3 q=mix(c,vec3(1.),max(s*b,f*.55)); gl_FragColor=vec4(q,a*mix(mix(.34,.95,b),1.,max(s,f*.7))); }` })
  let pts, sis = [], act = null, ini = 0, son = true, toco = false, cerca = 1, zoom = 1, meta = new T.Vector3(0, -.7, 0), zm = 1
  const aro = () => { const p = []; for (let i = 0; i <= 200; i++) p.push(Math.cos(i / 100 * Math.PI), 0, Math.sin(i / 100 * Math.PI)); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); const l = new T.Line(g, new T.LineBasicMaterial({ color: '#fff', transparent: true, opacity: 0, depthTest: false })); l.visible = false; l.renderOrder = 2; e.add(l); return l }
  const P = [aro(), aro(), aro()], S = [aro(), aro()], zona = aro()
  const tallo = new T.Line(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(6, 3)), new T.LineBasicMaterial({ color: '#fff', transparent: true, opacity: .8, depthTest: false })); tallo.visible = false; tallo.frustumCulled = false; tallo.renderOrder = 2; e.add(tallo)
  const cu = new T.Vector3(xz(...CU)[0], piso(CU), xz(...CU)[1]), poste = new T.Mesh(new T.ConeGeometry(.12, .36, 3), new T.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false })); poste.position.copy(cu); poste.position.y += .18; poste.renderOrder = 4; e.add(poste)
  const v = new T.Vector3(), pant = p => { v.copy(p).project(cam); return [(v.x + 1) / 2 * lienzo.clientWidth, (1 - v.y) / 2 * lienzo.clientHeight] }
  const pos = s => { const [x, z] = xz(s.lon, s.lat); return new T.Vector3(x, -s.z / 100, z) }
  let base = 40
  function mide() {
    const w = lienzo.clientWidth, h = lienzo.clientHeight, ch = innerWidth < 800, util = ch ? w : w - 400; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h
    base = ch ? 32 / (.573 * w / h) : Math.max(24, 27.5 / (.573 * util / h)); const k = cam.position.clone().sub(o.target); if (!toco && k.lengthSq() < 1) k.set(-.2, ch ? .8 : .62, 1)
    if (k.lengthSq() < 1e-6) k.set(-.2, .62, 1); cam.position.copy(k.setLength(base * zoom)).add(o.target); cam.setViewOffset(w, h, ch ? 0 : 200, ch ? 0 : -h * .015, w, h); cam.updateProjectionMatrix(); mat.uniforms.px.value = r.getPixelRatio() * (ch ? 1.5 : h / 800)
  }
  o.target.copy(meta); new ResizeObserver(mide).observe(lienzo); mide()
  const visible = s => s.vis && s.dia <= mat.uniforms.hoy.value
  const busca = ev => { const b = lienzo.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top; let d0 = ev.pointerType === 'touch' ? 26 : 13, q = null; for (const s of sis) if (visible(s)) { const [a, c] = pant(s.v), d = Math.hypot(a - x, c - y); if (d < d0) { d0 = d; q = s } } return q }
  let ab; lienzo.addEventListener('pointerdown', ev => { ab = [ev.clientX, ev.clientY]; toco = true; encima(null) })
  lienzo.addEventListener('pointerup', ev => { if (ab && Math.hypot(ev.clientX - ab[0], ev.clientY - ab[1]) < 6) { const s = busca(ev); if (s) elige(s) } })
  lienzo.addEventListener('pointermove', ev => { if (ev.buttons || ev.pointerType === 'touch') return; const s = busca(ev); lienzo.style.cursor = s ? 'pointer' : 'grab'; encima(s, s && pant(s.v)) })
  lienzo.addEventListener('pointerleave', () => encima(null))
  const t0 = performance.now(); let ang = 0
  const marcas = [1, 2, 3].map(k => new T.Vector3(rx + .4, -k, rz))
  anima(lienzo, t => {
    const s = (t - t0) / 1000; mat.uniforms.t.value = quieto ? 9 : s
    if (!toco && !quieto) { const n = Math.sin(s * .12) * .16; cam.position.sub(o.target).applyAxisAngle(T.Object3D.DEFAULT_UP, n - ang).add(o.target); ang = n }
    const f = quieto ? 1 : .07, dz = meta.clone().sub(o.target).multiplyScalar(f); o.target.add(dz); cam.position.add(dz); zoom += (zm - zoom) * f; cam.position.copy(cam.position.sub(o.target).setLength(base * zoom)).add(o.target); o.update()
    if (act) {
      const k = (t - ini) / 1000 * VEL, z = act.z / 100
      const pon = (l, vel, op, atras) => { const R = Math.max(0, k - atras) * vel, q = R > z ? Math.sqrt(R * R - z * z) : 0; l.visible = !quieto && q > 0 && q < 15; l.scale.setScalar(q || 1); l.material.opacity = op * Math.max(0, 1 - q / 15) }
      P.forEach((l, i) => pon(l, .08, .95 - i * .32, i * 3)); S.forEach((l, i) => pon(l, .045, .5 - i * .2, i * 4))
      const d = act.v.distanceTo(cu); if (!son && (quieto || k * .08 >= d)) { son = true; llega(act) }
      poste.scale.setScalar(1 + (son ? Math.max(0, 1 - (k - d / .08) / 40) : 0) * 1.4)
    }
    r.render(e, cam); etiqueta(pant(cu), act && visible(act) ? pant(act.v) : null, act, marcas.map(pant), zona.visible ? pant(zona.position) : null)
  })
  return {
    pon(xs) {
      sis = xs.map((s, i) => ({ ...s, v: pos(s), n: i, dia: s.t / 86400, vis: 1 })).sort((a, b) => b.mag - a.mag); const g = new T.BufferGeometry(), f = (k, n, h) => g.setAttribute(k, new T.Float32BufferAttribute(sis.flatMap(h), n))
      f('position', 3, s => s.v.toArray()); f('tam', 1, s => 3.4 + Math.max(0, s.mag - 3) ** 1.6 * 3); f('col', 3, s => color(s.z).map(c => c / 255)); f('n', 1, s => s.n); f('dia', 1, s => s.dia); f('vis', 1, s => s.vis)
      if (pts) { pts.geometry.dispose(); pts.geometry = g } else { pts = new T.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 3; e.add(pts) }
      if (act) { act = sis.find(s => s.id === act.id) ?? act; mat.uniforms.sel.value = act.n ?? -1 }
    },
    filtra(ids) { if (!pts) return; const a = pts.geometry.attributes.vis; sis.forEach((s, i) => { s.vis = ids.has(s.id) ? 1 : 0; a.array[i] = s.vis }); a.needsUpdate = true },
    hasta(t, eco, corre) { mat.uniforms.hoy.value = t / 86400; mat.uniforms.eco.value = eco / 86400; mat.uniforms.corre.value = corre ? 1 : 0 },
    acerca(f) { toco = true; zm = Math.min(1.3, Math.max(.22, zm * f)) },
    vuela(c) {
      toco = true; zona.visible = !!c; if (!c) { meta.set(0, -.7, 0); zm = 1; return }
      const [x, z] = xz(c[1], c[2]); meta.set(x, -.6, z); zm = .5; zona.position.set(x, piso([c[1], c[2]]), z); zona.scale.setScalar(3); zona.material.opacity = .8
    },
    enfoca(id) {
      act = sis.find(s => s.id === id); if (!act) return; ini = performance.now(); son = false; mat.uniforms.sel.value = act.n
      const c = new T.Color().setRGB(...color(act.z).map(q => q / 255), T.SRGBColorSpace), y = piso([act.lon, act.lat]), { x, z } = act.v; for (const l of [...P, ...S]) { l.material.color = c; l.position.set(x, y, z) }
      const q = tallo.geometry.attributes.position; q.array.set([x, y, z, ...act.v.toArray()]); q.needsUpdate = true; tallo.visible = true
    },
  }
}

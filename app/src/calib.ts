// 开发用：分区校准页（/calib.html），不进入正式构建
import { acquireBodyScene, type CameraView } from './three/BodyScene'
import { REGIONS } from './data/regions3d'

const el = document.getElementById('v')!
const s = acquireBodyScene(el)
s.setDebug(true)
const labels = REGIONS.map((r) => {
  const d = document.createElement('div')
  d.className = 'lb'
  d.textContent = r.label
  el.appendChild(d)
  return d
})
s.onFrame = () => {
  REGIONS.forEach((r, i) => {
    const n: [number, number, number] = [r.c[0] === 0 ? 0 : Math.sign(r.c[0]) * 0.3, 0, Math.sign(r.c[2]) || 0.01]
    const p = s.project(r.c, n)
    labels[i].style.left = p.x + 'px'
    labels[i].style.top = p.y + 'px'
  })
}
;(window as unknown as Record<string, unknown>).calib = {
  view: (v: CameraView, f?: [number, number, number]) => s.setView(v, f),
  ready: s.ready.then(() => true),
  positions: () => Array.from(((s as unknown as { body: { geometry: { attributes: { position: { array: Float32Array } } } } }).body).geometry.attributes.position.array),
}

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { REGIONS, nearestRegion } from '../data/regions3d'

// 多个页面共用同一个模型文件，避免重复下载
THREE.Cache.enabled = true

const REGION_INDEX = new Map(REGIONS.map((r, i) => [r.id, i]))

export type Vec3 = [number, number, number]
export type CameraView = 'front' | 'back' | 'left' | 'right'

export interface PickResult {
  point: Vec3
  normal: Vec3
  regionIndex: number
}

export interface SceneMark {
  id: string
  kind: '点状' | '片状' | '线状' | '放射'
  point: Vec3
  normal: Vec3
  end?: Vec3
  endNormal?: Vec3
  color: string
  active?: boolean
}

const BASE = new THREE.Color('#e9ebee')
const SELECT = new THREE.Color('#2dd4bf')
const HOVER = new THREE.Color('#cbd5e1')

/**
 * three.js 场景：加载人体模型、按分区上色、画分界线、点选、在表面画标记。
 * 与 React 解耦，由 Body3D 组件驱动。
 */
export class BodyScene {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  ready: Promise<void>

  private body: THREE.Mesh | null = null
  private vRegion = new Int16Array(0)
  private colors: THREE.BufferAttribute | null = null
  private boundaries: THREE.LineSegments | null = null
  private markGroup = new THREE.Group()
  private strokeGroup = new THREE.Group()
  private flowMaterials: THREE.ShaderMaterial[] = []
  private raycaster = new THREE.Raycaster()
  private timer = new THREE.Timer()
  private raf = 0
  private camAnim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null
  private ro = new ResizeObserver(() => this.resize())
  private normalMap: THREE.Texture | null = null
  private regionFill = new Map<number, THREE.Color>()
  private selected = new Set<number>()
  private hover = -1
  private debug = false
  onFrame: (() => void) | null = null

  private container: HTMLElement | null = null

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50)
    this.camera.position.set(0, 1.0, 4.6)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 0.95, 0)
    this.controls.enableDamping = true
    this.controls.enablePan = true
    this.controls.minDistance = 0.6
    this.controls.maxDistance = 7
    this.controls.update()

    // 柔和的"瓷白"打光，参考 RehabMate 与常见医疗 3D 风格
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c2cf, 1.6))
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(2.5, 4, 4)
    const fill = new THREE.DirectionalLight(0xe8efff, 0.7)
    fill.position.set(-4, 2, 2)
    const rim = new THREE.DirectionalLight(0xdbe4f0, 0.8)
    rim.position.set(0, 3, -5)
    this.scene.add(key, fill, rim, this.markGroup, this.strokeGroup)

    this.ready = this.load('/models/body.glb')
  }

  /** 把画布挂到某个容器上并开始渲染；同一时间只挂在一处 */
  attach(container: HTMLElement) {
    if (this.container === container) return
    this.detach()
    this.container = container
    container.appendChild(this.renderer.domElement)
    this.ro.observe(container)
    this.resize()
    // 每个页面都从全身正面、无标注的干净状态开始
    this.onFrame = null
    this.debug = false
    this.hover = -1
    this.controls.enabled = true
    this.setRegionState(new Map(), new Set())
    this.setMarks([])
    this.setStrokes([])
    this.setLayer('skin')
    this.setBoundariesVisible(true)
    this.camAnim = null
    this.camera.position.set(0, 1.0, 4.6)
    this.controls.target.set(0, 0.95, 0)
    this.controls.update()
    this.timer.reset()
    cancelAnimationFrame(this.raf)
    this.loop()
  }

  /** 从容器上取下画布并停止渲染（不销毁 WebGL 上下文，留给下一个页面复用） */
  detach() {
    if (!this.container) return
    cancelAnimationFrame(this.raf)
    this.ro.unobserve(this.container)
    this.renderer.domElement.remove()
    this.container = null
    this.onFrame = null
  }

  private async load(url: string) {
    const gltf = await new GLTFLoader().loadAsync(url)
    const model = gltf.scene
    let main: THREE.Mesh | null = null
    let max = 0
    model.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.geometry.attributes.position.count > max) {
        max = m.geometry.attributes.position.count
        main = m
      }
    })
    if (!main) throw new Error('人体模型中没有找到网格')
    const body = main as THREE.Mesh
    model.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (m === body) {
        const old = m.material as THREE.MeshStandardMaterial
        this.normalMap = old.normalMap ?? null
        m.material = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.72, metalness: 0, normalMap: this.normalMap,
          normalScale: new THREE.Vector2(0.6, 0.6),
        })
      } else {
        m.material = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })
      }
    })
    // 归一化：身高 1.78、脚底在 y=0、居中
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    model.scale.setScalar(1.78 / size.y)
    const box2 = new THREE.Box3().setFromObject(model)
    const c = box2.getCenter(new THREE.Vector3())
    model.position.x -= c.x
    model.position.z -= c.z
    model.position.y -= box2.min.y
    this.scene.add(model)
    model.updateMatrixWorld(true)

    // 把几何体烘焙到世界坐标，后续拾取、分区、画线都在同一坐标系
    const geo = body.geometry.clone().applyMatrix4(body.matrixWorld)
    geo.computeVertexNormals()
    body.geometry = geo
    body.position.set(0, 0, 0)
    body.rotation.set(0, 0, 0)
    body.scale.set(1, 1, 1)
    body.removeFromParent()
    this.scene.add(body)
    body.updateMatrixWorld(true)
    this.body = body

    const pos = geo.attributes.position
    const n = pos.count
    this.vRegion = new Int16Array(n)
    for (let i = 0; i < n; i++) this.vRegion[i] = nearestRegion(pos.getX(i), pos.getY(i), pos.getZ(i))
    this.colors = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    geo.setAttribute('color', this.colors)
    this.buildBoundaries()
    this.repaint()
  }

  /** 分界线：沿三角形中跨分区的边中点连线（marching triangles），略微沿法线外推避免穿模 */
  private buildBoundaries() {
    const geo = this.body!.geometry
    const pos = geo.attributes.position
    const nrm = geo.attributes.normal
    const idx = geo.index!
    const pts: number[] = []
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
    const mid = (i: number, j: number) => {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).add(a.fromBufferAttribute(pos, j)).multiplyScalar(0.5)
      const nn = new THREE.Vector3().fromBufferAttribute(nrm, i).add(b.fromBufferAttribute(nrm, j)).normalize()
      return v.addScaledVector(nn, 0.0015)
    }
    for (let t = 0; t < idx.count; t += 3) {
      const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2)
      const r0 = this.vRegion[i0], r1 = this.vRegion[i1], r2 = this.vRegion[i2]
      if (r0 === r1 && r1 === r2) continue
      const edges: THREE.Vector3[] = []
      if (r0 !== r1) edges.push(mid(i0, i1))
      if (r1 !== r2) edges.push(mid(i1, i2))
      if (r2 !== r0) edges.push(mid(i2, i0))
      if (edges.length === 2) {
        pts.push(...edges[0].toArray(), ...edges[1].toArray())
      } else if (edges.length === 3) {
        c.set(0, 0, 0).add(edges[0]).add(edges[1]).add(edges[2]).multiplyScalar(1 / 3)
        for (const e of edges) pts.push(...e.toArray(), ...c.toArray())
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.boundaries = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x8a97a8, transparent: true, opacity: 0.55 }))
    this.scene.add(this.boundaries)
  }

  setBoundariesVisible(v: boolean) {
    if (this.boundaries) this.boundaries.visible = v
  }

  /** 皮肤（光滑）/ 肌肉（带肌理法线贴图） */
  setLayer(layer: 'skin' | 'muscle') {
    const m = this.body?.material as THREE.MeshStandardMaterial | undefined
    if (!m) return
    m.normalMap = layer === 'muscle' ? this.normalMap : null
    m.needsUpdate = true
  }

  setDebug(v: boolean) {
    this.debug = v
    this.repaint()
  }

  /** fill：分区序号 → 颜色（已标记的疼痛区域）；selected：当前选中的分区 */
  setRegionState(fill: Map<number, THREE.Color>, selected: Set<number>) {
    this.regionFill = fill
    this.selected = selected
    this.repaint()
  }

  setHover(i: number) {
    if (i === this.hover) return
    this.hover = i
    this.repaint()
  }

  private repaint() {
    if (!this.colors) return
    const arr = this.colors.array as Float32Array
    const tmp = new THREE.Color()
    for (let i = 0; i < this.vRegion.length; i++) {
      const r = this.vRegion[i]
      let col: THREE.Color = BASE
      if (this.debug) col = tmp.setHSL((r * 0.618) % 1, 0.55, 0.7)
      else if (this.selected.has(r)) col = SELECT
      else if (this.regionFill.has(r)) col = this.regionFill.get(r)!
      else if (r === this.hover) col = HOVER
      arr[i * 3] = col.r
      arr[i * 3 + 1] = col.g
      arr[i * 3 + 2] = col.b
    }
    this.colors.needsUpdate = true
  }

  pick(clientX: number, clientY: number): PickResult | null {
    if (!this.body) return null
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hit = this.raycaster.intersectObject(this.body, false)[0]
    if (!hit || !hit.face) return null
    // 取被点三角形中离命中点最近的顶点所属分区
    const tri = [hit.face.a, hit.face.b, hit.face.c]
    const pos = this.body.geometry.attributes.position
    let best = tri[0]
    let bd = Infinity
    for (const v of tri) {
      const d = new THREE.Vector3().fromBufferAttribute(pos, v).distanceToSquared(hit.point)
      if (d < bd) {
        bd = d
        best = v
      }
    }
    const n = hit.face.normal.clone().normalize()
    return { point: hit.point.toArray() as Vec3, normal: n.toArray() as Vec3, regionIndex: this.vRegion[best] }
  }

  /** 分区锚点：该分区内离分区中心最近的顶点（示例数据、列表选择时使用） */
  regionAnchor(regionId: string): { point: Vec3; normal: Vec3 } | null {
    const ri = REGION_INDEX.get(regionId)
    if (ri === undefined || !this.body) return null
    const pos = this.body.geometry.attributes.position
    const nrm = this.body.geometry.attributes.normal
    const c = new THREE.Vector3(...REGIONS[ri].c)
    let best = -1
    let bd = Infinity
    const v = new THREE.Vector3()
    for (let i = 0; i < this.vRegion.length; i++) {
      if (this.vRegion[i] !== ri) continue
      const dd = v.fromBufferAttribute(pos, i).distanceToSquared(c)
      if (dd < bd) {
        bd = dd
        best = i
      }
    }
    if (best < 0) return null
    return {
      point: [pos.getX(best), pos.getY(best), pos.getZ(best)],
      normal: new THREE.Vector3().fromBufferAttribute(nrm, best).normalize().toArray() as Vec3,
    }
  }

  regionIndex(regionId: string) {
    return REGION_INDEX.get(regionId) ?? -1
  }

  snapshot(): string {
    return this.renderer.domElement.toDataURL('image/png')
  }

  /** 两点之间贴着体表的路径：沿插值点从外向内投射到模型表面 */
  surfacePath(p0: Vec3, n0: Vec3, p1: Vec3, n1: Vec3, steps = 24): THREE.Vector3[] {
    const out: THREE.Vector3[] = []
    if (!this.body) return out
    const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1)
    const na = new THREE.Vector3(...n0), nb = new THREE.Vector3(...n1)
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const p = a.clone().lerp(b, t)
      const n = na.clone().lerp(nb, t).normalize()
      this.raycaster.set(p.clone().addScaledVector(n, 0.25), n.clone().negate())
      const hit = this.raycaster.intersectObject(this.body, false)[0]
      out.push((hit ? hit.point : p).addScaledVector(n, 0.006))
    }
    return out
  }

  setMarks(marks: SceneMark[]) {
    for (const child of [...this.markGroup.children]) {
      this.markGroup.remove(child)
      child.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        ;(m.material as THREE.Material | undefined)?.dispose?.()
      })
    }
    this.flowMaterials = []
    for (const mk of marks) {
      const color = new THREE.Color(mk.color)
      const n = new THREE.Vector3(...mk.normal)
      const p = new THREE.Vector3(...mk.point)
      if (mk.kind === '点状' || mk.kind === '线状' || mk.kind === '放射' || mk.active) {
        const pin = new THREE.Mesh(new THREE.SphereGeometry(mk.active ? 0.014 : 0.011, 16, 12), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }))
        pin.position.copy(p).addScaledVector(n, 0.008)
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.024, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
        ring.position.copy(p).addScaledVector(n, 0.004)
        ring.lookAt(p.clone().add(n))
        ring.userData.pulse = true
        this.markGroup.add(pin, ring)
      }
      if ((mk.kind === '线状' || mk.kind === '放射') && mk.end && mk.endNormal) {
        const path = this.surfacePath(mk.point, mk.normal, mk.end, mk.endNormal)
        if (path.length > 1) {
          const curve = new THREE.CatmullRomCurve3(path)
          const mat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: { uTime: { value: 0 }, uColor: { value: color }, uFlow: { value: mk.kind === '放射' ? 1 : 0 } },
            vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
            // 放射：光带沿起点→终点流动；线状：整条均匀闪动
            fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uFlow; varying vec2 vUv;
              void main(){
                float flow = fract(vUv.x * 4.0 - uTime * 1.2);
                float band = mix(0.55 + 0.25 * sin(uTime * 3.0), smoothstep(0.0, 0.5, flow) * (1.0 - smoothstep(0.5, 1.0, flow)) * 1.4 + 0.25, uFlow);
                gl_FragColor = vec4(uColor, clamp(band, 0.0, 1.0));
              }`,
          })
          this.flowMaterials.push(mat)
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.007, 8, false), mat)
          this.markGroup.add(tube)
          if (mk.kind === '放射') {
            const end = path[path.length - 1]
            const dir = end.clone().sub(path[path.length - 3] ?? path[0]).normalize()
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.04, 16), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 }))
            cone.position.copy(end)
            cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
            this.markGroup.add(cone)
          }
        }
      }
    }
  }

  /** 手绘线：每条线一组体表点（已沿法线略微外推） */
  setStrokes(strokes: { points: Vec3[]; color: string }[]) {
    for (const child of [...this.strokeGroup.children]) {
      this.strokeGroup.remove(child)
      const m = child as THREE.Mesh
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
    for (const st of strokes) {
      if (st.points.length < 2) continue
      const curve = new THREE.CatmullRomCurve3(st.points.map((p) => new THREE.Vector3(...p)))
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.min(200, st.points.length * 3), 0.0035, 6, false),
        new THREE.MeshBasicMaterial({ color: st.color }),
      )
      this.strokeGroup.add(tube)
    }
  }

  /** 标注时锁住旋转，单指用来画线 */
  setControlsEnabled(v: boolean) {
    this.controls.enabled = v
  }

  /** 3D 点 → 屏幕坐标，并判断是否被身体遮挡（用于 HTML 动画叠加层） */
  project(p: Vec3, n: Vec3): { x: number; y: number; visible: boolean } {
    const v = new THREE.Vector3(...p)
    const nn = new THREE.Vector3(...n)
    const toCam = this.camera.position.clone().sub(v).normalize()
    let visible = nn.dot(toCam) > 0.05
    if (visible && this.body) {
      this.raycaster.set(this.camera.position, v.clone().sub(this.camera.position).normalize())
      const hit = this.raycaster.intersectObject(this.body, false)[0]
      if (hit && hit.distance < this.camera.position.distanceTo(v) - 0.02) visible = false
    }
    const s = v.project(this.camera)
    const rect = this.renderer.domElement.getBoundingClientRect()
    return { x: ((s.x + 1) / 2) * rect.width, y: ((1 - s.y) / 2) * rect.height, visible }
  }

  setView(view: CameraView, focus?: Vec3) {
    const target = focus ? new THREE.Vector3(...focus) : new THREE.Vector3(0, 0.95, 0)
    const dist = focus ? 1.3 : 4.6
    const dir = { front: [0, 0.05, 1], back: [0, 0.05, -1], left: [1, 0.05, 0], right: [-1, 0.05, 0] }[view]
    const to = target.clone().add(new THREE.Vector3(...(dir as Vec3)).normalize().multiplyScalar(dist))
    this.camAnim = { from: this.camera.position.clone(), to, tFrom: this.controls.target.clone(), tTo: target, t: 0 }
  }

  /** 镜头拉近到某个点，方向保持在该点法线一侧 */
  focusOn(p: Vec3, n: Vec3, dist = 1.1) {
    const target = new THREE.Vector3(...p)
    const nn = new THREE.Vector3(...n)
    nn.y *= 0.3
    nn.normalize()
    const to = target.clone().addScaledVector(nn, dist).add(new THREE.Vector3(0, 0.05, 0))
    this.camAnim = { from: this.camera.position.clone(), to, tFrom: this.controls.target.clone(), tTo: target, t: 0 }
  }

  private resize() {
    if (!this.container) return
    const w = this.container.clientWidth || 1
    const h = this.container.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    this.timer.update()
    const dt = this.timer.getDelta()
    const time = this.timer.getElapsed()
    if (this.camAnim) {
      const a = this.camAnim
      a.t = Math.min(1, a.t + dt / 0.6)
      const e = 1 - Math.pow(1 - a.t, 3)
      this.camera.position.lerpVectors(a.from, a.to, e)
      this.controls.target.lerpVectors(a.tFrom, a.tTo, e)
      if (a.t >= 1) this.camAnim = null
    }
    for (const m of this.flowMaterials) m.uniforms.uTime.value = time
    this.markGroup.children.forEach((o) => {
      if (o.userData.pulse) o.scale.setScalar(1 + 0.35 * (0.5 + 0.5 * Math.sin(time * 4)))
    })
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.onFrame?.()
  }
}

/**
 * 全应用共用一个 WebGL 渲染器：浏览器对同时存在的 WebGL 上下文有上限（手机 Safari 更低），
 * 频繁创建/销毁还会被 Chrome 判定为"导致上下文丢失"而拦截。各页面通过 acquire/release 借用画布。
 */
let shared: BodyScene | null = null
export function acquireBodyScene(container: HTMLElement): BodyScene {
  shared ??= new BodyScene()
  shared.attach(container)
  return shared
}
export function releaseBodyScene(s: BodyScene, container: HTMLElement) {
  // 只有画布仍挂在自己容器上时才取下，避免新页面已接管后被旧页面卸载打断
  if (s.renderer.domElement.parentElement === container) s.detach()
}

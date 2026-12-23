import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Note, PainMark, QualityId, Stroke, Vec3 } from '../types'
import { acquireBodyScene, releaseBodyScene, type BodyScene, type CameraView, type SceneMark } from '../three/BodyScene'
import { REGIONS, regionLabel } from '../data/regions3d'
import { PainGlyph } from './PainGlyph'

export interface DisplayMark extends PainMark {
  quality?: QualityId
  intensity: number
  active?: boolean
}

export interface PickInfo {
  regionId: string
  point: Vec3
  normal: Vec3
}

interface Props {
  marks: DisplayMark[]
  strokes?: Stroke[]
  notes?: Note[]
  selectedRegions?: string[]
  /** 单击选点（标记模式） */
  onPick?: (p: PickInfo) => void
  /** 传入后可在放大后标注（画线 / 文字） */
  onStrokesChange?: (s: Stroke[]) => void
  onNotesChange?: (n: Note[]) => void
  height?: number | string
  still?: boolean
  focusRegion?: string
  controls?: boolean
  newId?: () => string
}

/** 疼痛强度 → 颜色（浅黄 → 红 → 深红），颜色只作辅助，强度数字始终另行显示 */
export function heatColor(intensity: number) {
  const t = Math.max(0, Math.min(1, intensity / 10))
  const a = new THREE.Color('#fcd34d')
  const b = new THREE.Color('#ef4444')
  const c = new THREE.Color('#9f1239')
  return t < 0.6 ? a.lerp(b, t / 0.6) : b.lerp(c, (t - 0.6) / 0.4)
}

const VIEWS: { id: CameraView; label: string }[] = [
  { id: 'front', label: '正面' },
  { id: 'back', label: '背面' },
  { id: 'right', label: '右侧' },
  { id: 'left', label: '左侧' },
]
const STROKE_COLOR = '#1d4ed8'

type Tool = 'pick' | 'draw' | 'text'

export function Body3D({
  marks, strokes = [], notes = [], selectedRegions = [], onPick, onStrokesChange, onNotesChange,
  height = 420, still, focusRegion, controls = true, newId = () => Math.random().toString(36).slice(2),
}: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<BodyScene | null>(null)
  const overlayRefs = useRef(new Map<string, HTMLDivElement>())
  const [scene, setScene] = useState<BodyScene | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<CameraView | null>(focusRegion ? null : 'front')
  const [layer, setLayer] = useState<'muscle' | 'skin'>('skin')
  const [lines, setLines] = useState(true)
  const [toast, setToast] = useState('')
  const [zoomed, setZoomed] = useState(false)
  const [tool, setTool] = useState<Tool>('pick')
  const [drawing, setDrawing] = useState<Vec3[] | null>(null)
  const [pendingNote, setPendingNote] = useState<PickInfo | null>(null)
  const [noteText, setNoteText] = useState('')
  const annotatable = !!(onStrokesChange || onNotesChange)

  // 事件处理器里需要最新的 props/state，用 ref 转交
  const live = useRef({ onPick, tool, strokes, onStrokesChange, annotatable })
  useEffect(() => {
    live.current = { onPick, tool, strokes, onStrokesChange, annotatable }
  })

  // 没有体表坐标的标记 / 标注，取分区锚点
  const resolved = useMemo(() => {
    if (!scene) return []
    return marks.flatMap((m) => {
      const a = m.point && m.normal ? { point: m.point, normal: m.normal } : scene.regionAnchor(m.regionId)
      if (!a) return []
      let end = m.end
      let endNormal = m.endNormal
      if ((!end || !endNormal) && m.endRegionId) {
        const b = scene.regionAnchor(m.endRegionId)
        end = b?.point
        endNormal = b?.normal
      }
      return [{ ...m, point: a.point, normal: a.normal, end, endNormal }]
    })
  }, [marks, scene])
  const resolvedNotes = useMemo(() => {
    if (!scene) return []
    return notes.flatMap((n) => {
      const a = n.point && n.normal ? { point: n.point, normal: n.normal } : scene.regionAnchor(n.regionId)
      return a ? [{ ...n, point: a.point, normal: a.normal }] : []
    })
  }, [notes, scene])

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const host = el.querySelector('.b3d-canvas') as HTMLElement
    let s: BodyScene
    try {
      s = acquireBodyScene(host)
    } catch (err) {
      console.error('3D 初始化失败', err)
      queueMicrotask(() => setError('这台设备无法显示 3D 人体，请用下方部位列表选择。'))
      return
    }
    sceneRef.current = s
    if (import.meta.env.DEV) {
      // 仅开发环境：供端到端测试按部位名点选
      ;(window as unknown as Record<string, unknown>).__pv = {
        scene: s,
        view: (v: CameraView) => s.setView(v),
        screenOf: (regionId: string) => {
          const a = s.regionAnchor(regionId)
          if (!a) return null
          const p = s.project(a.point, a.normal)
          const r = s.renderer.domElement.getBoundingClientRect()
          return { x: r.left + p.x, y: r.top + p.y, visible: p.visible }
        },
      }
    }
    s.ready
      .then(() => setScene(s))
      .catch((err) => {
        console.error('人体模型加载失败', err)
        setError('人体模型加载失败，请检查网络后重试，或用部位列表选择。')
      })

    const canvas = s.renderer.domElement
    let down: { x: number; y: number; t: number } | null = null
    let lastTap: { x: number; y: number; t: number } | null = null
    let stroke: Vec3[] | null = null
    let tapTimer: ReturnType<typeof setTimeout> | null = null

    const zoomAt = (x: number, y: number) => {
      const hit = s.pick(x, y)
      if (!hit) return
      s.focusOn(hit.point, hit.normal, 0.5)
      setZoomed(true)
      setView(null)
      setToast(`已放大：${REGIONS[hit.regionIndex].label}`)
      if (live.current.annotatable) {
        setTool('draw')
        s.setControlsEnabled(false)
      }
    }

    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() }
      if (live.current.tool === 'draw') {
        const hit = s.pick(e.clientX, e.clientY)
        if (hit) {
          canvas.setPointerCapture(e.pointerId)
          stroke = [offset(hit.point, hit.normal)]
          setDrawing(stroke)
        }
      }
    }
    const onMove = (e: PointerEvent) => {
      if (stroke) {
        const hit = s.pick(e.clientX, e.clientY)
        if (hit) {
          const p = offset(hit.point, hit.normal)
          const last = stroke[stroke.length - 1]
          if (Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > 0.004) {
            stroke = [...stroke, p]
            setDrawing(stroke)
          }
        }
        return
      }
      if (e.pointerType !== 'mouse' || e.buttons) return
      const hit = s.pick(e.clientX, e.clientY)
      s.setHover(hit ? hit.regionIndex : -1)
      canvas.title = hit ? REGIONS[hit.regionIndex].label : ''
    }
    const onUp = (e: PointerEvent) => {
      if (stroke) {
        const done = stroke
        stroke = null
        setDrawing(null)
        if (done.length > 1) {
          live.current.onStrokesChange?.([...live.current.strokes, { id: newId(), points: done }])
          return
        }
      }
      if (!down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      const quick = performance.now() - down.t < 500
      down = null
      if (moved > 8 || !quick) return
      // 快速点两下：放大该部位；单击延迟执行，避免双击时先多加一个标记
      const now = performance.now()
      const x = e.clientX
      const y = e.clientY
      if (lastTap && now - lastTap.t < 320 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
        lastTap = null
        if (tapTimer) clearTimeout(tapTimer)
        tapTimer = null
        zoomAt(x, y)
        return
      }
      lastTap = { x, y, t: now }
      if (live.current.tool === 'draw') return
      if (tapTimer) clearTimeout(tapTimer)
      tapTimer = setTimeout(() => {
        tapTimer = null
        const hit = s.pick(x, y)
        if (!hit) return
        const info = { regionId: REGIONS[hit.regionIndex].id, point: hit.point, normal: hit.normal }
        setToast(regionLabel(info.regionId))
        if (live.current.tool === 'text') setPendingNote(info)
        else live.current.onPick?.(info)
      }, 280)
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    const onLeave = () => s.setHover(-1)
    canvas.addEventListener('pointerleave', onLeave)
    return () => {
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      if (tapTimer) clearTimeout(tapTimer)
      releaseBodyScene(s, host)
      sceneRef.current = null
    }
    // 场景只创建一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 标记、填色、选中、手绘线（scene 只用来触发，实际操作 ref 上的 three.js 对象）
  useEffect(() => {
    const s = sceneRef.current
    if (!scene || !s) return
    const fill = new Map<number, THREE.Color>()
    for (const m of resolved) {
      if (m.form === '片状') {
        const i = s.regionIndex(m.regionId)
        const col = heatColor(m.intensity)
        const prev = fill.get(i)
        if (!prev || col.r + col.g < prev.r + prev.g) fill.set(i, col)
      }
    }
    s.setRegionState(fill, new Set(selectedRegions.map((r) => s.regionIndex(r))))
    const sceneMarks: SceneMark[] = resolved.map((m) => ({
      id: m.id, kind: m.form, point: m.point, normal: m.normal, end: m.end, endNormal: m.endNormal,
      color: '#' + heatColor(m.intensity).getHexString(), active: m.active,
    }))
    s.setMarks(sceneMarks)
    s.setStrokes([...strokes, ...(drawing ? [{ id: 'drawing', points: drawing }] : [])].map((st) => ({ points: st.points, color: STROKE_COLOR })))

    // HTML 叠加层（痛感动画、文字标注）跟随 3D 点移动，被身体挡住时隐藏
    const items = [
      ...resolved.filter((m) => m.quality).map((m) => ({ id: m.id, point: m.point, normal: m.normal, dx: 19, dy: 50 })),
      ...resolvedNotes.map((n) => ({ id: 'note-' + n.id, point: n.point, normal: n.normal, dx: 0, dy: 0 })),
    ]
    s.onFrame = () => {
      for (const it of items) {
        const el = overlayRefs.current.get(it.id)
        if (!el) continue
        const p = s.project(it.point, it.normal)
        el.style.transform = `translate(${p.x - it.dx}px, ${p.y - it.dy}px)`
        el.style.opacity = p.visible ? '1' : '0'
      }
    }
  }, [resolved, resolvedNotes, selectedRegions, strokes, drawing, scene])

  useEffect(() => {
    const s = sceneRef.current
    if (!scene || !s || !focusRegion) return
    const a = s.regionAnchor(focusRegion)
    if (a) s.focusOn(a.point, a.normal, 1.5)
  }, [scene, focusRegion])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 1600)
    return () => clearTimeout(t)
  }, [toast])

  const changeView = (v: CameraView) => {
    setView(v)
    setZoomed(false)
    setTool('pick')
    sceneRef.current?.setControlsEnabled(true)
    sceneRef.current?.setView(v)
  }
  const pickTool = (t: Tool) => {
    setTool(t)
    sceneRef.current?.setControlsEnabled(t !== 'draw')
  }
  const saveNote = () => {
    if (pendingNote && noteText.trim()) onNotesChange?.([...notes, { id: newId(), ...pendingNote, text: noteText.trim() }])
    setPendingNote(null)
    setNoteText('')
  }

  const ready = scene !== null
  return (
    <div className={`b3d${tool === 'draw' ? ' drawing' : ''}`} ref={wrap} style={{ height }}>
      <div className="b3d-canvas" />
      {!ready && !error && <div className="b3d-loading">正在加载 3D 人体…</div>}
      {error && <div className="b3d-error">{error}</div>}
      {toast && <div className="b3d-toast">{toast}</div>}
      <div className="b3d-overlays" aria-hidden>
        {resolved
          .filter((m) => m.quality)
          .map((m) => (
            <div key={m.id} className="b3d-glyph" ref={(el) => void (el ? overlayRefs.current.set(m.id, el) : overlayRefs.current.delete(m.id))}>
              <PainGlyph quality={m.quality!} size={38} still={still} />
            </div>
          ))}
        {resolvedNotes.map((n) => (
          <div key={n.id} className="b3d-note" ref={(el) => void (el ? overlayRefs.current.set('note-' + n.id, el) : overlayRefs.current.delete('note-' + n.id))}>
            <span>{n.text}</span>
          </div>
        ))}
      </div>

      {controls && ready && !zoomed && (
        <>
          <div className="b3d-views" role="tablist" aria-label="视角">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => changeView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
          <div className="b3d-tools">
            <button
              className={layer === 'muscle' ? 'on' : ''}
              aria-pressed={layer === 'muscle'}
              onClick={() => {
                const next = layer === 'muscle' ? 'skin' : 'muscle'
                setLayer(next)
                sceneRef.current?.setLayer(next)
              }}
            >
              肌理
            </button>
            <button className={lines ? 'on' : ''} aria-pressed={lines} onClick={() => (setLines(!lines), sceneRef.current?.setBoundariesVisible(!lines))}>
              分区线
            </button>
          </div>
          <p className="b3d-hint">{annotatable ? '双击放大并标注' : '双击放大'}</p>
        </>
      )}

      {controls && ready && zoomed && (
        <div className="b3d-annot" role="toolbar" aria-label="标注工具">
          {annotatable && (
            <>
              <button className={tool === 'draw' ? 'on' : ''} aria-pressed={tool === 'draw'} onClick={() => pickTool('draw')}>✏️ 画线</button>
              <button className={tool === 'text' ? 'on' : ''} aria-pressed={tool === 'text'} onClick={() => pickTool('text')}>🏷 文字</button>
              <button className={tool === 'pick' ? 'on' : ''} aria-pressed={tool === 'pick'} onClick={() => pickTool('pick')}>✋ 转动</button>
              <button onClick={() => (strokes.length ? onStrokesChange?.(strokes.slice(0, -1)) : onNotesChange?.(notes.slice(0, -1)))} disabled={!strokes.length && !notes.length}>
                ↶ 撤销
              </button>
            </>
          )}
          <button className="exit" onClick={() => changeView('front')}>回到全身</button>
        </div>
      )}
      {zoomed && tool !== 'pick' && !pendingNote && (
        <p className="b3d-annot-hint">{tool === 'draw' ? '用手指在身体上画出疼的范围或走向' : '点一下要标注的位置，再输入文字'}</p>
      )}

      {pendingNote && (
        <div className="b3d-note-input">
          <b>{regionLabel(pendingNote.regionId)}</b>
          <input autoFocus value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="如：一按这里就疼" onKeyDown={(e) => e.key === 'Enter' && saveNote()} />
          <div className="row">
            <button className="btn small primary" onClick={saveNote} disabled={!noteText.trim()}>添加</button>
            <button className="btn small" onClick={() => setPendingNote(null)}>取消</button>
          </div>
        </div>
      )}
    </div>
  )
}

function offset(p: Vec3, n: Vec3): Vec3 {
  return [p[0] + n[0] * 0.004, p[1] + n[1] * 0.004, p[2] + n[2] * 0.004]
}

/** 部位文字列表：无 3D 时的兜底，也方便读屏用户 */
export function RegionList({ onPick, selected = [] }: { onPick: (id: string) => void; selected?: string[] }) {
  const groups = [...new Set(REGIONS.map((r) => r.group))]
  return (
    <div className="region-list">
      {groups.map((g) => (
        <details key={g}>
          <summary>{g}</summary>
          <div className="chips">
            {REGIONS.filter((r) => r.group === g).map((r) => (
              <button key={r.id} className={`chip small${selected.includes(r.id) ? ' on' : ''}`} onClick={() => onPick(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
        </details>
      ))}
    </div>
  )
}

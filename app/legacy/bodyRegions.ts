import type { Side, View } from '../types'

export type Shape =
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; r: number }

export interface BodyRegion {
  id: string
  view: View
  side: Side
  /** 不含左右的部位名，如"膝" */
  part: string
  label: string
  shape: Shape
  /** 首版重点部位的细分 */
  subRegions?: string[]
}

const W = 240 // viewBox 宽度，人体中线 x=120

interface PartDef {
  key: string
  part: string
  /** 按"患者右侧在前视图左边"给出的坐标 */
  shape: Shape
  subRegions?: string[]
}

const mirror = (s: Shape): Shape =>
  s.kind === 'ellipse' ? { ...s, cx: W - s.cx } : { ...s, x: W - s.x - s.w }

const center = (s: Shape) =>
  s.kind === 'ellipse' ? { x: s.cx, y: s.cy } : { x: s.x + s.w / 2, y: s.y + s.h / 2 }

export const shapeCenter = center

// ---------- 正面 ----------
const FRONT_CENTER: PartDef[] = [
  { key: 'head', part: '头面部', shape: { kind: 'ellipse', cx: 120, cy: 40, rx: 25, ry: 31 } },
  { key: 'neck', part: '颈前', shape: { kind: 'rect', x: 108, y: 69, w: 24, h: 20, r: 6 } },
  { key: 'chest', part: '胸部', shape: { kind: 'rect', x: 90, y: 90, w: 60, h: 56, r: 14 } },
  { key: 'abdomen_upper', part: '上腹部', shape: { kind: 'rect', x: 92, y: 147, w: 56, h: 34, r: 8 } },
  { key: 'abdomen_lower', part: '下腹部', shape: { kind: 'rect', x: 92, y: 182, w: 56, h: 34, r: 10 } },
]
const FRONT_SIDE: PartDef[] = [
  { key: 'shoulder', part: '肩', shape: { kind: 'ellipse', cx: 79, cy: 100, rx: 19, ry: 14 }, subRegions: ['肩前', '肩外侧', '肩顶'] },
  { key: 'upperarm', part: '上臂', shape: { kind: 'rect', x: 57, y: 112, w: 22, h: 62, r: 10 } },
  { key: 'elbow', part: '肘', shape: { kind: 'ellipse', cx: 67, cy: 183, rx: 11, ry: 10 } },
  { key: 'forearm', part: '前臂', shape: { kind: 'rect', x: 51, y: 193, w: 20, h: 58, r: 9 } },
  { key: 'hand', part: '手腕/手', shape: { kind: 'ellipse', cx: 59, cy: 267, rx: 12, ry: 16 } },
  { key: 'groin', part: '髋/腹股沟', shape: { kind: 'rect', x: 92, y: 217, w: 27, h: 29, r: 8 } },
  { key: 'thigh', part: '大腿前', shape: { kind: 'rect', x: 93, y: 247, w: 25, h: 78, r: 12 } },
  { key: 'knee', part: '膝', shape: { kind: 'ellipse', cx: 105, cy: 341, rx: 15, ry: 16 }, subRegions: ['髌骨周围（膝盖正前）', '膝内侧', '膝外侧', '髌骨下方'] },
  { key: 'shin', part: '小腿前', shape: { kind: 'rect', x: 95, y: 358, w: 21, h: 74, r: 10 } },
  { key: 'foot', part: '踝/足', shape: { kind: 'ellipse', cx: 104, cy: 447, rx: 14, ry: 11 } },
]

// ---------- 背面（患者右侧在视图右边） ----------
const BACK_CENTER: PartDef[] = [
  { key: 'head_back', part: '后脑', shape: { kind: 'ellipse', cx: 120, cy: 40, rx: 25, ry: 31 } },
  { key: 'neck_back', part: '后颈', shape: { kind: 'rect', x: 108, y: 69, w: 24, h: 20, r: 6 } },
  { key: 'upperback', part: '上背', shape: { kind: 'rect', x: 90, y: 90, w: 60, h: 52, r: 14 } },
  { key: 'lowback', part: '腰部', shape: { kind: 'rect', x: 92, y: 143, w: 56, h: 44, r: 8 }, subRegions: ['腰正中', '腰左侧', '腰右侧'] },
  { key: 'sacrum', part: '骶尾部', shape: { kind: 'rect', x: 102, y: 188, w: 36, h: 22, r: 8 } },
]
const BACK_SIDE: PartDef[] = [
  { key: 'shoulder_back', part: '肩后', shape: { kind: 'ellipse', cx: 79, cy: 100, rx: 19, ry: 14 } },
  { key: 'upperarm_back', part: '上臂后', shape: { kind: 'rect', x: 57, y: 112, w: 22, h: 62, r: 10 } },
  { key: 'elbow_back', part: '肘后', shape: { kind: 'ellipse', cx: 67, cy: 183, rx: 11, ry: 10 } },
  { key: 'forearm_back', part: '前臂后', shape: { kind: 'rect', x: 51, y: 193, w: 20, h: 58, r: 9 } },
  { key: 'hand_back', part: '手背', shape: { kind: 'ellipse', cx: 59, cy: 267, rx: 12, ry: 16 } },
  { key: 'buttock', part: '臀部', shape: { kind: 'ellipse', cx: 105, cy: 228, rx: 16, ry: 18 } },
  { key: 'thigh_back', part: '大腿后', shape: { kind: 'rect', x: 93, y: 247, w: 25, h: 78, r: 12 } },
  { key: 'popliteal', part: '膝后窝', shape: { kind: 'ellipse', cx: 105, cy: 341, rx: 15, ry: 16 } },
  { key: 'calf', part: '小腿后', shape: { kind: 'rect', x: 95, y: 358, w: 21, h: 74, r: 10 } },
  { key: 'heel', part: '足跟', shape: { kind: 'ellipse', cx: 104, cy: 447, rx: 14, ry: 11 } },
]

const SIDE_NAME = { r: '右', l: '左', c: '' } as const

function build(view: View, centerDefs: PartDef[], sideDefs: PartDef[]): BodyRegion[] {
  const out: BodyRegion[] = centerDefs.map((d) => ({
    id: d.key, view, side: 'c', part: d.part, label: d.part, shape: d.shape, subRegions: d.subRegions,
  }))
  for (const d of sideDefs) {
    // 正面：患者右侧在视图左边（原坐标）；背面：患者右侧在视图右边（镜像）
    const rightShape = view === 'front' ? d.shape : mirror(d.shape)
    const leftShape = mirror(rightShape)
    for (const [side, shape] of [['r', rightShape], ['l', leftShape]] as const) {
      out.push({ id: `${d.key}_${side}`, view, side, part: d.part, label: SIDE_NAME[side] + d.part, shape, subRegions: d.subRegions })
    }
  }
  return out
}

export const BODY_REGIONS: BodyRegion[] = [
  ...build('front', FRONT_CENTER, FRONT_SIDE),
  ...build('back', BACK_CENTER, BACK_SIDE),
]

export const REGION_BY_ID: Record<string, BodyRegion> = Object.fromEntries(BODY_REGIONS.map((r) => [r.id, r]))

export function regionLabel(id: string, sub?: string) {
  const r = REGION_BY_ID[id]
  if (!r) return id
  return sub ? `${r.label}·${sub}` : r.label
}

/** 从文字中识别部位，例如"右膝"、"左边肩膀"、"腰" */
export function detectRegions(text: string): { region: BodyRegion; sideFromText: Side | null }[] {
  const aliases: Record<string, string> = {
    膝: 'knee', 膝盖: 'knee', 腿弯: 'popliteal', 肩: 'shoulder', 肩膀: 'shoulder', 腰: 'lowback', 后背: 'upperback',
    脖子: 'neck_back', 头: 'head', 胸: 'chest', 肚子: 'abdomen_upper', 屁股: 'buttock', 大腿: 'thigh', 小腿: 'calf',
    脚跟: 'heel', 脚后跟: 'heel', 脚踝: 'foot', 手腕: 'hand', 胳膊肘: 'elbow', 肘: 'elbow',
  }
  const found: { region: BodyRegion; sideFromText: Side | null }[] = []
  const seen = new Set<string>()
  // 优先匹配长词，避免"膝盖"被拆成"膝"
  const words = Object.keys(aliases).sort((a, b) => b.length - a.length)
  let rest = text
  for (const w of words) {
    let idx = rest.indexOf(w)
    while (idx >= 0) {
      const before = rest.slice(Math.max(0, idx - 3), idx)
      const side: Side | null = /右/.test(before) ? 'r' : /左/.test(before) ? 'l' : null
      const key = aliases[w]
      const id = REGION_BY_ID[key] ? key : `${key}_${side ?? 'r'}`
      if (REGION_BY_ID[id] && !seen.has(id)) {
        seen.add(id)
        found.push({ region: REGION_BY_ID[id], sideFromText: REGION_BY_ID[key] ? null : side })
      }
      rest = rest.slice(0, idx) + '　'.repeat(w.length) + rest.slice(idx + w.length)
      idx = rest.indexOf(w)
    }
  }
  return found
}

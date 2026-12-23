/**
 * 3D 人体的临床分区。
 * 坐标系与 RehabMate 一致：模型归一化为身高 1.78、脚底 y=0、面朝 +z；
 * 模型为 T 字姿势，**患者左侧在 +x**。
 * 每个顶点归到"按半径归一化后距离最近"的分区中心（做法参考 RehabMate muscles.js，MIT）。
 */
export type Side = 'l' | 'r' | 'c'
export type RegionGroup = '头颈' | '胸腹' | '腰背' | '上肢' | '下肢'

export interface Region3D {
  id: string
  /** 不含左右的部位名 */
  part: string
  side: Side
  label: string
  group: RegionGroup
  c: [number, number, number]
  r: [number, number, number]
}

type Def = [key: string, part: string, group: RegionGroup, x: number, y: number, z: number, rx: number, ry: number, rz: number]

// 坐标按模型几何切片实测：躯干前表面 z≈+0.08、后表面 z≈-0.19；头面前 z≈+0.09、后脑 z≈-0.15；
// 膝中心约 (±0.19, 0.40, -0.04)；手臂中心 y≈1.37、z≈-0.05（T 字姿势）。
// 中线部位
const CENTER: Def[] = [
  ['forehead', '前额', '头颈', 0, 1.705, 0.065, 0.06, 0.035, 0.04],
  ['vertex', '头顶', '头颈', 0, 1.77, -0.04, 0.08, 0.035, 0.11],
  ['occiput', '后脑（枕部）', '头颈', 0, 1.64, -0.15, 0.075, 0.08, 0.045],
  ['jaw', '下颌', '头颈', 0, 1.55, 0.06, 0.045, 0.025, 0.045],
  ['neck_front', '颈前', '头颈', 0, 1.5, -0.01, 0.045, 0.035, 0.04],
  ['neck_back', '后颈（颈椎）', '头颈', 0, 1.51, -0.135, 0.04, 0.045, 0.04],
  ['sternum', '胸骨区', '胸腹', 0, 1.31, 0.08, 0.022, 0.08, 0.04],
  ['epigastric', '上腹（心窝）', '胸腹', 0, 1.19, 0.085, 0.045, 0.04, 0.04],
  ['umbilical', '脐周', '胸腹', 0, 1.085, 0.085, 0.045, 0.045, 0.04],
  ['suprapubic', '下腹正中', '胸腹', 0, 0.965, 0.065, 0.032, 0.04, 0.05],
  ['thoracic_spine', '胸背正中', '腰背', 0, 1.3, -0.2, 0.025, 0.12, 0.05],
  ['lumbar_spine', '腰椎正中', '腰背', 0, 1.09, -0.15, 0.025, 0.06, 0.05],
  ['sacrum', '骶尾部', '腰背', 0, 0.975, -0.175, 0.03, 0.04, 0.05],
]

// 左侧坐标（右侧镜像生成）
const SIDED: Def[] = [
  ['temple', '颞部（太阳穴）', '头颈', 0.088, 1.665, 0.01, 0.02, 0.04, 0.045],
  ['face', '面颊', '头颈', 0.05, 1.6, 0.07, 0.035, 0.04, 0.04],
  ['ear', '耳周', '头颈', 0.09, 1.625, -0.05, 0.02, 0.035, 0.035],
  ['neck_side', '颈侧', '头颈', 0.065, 1.51, -0.07, 0.02, 0.04, 0.04],
  ['shoulder_top', '肩颈部（斜方肌上部）', '腰背', 0.13, 1.465, -0.1, 0.07, 0.03, 0.06],
  ['shoulder_front', '肩前', '上肢', 0.23, 1.39, -0.01, 0.055, 0.06, 0.045],
  ['shoulder_back', '肩后', '上肢', 0.23, 1.39, -0.13, 0.055, 0.06, 0.045],
  ['scapula', '肩胛区', '腰背', 0.11, 1.33, -0.2, 0.065, 0.075, 0.05],
  ['chest', '胸部', '胸腹', 0.09, 1.31, 0.085, 0.07, 0.065, 0.05],
  ['hypochondrium', '季肋部（上腹外侧）', '胸腹', 0.11, 1.185, 0.06, 0.05, 0.045, 0.05],
  ['flank', '侧腹', '胸腹', 0.155, 1.08, -0.03, 0.03, 0.07, 0.07],
  ['lower_abdomen', '下腹', '胸腹', 0.075, 0.985, 0.06, 0.045, 0.05, 0.05],
  ['back_side', '背部外侧', '腰背', 0.135, 1.22, -0.17, 0.055, 0.075, 0.05],
  ['lumbar', '腰部', '腰背', 0.07, 1.09, -0.14, 0.04, 0.06, 0.05],
  ['buttock', '臀部', '腰背', 0.1, 0.895, -0.18, 0.075, 0.075, 0.06],
  ['groin', '腹股沟', '下肢', 0.08, 0.875, 0.045, 0.05, 0.045, 0.05],
  ['hip_lateral', '髋外侧', '下肢', 0.19, 0.89, -0.06, 0.03, 0.07, 0.08],
  ['upperarm_front', '上臂前侧', '上肢', 0.4, 1.38, -0.005, 0.09, 0.06, 0.04],
  ['upperarm_back', '上臂后侧', '上肢', 0.4, 1.36, -0.11, 0.09, 0.06, 0.04],
  ['elbow', '肘部', '上肢', 0.54, 1.37, -0.05, 0.04, 0.05, 0.05],
  ['forearm', '前臂', '上肢', 0.645, 1.38, -0.04, 0.065, 0.05, 0.05],
  ['wrist', '手腕', '上肢', 0.745, 1.385, -0.025, 0.03, 0.04, 0.045],
  ['hand', '手', '上肢', 0.86, 1.38, 0.0, 0.08, 0.05, 0.06],
  ['thigh_front', '大腿前侧', '下肢', 0.14, 0.67, 0.04, 0.075, 0.15, 0.05],
  ['thigh_back', '大腿后侧', '下肢', 0.14, 0.67, -0.12, 0.075, 0.15, 0.05],
  ['knee_front', '膝前（髌骨）', '下肢', 0.19, 0.4, 0.02, 0.04, 0.045, 0.03],
  ['knee_medial', '膝内侧', '下肢', 0.13, 0.395, -0.04, 0.025, 0.05, 0.05],
  ['knee_lateral', '膝外侧', '下肢', 0.25, 0.395, -0.04, 0.025, 0.05, 0.05],
  ['popliteal', '膝后（腘窝）', '下肢', 0.19, 0.395, -0.1, 0.04, 0.045, 0.03],
  ['shin', '小腿前侧', '下肢', 0.21, 0.22, 0.0, 0.05, 0.11, 0.035],
  ['calf', '小腿后侧（腿肚）', '下肢', 0.21, 0.23, -0.085, 0.055, 0.11, 0.035],
  ['ankle', '踝部', '下肢', 0.225, 0.095, -0.03, 0.05, 0.03, 0.06],
  ['foot', '足背', '下肢', 0.235, 0.035, 0.1, 0.06, 0.035, 0.1],
  ['heel', '足跟', '下肢', 0.23, 0.035, -0.08, 0.045, 0.04, 0.035],
]

const SIDE_NAME = { l: '左', r: '右', c: '' } as const

function build(): Region3D[] {
  const out: Region3D[] = CENTER.map(([key, part, group, x, y, z, rx, ry, rz]) => ({
    id: key, part, side: 'c', label: part, group, c: [x, y, z], r: [rx, ry, rz],
  }))
  for (const [key, part, group, x, y, z, rx, ry, rz] of SIDED) {
    for (const side of ['r', 'l'] as const) {
      out.push({
        id: `${key}_${side}`, part, side, label: SIDE_NAME[side] + part, group,
        c: [side === 'l' ? x : -x, y, z], r: [rx, ry, rz],
      })
    }
  }
  return out
}

export const REGIONS: Region3D[] = build()
export const REGION_BY_ID: Record<string, Region3D> = Object.fromEntries(REGIONS.map((r) => [r.id, r]))
export const regionLabel = (id: string) => REGION_BY_ID[id]?.label ?? id

/** 按归一化椭球距离找最近分区 */
export function nearestRegion(x: number, y: number, z: number): number {
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < REGIONS.length; i++) {
    const { c, r } = REGIONS[i]
    const dx = (x - c[0]) / r[0]
    const dy = (y - c[1]) / r[1]
    const dz = (z - c[2]) / r[2]
    const d = dx * dx + dy * dy + dz * dz
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

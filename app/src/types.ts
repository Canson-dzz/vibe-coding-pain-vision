export type QualityId =
  | 'stabbing'
  | 'cutting'
  | 'burning'
  | 'throbbing'
  | 'dull'
  | 'sore'
  | 'distending'
  | 'cramping'
  | 'electric'
  | 'radiating'
  | 'tingling'
  | 'stiff'

export type Vec3 = [number, number, number]

/** 疼痛的分布形态（参考常见疼痛记录小程序：点状 / 片状 / 线状 / 放射） */
export type PainForm = '点状' | '片状' | '线状' | '放射'

export interface Patient {
  id: string
  name: string
  age: number
  sex: '男' | '女'
}

export type EpisodeStatus = '进行中' | '好转中' | '已痊愈' | '已结束'

/** 记录方式：疼痛为主；伤口/疤痕以宽不宽、有没有拉扯感为主，疼痛可选 */
export type EpisodeKind = '疼痛' | '伤口'

/** 病程里的一个阶段（如 术前 / 术后 / 拆线后护理 / 减张防疤），到下一个阶段开始为止 */
export interface Phase {
  id: string
  name: string
  start: string // YYYY-MM-DD
  note?: string
}

export type WoundWidth = '没变宽' | '有点变宽' | '明显变宽'
export type Tension = '没有' | '有一点' | '明显'

/** 一次"发病事件"：从感觉不舒服到好了（也可以是长期的慢性问题） */
export interface Episode {
  id: string
  patientId: string
  title: string
  startDate: string // YYYY-MM-DD
  status: EpisodeStatus
  endDate?: string
  story: string // 首次讲述原话
  history: string[]
  uncertain: string[]
  createdBy: string
  createdAt: string
  /** 省略时按疼痛记录 */
  kind?: EpisodeKind
  phases?: Phase[]
  /** 这次病程常用的自定义标签，记一条时可直接点选 */
  customTags?: string[]
}

export interface PainMark {
  id: string
  regionId: string
  form: PainForm
  /** 体表点；示例数据或从列表选择时可省略，渲染时取该分区的锚点 */
  point?: Vec3
  normal?: Vec3
  end?: Vec3
  endNormal?: Vec3
  endRegionId?: string
}

/** 放大后在体表手绘的线 */
export interface Stroke {
  id: string
  points: Vec3[]
}

/** 放大后在体表某点加的文字标注 */
export interface Note {
  id: string
  regionId: string
  /** 省略时取该分区锚点 */
  point?: Vec3
  normal?: Vec3
  text: string
}

/** 身体图：位置、形态、标注，以及痛的性质 */
export interface BodyState {
  marks: PainMark[]
  strokes: Stroke[]
  notes: Note[]
  qualities: QualityId[]
  noneMatch: boolean
  ownWords: string
  frequency: string
  durationEach: string
  timeOfDay: string[]
  triggers: string[]
  relief: string[]
  accompany: string[]
}

/** 图片本体存在 IndexedDB（photoStore.ts），这里只存 id */
export interface Photo {
  id: string
  caption: string
  /** 旧版直接存在状态里的图片，加载时迁移到照片库后删除 */
  dataUrl?: string
}

export type Change = '好些' | '差不多' | '更疼'
export type ActivityLevel = '轻松' | '有点疼' | '很疼' | '做不了'

/**
 * 日记条目：病程里任意一天的一条记录（可以补记以前的日子）。
 * 留言、照片、强度都可选；body 不为空表示"这天的位置/性质有变化"。
 */
export interface Entry {
  id: string
  episodeId: string
  date: string // YYYY-MM-DD，可以是过去任意一天
  time?: string // HH:MM
  recordedBy: string
  createdAt: string
  text: string
  photos: Photo[]
  noPain: boolean
  intensity: number | null
  change: Change | null
  activity: string
  activityLevel: ActivityLevel | null
  attacks: number | null // 发作型疼痛：这天发作几次
  body: BodyState | null
  /** 伤口/疤痕：宽不宽、拉扯感 */
  width?: WoundWidth | null
  tension?: Tension | null
  /** 自定义标签，如"戴了减张器""有点痒" */
  tags?: string[]
}

export type DocType = '门诊病历' | '诊断书' | '检查报告' | '处方' | '药袋/药盒' | '其他'

export interface VisitDoc {
  id: string
  type: DocType
  photoId?: string
  /** 旧版 dataURL，加载时迁移 */
  image?: string
  status: '待核对' | '已核对'
}

export interface Visit {
  id: string
  episodeId: string
  recordedBy: string
  date: string
  hospital: string
  department: string
  doctor: string
  diagnosisText: string
  advice: string
  nextVisitDate?: string
  docs: VisitDoc[]
}

export interface MedPlan {
  id: string
  episodeId: string
  visitId?: string
  recordedBy: string
  name: string
  strength: string
  dose: string
  doseUnit: string
  route: string
  frequency: string
  timing: string
  courseDays: number // 0 表示未注明 / 长期
  prn: boolean
  times: string[]
  startDate: string
  confirmed: boolean
  version: number
  replacedBy?: string
  stoppedOn?: string
  active: boolean
}

export type TakeStatus = '已服' | '未服' | '记不清'

export interface MedLog {
  id: string
  episodeId: string
  recordedBy: string
  planId: string
  date: string
  slot: string // 计划时刻；按需为 'prn'
  status: TakeStatus
  actualTime?: string
}

/** 大模型生成的医生摘要（保存下来，便于复诊时直接出示，并标注生成时间） */
export interface AiSummary {
  generatedAt: string
  source: 'ai' | 'local'
  chiefComplaint: string
  course: { date: string; text: string }[]
  currentStatus: string
  medication: string
  gaps: string[]
  redFlags: string[]
}

export interface AppState {
  version: 3
  /** 示例数据的版本；低于当前版本时自动换成新版示例 */
  demoVersion?: number
  /** 用户清空过记录：之后不再自动补回示例 */
  demoCleared?: boolean
  patients: Patient[]
  currentPatientId: string
  recorder: string
  staticMode: boolean
  episodes: Episode[]
  entries: Entry[]
  visits: Visit[]
  meds: MedPlan[]
  medLogs: MedLog[]
  questions: Record<string, string> // episodeId → 想问医生的问题
  summaries: Record<string, AiSummary> // episodeId → 最近一次摘要
}

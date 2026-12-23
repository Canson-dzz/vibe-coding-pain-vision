import type { AiSummary, Entry, Episode, MedLog, MedPlan, QualityId, Visit } from './types'
import { REGION_BY_ID } from './data/regions3d'
import { parseNarrative } from './data/narrative'
import { adherence, describeBody, painSeries, periodSummary, phaseRanges } from './data/journey'
import { addDays, fmtDate, nowLocal, today } from './date'
import { blobToBase64 } from './photoStore'

/** 与 server/ai.ts 中 IntakeSchema 对应 */
export interface Intake {
  title: string
  startDate: string | null
  startDateEvidence: string | null
  regions: { id: string; evidence: string }[]
  sideUnclear: string[]
  qualities: { id: QualityId; evidence: string }[]
  triggers: string[]
  relief: string[]
  accompany: string[]
  history: string[]
  uncertain: string[]
  redFlags: string[]
  question: { text: string; options: string[] } | null
}

export interface AiResult<T> {
  data: T
  source: 'ai' | 'local'
  /** 退回本地规则的原因，界面上如实告知 */
  note?: string
}

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
    const json = (await res.json().catch(() => ({}))) as { result?: T; error?: string }
    if (!res.ok || !json.result) throw new Error(json.error ?? `HTTP ${res.status}`)
    return json.result
  } finally {
    clearTimeout(timer)
  }
}

// ---------- 讲述追问 ----------

const LOCAL_OPTIONS: [RegExp, string[]][] = [
  [/左边还是右边/, ['左边', '右边', '两边都有', '正中间', '记不清']],
  [/哪个地方/, ['头', '脖子', '肩膀', '腰背', '膝盖', '其他地方']],
  [/哪天开始/, ['今天', '昨天', '这周', '上个月', '记不清']],
  [/怎么个疼法/, ['像针扎', '发酸', '发胀', '一跳一跳的', '火辣辣的', '说不上来']],
  [/什么的时候更疼/, ['上下楼', '起身', '久坐', '熬夜', '没什么规律']],
]

function localIntake(text: string, skipped: string[]): Intake {
  const p = parseNarrative(text)
  const q = p.questions.find((x) => !skipped.includes(x))
  return {
    title: p.title,
    startDate: p.startDate,
    startDateEvidence: null,
    regions: p.regions.filter((r) => r.side !== null || r.region.side === 'c').map((r) => ({ id: r.region.id, evidence: r.word })),
    sideUnclear: p.regions.filter((r) => r.side === null && r.region.side !== 'c').map((r) => r.word),
    qualities: p.qualitySuggestions.map((s) => ({ id: s.quality.id, evidence: s.matched })),
    triggers: p.triggers,
    relief: [],
    accompany: p.accompany,
    history: p.history,
    uncertain: p.uncertain,
    redFlags: [],
    question: q ? { text: q, options: LOCAL_OPTIONS.find(([re]) => re.test(q))?.[1] ?? ['记不清'] } : null,
  }
}

export async function intake(text: string, asked: { q: string; a: string }[]): Promise<AiResult<Intake>> {
  try {
    const data = await post<Intake>('/api/ai/intake', { text, today: today(), asked }, 60_000)
    // 只保留合法的分区 id，防止模型输出越界
    data.regions = data.regions.filter((r) => REGION_BY_ID[r.id])
    return { data, source: 'ai' }
  } catch (err) {
    console.warn('大模型追问不可用，改用本地规则', err)
    return { data: localIntake(text, asked.map((x) => x.q)), source: 'local', note: err instanceof Error ? err.message : '大模型不可用' }
  }
}

// ---------- 医生摘要 ----------

interface EpisodeBundle {
  episode: Episode
  entries: Entry[]
  visits: Visit[]
  meds: MedPlan[]
  medLogs: MedLog[]
  patient: { age: number; sex: string }
}

/** 发给模型的精简病程（不含照片、姓名） */
function compact(b: EpisodeBundle) {
  const t = b.episode.endDate ?? today()
  return {
    patient: { age: b.patient.age, sex: b.patient.sex },
    title: b.episode.title,
    startDate: b.episode.startDate,
    status: b.episode.status,
    endDate: b.episode.endDate ?? null,
    story: b.episode.story,
    history: b.episode.history,
    uncertain: b.episode.uncertain,
    kind: b.episode.kind ?? '疼痛',
    phases: phaseRanges(b.episode).map((r) => ({ name: r.phase.name, from: r.from, to: r.to, note: r.phase.note })),
    entries: b.entries.map((e) => ({
      date: e.date, by: e.recordedBy, noPain: e.noPain, intensity: e.intensity, change: e.change, attacks: e.attacks,
      woundWidth: e.width ?? undefined, tension: e.tension ?? undefined, tags: e.tags?.length ? e.tags : undefined,
      activity: e.activityLevel ? `${e.activity}:${e.activityLevel}` : undefined, text: e.text || undefined, photos: e.photos.length || undefined,
      body: e.body ? { ...describeBody(e.body), form: [...new Set(e.body.marks.map((m) => m.form))], frequency: e.body.frequency, durationEach: e.body.durationEach,
        triggers: e.body.triggers, relief: e.body.relief, accompany: e.body.accompany, notes: e.body.notes.map((n) => n.text) } : undefined,
    })),
    visits: b.visits.map((v) => ({ date: v.date, hospital: v.hospital, department: v.department, diagnosisText: v.diagnosisText, advice: v.advice, nextVisitDate: v.nextVisitDate })),
    meds: b.meds.map((m) => {
      const a = adherence(m, b.medLogs, b.episode.startDate, t)
      return { name: m.name, strength: m.strength, dose: `${m.dose}${m.doseUnit}`, route: m.route, frequency: m.frequency, timing: m.timing, start: m.startDate,
        courseDays: m.courseDays || undefined, active: m.active, stoppedOn: m.stoppedOn, selfReport: a.prn ? `按需使用 ${a.used} 次` : `计划${a.planned}次 已服${a.taken} 未服${a.missed} 记不清${a.unsure} 无记录${a.none}` }
    }),
  }
}

function localSummary(b: EpisodeBundle): AiSummary {
  const t = b.episode.endDate ?? today()
  const first = b.entries.find((e) => e.body)
  const recent = b.entries.filter((e) => e.date >= addDays(t, -6))
  const course = [
    { date: b.episode.startDate, text: `开始：${b.episode.story.slice(0, 40)}${b.episode.story.length > 40 ? '…' : ''}` },
    ...phaseRanges(b.episode).map((r) => ({ date: r.from, text: `进入「${r.phase.name}」阶段${r.phase.note ? `：${r.phase.note}` : ''}` })),
    ...b.visits.map((v) => ({ date: v.date, text: `${v.department}就诊，诊断原文"${v.diagnosisText || '未填'}"` })),
    ...b.entries.filter((e) => e.body && e !== first).map((e) => ({ date: e.date, text: `再次记录：${describeBody(e.body!).where} ${describeBody(e.body!).how} ${e.intensity ?? '?'}/10` })),
  ].sort((a, c) => a.date.localeCompare(c.date))
  const series = painSeries(b.entries, b.episode.startDate, t).points
  const missing = series.filter((p) => p.value === null).length
  return {
    generatedAt: nowLocal(),
    source: 'local',
    chiefComplaint: first?.body ? `${describeBody(first.body).where}${describeBody(first.body).how}，${fmtDate(b.episode.startDate)}起` : b.episode.title,
    course,
    currentStatus: recent.length ? `近 7 天：${periodSummary(recent)}` : '近 7 天无记录',
    medication: b.meds.map((m) => `${m.name} ${m.dose}${m.doseUnit} ${m.frequency}`).join('；') || '无用药记录',
    gaps: missing ? [`病程中有 ${missing} 个${series.length > 120 ? '周' : '天'}没有疼痛记录`] : [],
    redFlags: [],
  }
}

export async function summarize(b: EpisodeBundle): Promise<AiResult<AiSummary>> {
  try {
    const r = await post<Omit<AiSummary, 'generatedAt' | 'source'>>('/api/ai/summary', { today: today(), episode: compact(b) }, 120_000)
    return { data: { ...r, generatedAt: nowLocal(), source: 'ai' }, source: 'ai' }
  } catch (err) {
    console.warn('大模型摘要不可用，改用本地规则', err)
    return { data: localSummary(b), source: 'local', note: err instanceof Error ? err.message : '大模型不可用' }
  }
}

// ---------- 单据照片识别 ----------

/** 与 server/ai.ts 中 ScanSchema 对应 */
export interface ScannedMed {
  name: string
  strength: string | null
  dose: string | null
  doseUnit: string | null
  route: string | null
  frequency: string | null
  timing: string | null
  courseDays: number | null
  prn: boolean
  source: '个人医嘱' | '说明书通用用法' | '看不清'
  evidence: string
}
export interface Scan {
  docType: '门诊病历' | '诊断书' | '检查报告' | '处方' | '药袋/药盒' | '其他'
  patientName: string | null
  date: string | null
  hospital: string | null
  department: string | null
  doctor: string | null
  diagnosisText: string | null
  advice: string | null
  nextVisitDate: string | null
  meds: ScannedMed[]
  unreadable: string[]
}

/** 识别没有本地兜底：失败时如实告知，让用户手动填写 */
export async function scanDocs(blobs: Blob[]): Promise<{ data: Scan } | { error: string }> {
  try {
    const images = await Promise.all(blobs.slice(0, 4).map((b) => blobToBase64(b)))
    return { data: await post<Scan>('/api/ai/scan', { today: today(), images }, 150_000) }
  } catch (err) {
    console.warn('单据识别失败', err)
    return { error: err instanceof Error ? err.message : '识别失败' }
  }
}

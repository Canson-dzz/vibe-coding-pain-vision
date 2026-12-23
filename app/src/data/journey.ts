import type { BodyState, Entry, Episode, MedLog, MedPlan, Phase, Visit } from '../types'
import { addDays, diffDays, fmtDate, today } from '../date'
import { regionLabel } from './regions3d'
import { QUALITY_BY_ID } from './painQualities'

export const courseEnd = (m: MedPlan) => (m.courseDays > 0 ? addDays(m.startDate, m.courseDays - 1) : null)

export function describeBody(b: BodyState) {
  const where = [...new Set(b.marks.map((m) => (m.endRegionId ? `${regionLabel(m.regionId)}→${regionLabel(m.endRegionId)}` : regionLabel(m.regionId))))].join('、')
  const how = b.noneMatch ? '都不像' : b.qualities.map((q) => QUALITY_BY_ID[q].name).join('、')
  return { where, how }
}

/** 截至某天（含）最近一次的身体图 */
export function bodyAsOf(entries: Entry[], date = '9999-12-31') {
  for (let i = entries.length - 1; i >= 0; i--) if (entries[i].body && entries[i].date <= date) return { body: entries[i].body!, entry: entries[i] }
  return null
}

// ---------- 按天分组的时间线 ----------

export type DayItem =
  | { kind: 'entry'; entry: Entry; first: boolean }
  | { kind: 'visit'; visit: Visit }
  | { kind: 'next_visit'; visit: Visit }
  | { kind: 'med_start'; med: MedPlan }
  | { kind: 'med_stop'; med: MedPlan }
  | { kind: 'med_end'; med: MedPlan }
  | { kind: 'end'; episode: Episode }

export interface DayGroup {
  date: string
  future: boolean
  items: DayItem[]
}

const ITEM_ORDER: Record<DayItem['kind'], number> = { visit: 0, med_start: 1, entry: 2, med_stop: 3, med_end: 4, next_visit: 5, end: 6 }

export function buildDays(e: Episode, entries: Entry[], visits: Visit[], meds: MedPlan[]): DayGroup[] {
  const t = today()
  const map = new Map<string, DayItem[]>()
  const add = (date: string, item: DayItem) => map.set(date, [...(map.get(date) ?? []), item])

  // "第一次标记位置"指第一条带身体图的记录，而不是第一条记录
  const firstBody = entries.find((en) => en.body)
  entries.forEach((en) => add(en.date, { kind: 'entry', entry: en, first: en === firstBody }))
  for (const v of visits) {
    add(v.date, { kind: 'visit', visit: v })
    // 计划复诊：之后没有新的就诊记录时，作为"接下来"
    if (v.nextVisitDate && !visits.some((x) => x.date >= v.nextVisitDate! && x.id !== v.id)) add(v.nextVisitDate, { kind: 'next_visit', visit: v })
  }
  for (const m of meds) {
    if (!meds.some((x) => x.replacedBy === m.id) || m.version === 1) add(m.startDate, { kind: 'med_start', med: m })
    const end = courseEnd(m)
    if (m.stoppedOn) add(m.stoppedOn, { kind: 'med_stop', med: m })
    else if (end && m.active) add(end, { kind: 'med_end', med: m })
  }
  if (e.endDate) add(e.endDate, { kind: 'end', episode: e })
  if (!map.has(e.startDate)) map.set(e.startDate, [])

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, items]) => ({ date, future: date > t, items: items.sort((a, b) => ITEM_ORDER[a.kind] - ITEM_ORDER[b.kind]) }))
}

/** 两个有记录的日子之间的空档（≥2 天），用于"补记" */
export function gapBetween(prev: string, next: string) {
  const n = diffDays(prev, next) - 1
  return n >= 2 ? { from: addDays(prev, 1), to: addDays(next, -1), days: n } : null
}

// ---------- 趋势 ----------

export interface SeriesPoint {
  date: string
  value: number | null // null = 无记录；0 = 记录了没疼
}

/** 每日最高强度；超过 120 天自动按周汇总（周均值），避免长期病程挤成一团 */
export function painSeries(entries: Entry[], from: string, to: string): { points: SeriesPoint[]; unit: '天' | '周' } {
  const byDay = new Map<string, number>()
  for (const en of entries) {
    if (en.date < from || en.date > to) continue
    const v = en.noPain ? 0 : en.intensity
    if (v === null) continue
    byDay.set(en.date, Math.max(byDay.get(en.date) ?? 0, v))
  }
  const days = diffDays(from, to) + 1
  if (days <= 120) {
    const points: SeriesPoint[] = []
    for (let d = from; d <= to; d = addDays(d, 1)) points.push({ date: d, value: byDay.has(d) ? byDay.get(d)! : null })
    return { points, unit: '天' }
  }
  const points: SeriesPoint[] = []
  for (let d = from; d <= to; d = addDays(d, 7)) {
    const vals: number[] = []
    for (let k = 0; k < 7; k++) {
      const v = byDay.get(addDays(d, k))
      if (v !== undefined) vals.push(v)
    }
    points.push({ date: d, value: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null })
  }
  return { points, unit: '周' }
}

// ---------- 伤口 / 阶段 ----------

export const isWound = (e: Episode) => e.kind === '伤口'

/** 伤口一天的状况，用于时间线、日历的标签；没记就返回 null */
export function woundWords(e: Entry) {
  const out: { text: string; tone: 'ok' | 'warn' | 'bad' }[] = []
  if (e.width) out.push({ text: e.width === '没变宽' ? '没变宽' : e.width, tone: e.width === '没变宽' ? 'ok' : e.width === '有点变宽' ? 'warn' : 'bad' })
  if (e.tension) out.push({ text: e.tension === '没有' ? '没拉扯' : `拉扯${e.tension}`, tone: e.tension === '没有' ? 'ok' : e.tension === '有一点' ? 'warn' : 'bad' })
  return out
}

/** 截至某天最近一次伤口记录 */
export function woundAsOf(entries: Entry[], date = '9999-12-31') {
  for (let i = entries.length - 1; i >= 0; i--) if ((entries[i].width || entries[i].tension) && entries[i].date <= date) return entries[i]
  return null
}

/** 各阶段的起止日期（到下一阶段前一天，最后一个到病程结束或今天） */
export function phaseRanges(e: Episode): { phase: Phase; from: string; to: string; current: boolean }[] {
  const ps = [...(e.phases ?? [])].sort((a, b) => a.start.localeCompare(b.start))
  const end = e.endDate ?? today()
  return ps.map((phase, i) => {
    const to = i < ps.length - 1 ? addDays(ps[i + 1].start, -1) : end
    return { phase, from: phase.start, to, current: i === ps.length - 1 && !e.endDate }
  })
}

export function phaseOf(e: Episode, date: string) {
  return phaseRanges(e).find((r) => date >= r.from && date <= r.to) ?? null
}

export function periodSummary(list: Entry[]) {
  const days = [...new Set(list.map((e) => e.date))]
  const wound = list.filter((e) => e.width || e.tension)
  const widen = wound.filter((e) => e.width && e.width !== '没变宽').length
  const pull = wound.filter((e) => e.tension && e.tension !== '没有').length
  const painDays = new Set(list.filter((e) => !e.noPain && (e.intensity ?? 0) > 0).map((e) => e.date))
  const noPainDays = new Set(list.filter((e) => (e.noPain || e.intensity === 0) && !painDays.has(e.date)).map((e) => e.date)).size
  const vals = list.filter((e) => !e.noPain && e.intensity !== null).map((e) => e.intensity!)
  const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null
  const attacks = list.reduce((a, e) => a + (e.attacks ?? 0), 0)
  const episodic = list.some((e) => e.attacks !== null)
  const painRecorded = list.some((e) => e.noPain || e.intensity !== null)
  return [
    `记录 ${days.length} 天`,
    painRecorded ? (episodic ? `发作 ${attacks} 次` : `疼 ${painDays.size} 天`) : '',
    painRecorded && noPainDays ? `${noPainDays} 天没疼` : '',
    avg !== null ? `平均 ${avg}/10` : '',
    // 只总结记过的项：没记过拉扯感就不说"没拉扯"
    wound.some((e) => e.width) ? (widen ? `变宽 ${widen} 天` : '没变宽') : '',
    wound.some((e) => e.tension) ? (pull ? `有拉扯 ${pull} 天` : '没拉扯') : '',
  ].filter(Boolean).join(' · ')
}

/** "依据可读"的状态句：说清楚记录了几天、比较的是什么 */
export function statusSentence(entries: Entry[], days: number, end = today()) {
  const from = addDays(end, -(days - 1))
  const inRange = entries.filter((e) => e.date >= from && e.date <= end && (e.noPain || e.intensity !== null))
  const recorded = new Set(inRange.map((e) => e.date)).size
  if (recorded < 2) return { text: `近${days}天有疼痛强度的记录 ${recorded} 天，数据不足，尚无法比较。`, enough: false }
  const half = Math.floor(inRange.length / 2)
  const avg = (l: Entry[]) => l.reduce((a, e) => a + (e.noPain ? 0 : e.intensity ?? 0), 0) / Math.max(1, l.length)
  const a = avg(inRange.slice(0, half))
  const b = avg(inRange.slice(half))
  const trend = b < a - 0.8 ? '后半段比前半段轻' : b > a + 0.8 ? '后半段比前半段重' : '前后变化不大'
  const latest = inRange[inRange.length - 1]
  const latestText = latest.noPain ? '没疼' : `${latest.intensity}/10${latest.activityLevel ? `，${latest.activity}${latest.activityLevel}` : ''}`
  return { text: `近${days}天记录 ${recorded} 天（${days - recorded} 天没记）。${trend}；最近一次（${fmtDate(latest.date)}）${latestText}。`, enough: true }
}

/** 病程阶段，像行程的进度条 */
export const STAGES = ['不舒服', '就诊', '治疗', '复诊', '好转', '痊愈'] as const
export function stageIndex(e: Episode, visits: Visit[], meds: MedPlan[]) {
  const t = today()
  if (e.status === '已痊愈') return 5
  if (e.status === '好转中') return 4
  const past = visits.filter((v) => v.date <= t)
  if (past.length >= 2) return 3
  if (meds.length) return 2
  if (past.length) return 1
  return 0
}

/** 用药依从：计划剂次 vs 自报；今天只统计已打卡的时刻 */
export function adherence(m: MedPlan, logs: MedLog[], from: string, to: string) {
  const end = courseEnd(m) ?? m.stoppedOn ?? to
  const start = m.startDate > from ? m.startDate : from
  const last = [end, m.stoppedOn ?? to, to].sort()[0]
  const mine = logs.filter((l) => l.planId === m.id && l.date >= start && l.date <= last)
  if (m.prn) return { prn: true as const, used: mine.length, start, last }
  let planned = 0
  const t = today()
  for (let d = start; d <= last; d = addDays(d, 1)) {
    planned += d === t ? m.times.filter((s) => mine.some((l) => l.date === d && l.slot === s)).length : m.times.length
  }
  const c = (s: string) => mine.filter((l) => l.status === s).length
  return { prn: false as const, planned, taken: c('已服'), missed: c('未服'), unsure: c('记不清'), none: Math.max(0, planned - mine.length), start, last }
}

/** 下一件计划中的事：复诊优先，其次疗程结束 */
export function nextPlanned(days: DayGroup[]) {
  const future = days.filter((d) => d.date >= today())
  for (const kind of ['next_visit', 'med_end'] as const) {
    for (const d of future) {
      const it = d.items.find((i) => i.kind === kind)
      if (it) return { date: d.date, item: it }
    }
  }
  return null
}

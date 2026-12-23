import type { MedPlan } from '../types'
import type { ScannedMed } from '../ai'
import { today } from '../date'
import { Chips, Field } from './ui'

/** 一种药的可编辑草稿（识别结果、手动添加、医嘱变更共用） */
export type MedDraft = Omit<MedPlan, 'id' | 'episodeId' | 'recordedBy' | 'version' | 'active' | 'replacedBy' | 'stoppedOn' | 'confirmed'> & {
  /** 识别来源，用于提示核对 */
  source?: ScannedMed['source']
  evidence?: string
}

/** 同名药（忽略空格和全半角括号）；用于加入前提醒重复 */
export function findDuplicate(name: string, meds: MedPlan[]) {
  const key = (s: string) => s.replace(/\s|（|）|\(|\)/g, '').trim()
  return meds.find((m) => m.active && key(m.name) === key(name))
}

const UNITS = ['粒', '片', '袋', 'mL', '滴', '适量'] as const
const FREQS = ['每日1次', '每日2次', '每日3次', '每晚1次', '疼痛时'] as const
const TIMINGS = ['饭前', '饭后', '睡前', '空腹', '不限'] as const
const COURSES: [string, number][] = [['3天', 3], ['7天', 7], ['14天', 14], ['28天', 28], ['长期/没说', 0]]

/** 按频次给出默认提醒时刻，可再改 */
export function defaultTimes(freq: string, timing: string): string[] {
  if (/疼|痛|必要|需要|按需/.test(freq)) return []
  if (/每晚|睡前/.test(freq) || timing === '睡前') return ['21:00']
  if (/3次|三次/.test(freq)) return ['08:00', '12:30', '18:30']
  if (/2次|两次|二次/.test(freq)) return ['08:00', '20:00']
  if (/1次|一次/.test(freq)) return ['08:00']
  return []
}

export const isPrn = (freq: string) => /疼|痛时|必要|需要时|按需/.test(freq)

export const blankMed = (visitId?: string): MedDraft => ({
  visitId, name: '', strength: '', dose: '', doseUnit: '粒', route: '口服', frequency: '', timing: '', courseDays: 0,
  prn: false, times: [], startDate: today(),
})

export function fromScan(m: ScannedMed, visitId?: string, startDate = today()): MedDraft {
  // 说明书上的通用用法不是个人医嘱：用量、频次留空待填
  const personal = m.source === '个人医嘱'
  const frequency = personal ? m.frequency ?? '' : ''
  const timing = personal ? m.timing ?? '' : ''
  return {
    visitId, name: m.name, strength: m.strength ?? '', dose: personal ? m.dose ?? '' : '', doseUnit: personal ? m.doseUnit ?? '' : '',
    route: m.route ?? '口服', frequency, timing, courseDays: m.courseDays ?? 0, prn: personal ? m.prn : false,
    times: personal ? defaultTimes(frequency, timing) : [], startDate, source: m.source, evidence: m.evidence,
  }
}

/** 还缺哪些个人用法；缺了就只保存、不提醒 */
export function missingFields(d: MedDraft): string[] {
  const m: string[] = []
  if (!d.name.trim()) m.push('药名')
  if (!d.dose.trim()) m.push('每次用量')
  if (!d.frequency.trim()) m.push('怎么吃')
  return m
}

/** 精简版用药表单：药名 + 每次用量 + 怎么吃 是核心，其余点选或收在"更多"里 */
export function MedForm({ value: d, onChange }: { value: MedDraft; onChange: (d: MedDraft) => void }) {
  const set = <K extends keyof MedDraft>(k: K, v: MedDraft[K]) => onChange({ ...d, [k]: v })
  const setFreq = (f: string) => onChange({ ...d, frequency: f, prn: isPrn(f), times: defaultTimes(f, d.timing) })
  const setTiming = (t: string) => {
    const timing = t === '不限' ? '' : t
    onChange({ ...d, timing, times: d.prn ? [] : defaultTimes(d.frequency, timing).length ? defaultTimes(d.frequency, timing) : d.times })
  }

  return (
    <div className="med-form">
      {d.source === '说明书通用用法' && (
        <p className="note warn">照片上是药盒/说明书的通用用法，不一定是医生给您的用量。请对照处方或药袋，填写每次用量和怎么吃。</p>
      )}
      {d.source === '看不清' && <p className="note warn">照片上用法看不清，请对照原件填写。</p>}
      <Field label="药名">
        <input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="如：布洛芬缓释胶囊" />
      </Field>
      <Field group label="每次用多少">
        <div className="row">
          <input value={d.dose} inputMode="decimal" onChange={(e) => set('dose', e.target.value)} placeholder="1" style={{ width: 80 }} aria-label="每次用量" />
          <Chips options={UNITS} value={(d.doseUnit as (typeof UNITS)[number]) || null} onChange={(v) => set('doseUnit', v as string)} />
        </div>
      </Field>
      <Field group label="怎么吃">
        <Chips options={FREQS} value={(FREQS as readonly string[]).includes(d.frequency) ? (d.frequency as (typeof FREQS)[number]) : null} onChange={(v) => setFreq(v as string)} />
        {!(FREQS as readonly string[]).includes(d.frequency) && d.frequency && <small className="field-hint">处方上写的是：{d.frequency}</small>}
      </Field>
      <Field group label="什么时候吃">
        <Chips options={TIMINGS} value={(TIMINGS as readonly string[]).includes(d.timing) ? (d.timing as (typeof TIMINGS)[number]) : d.timing ? null : '不限'} onChange={(v) => setTiming(v as string)} />
        {!(TIMINGS as readonly string[]).includes(d.timing) && d.timing && <small className="field-hint">处方上写的是：{d.timing}</small>}
      </Field>
      {!d.prn && d.times.length > 0 && (
        <Field group label="提醒时间（可改）">
          <div className="chips">
            {d.times.map((t, i) => (
              <input key={i} type="time" value={t} onChange={(e) => set('times', d.times.map((x, j) => (j === i ? e.target.value : x)).sort())} aria-label={`第${i + 1}次提醒`} style={{ width: 'auto' }} />
            ))}
          </div>
        </Field>
      )}
      <Field group label="吃多久">
        <Chips options={COURSES.map((c) => c[0])} value={COURSES.find((c) => c[1] === d.courseDays)?.[0] ?? null} onChange={(v) => set('courseDays', COURSES.find((c) => c[0] === v)![1])} />
        {d.courseDays > 0 && !COURSES.some((c) => c[1] === d.courseDays) && <small className="field-hint">处方上写的是：{d.courseDays} 天</small>}
      </Field>
      <details className="more">
        <summary>更多（可不填）：规格 {d.strength || '—'} · {d.route || '口服'} · {d.startDate === today() ? '今天' : d.startDate}开始</summary>
        <Field label="规格（每粒/每片含量，不是每次吃几粒）">
          <input value={d.strength} onChange={(e) => set('strength', e.target.value)} placeholder="如 0.3g/粒" />
        </Field>
        <div className="row">
          <Field label="途径">
            <select value={d.route} onChange={(e) => set('route', e.target.value)}>
              {['口服', '外用', '贴敷', '注射', '其他'].map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="开始日期">
            <input type="date" value={d.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </Field>
        </div>
      </details>
      {d.evidence && <p className="muted small">照片原文："{d.evidence.replace(/\n/g, ' ')}"</p>}
    </div>
  )
}

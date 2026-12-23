import { useState } from 'react'
import type { Nav } from '../App'
import type { MedLog, MedPlan, TakeStatus } from '../types'
import { uid, useCurrentPatient, useStore } from '../store'
import { fmtDate, nowLocal, nowTime, today, weekday } from '../date'
import { courseEnd } from '../data/journey'
import { todayTasks } from '../data/tasks'
import { Card, Tag } from '../components/ui'

/** 今日：按时间分顿的服药打卡（一键"都吃了"）；每个进行中的病程一张卡——一键"没疼"、或去记一条 */
export function Today({ nav }: { nav: Nav }) {
  const { state, update } = useStore()
  const patient = useCurrentPatient()
  const t = today()
  const tasks = todayTasks(state)
  const visitsSoon = tasks.filter((x) => x.kind === 'visit')
  const active = state.episodes.filter((e) => e.patientId === patient.id && (e.status === '进行中' || e.status === '好转中'))

  const quickNoPain = (episodeId: string) => {
    const prev = state.entries.filter((x) => x.episodeId === episodeId && x.activity).at(-1)
    const episodic = state.entries.some((x) => x.episodeId === episodeId && x.attacks !== null)
    update((s) => ({
      ...s,
      entries: [...s.entries, {
        id: uid(), episodeId, date: t, time: nowTime(), recordedBy: s.recorder, createdAt: nowLocal(), text: '', photos: [], noPain: true, intensity: 0,
        change: null, activity: prev?.activity ?? '', activityLevel: prev?.activity ? '轻松' : null, attacks: episodic ? 0 : null, body: null,
      }],
    }))
  }
  /** 伤口：一键"今天挺好"＝没变宽、没拉扯（不记疼痛） */
  const quickWoundOk = (episodeId: string) =>
    update((s) => ({
      ...s,
      entries: [...s.entries, {
        id: uid(), episodeId, date: t, time: nowTime(), recordedBy: s.recorder, createdAt: nowLocal(), text: '', photos: [], noPain: false, intensity: null,
        change: null, activity: '', activityLevel: null, attacks: null, body: null, width: '没变宽', tension: '没有', tags: [],
      }],
    }))

  const logMed = (episodeId: string, planId: string, slot: string, status: TakeStatus, actualTime?: string) => {
    const log: MedLog = { id: uid(), episodeId, recordedBy: state.recorder, planId, date: t, slot, status, actualTime }
    // 同一时刻只保留最后一次打卡，防止重复剂次
    update((s) => ({ ...s, medLogs: [...s.medLogs.filter((l) => !(slot !== 'prn' && l.planId === planId && l.date === t && l.slot === slot)), log] }))
  }
  /** 点错了可以撤销：删掉这些打卡 */
  const undoLog = (...ids: string[]) => update((s) => ({ ...s, medLogs: s.medLogs.filter((l) => !ids.includes(l.id)) }))
  /** 一顿里还没打卡的药一起记成已服 */
  const logAll = (doses: Dose[], actualTime: string) =>
    update((s) => ({
      ...s,
      medLogs: [...s.medLogs, ...doses.filter((d) => !d.log).map((d) => ({ id: uid(), episodeId: d.m.episodeId, recordedBy: s.recorder, planId: d.m.id, date: t, slot: d.slot, status: '已服' as const, actualTime }))],
    }))

  const inUse = (episodeId: string) =>
    state.meds.filter((m) => {
      const end = courseEnd(m)
      return m.episodeId === episodeId && m.active && m.confirmed && m.startDate <= t && (!end || end >= t)
    })
  // 不同病程的药，同一时刻一起吃：按时刻分顿
  const meals = new Map<string, Dose[]>()
  for (const e of active) {
    for (const m of inUse(e.id).filter((x) => !x.prn)) {
      for (const slot of m.times) {
        meals.set(slot, [...(meals.get(slot) ?? []), { m, slot, episodeTitle: e.title, log: state.medLogs.find((l) => l.planId === m.id && l.date === t && l.slot === slot) }])
      }
    }
  }
  const slots = [...meals.keys()].sort()

  return (
    <div className="screen">
      <h1>{fmtDate(t)} {weekday(t)}</h1>
      {tasks.length > 0 && <p className="muted">今天 {tasks.length} 件事，完成 {tasks.filter((x) => x.done).length} 件</p>}
      {visitsSoon.map((v) => (
        <button key={v.key} className="todo-item" onClick={() => nav.go({ name: 'episode', id: v.episodeId })}>
          <Tag tone="warn">{v.time}</Tag> {v.label}
          <small className="muted">{v.episodeTitle}</small>
          <span className="go">›</span>
        </button>
      ))}
      {active.length === 0 && <p className="muted">没有进行中的病程，今天不用记录。</p>}

      {slots.length > 0 && (
        <Card title="今天吃药 / 用药" extra={<small className="muted">{slots.filter((sl) => meals.get(sl)!.every((d) => d.log)).length}/{slots.length} 顿记完</small>}>
          {slots.map((sl) => (
            <DoseGroup key={sl} slot={sl} doses={meals.get(sl)!} multiEpisode={active.length > 1}
              onAll={(at) => logAll(meals.get(sl)!, at)} onLog={(d, st, at) => logMed(d.m.episodeId, d.m.id, d.slot, st, at)} onUndo={undoLog} />
          ))}
        </Card>
      )}

      {active.map((e) => {
        const todays = state.entries.filter((x) => x.episodeId === e.id && x.date === t)
        const prn = inUse(e.id).filter((m) => m.prn)
        return (
          <Card
            key={e.id}
            title={<button className="link plain" onClick={() => nav.go({ name: 'episode', id: e.id })}>{e.title} ›</button>}
            extra={todays.length ? <Tag tone="ok">今天已记 {todays.length} 条</Tag> : undefined}
          >
            {todays.map((x) => (
              <p key={x.id} className="today-entry">
                {[x.noPain ? '☀ 没疼' : x.intensity !== null ? `${x.intensity}/10` : '', x.width, x.tension && `拉扯感${x.tension}`].filter(Boolean).join(' · ') || '留言'}
                {x.text && ` · ${x.text}`}
                {x.photos.length > 0 && ` · 照片 ${x.photos.length} 张`}
              </p>
            ))}
            <div className="quick-row">
              {todays.length === 0 && (e.kind === '伤口'
                ? <button className="btn nopain" onClick={() => quickWoundOk(e.id)} aria-label="今天伤口挺好：没变宽、没拉扯">☀ 伤口挺好</button>
                : <button className="btn nopain" onClick={() => quickNoPain(e.id)}>☀ 今天没疼</button>)}
              <button className="btn" onClick={() => nav.go({ name: 'entry', episodeId: e.id, date: t })}>✎ 记一条</button>
            </div>

            {prn.length > 0 && (
              <div className="doses">
                {prn.map((m) => {
                  const used = state.medLogs.filter((l) => l.planId === m.id && l.date === t)
                  return (
                    <div key={m.id} className="dose">
                      <div>
                        <b>{m.name}</b> <Tag tone="muted">按需</Tag>
                        <small className="muted">今天用了 {used.length} 次{used.length ? `（${used.map((u) => u.actualTime).join('、')}）` : ''}</small>
                      </div>
                      <div className="row">
                        {used.length > 0 && (
                          <button className="btn small ghost" onClick={() => undoLog(used.at(-1)!.id)} aria-label={`撤销${m.name}最近一次（${used.at(-1)!.actualTime}）`}>减一次</button>
                        )}
                        <button className="btn small" onClick={() => logMed(e.id, m.id, 'prn', '已服', nowTime())}>刚用了</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )
      })}
      {active.some((e) => state.meds.some((m) => m.episodeId === e.id && m.active)) && (
        <p className="muted small">漏服了就如实记录；要不要补服请问医生或药师。</p>
      )}

      {active.length > 0 && <button className="link center-block" onClick={() => nav.go({ name: 'calendar' })}>看日历：每天吃药、症状、复诊 ›</button>}
    </div>
  )
}

interface Dose {
  m: MedPlan
  slot: string
  episodeTitle: string
  log?: MedLog
}

const TONE = { 已服: 'ok', 未服: 'bad', 记不清: 'warn' } as const

/** 一顿药：默认一键"都吃了"（时间默认计划时刻，晚了可改）；有没吃的再展开逐个记 */
function DoseGroup({ slot, doses, multiEpisode, onAll, onLog, onUndo }: {
  slot: string
  doses: Dose[]
  multiEpisode: boolean
  onAll: (actualTime: string) => void
  onLog: (d: Dose, s: TakeStatus, at?: string) => void
  onUndo: (...logIds: string[]) => void
}) {
  const [time, setTime] = useState(slot)
  const [open, setOpen] = useState(false)
  const logged = doses.filter((d) => d.log)
  const allDone = logged.length === doses.length
  const allTaken = allDone && doses.every((d) => d.log!.status === '已服')
  // 全是外用 / 贴敷（凝胶、减张器）时说"用了"
  const verb = doses.every((d) => d.m.route !== '口服') ? '用' : '吃'
  const times = [...new Set(logged.map((d) => d.log!.actualTime).filter(Boolean))]

  return (
    <div className={`meal${allTaken ? ' done' : ''}`}>
      <div className="meal-head">
        <b className="meal-time">{slot}</b>
        <span className="meal-sum">
          {allTaken ? <Tag tone="ok">✓ 都{verb}了{times.length ? ` ${times.join('、')}` : ''}</Tag> : logged.length ? `${doses.length} 样，已记 ${logged.length} 样` : `${doses.length} 样`}
        </span>
        {logged.length > 0 && <button className="link small" onClick={() => onUndo(...logged.map((d) => d.log!.id))}>撤销这顿</button>}
      </div>
      <ul className="meal-list">
        {doses.map((d) => (
          <li key={d.m.id}>
            <span>
              {d.m.name} <small className="muted inline">{d.m.dose}{d.m.doseUnit}{d.m.timing && ` · ${d.m.timing}`}{multiEpisode && ` · ${d.episodeTitle}`}</small>
            </span>
            {d.log && !allTaken && (
              <span>
                <Tag tone={TONE[d.log.status]}>{d.log.status}</Tag>{' '}
                <button className="link small inline" onClick={() => onUndo(d.log!.id)}>撤销</button>
              </span>
            )}
            {open && !d.log && (
              <span className="row meal-one">
                <button className="btn small primary" onClick={() => onLog(d, '已服', time)}>{verb === '用' ? '用了' : '已服'}</button>
                <button className="btn small" onClick={() => onLog(d, '未服')}>没{verb}</button>
                <button className="btn small" onClick={() => onLog(d, '记不清')}>记不清</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {!allDone && (
        <>
          <div className="meal-actions">
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={`${slot}这顿实际吃药时间`} />
            <button className="btn primary" onClick={() => onAll(time)}>{logged.length ? `剩下的都${verb}了` : `都${verb}了`}</button>
          </div>
          <button className="link small meal-toggle" onClick={() => setOpen(!open)}>{open ? '收起' : `有没${verb}的？逐个记`}</button>
        </>
      )}
    </div>
  )
}

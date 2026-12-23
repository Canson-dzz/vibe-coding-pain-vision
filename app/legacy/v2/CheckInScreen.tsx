import { useState } from 'react'
import type { Nav } from '../App'
import type { ActivityLevel, Change, CheckIn, MedLog, TakeStatus } from '../types'
import { uid, useEpisode, useStore } from '../store'
import { fmtDate, nowTime, today } from '../date'
import { courseEnd } from '../data/journey'
import { Card, Chips, Tag } from '../components/ui'

const CHANGES: Change[] = ['好些', '差不多', '更疼']
const LEVELS: ActivityLevel[] = ['轻松', '有点疼', '很疼', '做不了']

/** 某个事件当天的回访 + 服药打卡（"今日"页也复用） */
export function CheckInPanel({ episodeId, compact }: { episodeId: string; compact?: boolean }) {
  const { state, update } = useStore()
  const { episode, records, meds, medLogs, checkIns } = useEpisode(episodeId)
  const t = today()
  const [expanded, setExpanded] = useState(false)
  if (!episode) return null
  const existing = checkIns.find((c) => c.date === t)
  const last = [...checkIns].filter((c) => c.date < t).pop()
  const latestRecord = records[records.length - 1]
  // 发作型（偏头痛等）问"今天发作几次"，持续型问"做某个动作时怎样"
  const episodic = !!latestRecord && /偶尔|每周|两周/.test(latestRecord.frequency)
  const activity = last?.activity || latestRecord?.triggers[0] || '走路'

  const save = (c: Omit<CheckIn, 'id' | 'episodeId' | 'recordedBy' | 'date'>) =>
    update((s) => ({
      ...s,
      checkIns: [...s.checkIns.filter((x) => !(x.episodeId === episodeId && x.date === t)), { ...c, id: uid(), episodeId, recordedBy: s.recorder, date: t }],
    }))

  const logMed = (planId: string, slot: string, status: TakeStatus, actualTime?: string) => {
    const log: MedLog = { id: uid(), episodeId, recordedBy: state.recorder, planId, date: t, slot, status, actualTime }
    update((s) => ({
      ...s,
      // 同一时刻只保留最后一次打卡，防止重复剂次
      medLogs: [...s.medLogs.filter((l) => !(slot !== 'prn' && l.planId === planId && l.date === t && l.slot === slot)), log],
    }))
  }

  const todayMeds = meds.filter((m) => {
    const end = courseEnd(m)
    return m.active && m.confirmed && m.startDate <= t && (!end || end >= t)
  })

  return (
    <div className="checkin">
      <Card title="今天怎么样？" extra={existing ? <Tag tone="ok">今天已记录</Tag> : undefined}>
        {last && <p className="muted small">上次（{fmtDate(last.date)}）：{last.noPain ? '没疼' : `${last.intensity ?? '?'}/10${last.change ? '，' + last.change : ''}`}</p>}
        {compact && !existing && !expanded ? (
          <div className="quick-row">
            <button className="btn nopain" onClick={() => save({ noPain: true, intensity: 0, change: null, activity, activityLevel: '轻松', attacks: episodic ? 0 : null, note: '' })}>
              ☀ 今天没疼
            </button>
            <button className="btn" onClick={() => setExpanded(true)}>有疼，记一下</button>
          </div>
        ) : compact && existing && !expanded ? (
          <p className="row between">
            <span>{existing.noPain ? '☀ 今天没疼' : `${existing.intensity}/10 · ${existing.change ?? ''} · ${existing.activity}${existing.activityLevel ?? ''}`}</span>
            <button className="link" onClick={() => setExpanded(true)}>修改</button>
          </p>
        ) : (
          <CheckInForm key={existing?.id ?? 'new'} existing={existing} activity={activity} episodic={episodic} onSave={(c) => (save(c), setExpanded(false))} />
        )}
      </Card>

      {todayMeds.length > 0 && (
        <Card title="吃药打卡">
          {todayMeds.filter((m) => !m.prn).flatMap((m) => m.times.map((time) => ({ m, time }))).sort((a, b) => a.time.localeCompare(b.time)).map(({ m, time }) => (
            <DoseRow key={m.id + time} title={`${time} ${m.name}`} sub={`${m.dose}${m.doseUnit} · ${m.timing}`} log={medLogs.find((l) => l.planId === m.id && l.date === t && l.slot === time)} onLog={(st, at) => logMed(m.id, time, st, at)} />
          ))}
          {todayMeds.filter((m) => m.prn).map((m) => {
            const used = medLogs.filter((l) => l.planId === m.id && l.date === t)
            return (
              <div key={m.id} className="dose">
                <div>
                  <b>{m.name}</b> <Tag tone="muted">按需</Tag>
                  <small>{m.frequency} · {m.timing}</small>
                  <small className="muted">今天用了 {used.length} 次{used.length ? `（${used.map((u) => u.actualTime).join('、')}）` : ''}</small>
                </div>
                <button className="btn" onClick={() => logMed(m.id, 'prn', '已服', nowTime())}>刚用了</button>
              </div>
            )
          })}
          <p className="muted small">漏服了就如实记录；要不要补服请问医生或药师。</p>
        </Card>
      )}
    </div>
  )
}

function CheckInForm({
  existing, activity, episodic, onSave,
}: {
  existing?: CheckIn
  activity: string
  episodic: boolean
  onSave: (c: Omit<CheckIn, 'id' | 'episodeId' | 'recordedBy' | 'date'>) => void
}) {
  const [intensity, setIntensity] = useState(existing?.intensity ?? 3)
  const [change, setChange] = useState<Change | null>(existing?.change ?? null)
  const [level, setLevel] = useState<ActivityLevel | null>(existing?.activityLevel ?? null)
  const [attacks, setAttacks] = useState<number>(existing?.attacks ?? 1)
  const [note, setNote] = useState(existing?.note ?? '')
  const [saved, setSaved] = useState(!!existing)

  const touch = <T,>(f: (v: T) => void) => (v: T) => (f(v), setSaved(false))

  return (
    <>
      <button
        className={`btn block nopain${existing?.noPain ? ' on' : ''}`}
        onClick={() => (onSave({ noPain: true, intensity: 0, change: null, activity, activityLevel: '轻松', attacks: episodic ? 0 : null, note }), setSaved(true))}
      >
        ☀ 今天没疼
      </button>
      <p className="or">或者</p>
      {episodic && (
        <div className="field">
          <span className="field-label">今天发作了几次？</span>
          <div className="stepper">
            <button onClick={() => touch(setAttacks)(Math.max(1, attacks - 1))} aria-label="减少">−</button>
            <b>{attacks}</b>
            <button onClick={() => touch(setAttacks)(attacks + 1)} aria-label="增加">＋</button>
          </div>
        </div>
      )}
      <label className="field">
        <span className="field-label">最疼的时候有多疼？ {intensity} 分</span>
        <input type="range" min={1} max={10} value={intensity} onChange={(e) => touch(setIntensity)(Number(e.target.value))} />
      </label>
      <div className="field" role="group" aria-label="相比上一次">
        <span className="field-label">相比上一次，</span>
        <Chips options={CHANGES} value={change} onChange={(v) => touch(setChange)(v as Change)} />
      </div>
      <div className="field" role="group" aria-label={`今天${activity}的时候`}>
        <span className="field-label">今天{activity}的时候，</span>
        <Chips options={LEVELS} value={level} onChange={(v) => touch(setLevel)(v as ActivityLevel)} />
      </div>
      <input value={note} onChange={(e) => touch(setNote)(e.target.value)} placeholder="想补充的原话（可不填）" />
      <button
        className="btn primary block"
        disabled={!change || !level || saved}
        onClick={() => (onSave({ noPain: false, intensity, change, activity, activityLevel: level, attacks: episodic ? attacks : null, note }), setSaved(true))}
      >
        {saved && !existing?.noPain ? '已保存' : '保存'}
      </button>
    </>
  )
}

function DoseRow({ title, sub, log, onLog }: { title: string; sub: string; log?: MedLog; onLog: (s: TakeStatus, at?: string) => void }) {
  const [time, setTime] = useState(log?.actualTime ?? nowTime())
  return (
    <div className="dose">
      <div>
        <b>{title}</b>
        <small>{sub}</small>
        {log && (
          <small>
            已记录：<Tag tone={log.status === '已服' ? 'ok' : log.status === '未服' ? 'bad' : 'warn'}>{log.status}</Tag>
            {log.actualTime && ` 实际 ${log.actualTime}`}
          </small>
        )}
      </div>
      <div className="dose-actions">
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="实际服药时间" />
        <div className="row">
          <button className="btn small primary" onClick={() => onLog('已服', time)}>已服</button>
          <button className="btn small" onClick={() => onLog('未服')}>未服</button>
          <button className="btn small" onClick={() => onLog('记不清')}>记不清</button>
        </div>
      </div>
    </div>
  )
}

export function CheckInScreen({ nav, episodeId }: { nav: Nav; episodeId: string }) {
  const { episode } = useEpisode(episodeId)
  return (
    <div className="screen">
      <h1>今日回访 · {fmtDate(today())}</h1>
      <p className="muted">{episode?.title}</p>
      <CheckInPanel episodeId={episodeId} />
      <Card title="有新的不舒服？">
        <p className="muted">和这次无关的新情况，请另起一条记录，避免混在一起。</p>
        <button className="btn block" onClick={() => nav.go({ name: 'new' })}>记录新的不舒服</button>
        <p className="note warn">胸痛、喘不上气、突然说话不清或肢体无力，请立即点右上角"紧急求助"，不要等待回访。</p>
      </Card>
    </div>
  )
}

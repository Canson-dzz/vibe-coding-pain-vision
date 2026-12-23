import { useState } from 'react'
import type { Nav } from '../App'
import type { ActivityLevel, Change, FollowUp, MedLog, TakeStatus } from '../types'
import { uid, usePatientData, useStore } from '../store'
import { regionLabel } from '../data/bodyRegions'
import { Card, Chips, Tag } from '../components/ui'
import { fmtDate, nowTime, today } from '../date'

const CHANGES: Change[] = ['好些', '差不多', '更疼']
const LEVELS: ActivityLevel[] = ['轻松', '有点疼', '很疼', '做不了']

export function Checkin({ nav }: { nav: Nav }) {
  const { update } = useStore()
  const { patient, recorder, meds, medLogs, pains, followUps } = usePatientData()
  const t = today()

  const logMed = (planId: string, slot: string, status: TakeStatus, actualTime?: string) => {
    const log: MedLog = { id: uid(), patientId: patient.id, recordedBy: recorder, planId, date: t, slot, status, actualTime }
    update((s) => ({
      ...s,
      // 同一时刻只保留最后一次打卡，防止重复剂次
      medLogs: [...s.medLogs.filter((l) => !(slot !== 'prn' && l.patientId === patient.id && l.planId === planId && l.date === t && l.slot === slot)), log],
    }))
  }

  // 每个部位取最近一条记录，回访围绕同一部位、同一动作提问
  // 首次记录当天不回访（"相比上一次"还不成立），从第二天开始问
  const firstDay: Record<string, string> = {}
  for (const p of pains) if (!firstDay[p.regionId] || p.at < firstDay[p.regionId]) firstDay[p.regionId] = p.at.slice(0, 10)
  const regions = Object.values(
    [...pains].sort((a, b) => a.at.localeCompare(b.at)).reduce<Record<string, (typeof pains)[number]>>((m, p) => ((m[p.regionId] = p), m), {}),
  ).filter((p) => firstDay[p.regionId] < t)

  return (
    <div className="screen">
      <h1>今日记录 · {fmtDate(t)}</h1>

      <Card title="吃药打卡">
        {meds.filter((m) => m.active && m.confirmed).length === 0 && <p className="muted">还没有已核对的用药。</p>}
        {meds
          .filter((m) => m.active && m.confirmed && !m.prn)
          .flatMap((m) => m.times.map((time) => ({ m, time })))
          .sort((a, b) => a.time.localeCompare(b.time))
          .map(({ m, time }) => {
            const log = medLogs.find((l) => l.planId === m.id && l.date === t && l.slot === time)
            return (
              <DoseRow
                key={m.id + time}
                title={`${time} ${m.name}`}
                sub={`${m.dose}${m.doseUnit} · ${m.timing}`}
                log={log}
                onLog={(st, at) => logMed(m.id, time, st, at)}
              />
            )
          })}
        {meds
          .filter((m) => m.active && m.confirmed && m.prn)
          .map((m) => {
            const used = medLogs.filter((l) => l.planId === m.id && l.date === t)
            return (
              <div key={m.id} className="dose">
                <div>
                  <b>{m.name}</b> <Tag tone="muted">按需</Tag>
                  <small>
                    {m.frequency} · {m.timing}
                  </small>
                  <small className="muted">今天用了 {used.length} 次{used.length ? `（${used.map((u) => u.actualTime).join('、')}）` : ''}</small>
                </div>
                <button className="btn" onClick={() => logMed(m.id, 'prn', '已服', nowTime())}>
                  刚用了
                </button>
              </div>
            )
          })}
        <p className="muted small">漏服了就如实记录；要不要补服请问医生或药师。</p>
      </Card>

      {regions.map((p) => (
        <FollowUpCard
          key={p.regionId}
          regionId={p.regionId}
          activity={p.triggers[0] ?? '走路'}
          last={[...followUps].filter((f) => f.regionId === p.regionId).sort((a, b) => b.date.localeCompare(a.date))[0]}
          onSave={(f) =>
            update((s) => ({
              ...s,
              followUps: [
                ...s.followUps.filter((x) => !(x.patientId === patient.id && x.regionId === p.regionId && x.date === t)),
                { ...f, id: uid(), patientId: patient.id, recordedBy: recorder, date: t, regionId: p.regionId },
              ],
            }))
          }
        />
      ))}

      <Card title="有别的地方不舒服？">
        <p className="muted">新的部位会另外建一条记录，不会混进原来的。</p>
        <button className="btn block" onClick={() => nav('narrate')}>
          说说新情况
        </button>
        <p className="note warn">胸痛、喘不上气、突然说话不清或肢体无力，请立即点右上角"紧急求助"，不要等待回访。</p>
      </Card>
    </div>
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

function FollowUpCard({
  regionId, activity, last, onSave,
}: {
  regionId: string
  activity: string
  last?: FollowUp
  onSave: (f: Pick<FollowUp, 'change' | 'activity' | 'activityLevel' | 'note'>) => void
}) {
  const isToday = last?.date === today()
  const [change, setChange] = useState<Change | null>(isToday ? last!.change : null)
  const [level, setLevel] = useState<ActivityLevel | null>(isToday ? last!.activityLevel : null)
  const [note, setNote] = useState(isToday ? last!.note : '')
  const [saved, setSaved] = useState(isToday)

  return (
    <Card title={`${regionLabel(regionId)}回访`} extra={saved ? <Tag tone="ok">今天已记录</Tag> : undefined}>
      {last && !isToday && (
        <p className="muted small">
          上次（{fmtDate(last.date)}）：{last.change}；{last.activity}时{last.activityLevel}
        </p>
      )}
      <p className="ask">{regionLabel(regionId)}相比上一次，</p>
      <Chips options={CHANGES} value={change} onChange={(v) => (setChange(v as Change), setSaved(false))} />
      <p className="ask">今天{activity}的时候，</p>
      <Chips options={LEVELS} value={level} onChange={(v) => (setLevel(v as ActivityLevel), setSaved(false))} />
      <input value={note} onChange={(e) => (setNote(e.target.value), setSaved(false))} placeholder="想补充的原话（可不填）" />
      <button className="btn primary block" disabled={!change || !level || saved} onClick={() => (onSave({ change: change!, activity, activityLevel: level!, note }), setSaved(true))}>
        {saved ? '已保存' : '保存'}
      </button>
    </Card>
  )
}

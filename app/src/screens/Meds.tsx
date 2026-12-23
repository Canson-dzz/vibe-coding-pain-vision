import { useState } from 'react'
import type { MedPlan } from '../types'
import { uid, useCurrentPatient, useEpisode, useStore } from '../store'
import { fmtDate, today } from '../date'
import { courseEnd } from '../data/journey'
import { MedForm, blankMed, findDuplicate, fromScan, missingFields, type MedDraft } from '../components/MedForm'
import { ScanButton } from '../components/ScanButton'
import { Card, Tag } from '../components/ui'

/** 把草稿存成用药计划；信息齐全才启用提醒 */
export function draftToPlan(d: MedDraft, episodeId: string, recordedBy: string, version = 1): MedPlan {
  const { source: _s, evidence: _e, ...rest } = d
  return { ...rest, id: uid(), episodeId, recordedBy, version, active: true, confirmed: missingFields(d).length === 0, times: d.prn ? [] : d.times }
}

export function Meds({ episodeId }: { episodeId: string }) {
  const { state, update } = useStore()
  const patient = useCurrentPatient()
  const { episode, meds, visits } = useEpisode(episodeId)
  const [drafts, setDrafts] = useState<MedDraft[]>([])
  const [editing, setEditing] = useState<{ draft: MedDraft; replacing?: MedPlan } | null>(null)
  const [scanNote, setScanNote] = useState('')
  if (!episode) return <div className="screen">找不到这次病程。</div>

  const lastVisit = visits.filter((v) => v.date <= today()).at(-1)
  const add = (plans: MedPlan[], replacing?: MedPlan) =>
    update((s) => ({
      ...s,
      meds: [...s.meds.map((m) => (replacing && m.id === replacing.id ? { ...m, active: false, replacedBy: plans[0].id } : m)), ...plans],
    }))

  const onScan = ({ scan, error }: { scan: { meds: Parameters<typeof fromScan>[0][]; patientName: string | null } | null; error?: string }) => {
    if (!scan) return setScanNote(`没能识别（${error}），可以手动添加。`)
    if (!scan.meds.length) return setScanNote('照片上没有找到药品，可以换一张更清楚的，或手动添加。')
    const nameWarn = scan.patientName && !scan.patientName.includes(patient.name) ? `注意：单据上的姓名是"${scan.patientName}"，不是${patient.name}。` : ''
    setScanNote(`识别到 ${scan.meds.length} 种药，请逐一对照处方核对。${nameWarn}`)
    setDrafts(scan.meds.map((m) => fromScan(m, lastVisit?.id)))
  }

  /** 加入前查重：同名药已在进行中时，问一句是否按新用法替换 */
  const addChecked = (draftsIn: MedDraft[]) => {
    for (const d of draftsIn.filter((x) => x.name.trim())) {
      const dup = findDuplicate(d.name, state.meds.filter((m) => m.episodeId === episodeId))
      if (!dup) {
        add([draftToPlan(d, episodeId, state.recorder)])
      } else if (confirm(`已经在用「${dup.name}」：${dup.dose}${dup.doseUnit} · ${dup.frequency}${dup.timing ? ' · ' + dup.timing : ''}\n\n用这次的用法替换它？（旧的会保留在历史里）\n\n选"取消"则另加一条。`)) {
        add([draftToPlan(d, episodeId, state.recorder, dup.version + 1)], dup)
      } else {
        add([draftToPlan(d, episodeId, state.recorder)])
      }
    }
  }

  const stop = (m: MedPlan) => {
    if (!confirm(`停用「${m.name}」？\n\n请确认这是医生的医嘱。停用后历史记录会保留。`)) return
    update((s) => ({ ...s, meds: s.meds.map((x) => (x.id === m.id ? { ...x, active: false, stoppedOn: today() } : x)) }))
  }

  /** 录错了（不是医嘱变化）：连同打卡一起删掉，不留历史 */
  const remove = (m: MedPlan) => {
    if (!confirm(`删除「${m.name}」？\n\n只用于录错、重复添加的情况，打卡记录会一起删除，不能恢复。\n医生让停药请用"停用"。`)) return
    update((s) => ({ ...s, meds: s.meds.filter((x) => x.id !== m.id), medLogs: s.medLogs.filter((l) => l.planId !== m.id) }))
  }
  /** 这药是哪次就诊开的；没关联就诊的是自己加的 */
  const sourceOf = (m: MedPlan) => {
    const v = visits.find((x) => x.id === m.visitId)
    return v ? `医生开的：${fmtDate(v.date)} ${v.hospital}${v.department}${v.doctor ? ' ' + v.doctor : ''}` : `${m.recordedBy}自己加的，没关联就诊`
  }

  const active = meds.filter((m) => m.active)
  const history = meds.filter((m) => !m.active)

  return (
    <div className="screen">
      <h1>用药</h1>
      <p className="muted">{episode.title}</p>

      {!editing && drafts.length === 0 && (
        <>
          <ScanButton label="拍处方或药袋，自动识别" onResult={onScan} />
          <button className="link center-block" onClick={() => setEditing({ draft: blankMed(lastVisit?.id) })}>不方便拍照？手动添加</button>
        </>
      )}
      {scanNote && <p className="note">{scanNote}</p>}

      {drafts.map((d, i) => (
        <Card key={i} title={<>识别结果 {i + 1}/{drafts.length} {d.source && <Tag tone={d.source === '个人医嘱' ? 'ok' : 'warn'}>{d.source}</Tag>}</>}>
          <MedForm value={d} onChange={(nd) => setDrafts(drafts.map((x, j) => (j === i ? nd : x)))} />
          <div className="row">
            <button className="btn primary" disabled={!d.name.trim()} onClick={() => (addChecked([d]), setDrafts(drafts.filter((_, j) => j !== i)))}>
              {missingFields(d).length ? '先存下，稍后补全' : '核对无误，加入'}
            </button>
            <button className="btn ghost" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>不要这个</button>
          </div>
        </Card>
      ))}
      {drafts.length > 1 && (
        <button
          className="btn block"
          onClick={() => (addChecked(drafts.filter((d) => d.name.trim())), setDrafts([]), setScanNote(''))}
        >
          全部核对过了，一起加入（{drafts.length} 种）
        </button>
      )}

      {editing && (
        <Card title={editing.replacing ? `医嘱变了：${editing.replacing.name}` : '手动添加'} extra={<button className="link" onClick={() => setEditing(null)}>取消</button>}>
          <MedForm value={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} />
          <button
            className="btn primary block"
            disabled={!editing.draft.name.trim()}
            onClick={() => (add([draftToPlan(editing.draft, episodeId, state.recorder, (editing.replacing?.version ?? 0) + 1)], editing.replacing), setEditing(null))}
          >
            {missingFields(editing.draft).length ? `先存下（还缺${missingFields(editing.draft).join('、')}，暂不提醒）` : '对照处方核对无误，保存'}
          </button>
          {editing.replacing && <p className="muted small">旧用法会保留在历史里，旧提醒同时取消。</p>}
        </Card>
      )}

      {active.length > 0 && <h2>正在用（{active.length}）</h2>}
      {active.map((m) => {
        const end = courseEnd(m)
        return (
          <div key={m.id} className="med-row">
            <div>
              <b>{m.name}</b> {m.confirmed ? (m.prn ? <Tag tone="muted">按需</Tag> : <Tag tone="ok">提醒 {m.times.join(' ')}</Tag>) : <Tag tone="warn">待补全·不提醒</Tag>}
              <small>
                {m.dose ? `每次${m.dose}${m.doseUnit}` : '用量未填'} · {m.frequency || '用法未填'}{m.timing && ` · ${m.timing}`}
                {end ? ` · 到${fmtDate(end)}` : ''}
              </small>
              <small className={m.visitId ? 'muted' : 'warn-text'}>{sourceOf(m)}</small>
            </div>
            <div className="med-row-actions">
              <button className="btn small" onClick={() => setEditing({ draft: { ...m, startDate: today() }, replacing: m })}>{m.confirmed ? '医嘱变了' : '补全'}</button>
              <button className="btn small ghost" onClick={() => stop(m)}>停用</button>
              <button className="link small" onClick={() => remove(m)}>删除</button>
            </div>
          </div>
        )
      })}

      {history.length > 0 && (
        <details className="card">
          <summary>已停用 / 改过的（{history.length}）</summary>
          <ul className="plain">
            {history.map((m) => (
              <li key={m.id} className="muted">
                {m.name}：{m.dose}{m.doseUnit} {m.frequency} {m.timing} {m.replacedBy ? '（已改为新用法）' : m.stoppedOn ? `（${fmtDate(m.stoppedOn)}停用）` : '（已停用）'}
                {' '}<button className="link small" onClick={() => remove(m)}>删除</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted small">原型不推送系统通知；提醒时间会出现在"今日"里。漏服、补服请问医生或药师。</p>
    </div>
  )
}

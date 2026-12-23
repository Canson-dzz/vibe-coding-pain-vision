import { useState } from 'react'
import type { Nav } from '../App'
import type { DocType, Visit } from '../types'
import { uid, useCurrentPatient, useEpisode, useStore } from '../store'
import { addDays, fmtDate, today } from '../date'
import type { Scan } from '../ai'
import { ScanButton } from '../components/ScanButton'
import { PhotoStrip } from '../components/Photos'
import { MedForm, findDuplicate, fromScan, missingFields, type MedDraft } from '../components/MedForm'
import { draftToPlan } from './Meds'
import { Card, Field, Tag } from '../components/ui'

const NEXT: [string, number][] = [['1周后', 7], ['2周后', 14], ['4周后', 28]]

type Draft = Omit<Visit, 'id' | 'episodeId' | 'recordedBy'>

/** 记就诊：拍病历/处方自动填；只有"哪天、哪个医院科室、医生怎么说、下次什么时候来"是常用项 */
export function VisitEditor({ nav, episodeId, visitId }: { nav: Nav; episodeId: string; visitId?: string }) {
  const { state, update } = useStore()
  const patient = useCurrentPatient()
  const { episode, visits, meds: existingMeds } = useEpisode(episodeId)
  const existing = visits.find((v) => v.id === visitId)
  const prev = visits.filter((v) => v.date <= today()).at(-1)
  const [v, setV] = useState<Draft>(
    existing ?? { date: today(), hospital: prev?.hospital ?? '', department: prev?.department ?? '', doctor: '', diagnosisText: '', advice: '', nextVisitDate: undefined, docs: [] },
  )
  const [meds, setMeds] = useState<{ draft: MedDraft; keep: boolean }[]>([])
  const [scanNote, setScanNote] = useState<{ text: string; warn: boolean } | null>(null)
  const [showMore, setShowMore] = useState(false)
  if (!episode) return <div className="screen">找不到这次病程。</div>

  const set = <K extends keyof Draft>(k: K, val: Draft[K]) => setV((x) => ({ ...x, [k]: val }))
  const places = [...new Map(state.visits.filter((x) => x.hospital).map((x) => [`${x.hospital}|${x.department}`, x])).values()].slice(-3)

  const onScan = ({ photoIds, scan, error }: { photoIds: string[]; scan: Scan | null; error?: string }) => {
    const type: DocType = scan?.docType ?? '其他'
    setV((x) => ({
      ...x,
      // 只填识别到的项，已手动填的不覆盖成空
      date: scan?.date && scan.date <= today() ? scan.date : x.date,
      hospital: scan?.hospital ?? x.hospital,
      department: scan?.department ?? x.department,
      doctor: scan?.doctor ?? x.doctor,
      diagnosisText: scan?.diagnosisText ?? x.diagnosisText,
      advice: scan?.docType !== '药袋/药盒' && scan?.advice ? scan.advice : x.advice,
      nextVisitDate: scan?.nextVisitDate ?? x.nextVisitDate,
      docs: [...x.docs, ...photoIds.map((id) => ({ id, type, photoId: id, status: '待核对' as const }))],
    }))
    if (!scan) return setScanNote({ text: `照片已保存，但没能识别（${error}）。请手动填写下面几项。`, warn: true })
    const issues = [
      scan.patientName && !scan.patientName.includes(patient.name) && `单据上的姓名是"${scan.patientName}"，不是${patient.name}，请确认没拍错`,
      scan.unreadable.length > 0 && `看不清的：${scan.unreadable.join('；')}`,
    ].filter(Boolean) as string[]
    setScanNote({ text: `已从${scan.docType}填好下面的内容，请对照原件核对。${issues.length ? '\n' + issues.join('\n') : ''}`, warn: issues.length > 0 })
    if (scan.meds.length)
      setMeds(
        scan.meds.map((m) => {
          const draft = fromScan(m, undefined, scan.date && scan.date <= today() ? scan.date : today())
          // 已有同名用药时不默认勾选，避免重复加入
          return { draft, keep: m.source === '个人医嘱' && !findDuplicate(m.name, existingMeds) }
        }),
      )
  }

  const save = () => {
    const id = existing?.id ?? uid()
    const kept = meds.filter((m) => m.keep && m.draft.name.trim()).map((m) => draftToPlan({ ...m.draft, visitId: id }, episodeId, state.recorder))
    update((s) => ({
      ...s,
      visits: existing ? s.visits.map((x) => (x.id === existing.id ? { ...x, ...v } : x)) : [...s.visits, { ...v, id, episodeId, recordedBy: s.recorder }],
      meds: [...s.meds, ...kept],
    }))
    nav.back()
  }
  const keptCount = meds.filter((m) => m.keep).length

  return (
    <div className="screen with-actions">
      <h1>{existing ? '这次就诊' : '记一次就诊'}</h1>
      <p className="muted">{episode.title}</p>

      {!existing && <ScanButton label="拍病历或处方，自动填写" onResult={onScan} />}
      {scanNote && <p className={`note${scanNote.warn ? ' warn' : ''}`} style={{ whiteSpace: 'pre-line' }}>{scanNote.text}</p>}

      <Card>
        <Field label="哪天看的">
          <input type="date" value={v.date} max={today()} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field group label="在哪看的">
          {places.length > 0 && (
            <div className="chips">
              {places.map((p) => (
                <button key={p.id} className={`chip small${v.hospital === p.hospital && v.department === p.department ? ' on' : ''}`} onClick={() => setV((x) => ({ ...x, hospital: p.hospital, department: p.department }))}>
                  {p.hospital} {p.department}
                </button>
              ))}
            </div>
          )}
          <div className="row">
            <input value={v.hospital} onChange={(e) => set('hospital', e.target.value)} placeholder="医院" aria-label="医院" />
            <input value={v.department} onChange={(e) => set('department', e.target.value)} placeholder="科室" aria-label="科室" style={{ width: '40%' }} />
          </div>
        </Field>
        <Field label="医生说是什么（照病历抄）" hint="保留原文里的“？”“待排”">
          <input value={v.diagnosisText} onChange={(e) => set('diagnosisText', e.target.value)} placeholder="如：偏头痛？" />
        </Field>
        <Field group label="下次什么时候来">
          <div className="chips">
            <button className={`chip${!v.nextVisitDate ? ' on' : ''}`} onClick={() => set('nextVisitDate', undefined)}>没约 / 不用</button>
            {NEXT.map(([l, n]) => (
              <button key={l} className={`chip${v.nextVisitDate === addDays(v.date, n) ? ' on' : ''}`} onClick={() => set('nextVisitDate', addDays(v.date, n))}>{l}</button>
            ))}
            <input type="date" value={v.nextVisitDate ?? ''} min={v.date} onChange={(e) => set('nextVisitDate', e.target.value || undefined)} aria-label="复诊日期" style={{ width: 'auto' }} />
          </div>
          {v.nextVisitDate && <small className="field-hint">{fmtDate(v.nextVisitDate)}，会出现在病程的"接下来"里</small>}
        </Field>

        <button className="link" onClick={() => setShowMore(!showMore)}>{showMore ? '收起' : `更多（可不填）：医生、医嘱、单据照片${v.docs.length ? ` ${v.docs.length} 张` : ''}`}</button>
        {showMore && (
          <>
            <Field label="医生">
              <input value={v.doctor} onChange={(e) => set('doctor', e.target.value)} />
            </Field>
            <Field label="医嘱要点 / 检查安排">
              <textarea rows={2} value={v.advice} onChange={(e) => set('advice', e.target.value)} placeholder="如：查头颅 MRI；避免熬夜" />
            </Field>
            {v.docs.length > 0 && (
              <div className="field">
                <span className="field-label">单据照片</span>
                <PhotoStrip photos={v.docs.filter((d) => d.photoId).map((d) => ({ id: d.photoId!, caption: d.type }))} />
                {v.docs.map((d) => (
                  <p key={d.id} className="row between small">
                    <span>{d.type} {d.status === '已核对' ? <Tag tone="ok">已核对</Tag> : <Tag tone="warn">待核对</Tag>}</span>
                    {d.status === '待核对' && <button className="link" onClick={() => set('docs', v.docs.map((x) => (x.id === d.id ? { ...x, status: '已核对' } : x)))}>姓名日期都对</button>}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </Card>

      {meds.length > 0 && (
        <Card title={`处方上的药（${meds.length}）`}>
          <p className="muted small">勾上的会一起加入用药；用法缺的先存下，不提醒。</p>
          {meds.map((m, i) => (
            <details key={i} className={`med-scan${m.keep ? ' on' : ''}`}>
              <summary>
                <input type="checkbox" checked={m.keep} onChange={(e) => setMeds(meds.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))} onClick={(e) => e.stopPropagation()} aria-label={`加入${m.draft.name}`} />
                <span>
                  <b>{m.draft.name}</b>
                  <small>
                    {m.draft.dose ? `每次${m.draft.dose}${m.draft.doseUnit}` : '用量待填'} · {m.draft.frequency || '用法待填'}{m.draft.timing && ` · ${m.draft.timing}`}
                    {missingFields(m.draft).length > 0 && ' · 需补全'}
                  </small>
                  {findDuplicate(m.draft.name, existingMeds) && <small className="warn-text">已在用「{findDuplicate(m.draft.name, existingMeds)!.name}」，勾选会另加一条；改用法请到用药页</small>}
                </span>
                <span className="link">改</span>
              </summary>
              <MedForm value={m.draft} onChange={(d) => setMeds(meds.map((x, j) => (j === i ? { ...x, draft: d } : x)))} />
            </details>
          ))}
        </Card>
      )}

      <div className="actions">
        <button className="btn primary" disabled={!v.date || (!v.hospital && !v.department)} onClick={save}>
          {keptCount ? `保存（含 ${keptCount} 种用药）` : '保存'}
        </button>
        {!v.hospital && !v.department && <p className="muted small center">至少填医院或科室</p>}
      </div>
    </div>
  )
}

import { useState } from 'react'
import type { DocType, VisitDoc } from '../types'
import { uid, usePatientData, useStore } from '../store'
import { Card, Chips, Field, Tag } from '../components/ui'
import { fmtDate, today } from '../date'

const TYPES: DocType[] = ['门诊病历', '诊断书', '处方', '药袋/药盒', '其他']

/** 压缩照片，避免本机存储被撑满 */
function compress(file: File, max = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const k = Math.min(1, max / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * k)
        c.height = Math.round(img.height * k)
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        resolve(c.toDataURL('image/jpeg', 0.7))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`无法读取图片：${file.name}`))
    }
    img.src = url
  })
}

export function Docs() {
  const { update } = useStore()
  const { patient, recorder, docs } = usePatientData()
  const [form, setForm] = useState<Omit<VisitDoc, 'id' | 'patientId' | 'recordedBy'> | null>(null)
  const [busy, setBusy] = useState(false)

  const onFile = async (f: File | undefined) => {
    if (!f || !form) return
    setBusy(true)
    try {
      setForm({ ...form, image: await compress(f) })
    } catch (err) {
      alert(err instanceof Error ? err.message : '图片处理失败')
    } finally {
      setBusy(false)
    }
  }

  const save = () => {
    if (!form) return
    update((s) => ({ ...s, docs: [...s.docs, { ...form, id: uid(), patientId: patient.id, recordedBy: recorder }] }))
    setForm(null)
  }

  const setStatus = (id: string, status: VisitDoc['status']) =>
    update((s) => ({ ...s, docs: s.docs.map((d) => (d.id === id ? { ...d, status } : d)) }))

  const byDate = Object.entries(
    docs.reduce<Record<string, VisitDoc[]>>((acc, d) => ((acc[d.visitDate] ??= []).push(d), acc), {}),
  ).sort(([a], [b]) => b.localeCompare(a))

  return (
    <div className="screen">
      <h1>就诊材料</h1>
      <p className="muted">拍门诊病历、诊断书、处方、药袋或药盒。按就诊日期归档。</p>

      {!form && (
        <button className="btn primary block" onClick={() => setForm({ visitDate: today(), type: '门诊病历', diagnosisText: '', status: '待核对', note: '' })}>
          ＋ 拍照或添加一份
        </button>
      )}

      {form && (
        <Card title={`为 ${patient.name} 添加材料`} extra={<button className="link" onClick={() => setForm(null)}>取消</button>}>
          <Field label="照片">
            <input type="file" accept="image/*" capture="environment" onChange={(e) => onFile(e.target.files?.[0])} />
          </Field>
          {busy && <p className="muted">正在处理照片…</p>}
          {form.image && <img className="doc-img" src={form.image} alt="待核对的材料照片" />}
          <Field label="就诊日期">
            <input type="date" value={form.visitDate} onChange={(e) => setForm({ ...form, visitDate: e.target.value })} />
          </Field>
          <Field group label="类型">
            <Chips options={TYPES} value={form.type} onChange={(v) => setForm({ ...form, type: v as DocType })} />
          </Field>
          {(form.type === '门诊病历' || form.type === '诊断书') && (
            <Field label="诊断（照原文抄写）" hint="保留原文中的“？”“疑似”“待排”，不要改写">
              <input value={form.diagnosisText} onChange={(e) => setForm({ ...form, diagnosisText: e.target.value })} placeholder="例如：右膝骨关节炎？" />
            </Field>
          )}
          <Field label="备注">
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
          <div className="check-box">
            <label>
              <input type="checkbox" checked={form.status === '已核对'} onChange={(e) => setForm({ ...form, status: e.target.checked ? '已核对' : '待核对' })} />
              我已核对：照片上的姓名是 <b>{patient.name}</b>，日期正确，字迹看得清
            </label>
            <small className="muted">不确定就先不勾，会放进"待核对"。</small>
          </div>
          <button className="btn primary block" onClick={save} disabled={busy}>
            保存
          </button>
          <p className="muted small">原型阶段文字需手动填写；后续版本接入识别，识别结果旁会显示对应的图片区域。</p>
        </Card>
      )}

      {byDate.map(([date, list]) => (
        <Card key={date} title={`${fmtDate(date)} 就诊`}>
          <ul className="plain">
            {list.map((d) => (
              <li key={d.id} className="doc-row">
                {d.image ? <img src={d.image} alt={d.type} /> : <span className="doc-ph">无照片</span>}
                <span>
                  <b>{d.type}</b> {d.status === '已核对' ? <Tag tone="ok">已核对</Tag> : <Tag tone="warn">待核对</Tag>}
                  {d.diagnosisText && <small>诊断原文：{d.diagnosisText}</small>}
                  {d.note && <small className="muted">{d.note}</small>}
                  <small className="muted">记录人：{d.recordedBy}</small>
                  {d.status === '待核对' && (
                    <button className="link" onClick={() => setStatus(d.id, '已核对')}>
                      核对无误
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}

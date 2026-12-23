import { useEffect, useState } from 'react'
import { uid, useStore } from '../store'
import { Card, Chips } from '../components/ui'
import { requestPersist, storageInfo } from '../photoStore'

const RECORDERS = ['本人', '家属：女儿', '家属：儿子', '家属：老伴', '其他'] as const

export function Settings() {
  const { state, update, reset } = useStore()
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<'男' | '女'>('女')

  return (
    <div className="screen">
      <h1>家人与设置</h1>

      <Card title="给谁记录">
        <Chips
          options={state.patients.map((p) => p.name)}
          value={state.patients.find((p) => p.id === state.currentPatientId)?.name ?? null}
          onChange={(v) => update((s) => ({ ...s, currentPatientId: s.patients.find((p) => p.name === v)!.id }))}
        />
        <div className="row">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="添加代记对象姓名" />
          <input value={age} onChange={(e) => setAge(e.target.value)} placeholder="年龄" inputMode="numeric" style={{ width: 72 }} />
          <select value={sex} onChange={(e) => setSex(e.target.value as '男' | '女')} style={{ width: 72 }} aria-label="性别">
            <option>女</option>
            <option>男</option>
          </select>
          <button
            className="btn"
            disabled={!name.trim()}
            onClick={() => {
              const id = uid()
              update((s) => ({ ...s, patients: [...s.patients, { id, name: name.trim(), age: Number(age) || 0, sex }], currentPatientId: id }))
              setName('')
              setAge('')
            }}
          >
            添加
          </button>
        </div>
      </Card>

      <Card title="现在是谁在操作">
        <Chips options={RECORDERS} value={(state.recorder as (typeof RECORDERS)[number]) ?? null} onChange={(v) => update((s) => ({ ...s, recorder: v as string }))} />
        <p className="muted small">每条记录都会写上记录人，"本人说"和"家属观察"分开保存。</p>
      </Card>

      <Card title="显示">
        <label className="switch">
          <input type="checkbox" checked={state.staticMode} onChange={(e) => update((s) => ({ ...s, staticMode: e.target.checked }))} />
          痛感图示用静态图（不播放动画）
        </label>
        <p className="muted small">字号跟随手机系统设置放大。</p>
      </Card>

      <Card title="存储与隐私">
        <StorageUsage />
        <p className="muted small">记录和照片只存在这台设备的浏览器里，不上传；大模型识别和摘要时才会把内容发给模型服务（不含姓名）。正式版会加入云端备份、家属授权与撤销。3D 人体模型来自 RehabMate 项目（"Male base muscular anatomy" by CharacterZone，CC BY 4.0）。</p>
      </Card>

      <Card title="演示数据">
        <div className="row">
          <button className="btn" onClick={() => confirm('恢复为虚构示例数据？当前记录会被覆盖。') && reset(true)}>
            恢复示例
          </button>
          <button className="btn ghost" onClick={() => confirm('清空所有记录？此操作不能撤销。') && reset(false)}>
            清空记录
          </button>
        </div>
      </Card>
    </div>
  )
}

const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`)

/** 照片库占用与可用空间；可申请"持久存储"，避免浏览器空间紧张时自动清理 */
function StorageUsage() {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof storageInfo>> | null>(null)
  const refresh = () => void storageInfo().then(setInfo).catch((err) => console.warn('读取存储信息失败', err))
  useEffect(refresh, [])
  if (!info) return null
  return (
    <div className="storage">
      <p>
        已用 <b>{mb(info.usage)}</b>{info.quota ? ` / 可用约 ${mb(info.quota)}` : ''}
        {info.quota > 0 && <progress value={info.usage} max={info.quota} aria-label="存储占用" />}
      </p>
      <p className="small">
        {info.persisted ? '✓ 已开启持久存储：浏览器不会自动清理照片' : '未开启持久存储：手机空间紧张时浏览器可能清理照片。'}
        {!info.persisted && (
          <button className="link" onClick={() => void requestPersist().then(refresh)}>申请开启</button>
        )}
      </p>
    </div>
  )
}

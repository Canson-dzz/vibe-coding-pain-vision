import { useState } from 'react'
import type { Nav } from '../App'
import type { PainForm, PainMark, PainRecord, QualityId } from '../types'
import { uid, useEpisode, useStore } from '../store'
import { nowLocal } from '../date'
import { REGION_BY_ID, regionLabel } from '../data/regions3d'
import { PAIN_QUALITIES, type PainQuality } from '../data/painQualities'
import { ACCOMPANY_WORDS, RELIEF_WORDS, TIME_WORDS, TRIGGER_WORDS, type DetectedRegion } from '../data/narrative'
import { Body3D, RegionList, type DisplayMark, type PickInfo } from '../components/Body3D'
import { PainGlyph } from '../components/PainGlyph'
import { Card, Chips, Field } from '../components/ui'

const FREQS = ['偶尔', '每周一两次', '每周两三次', '每天一两次', '每天多次', '一直疼', '记不清'] as const
const DURATIONS = ['几秒钟', '几分钟', '半小时内', '1–2 小时', '半天以上', '一直疼', '记不清'] as const
const INTENSITY_WORDS = ['不疼', '几乎不疼', '轻微', '有点疼', '有点难受', '比较疼', '挺疼', '很疼', '非常疼', '疼得受不了', '最疼']

const FORMS: { id: PainForm; hint: string; icon: string }[] = [
  { id: '片状', hint: '一整块都疼：点部位，整块变色', icon: '▦' },
  { id: '点状', hint: '能用一根手指指出来', icon: '◉' },
  { id: '线状', hint: '沿一条线疼：先点起点，再点终点', icon: '〰' },
  { id: '放射', hint: '从一处窜到另一处：先点起点，再点窜到的地方', icon: '➶' },
]

export type RecordDraft = Omit<PainRecord, 'id' | 'episodeId' | 'recordedBy' | 'at'>

export const emptyRecord = (): RecordDraft => ({
  marks: [], qualities: [], noneMatch: false, ownWords: '', intensity: 5, frequency: '', durationEach: '',
  timeOfDay: [], triggers: [], relief: [], accompany: [],
})

interface FormProps {
  initial: RecordDraft
  /** 讲述中识别到的部位，用于左右核对 */
  spoken?: DetectedRegion[]
  /** 讲述中的口语痛感（仅提示） */
  suggestions?: { quality: PainQuality; matched: string }[]
  submitLabel: string
  onSubmit: (d: RecordDraft) => void
}

/** 3D 标记 + 痛感描述表单：新建事件和再次记录共用 */
export function RecordForm({ initial, spoken = [], suggestions = [], submitLabel, onSubmit }: FormProps) {
  const { state } = useStore()
  const [d, setD] = useState<RecordDraft>(initial)
  const [form, setForm] = useState<PainForm>('片状')
  const [pending, setPending] = useState<PickInfo | null>(null)
  const [showList, setShowList] = useState(false)
  const still = state.staticMode
  const set = <K extends keyof RecordDraft>(k: K, v: RecordDraft[K]) => setD((x) => ({ ...x, [k]: v }))

  const confirmSide = (regionId: string) => {
    const r = REGION_BY_ID[regionId]
    const said = spoken.find((s) => s.region.part === r.part && s.side && s.side !== r.side)
    return !said || confirm(`刚才讲述里说的是「${said.region.label}」，现在点的是「${r.label}」。\n\n确定是${r.label}吗？`)
  }

  const onPick = (p: PickInfo) => {
    if (!confirmSide(p.regionId)) return
    if (form === '片状') {
      const exists = d.marks.find((m) => m.form === '片状' && m.regionId === p.regionId)
      set('marks', exists ? d.marks.filter((m) => m !== exists) : [...d.marks, { id: uid(), regionId: p.regionId, form, point: p.point, normal: p.normal }])
    } else if (form === '点状') {
      set('marks', [...d.marks, { id: uid(), regionId: p.regionId, form, point: p.point, normal: p.normal }])
    } else if (!pending) {
      setPending(p)
    } else {
      set('marks', [
        ...d.marks,
        { id: uid(), regionId: pending.regionId, form, point: pending.point, normal: pending.normal, end: p.point, endNormal: p.normal, endRegionId: p.regionId },
      ])
      setPending(null)
    }
  }

  const display: DisplayMark[] = [
    ...d.marks.map((m) => ({ ...m, quality: d.qualities[0], intensity: d.intensity })),
    ...(pending ? [{ id: 'pending', regionId: pending.regionId, form: '点状' as const, point: pending.point, normal: pending.normal, intensity: d.intensity, active: true }] : []),
  ]
  const canSave = d.marks.length > 0 && (d.qualities.length > 0 || d.noneMatch)

  return (
    <>
      <div className="form-tools" role="radiogroup" aria-label="疼痛形态">
        {FORMS.map((f) => (
          <button key={f.id} className={form === f.id ? 'on' : ''} aria-pressed={form === f.id} onClick={() => (setForm(f.id), setPending(null))}>
            <span aria-hidden>{f.icon}</span>
            {f.id}
          </button>
        ))}
      </div>
      <p className="note">{pending ? `起点：${regionLabel(pending.regionId)}。现在点一下${form === '放射' ? '疼痛窜到的地方' : '终点'}。` : FORMS.find((f) => f.id === form)!.hint}</p>

      <Body3D marks={display} selectedRegions={pending ? [pending.regionId] : []} onPick={onPick} height="56vh" still={still} focusRegion={initial.marks[0]?.regionId ?? spoken[0]?.region.id} />

      <div className="marks-list">
        {d.marks.length === 0 && <span className="muted">还没有标记。转动人体，点一下疼的地方。</span>}
        {d.marks.map((m) => (
          <span key={m.id} className="mark-chip">
            {m.form === '线状' || m.form === '放射' ? `${regionLabel(m.regionId)} → ${regionLabel(m.endRegionId ?? m.regionId)}` : regionLabel(m.regionId)}
            <small>{m.form}</small>
            <button aria-label={`删除${regionLabel(m.regionId)}`} onClick={() => set('marks', d.marks.filter((x) => x !== m))}>
              ✕
            </button>
          </span>
        ))}
      </div>
      <button className="link" onClick={() => setShowList(!showList)}>
        {showList ? '收起列表' : '点不准？从部位列表里选'}
      </button>
      {showList && (
        <RegionList
          selected={d.marks.map((m) => m.regionId)}
          onPick={(id) => confirmSide(id) && set('marks', [...d.marks, { id: uid(), regionId: id, form: '片状' }])}
        />
      )}

      <Card title="怎么个疼法？（可多选）">
        {suggestions.length > 0 && (
          <p className="note">
            您讲述时说过
            {suggestions.map((s) => (
              <button
                key={s.quality.id}
                className="chip small"
                onClick={() => !d.qualities.includes(s.quality.id) && setD((x) => ({ ...x, noneMatch: false, qualities: [...x.qualities, s.quality.id] }))}
              >
                "{s.matched}" → {s.quality.name}？
              </button>
            ))}
            是这个意思就点一下。
          </p>
        )}
        <div className="qgrid">
          {PAIN_QUALITIES.map((q) => {
            const on = d.qualities.includes(q.id)
            return (
              <button
                key={q.id}
                className={`qcard${on ? ' on' : ''}`}
                style={{ ['--qc' as string]: q.color }}
                aria-pressed={on}
                onClick={() => setD((x) => ({ ...x, noneMatch: false, qualities: on ? x.qualities.filter((y) => y !== q.id) : [...x.qualities, q.id as QualityId] }))}
              >
                <PainGlyph quality={q.id} size={52} still={still} />
                <b>{on && '✓ '}{q.name}</b>
                <small>{q.definition}</small>
                <small className="muted">{q.analogy}</small>
              </button>
            )
          })}
          <button className={`qcard none${d.noneMatch ? ' on' : ''}`} aria-pressed={d.noneMatch} onClick={() => setD((x) => ({ ...x, noneMatch: !x.noneMatch, qualities: [] }))}>
            <span className="none-mark">?</span>
            <b>{d.noneMatch && '✓ '}都不像</b>
            <small>用自己的话说</small>
          </button>
        </div>
        <input value={d.ownWords} onChange={(e) => set('ownWords', e.target.value)} placeholder={d.noneMatch ? '请描述一下是什么感觉' : '想补充的原话（可不填）'} />
      </Card>

      <Card title="有多疼、多久疼一次">
        <Field label={`现在/最近有多疼？ ${d.intensity} 分 · ${INTENSITY_WORDS[d.intensity]}`} hint="0 分不疼，10 分是能想到的最疼">
          <input type="range" min={0} max={10} value={d.intensity} onChange={(e) => set('intensity', Number(e.target.value))} />
        </Field>
        <Field group label="多久疼一次？">
          <Chips options={FREQS} value={(d.frequency as (typeof FREQS)[number]) || null} onChange={(v) => set('frequency', v as string)} />
        </Field>
        <Field group label="每次疼多久？">
          <Chips options={DURATIONS} value={(d.durationEach as (typeof DURATIONS)[number]) || null} onChange={(v) => set('durationEach', v as string)} />
        </Field>
        <Field group label="什么时候明显？（可多选）">
          <Chips multi options={TIME_WORDS} value={d.timeOfDay} onChange={(v) => set('timeOfDay', v as string[])} />
        </Field>
      </Card>

      <Card title="什么情况下加重 / 缓解">
        <Field group label="做什么时更疼？">
          <Chips multi options={TRIGGER_WORDS} value={d.triggers} onChange={(v) => set('triggers', v as string[])} />
        </Field>
        <Field group label="什么能让它好一点？">
          <Chips multi options={RELIEF_WORDS} value={d.relief} onChange={(v) => set('relief', v as string[])} />
        </Field>
        <Field group label="同时还有别的不舒服吗？">
          <Chips multi options={ACCOMPANY_WORDS} value={d.accompany} onChange={(v) => set('accompany', v as string[])} />
        </Field>
      </Card>

      <div className="actions">
        <button className="btn primary" disabled={!canSave} onClick={() => onSubmit(d)}>
          {submitLabel}
        </button>
        {!canSave && <p className="muted small center">{d.marks.length === 0 ? '请先在人体上标出位置' : '请选一种疼法，或选"都不像"'}</p>}
      </div>
    </>
  )
}

/** 在已有事件里再次记录 / 查看修改某条记录 */
export function RecordEditor({ nav, episodeId, recordId }: { nav: Nav; episodeId: string; recordId?: string }) {
  const { state, update } = useStore()
  const { episode, records } = useEpisode(episodeId)
  const existing = recordId ? records.find((r) => r.id === recordId) : undefined
  const last = records[records.length - 1]
  if (!episode) return <div className="screen">找不到这条记录。</div>

  // 再次记录时以上一次为底稿，只改变化的地方
  const initial: RecordDraft = existing ?? (last ? { ...last, marks: last.marks.map((m: PainMark) => ({ ...m, id: uid() })) } : emptyRecord())

  const submit = (d: RecordDraft) => {
    update((s) => ({
      ...s,
      records: existing
        ? s.records.map((r) => (r.id === existing.id ? { ...r, ...d } : r))
        : [...s.records, { ...d, id: uid(), episodeId, recordedBy: state.recorder, at: nowLocal() }],
    }))
    nav.back()
  }

  return (
    <div className="screen">
      <h1>{existing ? '查看/修改这次记录' : '重新标记疼痛'}</h1>
      <p className="muted">{episode.title}{!existing && last ? ' · 已带入上一次的记录，只需改变化的地方' : ''}</p>
      <RecordForm initial={initial} submitLabel={existing ? '保存修改' : '保存这次记录'} onSubmit={submit} />
    </div>
  )
}

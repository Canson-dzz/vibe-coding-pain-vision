import { useState } from 'react'
import type { BodyState, PainForm, QualityId } from '../types'
import { uid, useStore } from '../store'
import { REGION_BY_ID, regionLabel } from '../data/regions3d'
import { PAIN_QUALITIES, type PainQuality } from '../data/painQualities'
import { ACCOMPANY_WORDS, RELIEF_WORDS, TIME_WORDS, TRIGGER_WORDS } from '../data/narrative'
import { Body3D, RegionList, type DisplayMark, type PickInfo } from './Body3D'
import { PainGlyph } from './PainGlyph'
import { Card, Chips, Field } from './ui'

const FREQS = ['偶尔', '每周一两次', '每周两三次', '每天一两次', '每天多次', '一直疼', '记不清'] as const
const DURATIONS = ['几秒钟', '几分钟', '半小时内', '1–2 小时', '半天以上', '一直疼', '记不清'] as const

const FORMS: { id: PainForm; hint: string; icon: string }[] = [
  { id: '片状', hint: '一整块都疼：点部位，整块变色', icon: '▦' },
  { id: '点状', hint: '能用一根手指指出来', icon: '◉' },
  { id: '线状', hint: '沿一条线疼：先点起点，再点终点', icon: '〰' },
  { id: '放射', hint: '从一处窜到另一处：先点起点，再点窜到的地方', icon: '➶' },
]

export const emptyBody = (): BodyState => ({
  marks: [], strokes: [], notes: [], qualities: [], noneMatch: false, ownWords: '', frequency: '', durationEach: '',
  timeOfDay: [], triggers: [], relief: [], accompany: [],
})

export const bodyComplete = (b: BodyState) => (b.marks.length > 0 || b.strokes.length > 0) && (b.qualities.length > 0 || b.noneMatch)

interface Props {
  value: BodyState
  onChange: (b: BodyState) => void
  intensity: number
  /** 讲述里明确说了左右的部位：点到另一侧时请本人核对 */
  spokenSides?: { part: string; side: 'l' | 'r'; label: string }[]
  /** 讲述里的口语痛感（仅提示，点了才写入） */
  suggestions?: { quality: PainQuality; matched: string }[]
  focusRegion?: string
}

/** 身体图编辑：3D 上标位置（双击放大可画线、加文字），再选痛感和规律 */
export function BodyEditor({ value: b, onChange, intensity, spokenSides = [], suggestions = [], focusRegion }: Props) {
  const { state } = useStore()
  const [form, setForm] = useState<PainForm>('片状')
  const [pending, setPending] = useState<PickInfo | null>(null)
  const [showList, setShowList] = useState(false)
  const still = state.staticMode
  const set = <K extends keyof BodyState>(k: K, v: BodyState[K]) => onChange({ ...b, [k]: v })

  const confirmSide = (regionId: string) => {
    const r = REGION_BY_ID[regionId]
    const said = spokenSides.find((s) => s.part === r.part && s.side !== r.side)
    return !said || confirm(`讲述里说的是「${said.label}」，现在点的是「${r.label}」。\n\n确定是${r.label}吗？`)
  }

  const onPick = (p: PickInfo) => {
    if (!confirmSide(p.regionId)) return
    if (form === '片状') {
      const exists = b.marks.find((m) => m.form === '片状' && m.regionId === p.regionId)
      set('marks', exists ? b.marks.filter((m) => m !== exists) : [...b.marks, { id: uid(), regionId: p.regionId, form, point: p.point, normal: p.normal }])
    } else if (form === '点状') {
      set('marks', [...b.marks, { id: uid(), regionId: p.regionId, form, point: p.point, normal: p.normal }])
    } else if (!pending) {
      setPending(p)
    } else {
      set('marks', [...b.marks, { id: uid(), regionId: pending.regionId, form, point: pending.point, normal: pending.normal, end: p.point, endNormal: p.normal, endRegionId: p.regionId }])
      setPending(null)
    }
  }

  const display: DisplayMark[] = [
    ...b.marks.map((m) => ({ ...m, quality: b.qualities[0], intensity })),
    ...(pending ? [{ id: 'pending', regionId: pending.regionId, form: '点状' as const, point: pending.point, normal: pending.normal, intensity, active: true }] : []),
  ]
  const toggleQuality = (id: QualityId) =>
    onChange({ ...b, noneMatch: false, qualities: b.qualities.includes(id) ? b.qualities.filter((x) => x !== id) : [...b.qualities, id] })

  return (
    <>
      <div className="form-tools" role="radiogroup" aria-label="疼痛形态">
        {FORMS.map((f) => (
          <button key={f.id} role="radio" aria-checked={form === f.id} className={form === f.id ? 'on' : ''} onClick={() => (setForm(f.id), setPending(null))}>
            <span aria-hidden>{f.icon}</span>
            {f.id}
          </button>
        ))}
      </div>
      <p className="note">{pending ? `起点：${regionLabel(pending.regionId)}。再点一下${form === '放射' ? '疼痛窜到的地方' : '终点'}。` : FORMS.find((f) => f.id === form)!.hint}</p>

      <Body3D
        marks={display}
        strokes={b.strokes}
        notes={b.notes}
        selectedRegions={pending ? [pending.regionId] : []}
        onPick={onPick}
        onStrokesChange={(s) => set('strokes', s)}
        onNotesChange={(n) => set('notes', n)}
        height="56vh"
        still={still}
        focusRegion={focusRegion}
        newId={uid}
      />

      <div className="marks-list">
        {b.marks.length + b.strokes.length + b.notes.length === 0 && <span className="muted">还没有标记：转动人体，点一下疼的地方。</span>}
        {b.marks.map((m) => (
          <span key={m.id} className="mark-chip">
            {m.endRegionId ? `${regionLabel(m.regionId)} → ${regionLabel(m.endRegionId)}` : regionLabel(m.regionId)}
            <small>{m.form}</small>
            <button aria-label={`删除${regionLabel(m.regionId)}`} onClick={() => set('marks', b.marks.filter((x) => x !== m))}>✕</button>
          </span>
        ))}
        {b.strokes.length > 0 && (
          <span className="mark-chip ink">
            手绘 {b.strokes.length} 条
            <button aria-label="删除全部手绘" onClick={() => set('strokes', [])}>✕</button>
          </span>
        )}
        {b.notes.map((n) => (
          <span key={n.id} className="mark-chip ink">
            🏷 {n.text}
            <button aria-label={`删除标注${n.text}`} onClick={() => set('notes', b.notes.filter((x) => x !== n))}>✕</button>
          </span>
        ))}
      </div>
      <button className="link" onClick={() => setShowList(!showList)}>
        {showList ? '收起部位列表' : '点不准？从部位列表里选'}
      </button>
      {showList && (
        <RegionList selected={b.marks.map((m) => m.regionId)} onPick={(id) => confirmSide(id) && set('marks', [...b.marks, { id: uid(), regionId: id, form: '片状' }])} />
      )}

      <Card title="怎么个疼法？（可多选）">
        {suggestions.length > 0 && (
          <p className="note">
            讲述里提到
            {suggestions.map((s) => (
              <button key={s.quality.id} className="chip small" onClick={() => !b.qualities.includes(s.quality.id) && toggleQuality(s.quality.id)}>
                "{s.matched}" → {s.quality.name}
              </button>
            ))}
            ，对的话点一下。
          </p>
        )}
        <div className="qgrid">
          {PAIN_QUALITIES.map((q) => {
            const on = b.qualities.includes(q.id)
            return (
              <button key={q.id} className={`qcard${on ? ' on' : ''}`} style={{ ['--qc' as string]: q.color }} aria-pressed={on} onClick={() => toggleQuality(q.id)}>
                <PainGlyph quality={q.id} size={52} still={still} />
                <b>{on && '✓ '}{q.name}</b>
                <small>{q.definition}</small>
                <small className="muted">{q.analogy}</small>
              </button>
            )
          })}
          <button className={`qcard none${b.noneMatch ? ' on' : ''}`} aria-pressed={b.noneMatch} onClick={() => onChange({ ...b, noneMatch: !b.noneMatch, qualities: [] })}>
            <span className="none-mark">?</span>
            <b>{b.noneMatch && '✓ '}都不像</b>
            <small>用自己的话说</small>
          </button>
        </div>
        {b.noneMatch && <input value={b.ownWords} onChange={(e) => set('ownWords', e.target.value)} placeholder="是什么感觉？" />}
      </Card>

      <Card title="规律">
        <Field group label="多久疼一次？">
          <Chips options={FREQS} value={(b.frequency as (typeof FREQS)[number]) || null} onChange={(v) => set('frequency', v as string)} />
        </Field>
        <Field group label="每次疼多久？">
          <Chips options={DURATIONS} value={(b.durationEach as (typeof DURATIONS)[number]) || null} onChange={(v) => set('durationEach', v as string)} />
        </Field>
        <Field group label="什么时候明显？">
          <Chips multi options={TIME_WORDS} value={b.timeOfDay} onChange={(v) => set('timeOfDay', v as string[])} />
        </Field>
        <Field group label="做什么时更疼？">
          <Chips multi options={TRIGGER_WORDS} value={b.triggers} onChange={(v) => set('triggers', v as string[])} />
        </Field>
        <Field group label="什么能让它好一点？">
          <Chips multi options={RELIEF_WORDS} value={b.relief} onChange={(v) => set('relief', v as string[])} />
        </Field>
        <Field group label="同时还有别的不舒服吗？">
          <Chips multi options={ACCOMPANY_WORDS} value={b.accompany} onChange={(v) => set('accompany', v as string[])} />
        </Field>
      </Card>
    </>
  )
}

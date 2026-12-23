import { useMemo, useState } from 'react'
import type { Nav } from '../App'
import type { PainEntry, View } from '../types'
import { uid, usePatientData, useStore } from '../store'
import { BODY_REGIONS, REGION_BY_ID, regionLabel, type BodyRegion } from '../data/bodyRegions'
import { PAIN_QUALITIES, QUALITY_BY_ID } from '../data/painQualities'
import { parseNarrative, TRIGGER_WORDS } from '../data/narrative'
import { BodyMap } from '../components/BodyMap'
import { PainGlyph } from '../components/PainGlyph'
import { Card, Chips, Field } from '../components/ui'
import { fmtDate, nowLocal } from '../date'

const ONSETS = ['今天', '两三天', '近一周', '近两周', '近一个月', '一个月以上', '记不清'] as const
const DURATIONS = ['几秒钟', '几分钟', '半小时内', '几个小时', '一直疼', '记不清'] as const
const FREQS = ['偶尔', '每天一两次', '每天多次', '一直不停', '记不清'] as const
const INTENSITY_WORDS = ['不疼', '', '轻微', '', '有点难受', '', '比较疼', '', '很疼', '', '最疼']

type Draft = Omit<PainEntry, 'id' | 'patientId' | 'recordedBy' | 'at'>

const emptyDraft = (regionId: string): Draft => ({
  regionId, qualities: [], noneMatch: false, ownWords: '', intensity: 5, onset: '', durationEach: '', frequency: '', triggers: [],
})

export function PainMark({ nav }: { nav: Nav }) {
  const { state, update } = useStore()
  const { patient, recorder, pains, narratives } = usePatientData()
  const [view, setView] = useState<View>('front')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [showList, setShowList] = useState(false)
  const still = state.staticMode

  // 最近一次讲述里提到的部位、左右和口语痛感，只做提示，不自动写入
  const hint = useMemo(() => {
    const n = [...narratives].sort((a, b) => b.at.localeCompare(a.at))[0]
    return n ? { n, p: parseNarrative(n.symptoms.join('。')) } : null
  }, [narratives])

  const latestByRegion = useMemo(() => {
    const m: Record<string, PainEntry> = {}
    for (const p of [...pains].sort((a, b) => a.at.localeCompare(b.at))) m[p.regionId] = p
    return m
  }, [pains])
  const marks = Object.fromEntries(Object.entries(latestByRegion).map(([k, v]) => [k, v.qualities]))
  if (draft) marks[draft.regionId] = draft.qualities

  const pick = (r: BodyRegion) => {
    // 讲述说右、图上点左时，请本人核对
    const said = hint?.p.regions.find((x) => x.region.part === r.part && x.sideFromText && x.sideFromText !== r.side)
    if (said && !confirm(`刚才讲述里说的是「${said.region.label}」，您现在点的是「${r.label}」。\n\n确定是${r.label}吗？`)) return
    const prev = latestByRegion[r.id]
    setDraft(prev ? { ...prev } : { ...emptyDraft(r.id), onset: matchOnset(hint?.p.onset), triggers: hint?.p.triggers.filter((t) => TRIGGER_WORDS.includes(t)) ?? [] })
    setShowList(false)
  }

  const save = () => {
    if (!draft) return
    const entry: PainEntry = { ...draft, id: uid(), patientId: patient.id, recordedBy: recorder, at: nowLocal() }
    update((s) => ({ ...s, pains: [...s.pains, entry] }))
    setDraft(null)
  }

  const region = draft ? REGION_BY_ID[draft.regionId] : null
  const suggestions = hint?.p.qualitySuggestions ?? []

  return (
    <div className="screen">
      <h1>哪里疼？怎么个疼法？</h1>

      <div className="row between">
        <div className="seg" role="tablist">
          {(['front', 'back'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)} role="tab" aria-selected={view === v}>
              {v === 'front' ? '正面' : '背面'}
            </button>
          ))}
        </div>
        <label className="switch">
          <input type="checkbox" checked={still} onChange={(e) => update((s) => ({ ...s, staticMode: e.target.checked }))} />
          静态图（不动）
        </label>
      </div>

      <div className="body-wrap">
        <BodyMap view={view} marks={marks} activeId={draft?.regionId} onPick={pick} still={still} height={420} />
      </div>
      <button className="link" onClick={() => setShowList((x) => !x)}>
        {showList ? '收起列表' : '点不准？从文字列表里选'}
      </button>
      {showList && (
        <div className="region-list">
          {BODY_REGIONS.filter((r) => r.view === view).map((r) => (
            <button key={r.id} className="chip" onClick={() => pick(r)}>
              {r.label}
            </button>
          ))}
        </div>
      )}

      {draft && region && (
        <Card title={`记录：${regionLabel(region.id, draft.subRegion)}`} extra={<button className="link" onClick={() => setDraft(null)}>取消</button>}>
          {region.subRegions && (
            <Field group label="更具体一点是哪里？">
              <Chips options={region.subRegions} value={draft.subRegion ?? null} onChange={(v) => setDraft({ ...draft, subRegion: v as string })} />
            </Field>
          )}

          <div className="field">
            <span className="field-label">怎么个疼法？（可多选，看动画选最像的）</span>
            {suggestions.length > 0 && (
              <p className="note">
                您讲述时说过
                {suggestions.map((s) => (
                  <button
                    key={s.quality.id}
                    className="chip small"
                    onClick={() => !draft.qualities.includes(s.quality.id) && setDraft({ ...draft, qualities: [...draft.qualities, s.quality.id], noneMatch: false })}
                  >
                    "{s.matched}" → {s.quality.name}？
                  </button>
                ))}
                ，是这个意思就点一下。
              </p>
            )}
            <div className="qgrid">
              {PAIN_QUALITIES.map((q) => {
                const on = draft.qualities.includes(q.id)
                return (
                  <button
                    key={q.id}
                    className={`qcard${on ? ' on' : ''}`}
                    style={{ ['--qc' as string]: q.color }}
                    aria-pressed={on}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        noneMatch: false,
                        qualities: on ? draft.qualities.filter((x) => x !== q.id) : [...draft.qualities, q.id],
                      })
                    }
                  >
                    <PainGlyph quality={q.id} size={52} still={still} />
                    <b>
                      {on && '✓ '}
                      {q.name}
                    </b>
                    <small>{q.definition}</small>
                    <small className="muted">{q.analogy}</small>
                  </button>
                )
              })}
              <button
                className={`qcard none${draft.noneMatch ? ' on' : ''}`}
                aria-pressed={draft.noneMatch}
                onClick={() => setDraft({ ...draft, noneMatch: !draft.noneMatch, qualities: [] })}
              >
                <span className="none-mark">?</span>
                <b>{draft.noneMatch && '✓ '}都不像</b>
                <small>用自己的话说</small>
              </button>
            </div>
            <input
              value={draft.ownWords}
              onChange={(e) => setDraft({ ...draft, ownWords: e.target.value })}
              placeholder={draft.noneMatch ? '请描述一下是什么感觉' : '还想补充的原话（可不填）'}
            />
          </div>

          <Field label={`有多疼？ ${draft.intensity} 分 ${INTENSITY_WORDS[draft.intensity] ? '· ' + INTENSITY_WORDS[draft.intensity] : ''}`} hint="0 分是不疼，10 分是能想到的最疼">
            <input type="range" min={0} max={10} value={draft.intensity} onChange={(e) => setDraft({ ...draft, intensity: Number(e.target.value) })} />
          </Field>
          <Field group label="这次从什么时候开始？">
            <Chips options={ONSETS} value={(draft.onset as (typeof ONSETS)[number]) || null} onChange={(v) => setDraft({ ...draft, onset: v as string })} />
          </Field>
          <Field group label="每次疼多久？">
            <Chips options={DURATIONS} value={(draft.durationEach as (typeof DURATIONS)[number]) || null} onChange={(v) => setDraft({ ...draft, durationEach: v as string })} />
          </Field>
          <Field group label="多久疼一次？">
            <Chips options={FREQS} value={(draft.frequency as (typeof FREQS)[number]) || null} onChange={(v) => setDraft({ ...draft, frequency: v as string })} />
          </Field>
          <Field group label="做什么时更疼？（可多选）">
            <Chips multi options={TRIGGER_WORDS} value={draft.triggers} onChange={(v) => setDraft({ ...draft, triggers: v as string[] })} />
          </Field>

          <button className="btn primary block" onClick={save} disabled={!draft.qualities.length && !draft.noneMatch}>
            保存这个部位
          </button>
          {!draft.qualities.length && !draft.noneMatch && <p className="muted small center">请先选一种疼法，或选"都不像"。</p>}
        </Card>
      )}

      {!draft && (
        <Card title="已记录的部位">
          {Object.values(latestByRegion).length === 0 && <p className="muted">还没有记录，点上面人体图开始。</p>}
          <ul className="plain">
            {Object.values(latestByRegion).map((p) => (
              <li key={p.id} className="pain-row" onClick={() => pick(REGION_BY_ID[p.regionId])}>
                <span className="glyphs">
                  {p.qualities.map((q) => (
                    <PainGlyph key={q} quality={q} size={34} still={still} />
                  ))}
                </span>
                <span>
                  <b>{regionLabel(p.regionId, p.subRegion)}</b>
                  <small>
                    {p.noneMatch ? `都不像：${p.ownWords}` : p.qualities.map((q) => QUALITY_BY_ID[q].name).join('、')} · {p.intensity}分 · {p.onset || '时间未填'}
                  </small>
                  <small className="muted">
                    {fmtDate(p.at)} · {p.recordedBy}
                  </small>
                </span>
              </li>
            ))}
          </ul>
          <button className="btn block" onClick={() => nav('checkin')}>
            完成，去今日记录
          </button>
        </Card>
      )}
    </div>
  )
}

function matchOnset(onset: string | null | undefined): string {
  if (!onset) return ''
  if (/两.?(星期|周)|半个?月/.test(onset)) return '近两周'
  if (/一.?(星期|周)|七天|几天/.test(onset)) return '近一周'
  if (/[二两三]天/.test(onset)) return '两三天'
  if (/^(最近|近|这)?一个?月/.test(onset)) return '近一个月'
  if (/月|年/.test(onset)) return '一个月以上'
  return ''
}

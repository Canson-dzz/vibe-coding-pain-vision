import { useState } from 'react'
import type { Nav } from '../App'
import type { ActivityLevel, BodyState, Change, Entry, Tension, WoundWidth } from '../types'
import { uid, useEpisode, useStore } from '../store'
import { addDays, fmtDate, nowLocal, nowTime, today, weekday } from '../date'
import { bodyAsOf, describeBody, isWound } from '../data/journey'
import { BodyEditor, bodyComplete, emptyBody } from '../components/BodyEditor'
import { PhotoPicker } from '../components/Photos'
import { Card, Chips, Field } from '../components/ui'

const CHANGES: Change[] = ['好些', '差不多', '更疼']
const LEVELS: ActivityLevel[] = ['轻松', '有点疼', '很疼', '做不了']
const WIDTHS: WoundWidth[] = ['没变宽', '有点变宽', '明显变宽']
const TENSIONS: Tension[] = ['没有', '有一点', '明显']
const INTENSITY_WORDS = ['不疼', '几乎不疼', '轻微', '有点疼', '有点难受', '比较疼', '挺疼', '很疼', '非常疼', '疼得受不了', '最疼']

type Draft = Omit<Entry, 'id' | 'episodeId' | 'recordedBy' | 'createdAt'>

/** 记一条：任意一天的留言、照片、疼痛强度；位置/性质有变化时附带身体图 */
export function EntryEditor({ nav, episodeId, entryId, date }: { nav: Nav; episodeId: string; entryId?: string; date?: string }) {
  const { state, update } = useStore()
  const { episode, entries } = useEpisode(episodeId)
  const existing = entries.find((e) => e.id === entryId)
  const t = today()
  const [d, setD] = useState<Draft>(() => {
    if (existing) return existing
    const prev = [...entries].reverse().find((e) => e.activity)
    return {
      date: date ?? t, time: date && date !== t ? undefined : nowTime(), text: '', photos: [], noPain: false, intensity: null, change: null,
      activity: prev?.activity ?? '', activityLevel: null, attacks: null, body: null, width: null, tension: null, tags: [],
    }
  })
  const [hurt, setHurt] = useState<'yes' | 'no' | null>(existing ? (existing.noPain ? 'no' : existing.intensity !== null ? 'yes' : null) : null)
  const [timeTouched, setTimeTouched] = useState(!!existing?.time)
  const [newTag, setNewTag] = useState('')
  if (!episode) return <div className="screen">找不到这次病程。</div>
  const wound = isWound(episode)
  const tags = d.tags ?? []
  const tagOptions = [...new Set([...(episode.customTags ?? []), ...tags])]
  const addTag = () => {
    const tg = newTag.trim()
    if (tg && !tags.includes(tg)) set('tags', [...tags, tg])
    setNewTag('')
  }

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  // 改到别的日子时，自动填的"现在几点"不再成立，清空（用户手动填过的保留）
  const pickDate = (v: string) => setD((x) => ({ ...x, date: v, time: timeTouched ? x.time : v === t ? nowTime() : undefined }))
  // 补记早于第一次标记的日子时，也带入已有标记（同一个病程，位置通常相同）
  const others = entries.filter((e) => e.id !== existing?.id)
  const previousBody = bodyAsOf(others, d.date) ?? bodyAsOf(others)
  const episodic = !!previousBody && /偶尔|每周|两周/.test(previousBody.body.frequency)
  const openBody = () => {
    const base: BodyState = previousBody ? structuredClone(previousBody.body) : emptyBody()
    base.marks = base.marks.map((m) => ({ ...m, id: uid() }))
    set('body', base)
  }
  const sameDay = entries.filter((e) => e.date === d.date && e.id !== existing?.id)
  const beforeStart = d.date < episode.startDate
  const hasContent = d.text.trim() || d.photos.length || hurt !== null || d.body || d.width || d.tension || tags.length
  const bodyOk = !d.body || bodyComplete(d.body)

  const save = () => {
    const entry: Entry = {
      ...d,
      noPain: hurt === 'no',
      intensity: hurt === 'no' ? 0 : hurt === 'yes' ? d.intensity ?? 3 : null,
      attacks: hurt === 'no' && episodic ? 0 : episodic ? d.attacks ?? 1 : null,
      change: hurt === 'yes' ? d.change : null,
      activityLevel: hurt === 'no' ? (d.activity ? '轻松' : null) : d.activityLevel,
      id: existing?.id ?? uid(), episodeId, recordedBy: existing?.recordedBy ?? state.recorder, createdAt: existing?.createdAt ?? nowLocal(),
    }
    // 新写的标签记到这次病程的常用标签里，下次直接点
    const fresh = tags.filter((tg) => !(episode.customTags ?? []).includes(tg))
    update((s) => ({
      ...s,
      // 补记的日子早于开始日期时，把开始日期提前
      episodes: s.episodes.map((x) =>
        x.id === episodeId ? { ...x, startDate: beforeStart ? d.date : x.startDate, customTags: fresh.length ? [...(x.customTags ?? []), ...fresh] : x.customTags } : x,
      ),
      entries: existing ? s.entries.map((x) => (x.id === existing.id ? entry : x)) : [...s.entries, entry],
    }))
    nav.back()
  }

  const remove = () => {
    if (!existing || !confirm(`删除${fmtDate(existing.date)}这条记录？`)) return
    update((s) => ({ ...s, entries: s.entries.filter((x) => x.id !== existing.id) }))
    nav.back()
  }

  return (
    <div className="screen with-actions">
      <h1>{existing ? '这条记录' : '记一条'}</h1>
      <p className="muted">{episode.title}</p>

      <Card>
        <Field group label="哪一天的事？">
          <div className="chips">
            {[['今天', t], ['昨天', addDays(t, -1)], ['前天', addDays(t, -2)]].map(([l, v]) => (
              <button key={l} className={`chip${d.date === v ? ' on' : ''}`} onClick={() => pickDate(v)} aria-pressed={d.date === v}>{l}</button>
            ))}
            <input type="date" value={d.date} max={t} onChange={(e) => e.target.value && pickDate(e.target.value)} aria-label="选择日期" style={{ width: 'auto' }} />
            <input type="time" value={d.time ?? ''} onChange={(e) => (setTimeTouched(true), set('time', e.target.value || undefined))} aria-label="时间（可不填）" style={{ width: 'auto' }} />
          </div>
          <small className="field-hint">
            {fmtDate(d.date)} {weekday(d.date)}
            {sameDay.length > 0 && ` · 这天已有 ${sameDay.length} 条，这条会排在一起`}
            {beforeStart && ` · 早于开始日期 ${fmtDate(episode.startDate)}，保存后开始日期改为这天`}
          </small>
        </Field>
      </Card>

      <Card title="这天怎么样？">
        <textarea rows={3} value={d.text} onChange={(e) => set('text', e.target.value)}
          placeholder={wound ? '比如：笑的时候拉着；换了减张贴；有点痒、发红' : '比如：翻身的时候很疼；变成刺痛了；休息半天好些了'} aria-label="留言" />
        <PhotoPicker photos={d.photos} onChange={(p) => set('photos', p)} />
        {wound && (
          <>
            <Field group label="伤口 / 疤痕宽不宽？">
              <Chips options={WIDTHS} value={d.width ?? null} onChange={(v) => set('width', d.width === v ? null : (v as WoundWidth))} />
            </Field>
            <Field group label="有没有拉扯感？">
              <Chips options={TENSIONS} value={d.tension ?? null} onChange={(v) => set('tension', d.tension === v ? null : (v as Tension))} />
            </Field>
          </>
        )}
        {wound && <span className="field-label">疼不疼（可不填）</span>}
        <div className="seg two" role="radiogroup" aria-label="这天疼不疼">
          <button role="radio" aria-checked={hurt === 'no'} className={hurt === 'no' ? 'on' : ''} onClick={() => setHurt(hurt === 'no' ? null : 'no')}>☀ 没疼</button>
          <button role="radio" aria-checked={hurt === 'yes'} className={hurt === 'yes' ? 'on' : ''} onClick={() => (setHurt(hurt === 'yes' ? null : 'yes'), d.intensity === null && set('intensity', 3))}>有疼</button>
        </div>
        {hurt === 'yes' && (
          <>
            <label className="field">
              <span className="field-label">最疼的时候 {d.intensity ?? 3} 分 · {INTENSITY_WORDS[d.intensity ?? 3]}</span>
              <input type="range" min={1} max={10} value={d.intensity ?? 3} onChange={(e) => set('intensity', Number(e.target.value))} />
            </label>
            {episodic && (
              <div className="field">
                <span className="field-label">这天发作了几次？</span>
                <div className="stepper">
                  <button onClick={() => set('attacks', Math.max(1, (d.attacks ?? 1) - 1))} aria-label="减少">−</button>
                  <b>{d.attacks ?? 1}</b>
                  <button onClick={() => set('attacks', (d.attacks ?? 1) + 1)} aria-label="增加">＋</button>
                </div>
              </div>
            )}
            <Field group label="和之前比">
              <Chips options={CHANGES} value={d.change} onChange={(v) => set('change', v as Change)} />
            </Field>
            <Field group label={`${d.activity || '日常活动'}的时候`}>
              <Chips options={LEVELS} value={d.activityLevel} onChange={(v) => set('activityLevel', v as ActivityLevel)} />
              <input value={d.activity} onChange={(e) => set('activity', e.target.value)} placeholder="换一个动作，如：翻身、下楼、梳头" aria-label="用来比较的动作" />
            </Field>
          </>
        )}
        <Field group label="标签（可多选，也可以自己加）">
          {tagOptions.length > 0 && <Chips multi options={tagOptions} value={tags} onChange={(v) => set('tags', v as string[])} />}
          <div className="row">
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()} placeholder={wound ? '如：戴了减张器' : '如：熬夜了、下雨天'} aria-label="新标签" />
            <button className="btn small" disabled={!newTag.trim()} onClick={addTag}>加标签</button>
          </div>
        </Field>
      </Card>

      {d.body ? (
        <Card title={wound ? '位置或情况有变化' : '位置或疼法有变化'} extra={<button className="link" onClick={() => set('body', null)}>不改了</button>}>
          <p className="muted small">{previousBody ? `已带入${fmtDate(previousBody.entry.date)}的记录，只改变化的地方。` : '在人体上标出这次的位置。'}</p>
          <BodyEditor value={d.body} onChange={(b) => set('body', b)} intensity={d.intensity ?? 3} focusRegion={d.body.marks[0]?.regionId} />
        </Card>
      ) : (
        <button className="btn block outline" onClick={openBody}>
          ◎ {wound ? '位置或情况变了？在人体上改' : '位置或疼法变了？在人体上改'}
          {previousBody && <small>上次：{describeBody(previousBody.body).where}{!wound && ` · ${describeBody(previousBody.body).how}`}</small>}
        </button>
      )}

      {existing && <button className="link danger center-block" onClick={remove}>删除这条记录</button>}

      <div className="actions">
        <button className="btn primary" disabled={!hasContent || !bodyOk} onClick={save}>
          保存
        </button>
        {!bodyOk && <p className="muted small center">身体图还缺：{d.body && !(d.body.marks.length || d.body.strokes.length) ? '位置' : '疼法'}</p>}
      </div>
    </div>
  )
}

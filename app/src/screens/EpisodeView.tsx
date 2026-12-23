import { useMemo, useState } from 'react'
import type { Nav } from '../App'
import type { Entry, EpisodeKind, EpisodeStatus } from '../types'
import { uid, useEpisode, useStore } from '../store'
import { addDays, diffDays, fmtDate, relDay, today, weekday } from '../date'
import { bodyAsOf, buildDays, describeBody, gapBetween, isWound, painSeries, periodSummary, phaseRanges, stageIndex, STAGES, statusSentence, woundAsOf, woundWords, type DayGroup, type DayItem } from '../data/journey'
import { QUALITY_BY_ID } from '../data/painQualities'
import { Body3D, type DisplayMark } from '../components/Body3D'
import { PainGlyph } from '../components/PainGlyph'
import { PhotoStrip } from '../components/Photos'
import { DailyBars, WoundStrip } from '../components/Trend'
import { Card, Tag } from '../components/ui'

const RANGES = [30, 90, 0] as const
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

export function EpisodeView({ nav, id }: { nav: Nav; id: string }) {
  const { state, update } = useStore()
  const { episode: e, entries, visits, meds } = useEpisode(id)
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const t = today()
  const days = useMemo(() => (e ? buildDays(e, entries, visits, meds) : []), [e, entries, visits, meds])
  if (!e) return <div className="screen">找不到这次病程。</div>

  const closed = e.status === '已痊愈' || e.status === '已结束'
  const end = e.endDate ?? t
  const total = diffDays(e.startDate, end) + 1
  const stage = stageIndex(e, visits, meds)
  const latest = bodyAsOf(entries)
  // 伤口不显示疼法图标，只标位置
  const marks: DisplayMark[] = latest ? latest.body.marks.map((m) => ({ ...m, quality: isWound(e) ? undefined : latest.body.qualities[0], intensity: latest.entry.intensity ?? 5 })) : []
  const from = range === 0 || addDays(end, -(range - 1)) < e.startDate ? e.startDate : addDays(end, -(range - 1))
  const series = painSeries(entries, from, end)
  const status = statusSentence(entries, Math.min(14, total), end)
  const wound = isWound(e)
  const phases = phaseRanges(e)
  const lastWound = woundAsOf(entries)
  // 伤口病程只在区间里真有疼痛时才画疼痛图
  const hasPain = series.points.some((p) => (p.value ?? 0) > 0)
  // 伤口每天一格：同一天多条取最后一条
  const woundDays: { date: string; width?: Entry['width']; tension?: Entry['tension'] }[] = []
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const day = entries.filter((x) => x.date === d && (x.width || x.tension)).at(-1)
    woundDays.push({ date: d, width: day?.width, tension: day?.tension })
  }
  const recentWound = entries.filter((x) => x.date >= addDays(end, -13) && (x.width || x.tension))

  const newPhase = () => {
    const name = prompt('新阶段叫什么？（如：拆线后护理、减张防疤、换药期）')?.trim()
    if (!name) return
    const start = prompt('从哪天开始？（YYYY-MM-DD）', t)?.trim()
    if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return
    update((st) => ({ ...st, episodes: st.episodes.map((x) => (x.id === e.id ? { ...x, phases: [...(x.phases ?? []), { id: uid(), name, start }] } : x)) }))
  }
  const setKind = (kind: EpisodeKind) => update((st) => ({ ...st, episodes: st.episodes.map((x) => (x.id === e.id ? { ...x, kind } : x)) }))

  // 点阶段条最后两格即可更新状态；点前面的格子恢复"进行中"
  const setStatus = (s: EpisodeStatus) => {
    if (s === e.status) return
    const ending = s === '已痊愈' || s === '已结束'
    if (ending && !confirm(`标记为「${s}」？之后仍可查看，也能改回进行中。`)) return
    update((st) => ({ ...st, episodes: st.episodes.map((x) => (x.id === e.id ? { ...x, status: s, endDate: ending ? x.endDate ?? t : undefined } : x)) }))
  }
  const onStage = (i: number) => setStatus(i === 5 ? '已痊愈' : i === 4 ? '好转中' : '进行中')

  const addEntry = (date?: string) => nav.go({ name: 'entry', episodeId: e.id, date })

  // 有阶段时按阶段分组，否则按月分组；早于近两个月的月份默认折叠
  const groupKey = (date: string) => (phases.length ? (phases.find((r) => date >= r.from && date <= r.to) ?? (date < phases[0].from ? null : phases.at(-1)!))?.phase.id ?? 'before' : date.slice(0, 7))
  const months = new Map<string, DayGroup[]>()
  for (const d of days) months.set(groupKey(d.date), [...(months.get(groupKey(d.date)) ?? []), d])
  const monthKeys = [...months.keys()]
  const openFrom = addDays(t, -62).slice(0, 7)
  const groupTitle = (k: string) => {
    const r = phases.find((x) => x.phase.id === k)
    if (r) return <><b>{r.phase.name}</b> <span className="muted">{fmtDate(r.from)}–{r.current ? '至今' : fmtDate(r.to)}</span></>
    if (k === 'before') return <b>阶段开始前</b>
    const [y, m] = k.split('-')
    return <b>{y !== t.slice(0, 4) ? `${y}年` : ''}{Number(m)}月</b>
  }

  return (
    <div className="screen episode">
      <div className="ep-head">
        <h1>{e.title}</h1>
        <p className="muted">
          {fmtDate(e.startDate)}开始 · {closed ? `${fmtDate(end)}${e.status === '已痊愈' ? '好了' : '结束记录'} · 共 ${total} 天` : `第 ${total} 天`} · 记录 {new Set(entries.map((x) => x.date)).size} 天
        </p>
      </div>

      {phases.length > 0 && (
        <ol className="phases" aria-label="这次病程的阶段">
          {phases.map((r) => (
            <li key={r.phase.id} className={r.current ? 'now' : ''}>
              <b>{r.phase.name}</b>
              {md(r.from)}–{r.current ? '今' : md(r.to)}
              <small>{diffDays(r.from, r.to) + 1} 天{r.current ? ' · 现在' : ''}</small>
            </li>
          ))}
        </ol>
      )}
      {phases.length > 0 && (
        <div className="row between">
          {!closed ? <button className="link small" onClick={newPhase}>＋ 进入新阶段</button> : <span />}
          <span className="row">
            {(['进行中', '好转中', '已痊愈'] as const).map((st) => (
              <button key={st} className={`chip small${e.status === st ? ' on' : ''}`} onClick={() => setStatus(st)} aria-pressed={e.status === st}>{st}</button>
            ))}
          </span>
        </div>
      )}

      {phases.length === 0 && <ol className="stages" aria-label="病程阶段，点「好转」「痊愈」可更新状态">
        {STAGES.map((s, i) => (
          <li key={s} className={i < stage ? 'done' : i === stage ? 'now' : ''}>
            {i >= 4 || (stage >= 4 && i < 4) ? (
              <button onClick={() => onStage(i)} aria-pressed={i === stage}>
                <span className="dot" />
                {s}
              </button>
            ) : (
              <>
                <span className="dot" />
                {s}
              </>
            )}
          </li>
        ))}
      </ol>}
      {phases.length === 0 && !closed && <button className="link small" onClick={newPhase}>＋ 分阶段记录（如 术后 / 拆线后 / 康复期）</button>}

      <Card title={wound ? '位置与伤口近况' : '最近的位置与疼法'} extra={latest && <small className="muted">{fmtDate((lastWound && lastWound.date > latest.entry.date ? lastWound : latest.entry).date)}</small>}>
        {latest ? (
          <>
            <Body3D marks={marks} strokes={latest.body.strokes} notes={latest.body.notes} height={290} still={state.staticMode} focusRegion={latest.body.marks[0]?.regionId} controls={false} />
            {wound && lastWound && (
              <div className="glyph-row">
                {woundWords(lastWound).map((w) => <Tag key={w.text} tone={w.tone}>{w.text}</Tag>)}
                {lastWound.tags?.map((tg) => <span key={tg} className="etag">{tg}</span>)}
              </div>
            )}
            <div className="glyph-row">
              {!wound && latest.body.qualities.map((q) => (
                <span key={q} className="qtag"><PainGlyph quality={q} size={28} still={state.staticMode} />{QUALITY_BY_ID[q].name}</span>
              ))}
            </div>
            <p className="muted small">
              {wound
                ? `${describeBody(latest.body).where}${lastWound ? ` · 最近记录 ${fmtDate(lastWound.date)}` : ''}`
                : <>{describeBody(latest.body).where} · {latest.body.frequency || '频次未填'} · 每次 {latest.body.durationEach || '未填'}
                  {latest.body.triggers.length > 0 && ` · ${latest.body.triggers.join('、')}时加重`}</>}
            </p>
          </>
        ) : (
          <p className="muted">还没有在人体上标记。</p>
        )}
      </Card>

      <div className="actions-grid">
        <button className="primary" onClick={() => addEntry()} disabled={closed}><span>✎</span>记一条</button>
        <button onClick={() => nav.go({ name: 'visit', episodeId: e.id })}><span>✚</span>记就诊</button>
        <button onClick={() => nav.go({ name: 'meds', episodeId: e.id })}><span>💊</span>用药 {meds.filter((m) => m.active).length || ''}</button>
        <button onClick={() => nav.go({ name: 'doctor', episodeId: e.id })}><span>▤</span>给医生看</button>
      </div>

      <Card
        title={wound ? '伤口变化' : '疼痛变化'}
        extra={
          <div className="seg small">
            {RANGES.map((r) => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r ? `${r}天` : '全程'}</button>
            ))}
          </div>
        }
      >
        {wound && <WoundStrip days={woundDays} />}
        {wound && <p>{recentWound.length ? `近两周：${periodSummary(recentWound)}。` : '近两周没有伤口记录。'}</p>}
        {(!wound || hasPain) && (
          <>
            {wound && <p className="muted small">疼痛</p>}
            <DailyBars data={series.points} unit={series.unit} />
            {!closed && !wound && <p className={status.enough ? '' : 'muted'}>{status.text}</p>}
          </>
        )}
      </Card>

      <section className="journey">
        <h2>这次的全过程 <small className="muted inline">最近的在上面</small></h2>
        {[...monthKeys].reverse().map((mk) => {
          const groups = [...months.get(mk)!].reverse()
          const past = groups.filter((g) => !g.future)
          const monthEntries = past.flatMap((g) => g.items.filter((it): it is Extract<DayItem, { kind: 'entry' }> => it.kind === 'entry').map((it) => it.entry))
          const ph = phases.find((x) => x.phase.id === mk)
          const phMeds = ph ? meds.filter((m) => m.startDate <= ph.to && (m.stoppedOn ?? '9999') >= ph.from && !m.replacedBy).map((m) => m.name) : []
          return (
            <details key={mk} className="month" open={phases.length ? true : mk >= openFrom || groups.some((g) => g.future)}>
              <summary>
                {groupTitle(mk)}
                {monthEntries.length > 0 && <span className="muted"> · {periodSummary(monthEntries)}</span>}
              </summary>
              {ph && (ph.phase.note || phMeds.length > 0) && (
                <p className="phase-note">{ph.phase.note}{ph.phase.note && phMeds.length ? '。' : ''}{phMeds.length ? `用到：${phMeds.join('、')}` : ''}</p>
              )}
              <ol>
                {groups.map((g, gi) => {
                  // 倒序：下面一格是更早的一天
                  const older = groups[gi + 1]
                  const gap = older && !g.future ? gapBetween(older.date, g.date) : null
                  const showToday = !closed && g.future && !!older && !older.future
                  return (
                    <li key={g.date} className="day-wrap">
                      <DayBlock g={g} start={e.startDate} story={e.story} startLabel={wound ? '开始记录' : '开始不舒服'} onAdd={closed || g.future ? undefined : () => addEntry(g.date)} onOpen={(it) => openItem(it)} />
                      {showToday && <div className="today-line"><span>今天 · {fmtDate(t)}</span></div>}
                      {gap && (
                        <button className="gap" onClick={() => addEntry(gap.from)}>
                          {fmtDate(gap.from)}–{fmtDate(gap.to)} 没有记录（{gap.days} 天）· 补记
                        </button>
                      )}
                    </li>
                  )
                })}
              </ol>
            </details>
          )
        })}
        {!closed && !days.some((g) => g.future) && <p className="muted small center">记就诊时填"下次复诊"，会作为计划出现在时间线最上面。</p>}
      </section>

      <Card title="记录方式">
        <div className="seg two" role="radiogroup" aria-label="记录方式">
          {(['疼痛', '伤口'] as const).map((k) => (
            <button key={k} role="radio" aria-checked={(e.kind ?? '疼痛') === k} className={(e.kind ?? '疼痛') === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === '疼痛' ? '以疼痛为主' : '伤口 / 疤痕（宽不宽、拉扯感）'}
            </button>
          ))}
        </div>
      </Card>

      {(e.history.length > 0 || e.uncertain.length > 0) && (
        <Card title="其他信息">
          {e.history.length > 0 && <p>提及的经历：{e.history.join('；')}（与本次的关系由医生判断）</p>}
          {e.uncertain.length > 0 && <p className="muted">不确定的：{e.uncertain.join('；')}</p>}
        </Card>
      )}
      {!closed && (
        <button className="link muted center-block" onClick={() => setStatus('已结束')}>不再跟踪这次病程</button>
      )}
    </div>
  )

  function openItem(it: DayItem) {
    if (!e) return
    if (it.kind === 'entry') nav.go({ name: 'entry', episodeId: e.id, entryId: it.entry.id })
    else if (it.kind === 'visit') nav.go({ name: 'visit', episodeId: e.id, visitId: it.visit.id })
    else if (it.kind === 'next_visit') nav.go({ name: 'visit', episodeId: e.id })
    else if (it.kind.startsWith('med')) nav.go({ name: 'meds', episodeId: e.id })
  }
}

function DayBlock({ g, start, story, startLabel, onAdd, onOpen }: { g: DayGroup; start: string; story?: string; startLabel: string; onAdd?: () => void; onOpen: (it: DayItem) => void }) {
  const isStart = g.date === start
  return (
    <div className={`day${g.future ? ' future' : ''}`}>
      <div className="day-head">
        <span className="day-date">
          <b>{g.future ? relDay(g.date) : fmtDate(g.date)}</b> {weekday(g.date)} · 第{diffDays(start, g.date) + 1}天
        </span>
        {onAdd && (
          <button className="day-add" onClick={onAdd} aria-label={`给${fmtDate(g.date)}补充记录`}>＋</button>
        )}
      </div>
      {isStart && (
        <div className="day-item start">
          ● {startLabel}
          {story && <small>"{story}"</small>}
        </div>
      )}
      {g.items.map((it, i) => (
        <DayRow key={i} it={it} onOpen={() => onOpen(it)} />
      ))}
    </div>
  )
}

function DayRow({ it, onOpen }: { it: DayItem; onOpen: () => void }) {
  switch (it.kind) {
    case 'entry':
      return <EntryRow e={it.entry} first={it.first} onOpen={onOpen} />
    case 'visit':
      return (
        <button className="day-item visit" onClick={onOpen}>
          <b>✚ {it.visit.hospital} {it.visit.department}</b>
          <small>诊断原文"{it.visit.diagnosisText || '未填'}"{it.visit.advice && ` · ${it.visit.advice}`}</small>
          {it.visit.docs.length > 0 && <small className="muted">材料 {it.visit.docs.length} 份</small>}
        </button>
      )
    case 'next_visit':
      return (
        <button className="day-item plan" onClick={onOpen}>
          <b>✚ {it.visit.department}复诊 <Tag tone="muted">计划</Tag></b>
          <small>{it.visit.hospital}{it.visit.doctor && ` · ${it.visit.doctor}`}</small>
        </button>
      )
    case 'med_start':
      return (
        <button className="day-item med" onClick={onOpen}>
          💊 {it.med.version > 1 ? '调整' : '开始用'}「{it.med.name}」<small>{it.med.dose}{it.med.doseUnit} · {it.med.frequency}{it.med.timing && ` · ${it.med.timing}`}{it.med.courseDays ? ` · ${it.med.courseDays}天` : ''}</small>
        </button>
      )
    case 'med_stop':
      return <button className="day-item med" onClick={onOpen}>⏹ 停用「{it.med.name}」</button>
    case 'med_end':
      return <button className="day-item med plan-soft" onClick={onOpen}>⏱「{it.med.name}」疗程结束<small>是否继续请按医嘱</small></button>
    case 'end':
      return <div className="day-item end">✔ {it.episode.status === '已痊愈' ? '好了，结束记录' : '结束记录'}</div>
  }
}

function EntryRow({ e, first, onOpen }: { e: Entry; first: boolean; onOpen: () => void }) {
  const pain = e.noPain ? <Tag tone="ok">没疼</Tag> : e.intensity !== null ? <Tag tone={e.intensity >= 7 ? 'bad' : e.intensity >= 4 ? 'warn' : 'muted'}>{e.intensity}/10</Tag> : null
  const meta = [e.change && `比之前${e.change}`, e.activityLevel && e.activity && !e.noPain && `${e.activity}${e.activityLevel}`, e.attacks ? `发作${e.attacks}次` : null].filter(Boolean).join(' · ')
  const quiet = !e.text && !e.photos.length && !e.body && !e.width && !e.tension && !e.tags?.length
  const ww = woundWords(e)
  // 外层用 div：照片缩略图本身是按钮，不能嵌套在按钮里
  return (
    <div className={`day-item entry${quiet ? ' quiet' : ''}`}>
      <button className="entry-main" onClick={onOpen}>
        <span className="entry-top">
          {pain}
          {ww.map((w) => <Tag key={w.text} tone={w.tone}>{w.text}</Tag>)}
          {meta && <small>{meta}</small>}
          <small className="muted by">{e.time ? e.time + ' · ' : ''}{e.recordedBy}</small>
        </span>
        {e.text && <span className="entry-text">{e.text}</span>}
        {e.tags && e.tags.length > 0 && <span className="etags">{e.tags.map((tg) => <span key={tg} className="etag">{tg}</span>)}</span>}
        {e.body && (
          <span className="entry-body">
            ◎ {first ? '标记位置' : '位置/疼法更新'}：{describeBody(e.body).where} · {describeBody(e.body).how}
            {e.body.notes.length > 0 && ` · 标注"${e.body.notes.map((n) => n.text).join('、')}"`}
          </span>
        )}
      </button>
      <PhotoStrip photos={e.photos} />
    </div>
  )
}

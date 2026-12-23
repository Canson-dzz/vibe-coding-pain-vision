import type { Nav } from '../App'
import type { Episode } from '../types'
import { byEntryTime, useCurrentPatient, useStore } from '../store'
import { addDays, diffDays, fmtDate, relDay, today } from '../date'
import { bodyAsOf, buildDays, describeBody, isWound, nextPlanned, painSeries, phaseOf, woundAsOf, woundWords } from '../data/journey'
import { todayTasks } from '../data/tasks'
import { PainGlyph } from '../components/PainGlyph'
import { Sparkline } from '../components/Trend'
import { Tag } from '../components/ui'

const STATUS_TONE = { 进行中: 'warn', 好转中: 'ok', 已痊愈: 'muted', 已结束: 'muted' } as const

export function Home({ nav }: { nav: Nav }) {
  const { state } = useStore()
  const patient = useCurrentPatient()
  const eps = state.episodes.filter((e) => e.patientId === patient.id).sort((a, b) => b.startDate.localeCompare(a.startDate))
  const active = eps.filter((e) => e.status === '进行中' || e.status === '好转中')
  const past = eps.filter((e) => !active.includes(e))
  const pending = todayTasks(state).filter((x) => !x.done)

  return (
    <div className="screen">
      <button className="hero-btn" onClick={() => nav.go({ name: 'new' })}>
        <span className="hero-mic" aria-hidden>＋</span>
        <span>
          记录新的不舒服
          <small>说一说，再在人体上标出来</small>
        </span>
      </button>

      {pending.length > 0 && (
        <button className="today-strip" onClick={() => nav.go({ name: 'today' })}>
          <b>今天还有 {pending.length} 件事</b>
          <span>{pending.slice(0, 2).map((x) => (x.kind === 'dose' ? `${x.time} 吃药` : x.kind === 'visit' ? `${x.time}复诊` : `${x.episodeTitle}记一下`)).join('、')}{pending.length > 2 ? '…' : ''}</span>
          <span className="go">›</span>
        </button>
      )}

      <h2>正在经历（{active.length}）</h2>
      {active.length === 0 && <p className="muted">没有进行中的不舒服。</p>}
      {active.map((e) => <EpisodeCard key={e.id} e={e} onOpen={() => nav.go({ name: 'episode', id: e.id })} />)}

      {past.length > 0 && (
        <>
          <h2>已经结束（{past.length}）</h2>
          {past.map((e) => <EpisodeCard key={e.id} e={e} onOpen={() => nav.go({ name: 'episode', id: e.id })} compact />)}
        </>
      )}
      <p className="foot muted">示例数据均为虚构。3D 人体模型 "Male base muscular anatomy" by CharacterZone，CC BY 4.0。</p>
    </div>
  )
}

function EpisodeCard({ e, onOpen, compact }: { e: Episode; onOpen: () => void; compact?: boolean }) {
  const { state } = useStore()
  const t = today()
  const entries = state.entries.filter((x) => x.episodeId === e.id).sort(byEntryTime)
  const visits = state.visits.filter((v) => v.episodeId === e.id)
  const meds = state.meds.filter((m) => m.episodeId === e.id)
  const latest = bodyAsOf(entries)
  const end = e.endDate ?? t
  const days = diffDays(e.startDate, end) + 1
  const next = nextPlanned(buildDays(e, entries, visits, meds))
  const lastEntry = entries.at(-1)
  const wound = isWound(e)
  const lastWound = wound ? woundAsOf(entries) : null
  const phase = phaseOf(e, end)

  return (
    <button className={`ep-card${compact ? ' compact' : ''}`} onClick={onOpen}>
      <div className="ep-top">
        <span className="ep-glyph">{latest?.body.qualities[0] ? <PainGlyph quality={latest.body.qualities[0]} size={44} still={state.staticMode || compact} /> : '？'}</span>
        <span className="ep-main">
          <b>{e.title}</b>
          <small>{fmtDate(e.startDate)}起 · {e.endDate ? `共 ${days} 天` : `第 ${days} 天`}{phase ? ` · ${phase.phase.name}` : ''}{visits.length ? ` · 就诊 ${visits.filter((v) => v.date <= t).length} 次` : ' · 未就诊'}</small>
          {latest && <small className="muted">{describeBody(latest.body).where}{lastWound ? ` · ${woundWords(lastWound).map((w) => w.text).join('、')}` : ''}</small>}
        </span>
        <Tag tone={STATUS_TONE[e.status]}>{e.status}</Tag>
      </div>
      {!compact && (
        <div className="ep-bottom">
          <span className="ep-spark">
            {wound ? <span className="etags">{(lastWound ? woundWords(lastWound) : []).map((w) => <Tag key={w.text} tone={w.tone}>{w.text}</Tag>)}</span>
              : <Sparkline data={painSeries(entries, addDays(end, -27), end).points} width={130} height={30} />}
            <small className="muted">近4周 · 最近记录{lastEntry ? relDay(lastEntry.date) : '无'}</small>
          </span>
          {next ? (
            <span className="ep-next">
              <small className="muted">接下来</small>
              <b>{relDay(next.date)}</b>{' '}
              {next.item.kind === 'next_visit' ? `${next.item.visit.department}复诊` : next.item.kind === 'med_end' ? `${next.item.med.name}疗程结束` : ''}
            </span>
          ) : (
            <span className="ep-next muted small">暂无计划</span>
          )}
        </div>
      )}
    </button>
  )
}

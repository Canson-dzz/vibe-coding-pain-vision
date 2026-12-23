import { useState } from 'react'
import type { Nav } from '../App'
import { useCurrentPatient, useStore } from '../store'
import { Card } from '../components/ui'
import { CareCalendar } from '../components/CareCalendar'

/** 日历：当前家人的所有病程放在一张月历上，可按病程筛选 */
export function CalendarView({ nav }: { nav: Nav }) {
  const { state } = useStore()
  const patient = useCurrentPatient()
  const eps = state.episodes
    .filter((e) => e.patientId === patient.id)
    .sort((a, b) => Number(!!a.endDate) - Number(!!b.endDate) || b.startDate.localeCompare(a.startDate))
  const [pick, setPick] = useState<string | null>(null)
  const chosen = eps.filter((e) => (pick ? e.id === pick : !e.endDate))
  const single = pick ? eps.find((e) => e.id === pick) : undefined

  return (
    <div className="screen">
      <h1>日历</h1>
      <div className="chips" role="radiogroup" aria-label="看哪些病程">
        <button className={`chip small${!pick ? ' on' : ''}`} aria-pressed={!pick} onClick={() => setPick(null)}>进行中的全部</button>
        {eps.map((e) => (
          <button key={e.id} className={`chip small${pick === e.id ? ' on' : ''}`} aria-pressed={pick === e.id} onClick={() => setPick(e.id)}>
            {e.title}{e.endDate ? '（已结束）' : ''}
          </button>
        ))}
      </div>
      {chosen.length === 0 ? (
        <p className="muted">没有进行中的病程。上面可以选一个已结束的看看。</p>
      ) : (
        <Card>
          <CareCalendar
            key={pick ?? 'all'}
            episodeIds={chosen.map((e) => e.id)}
            initialDate={single?.endDate}
            onAddEntry={single && !single.endDate ? (date) => nav.go({ name: 'entry', episodeId: single.id, date }) : undefined}
          />
        </Card>
      )}
      <p className="muted small">点某一天看明细{single ? '，也可以直接给这天补记' : '；选一个病程后可以直接补记'}。</p>
    </div>
  )
}

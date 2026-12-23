import { useState } from 'react'
import { StoreProvider, useCurrentPatient, useStore } from './store'
import { Home } from './screens/Home'
import { NewEpisode } from './screens/NewEpisode'
import { EpisodeView } from './screens/EpisodeView'
import { EntryEditor } from './screens/EntryEditor'
import { VisitEditor } from './screens/VisitEditor'
import { Meds } from './screens/Meds'
import { Today } from './screens/Today'
import { DoctorView } from './screens/DoctorView'
import { Settings } from './screens/Settings'
import { CalendarView } from './screens/CalendarView'
import { Shop } from './screens/Shop'
import './styles.css'

export type Route =
  | { name: 'home' }
  | { name: 'today' }
  | { name: 'settings' }
  | { name: 'calendar' }
  | { name: 'shop' }
  | { name: 'new' }
  | { name: 'episode'; id: string }
  | { name: 'entry'; episodeId: string; entryId?: string; date?: string }
  | { name: 'visit'; episodeId: string; visitId?: string }
  | { name: 'meds'; episodeId: string }
  | { name: 'doctor'; episodeId: string }

export interface Nav {
  go: (r: Route) => void
  /** 替换当前页（如新建完成后跳到详情，返回时不再回到表单） */
  replace: (r: Route) => void
  back: () => void
}

const TABS: { route: Route; label: string; icon: string }[] = [
  { route: { name: 'home' }, label: '病程', icon: '◷' },
  { route: { name: 'today' }, label: '今日', icon: '✓' },
  { route: { name: 'calendar' }, label: '日历', icon: '▦' },
  { route: { name: 'shop' }, label: '好物', icon: '♡' },
  { route: { name: 'settings' }, label: '我的', icon: '☺' },
]

function Shell() {
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }])
  const route = stack[stack.length - 1]
  const patient = useCurrentPatient()
  const { state } = useStore()
  const nav: Nav = {
    go: (r) => {
      // 底部标签直接切换，其余页面入栈，便于返回
      if (TABS.some((t) => t.route.name === r.name)) setStack([r])
      else setStack((s) => [...s, r])
      window.scrollTo(0, 0)
    },
    replace: (r) => {
      setStack((s) => [...s.slice(0, -1), r])
      window.scrollTo(0, 0)
    },
    back: () => {
      setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))
      window.scrollTo(0, 0)
    },
  }
  const isTab = stack.length === 1

  return (
    <div className="phone">
      <header className="topbar no-print">
        {isTab ? (
          <button className="who" onClick={() => nav.go({ name: 'settings' })} aria-label="切换家人或记录人">
            <strong>{patient.name}</strong>
            <span>记录人：{state.recorder}</span>
          </button>
        ) : (
          <button className="back" onClick={nav.back} aria-label="返回">
            ‹ 返回
          </button>
        )}
        <a
          className="sos"
          href="tel:120"
          onClick={(e) => {
            if (!confirm('将拨打 120 急救电话。\n\n本应用没有接入医护团队，不会自动通知医生。确定拨打吗？')) e.preventDefault()
          }}
        >
          紧急求助
        </a>
      </header>

      <main className={state.staticMode ? 'reduce-motion' : ''} key={JSON.stringify(route)}>
        {route.name === 'home' && <Home nav={nav} />}
        {route.name === 'today' && <Today nav={nav} />}
        {route.name === 'settings' && <Settings />}
        {route.name === 'calendar' && <CalendarView nav={nav} />}
        {route.name === 'shop' && <Shop />}
        {route.name === 'new' && <NewEpisode nav={nav} />}
        {route.name === 'episode' && <EpisodeView nav={nav} id={route.id} />}
        {route.name === 'entry' && <EntryEditor nav={nav} episodeId={route.episodeId} entryId={route.entryId} date={route.date} />}
        {route.name === 'visit' && <VisitEditor nav={nav} episodeId={route.episodeId} visitId={route.visitId} />}
        {route.name === 'meds' && <Meds episodeId={route.episodeId} />}
        {route.name === 'doctor' && <DoctorView episodeId={route.episodeId} />}
      </main>

      {isTab && (
        <nav className="tabbar no-print">
          {TABS.map((t) => (
            <button key={t.label} className={route.name === t.route.name ? 'on' : ''} onClick={() => nav.go(t.route)} aria-current={route.name === t.route.name}>
              <span aria-hidden>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}

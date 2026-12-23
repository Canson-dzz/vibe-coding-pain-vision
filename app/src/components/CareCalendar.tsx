import { useMemo, useState } from 'react'
import type { AppState, MedPlan } from '../types'
import { useStore } from '../store'
import { addDays, fmtDate, nowTime, today, weekday } from '../date'
import { courseEnd, woundWords } from '../data/journey'

/** 服药按时的容差：比计划晚 60 分钟以内算按时 */
const ON_TIME_MIN = 60
const WEEK = ['一', '二', '三', '四', '五', '六', '日']

type MedDay = { label: string; tone: 'ok' | 'late' | 'miss' | 'none'; detail: string }
type PainDay = { label: string; level: 0 | 1 | 2 | 3; detail: string }
type VisitDay = { label: string; planned: boolean; detail: string }
type CondTag = { label: string; tone: 'ok' | 'warn' | 'bad' }
interface DayInfo { med?: MedDay; pain?: PainDay; visit?: VisitDay; wound: CondTag[]; tags: string[]; detail: string[] }

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

/** 某个用药计划在某天是否在用（被新用法替换的，替换当天起归新计划） */
function planOn(m: MedPlan, date: string, all: MedPlan[]) {
  if (m.prn || !m.confirmed || m.startDate > date) return false
  const next = m.replacedBy ? all.find((x) => x.id === m.replacedBy) : undefined
  const ends = [courseEnd(m), m.stoppedOn, next && addDays(next.startDate, -1)].filter(Boolean) as string[]
  return ends.every((e) => date <= e)
}

function medDay(s: AppState, episodeIds: string[], date: string): MedDay | undefined {
  const t = today()
  if (date > t) return undefined
  const plans = s.meds.filter((m) => episodeIds.includes(m.episodeId))
  const now = minutes(nowTime())
  // 今天只看已经到点或已打卡的时刻
  const slots = plans.filter((m) => planOn(m, date, plans)).flatMap((m) => m.times.map((slot) => ({ m, slot })))
    .filter(({ m, slot }) => date < t || minutes(slot) <= now || s.medLogs.some((l) => l.planId === m.id && l.date === date && l.slot === slot))
  if (!slots.length) return undefined
  let late = 0, missed = 0, unknown = 0, none = 0
  for (const { m, slot } of slots) {
    const log = s.medLogs.find((l) => l.planId === m.id && l.date === date && l.slot === slot)
    if (!log) none++
    else if (log.status === '未服') missed++
    else if (log.status === '记不清') unknown++
    else if (log.actualTime && minutes(log.actualTime) - minutes(slot) > ON_TIME_MIN) late++
  }
  const n = slots.length
  if (none === n) return { label: '没打卡', tone: 'none', detail: `服药：${n} 次都没有打卡` }
  if (missed) return { label: '漏服', tone: 'miss', detail: `服药：${n} 次里漏服 ${missed} 次${none ? `，${none} 次没打卡` : ''}` }
  if (late || unknown || none) {
    const parts = [late && `晚吃 ${late} 次`, unknown && `记不清 ${unknown} 次`, none && `没打卡 ${none} 次`].filter(Boolean).join('，')
    return { label: late ? '晚服' : '没记全', tone: 'late', detail: `服药：${n} 次里${parts}` }
  }
  return { label: '按时', tone: 'ok', detail: `服药：${n} 次都按时吃了` }
}

function painDay(s: AppState, episodeIds: string[], date: string): PainDay | undefined {
  const list = s.entries.filter((e) => episodeIds.includes(e.episodeId) && e.date === date && (e.noPain || e.intensity !== null))
  if (!list.length) return undefined
  const max = Math.max(...list.map((e) => (e.noPain ? 0 : e.intensity ?? 0)))
  if (max === 0) return { label: '不疼', level: 0, detail: '疼痛：记录了没疼' }
  return { label: `疼${max}`, level: max >= 7 ? 3 : max >= 4 ? 2 : 1, detail: `疼痛：最高 ${max}/10` }
}

/** 伤口：当天最后一条记录的宽度、拉扯感；外加当天所有自定义标签 */
function woundDay(s: AppState, episodeIds: string[], date: string) {
  const list = s.entries.filter((e) => episodeIds.includes(e.episodeId) && e.date === date)
  const last = list.filter((e) => e.width || e.tension).at(-1)
  // 没拉扯是常态，格子里只在有拉扯时显示，明细里两项都列
  const wound = last ? woundWords(last).filter((w) => w.text !== '没拉扯').map((w) => ({ label: w.text, tone: w.tone })) : []
  const tags = [...new Set(list.flatMap((e) => e.tags ?? []))]
  const detail = [last && `伤口：${[last.width, last.tension && `拉扯感${last.tension}`].filter(Boolean).join('，')}`, tags.length > 0 && `标签：${tags.join('、')}`].filter(Boolean) as string[]
  return { wound, tags, detail }
}

function visitDay(s: AppState, episodeIds: string[], date: string): VisitDay | undefined {
  const visits = s.visits.filter((v) => episodeIds.includes(v.episodeId))
  const done = visits.find((v) => v.date === date)
  if (done) return { label: '就诊', planned: false, detail: `就诊：${done.hospital} ${done.department}${done.doctor ? ' ' + done.doctor : ''}` }
  // 约好的复诊：之后还没有新的就诊记录才算"待去"
  const plan = visits.find((v) => v.nextVisitDate === date && !visits.some((x) => x.episodeId === v.episodeId && x.date >= date && x.id !== v.id))
  if (plan) return { label: '复诊', planned: true, detail: `约了复诊：${plan.hospital} ${plan.department}${plan.doctor ? ' ' + plan.doctor : ''}` }
  return undefined
}

/**
 * 月历：每天一格，最多三个标签——服药是否按时（青）、疼不疼（红色深浅）、就诊/约医生（紫，约好的复诊加粗加框）。
 * 颜色只是辅助，标签上始终写着文字。
 */
export function CareCalendar({ episodeIds, initialDate, onAddEntry }: { episodeIds: string[]; initialDate?: string; onAddEntry?: (date: string) => void }) {
  const { state } = useStore()
  const t = today()
  const [month, setMonth] = useState((initialDate ?? t).slice(0, 7))
  const [picked, setPicked] = useState<string | null>(null)
  const key = episodeIds.join(',')

  const cells = useMemo(() => {
    const first = `${month}-01`
    const lead = (new Date(first + 'T00:00:00').getDay() + 6) % 7 // 周一开头
    const out: ({ date: string; info: DayInfo } | null)[] = Array.from({ length: lead }, () => null)
    for (let d = first; d.startsWith(month); d = addDays(d, 1)) {
      out.push({ date: d, info: { med: medDay(state, episodeIds, d), pain: painDay(state, episodeIds, d), visit: visitDay(state, episodeIds, d), ...woundDay(state, episodeIds, d) } })
    }
    return out
    // episodeIds 每次渲染都是新数组，用 key 比较内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, month, key])

  const moveMonth = (n: number) => {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, m - 1 + n, 1)
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    setPicked(null)
  }
  const [y, m] = month.split('-')
  const sel = picked ? cells.find((c) => c?.date === picked)?.info : null

  return (
    <div className="cal">
      <div className="cal-head">
        <button className="btn small ghost" onClick={() => moveMonth(-1)} aria-label="上个月">‹</button>
        <b>{y !== t.slice(0, 4) ? `${y}年` : ''}{Number(m)}月</b>
        <button className="btn small ghost" onClick={() => moveMonth(1)} aria-label="下个月">›</button>
        {month !== t.slice(0, 7) && <button className="link small" onClick={() => (setMonth(t.slice(0, 7)), setPicked(null))}>回到本月</button>}
      </div>
      <div className="cal-legend" aria-hidden>
        <span className="ct med-ok">按时</span><span className="ct med-late">晚服</span><span className="ct med-miss">漏服</span>
        <span className="ct pain-0">不疼</span><span className="ct pain-2">疼5</span>
        <span className="ct cond-ok">没变宽</span><span className="ct cond-warn">拉扯有一点</span>
        <span className="ct custom">自定义</span>
        <span className="ct visit-plan">复诊</span>
      </div>
      <div className="cal-grid" role="grid" aria-label={`${Number(m)}月日历`}>
        {WEEK.map((w) => <span key={w} className="cal-wd" role="columnheader">{w}</span>)}
        {cells.map((c, i) =>
          c ? (
            <button
              key={c.date}
              role="gridcell"
              className={`cal-day${c.date === t ? ' today' : ''}${c.date === picked ? ' on' : ''}${c.date > t ? ' future' : ''}${c.info.visit?.planned ? ' has-plan' : ''}`}
              onClick={() => setPicked(c.date === picked ? null : c.date)}
              aria-label={`${fmtDate(c.date)} ${[c.info.med?.label && '服药' + c.info.med.label, c.info.pain?.label, c.info.visit?.label].filter(Boolean).join('，') || '无记录'}`}
            >
              <span className="cal-num">{Number(c.date.slice(8))}</span>
              {cellTags(c.info).slice(0, 4).map((x, k) => <span key={k} className={`ct ${x.cls}`}>{x.label}</span>)}
              {cellTags(c.info).length > 4 && <span className="ct more">+{cellTags(c.info).length - 4}</span>}
            </button>
          ) : (
            <span key={`pad${i}`} />
          ),
        )}
      </div>
      {picked && sel && (
        <div className="cal-detail">
          <b>{fmtDate(picked)} {weekday(picked)}</b>
          {[sel.visit?.detail, sel.med?.detail, sel.pain?.detail, ...sel.detail].filter(Boolean).map((x) => <p key={x}>{x}</p>)}
          {!sel.visit && !sel.med && !sel.pain && !sel.detail.length && <p className="muted">这天没有记录。</p>}
          {onAddEntry && picked <= t && <button className="btn small" onClick={() => onAddEntry(picked)}>✎ 给这天记一条</button>}
        </div>
      )}
    </div>
  )
}

/** 一格里的标签顺序：约医生 > 服药 > 疼痛 > 伤口 > 自定义；放不下的显示 +N */
function cellTags(i: DayInfo) {
  return [
    i.visit && { label: i.visit.label, cls: i.visit.planned ? 'visit-plan' : 'visit' },
    i.med && { label: i.med.label, cls: `med-${i.med.tone}` },
    i.pain && { label: i.pain.label, cls: `pain-${i.pain.level}` },
    ...i.wound.map((w) => ({ label: w.label, cls: `cond-${w.tone}` })),
    ...i.tags.map((tg) => ({ label: tg, cls: 'custom' })),
  ].filter(Boolean) as { label: string; cls: string }[]
}

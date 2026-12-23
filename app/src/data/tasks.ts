import type { AppState } from '../types'
import { addDays, diffDays, today } from '../date'
import { courseEnd } from './journey'

export interface Task {
  key: string
  episodeId: string
  episodeTitle: string
  kind: 'dose' | 'checkin' | 'visit'
  time?: string
  label: string
  done: boolean
}

/** 当前患者今天的待办：服药时刻、每个进行中事件的回访、3 天内的复诊 */
export function todayTasks(s: AppState): Task[] {
  const t = today()
  const eps = s.episodes.filter((e) => e.patientId === s.currentPatientId && (e.status === '进行中' || e.status === '好转中'))
  const out: Task[] = []
  // 吃药按"顿"算：同一时刻的药（不分病程）合成一件事，全部打卡才算完成
  const meals = new Map<string, Task>()
  for (const e of eps) {
    for (const m of s.meds.filter((x) => x.episodeId === e.id && x.active && x.confirmed && !x.prn)) {
      const end = courseEnd(m)
      if (m.startDate > t || (end && end < t)) continue
      for (const time of m.times) {
        const done = s.medLogs.some((l) => l.planId === m.id && l.date === t && l.slot === time)
        const meal = meals.get(time)
        if (meal) {
          meal.label += `、${m.name}`
          meal.done &&= done
        } else {
          meals.set(time, { key: 'meal' + time, episodeId: e.id, episodeTitle: e.title, kind: 'dose', time, label: m.name, done })
        }
      }
    }
    // 起病当天不需要回访
    if (e.startDate < t) {
      out.push({
        key: e.id + 'ci', episodeId: e.id, episodeTitle: e.title, kind: 'checkin', label: `${e.title}：今天怎么样？`,
        done: s.entries.some((c) => c.episodeId === e.id && c.date === t),
      })
    }
    for (const v of s.visits.filter((x) => x.episodeId === e.id && x.nextVisitDate)) {
      const nd = v.nextVisitDate!
      const later = s.visits.some((x) => x.episodeId === e.id && x.date >= nd && x.id !== v.id)
      if (!later && nd >= t && nd <= addDays(t, 3)) {
        out.push({
          key: v.id + 'nv', episodeId: e.id, episodeTitle: e.title, kind: 'visit', time: diffDays(t, nd) === 0 ? '今天' : `${diffDays(t, nd)}天后`,
          label: `${v.hospital} ${v.department}复诊`, done: false,
        })
      }
    }
  }
  out.push(...meals.values())
  return out.sort((a, b) => Number(a.done) - Number(b.done) || (a.time ?? '99').localeCompare(b.time ?? '99'))
}

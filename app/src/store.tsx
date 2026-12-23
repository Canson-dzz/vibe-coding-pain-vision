import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { AppState, Entry } from './types'
import { createDemoState, DEMO_VERSION } from './data/demo'
import { loadState, putPhoto, requestPersist, saveState } from './photoStore'

/** 旧版存在 localStorage 的键；首次启动时搬进 IndexedDB 后删除 */
const KEY = 'pain-vision:v3'

export const uid = () =>
  // 局域网 http 访问时 crypto.randomUUID 不可用，退回随机串
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36)

/**
 * 示例数据改版：把示例病程（及其记录、就诊、用药、打卡）换成新版，
 * 用户自己建的病程、加的家人、记录人等设置保持不变。
 */
function upgradeDemo(s: AppState): AppState {
  if (s.demoCleared || (s.demoVersion ?? 0) >= DEMO_VERSION) return s
  const fresh = createDemoState()
  const demoIds = new Set(fresh.episodes.map((e) => e.id))
  // 用户自己记的条目 id 由 uid() 生成（UUID 或长随机串）；示例数据的 id 都是短的固定串。示例病程里用户自己加的也保留
  const userMade = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/.test(id) || /^[0-9a-z]{15,}$/.test(id)
  const mine = <T extends { id: string; episodeId: string }>(list: T[]) => list.filter((x) => !demoIds.has(x.episodeId) || userMade(x.id))
  const drop = <V,>(rec: Record<string, V>) => Object.fromEntries(Object.entries(rec).filter(([k]) => !demoIds.has(k)))
  return {
    ...s,
    demoVersion: DEMO_VERSION,
    patients: [...fresh.patients, ...s.patients.filter((p) => !fresh.patients.some((f) => f.id === p.id))],
    episodes: [...fresh.episodes, ...s.episodes.filter((e) => !demoIds.has(e.id))],
    entries: [...fresh.entries, ...mine(s.entries)],
    visits: [...fresh.visits, ...mine(s.visits)],
    meds: [...fresh.meds, ...mine(s.meds)],
    medLogs: [...fresh.medLogs, ...mine(s.medLogs)],
    questions: { ...fresh.questions, ...drop(s.questions) },
    summaries: drop(s.summaries),
  }
}

/** 依次读 IndexedDB、旧版 localStorage，都没有则用示例数据 */
async function load(): Promise<AppState> {
  try {
    const saved = await loadState<AppState>()
    if (saved?.version === 3) return upgradeDemo(saved)
  } catch (err) {
    console.error('读取本地数据库失败，尝试旧版存储', err)
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const s = JSON.parse(raw) as AppState
      if (s.version === 3) return upgradeDemo(s)
    }
  } catch (err) {
    console.error('读取旧版本地记录失败，已改用示例数据', err)
  }
  return createDemoState()
}

interface Store {
  state: AppState
  update: (fn: (s: AppState) => AppState) => void
  reset: (demo: boolean) => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null)

  useEffect(() => {
    void load().then(setState)
    void requestPersist()
  }, [])

  // 旧版把照片以 dataURL 存在状态里：搬进照片库后只留 id
  useEffect(() => {
    if (!state) return
    const legacy = state.entries.some((e) => e.photos.some((p) => p.dataUrl)) || state.visits.some((v) => v.docs.some((d) => d.image))
    if (!legacy) return
    const move = async (id: string, dataUrl: string) => putPhoto(id, await (await fetch(dataUrl)).blob())
    void (async () => {
      try {
        for (const e of state.entries) for (const p of e.photos) if (p.dataUrl) await move(p.id, p.dataUrl)
        for (const v of state.visits) for (const d of v.docs) if (d.image) await move(d.id, d.image)
        setState((s) => s && ({
          ...s,
          entries: s.entries.map((e) => ({ ...e, photos: e.photos.map(({ dataUrl: _drop, ...p }) => p) })),
          visits: s.visits.map((v) => ({ ...v, docs: v.docs.map(({ image, ...d }) => (image ? { ...d, photoId: d.id } : d)) })),
        }))
      } catch (err) {
        console.error('迁移旧照片失败，照片仍保留在原处', err)
      }
    })()
    // 只在加载完成时检查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state === null])

  useEffect(() => {
    if (!state) return
    saveState(state)
      .then(() => localStorage.removeItem(KEY))
      .catch((err) => {
        console.error('保存本地记录失败', err)
        alert(`保存失败：${err instanceof Error ? err.message : '本机存储不可用'}。可以在"家人与设置"里查看存储空间。`)
      })
  }, [state])

  if (!state) return <div className="boot muted">正在读取本机记录…</div>

  const update = (fn: (s: AppState) => AppState) => setState((s) => (s ? fn(s) : s))
  const reset = (demo: boolean) => {
    const base = createDemoState()
    setState(demo ? base : { ...base, demoCleared: true, episodes: [], entries: [], visits: [], meds: [], medLogs: [], questions: {}, summaries: {} })
  }

  return <Ctx.Provider value={{ state, update, reset }}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore 必须在 StoreProvider 内使用')
  return s
}

export function useCurrentPatient() {
  const { state } = useStore()
  return state.patients.find((p) => p.id === state.currentPatientId) ?? state.patients[0]
}

/** 某个发病事件及其全部关联数据 */
export function useEpisode(episodeId: string) {
  const { state } = useStore()
  const episode = state.episodes.find((e) => e.id === episodeId)
  return {
    episode,
    entries: state.entries.filter((x) => x.episodeId === episodeId).sort(byEntryTime),
    visits: state.visits.filter((x) => x.episodeId === episodeId).sort((a, b) => a.date.localeCompare(b.date)),
    meds: state.meds.filter((x) => x.episodeId === episodeId),
    medLogs: state.medLogs.filter((x) => x.episodeId === episodeId),
  }
}
export type EpisodeData = ReturnType<typeof useEpisode>

/** 条目按"日期 + 时间 + 创建时间"排序，补记的旧日期会排到正确位置 */
export const byEntryTime = (a: Entry, b: Entry) =>
  a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.createdAt.localeCompare(b.createdAt)

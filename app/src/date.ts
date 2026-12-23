export const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const today = () => toDateStr(new Date())

export const addDays = (date: string, n: number) => {
  const d = new Date(date.slice(0, 10) + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}

/** b - a 的天数 */
export const diffDays = (a: string, b: string) =>
  Math.round((new Date(b.slice(0, 10) + 'T00:00:00').getTime() - new Date(a.slice(0, 10) + 'T00:00:00').getTime()) / 86400000)

export const fmtDate = (date: string) => {
  const [y, m, d] = date.slice(0, 10).split('-')
  const thisYear = String(new Date().getFullYear())
  return `${y !== thisYear ? y + '年' : ''}${Number(m)}月${Number(d)}日`
}

export const nowTime = () => {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 本地时间戳 YYYY-MM-DDTHH:MM:SS；不用 toISOString，避免 UTC 把早上 8 点前的记录算到前一天 */
export const nowLocal = () => `${today()}T${nowTime()}:${String(new Date().getSeconds()).padStart(2, '0')}`

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const weekday = (date: string) => WEEK[new Date(date.slice(0, 10) + 'T00:00:00').getDay()]

/** 相对今天的友好说法 */
export function relDay(date: string) {
  const n = diffDays(today(), date)
  if (n === 0) return '今天'
  if (n === 1) return '明天'
  if (n === 2) return '后天'
  if (n === -1) return '昨天'
  if (n > 0 && n < 7) return `${n}天后`
  return fmtDate(date)
}

const CN_NUM: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 半: 0.5 }
const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : CN_NUM[s] ?? NaN)

/** 从讲述里推断起病日期：支持"9月27号""三天前""两个星期""昨天"等 */
export function parseStartDate(text: string): string | null {
  const t = today()
  // "9月27号" 或 "10.23" / "10/23" / "10-23"（排除 0.5mg 这类剂量）
  const md =
    text.match(/(\d{1,2})月(\d{1,2})[日号]?/) ??
    text.match(/(?<![\d.])(\d{1,2})[./-](\d{1,2})(?![\d.]|\s*(?:mg|g|ml|mL|毫克|克|片|粒|支|次|分))/)
  if (md && Number(md[1]) >= 1 && Number(md[1]) <= 12 && Number(md[2]) >= 1 && Number(md[2]) <= 31) {
    const y = new Date().getFullYear()
    let d = `${y}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`
    if (d > t) d = `${y - 1}-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`
    return d
  }
  if (/前天/.test(text)) return addDays(t, -2)
  if (/昨天|昨晚/.test(text)) return addDays(t, -1)
  if (/今天|今早|刚才/.test(text)) return t
  const rel = text.match(/([\d一两二三四五六七八九十半]+)\s*(?:个)?(天|星期|礼拜|周|月)/)
  if (rel) {
    const n = toNum(rel[1])
    if (!Number.isNaN(n)) {
      const days = rel[2] === '天' ? n : rel[2] === '月' ? n * 30 : n * 7
      return addDays(t, -Math.round(days))
    }
  }
  return null
}

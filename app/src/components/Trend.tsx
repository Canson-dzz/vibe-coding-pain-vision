import { fmtDate } from '../date'

interface Point {
  date: string
  value: number | null
}

/** 迷你趋势线：无记录的日期留空，不补零 */
export function Sparkline({ data, width = 120, height = 32 }: { data: Point[]; width?: number; height?: number }) {
  if (data.length < 2) return null
  const step = width / (data.length - 1)
  const y = (v: number) => height - 3 - (v / 10) * (height - 6)
  const segs: string[] = []
  let cur = ''
  data.forEach((p, i) => {
    if (p.value === null) {
      if (cur) segs.push(cur)
      cur = ''
      return
    }
    cur += `${cur ? 'L' : 'M'}${(i * step).toFixed(1)},${y(p.value).toFixed(1)}`
  })
  if (cur) segs.push(cur)
  const last = [...data].reverse().find((p) => p.value !== null)
  return (
    <svg width={width} height={height} className="spark" aria-hidden>
      <line x1="0" x2={width} y1={y(5)} y2={y(5)} stroke="#e2e8f0" strokeDasharray="2 3" />
      {segs.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#0f766e" strokeWidth="2" strokeLinejoin="round" />
      ))}
      {data.map((p, i) => (p.value !== null ? <circle key={i} cx={i * step} cy={y(p.value)} r="1.6" fill="#0f766e" /> : null))}
      {last && <circle cx={data.lastIndexOf(last) * step} cy={y(last.value!)} r="3" fill="#0f766e" />}
    </svg>
  )
}

/** 每日强度柱状图：灰色短线 = 无记录，绿色 = 记录了"没疼" */
export function DailyBars({ data, height = 90, unit = '天' }: { data: Point[]; height?: number; unit?: '天' | '周' }) {
  const n = data.length
  const bw = Math.max(3, Math.min(22, Math.floor(300 / n) - 2))
  const W = n * (bw + 2)
  const marks = n < 7 ? [0, n - 1] : [0, Math.floor(n / 2), n - 1]
  return (
    <div className="bars-wrap">
      <svg viewBox={`0 0 ${W} ${height + 16}`} width={W} height={height + 16} style={{ maxWidth: '100%' }} preserveAspectRatio="none" role="img" aria-label={unit === '周' ? '每周平均疼痛强度' : '每日最高疼痛强度'}>
        {[2.5, 5, 7.5].map((g) => (
          <line key={g} x1="0" x2={W} y1={height - (g / 10) * height} y2={height - (g / 10) * height} stroke="#eef2f6" />
        ))}
        {data.map((p, i) => {
          const x = i * (bw + 2)
          if (p.value === null) return <rect key={i} x={x} y={height - 2} width={bw} height={2} fill="#cbd5e1" />
          if (p.value === 0) return <rect key={i} x={x} y={height - 4} width={bw} height={4} rx="1" fill="#34d399" />
          const h = Math.max(4, (p.value / 10) * height)
          return <rect key={i} x={x} y={height - h} width={bw} height={h} rx="1.5" fill={p.value >= 7 ? '#dc2626' : p.value >= 4 ? '#f59e0b' : '#fbbf24'} />
        })}
      </svg>
      <div className="bars-axis" style={{ width: Math.max(W, 220), maxWidth: '100%' }}>
        {marks.map((i) => (
          <span key={i}>{fmtDate(data[i].date)}</span>
        ))}
      </div>
      <div className="bars-legend">
        <span><i style={{ background: '#dc2626' }} />7–10 很疼</span>
        <span><i style={{ background: '#f59e0b' }} />4–6</span>
        <span><i style={{ background: '#fbbf24' }} />1–3</span>
        <span><i style={{ background: '#34d399' }} />没疼</span>
        <span><i style={{ background: '#cbd5e1' }} />无记录</span>
        {unit === '周' && <span>（病程较长，按周平均）</span>}
      </div>
    </div>
  )
}

const WIDTH_TONE = { 没变宽: 'ok', 有点变宽: 'warn', 明显变宽: 'bad' } as const
const TENSION_TONE = { 没有: 'ok', 有一点: 'warn', 明显: 'bad' } as const

/** 伤口每日两行色块：上行宽不宽，下行拉扯感；灰 = 没记，绿 / 黄 / 红 = 好 / 有一点 / 明显 */
export function WoundStrip({ days }: { days: { date: string; width?: keyof typeof WIDTH_TONE | null; tension?: keyof typeof TENSION_TONE | null }[] }) {
  if (!days.length) return null
  return (
    <div className="wstrip" role="img" aria-label={`伤口记录：${days.filter((d) => d.width || d.tension).length} 天有记录`}>
      {(['width', 'tension'] as const).map((k) => (
        <div key={k} className="wstrip-row">
          <span className="wstrip-label">{k === 'width' ? '宽不宽' : '拉扯感'}</span>
          <span className="wstrip-cells">
            {days.map((d) => {
              const v = d[k]
              const tone = v ? (k === 'width' ? WIDTH_TONE[v as keyof typeof WIDTH_TONE] : TENSION_TONE[v as keyof typeof TENSION_TONE]) : 'none'
              return <i key={d.date} className={`w-${tone}`} title={`${fmtDate(d.date)} ${v ?? '没记'}`} />
            })}
          </span>
        </div>
      ))}
      <div className="wstrip-axis">
        <span>{fmtDate(days[0].date)}</span>
        <span>{fmtDate(days[days.length - 1].date)}</span>
      </div>
    </div>
  )
}

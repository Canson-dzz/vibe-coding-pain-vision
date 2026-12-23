import type { SVGProps } from 'react'
import type { QualityId, View } from '../types'
import { BODY_REGIONS, shapeCenter, type BodyRegion, type Shape } from '../data/bodyRegions'
import { PainGlyph } from './PainGlyph'

interface Props {
  view: View
  /** 已记录的部位 → 该部位的痛感，用于在人体图上叠加动画 */
  marks: Record<string, QualityId[]>
  activeId?: string
  onPick?: (r: BodyRegion) => void
  still?: boolean
  height?: number
}

function ShapeEl({ s, ...rest }: { s: Shape } & SVGProps<SVGElement>) {
  if (s.kind === 'ellipse') return <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...(rest as SVGProps<SVGEllipseElement>)} />
  return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} {...(rest as SVGProps<SVGRectElement>)} />
}

export function BodyMap({ view, marks, activeId, onPick, still, height = 440 }: Props) {
  const regions = BODY_REGIONS.filter((r) => r.view === view)
  // 正面图：患者右侧在左边；背面图：患者右侧在右边
  const rightOnLeft = view === 'front'
  return (
    <svg className="bodymap" viewBox="0 0 240 470" height={height} role="group" aria-label={view === 'front' ? '人体正面图' : '人体背面图'}>
      <text x={rightOnLeft ? 14 : 226} y="24" textAnchor={rightOnLeft ? 'start' : 'end'} className="side-tag">您的右侧</text>
      <text x={rightOnLeft ? 226 : 14} y="24" textAnchor={rightOnLeft ? 'end' : 'start'} className="side-tag">您的左侧</text>
      {regions.map((r) => {
        const marked = !!marks[r.id]
        const active = activeId === r.id
        return (
          <ShapeEl
            key={r.id}
            s={r.shape}
            className={`region${marked ? ' marked' : ''}${active ? ' active' : ''}`}
            onClick={() => onPick?.(r)}
            role="button"
            aria-label={r.label}
            tabIndex={onPick ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onPick?.(r)
            }}
          >
            <title>{r.label}</title>
          </ShapeEl>
        )
      })}
      {regions
        .filter((r) => marks[r.id]?.length)
        .map((r) => {
          const { x, y } = shapeCenter(r.shape)
          const q = marks[r.id]
          return (
            <g key={'g' + r.id} pointerEvents="none">
              {q.slice(0, 2).map((qq, i) => (
                <PainGlyph key={qq} quality={qq} size={36} x={x - 18 + (q.length > 1 ? (i ? 10 : -10) : 0)} y={y - 18} still={still} overlay />
              ))}
            </g>
          )
        })}
    </svg>
  )
}

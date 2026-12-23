import type { QualityId } from '../types'
import { QUALITY_BY_ID } from '../data/painQualities'

interface Props {
  quality: QualityId
  size?: number
  /** 静态模式：不播放动画，只显示代表性的一帧 */
  still?: boolean
  x?: number
  y?: number
  /** 叠加在人体图上时使用透明背景 */
  overlay?: boolean
}

/** 每种标准痛感对应一段 64×64 的 SVG 动画，动画关键帧见 styles.css 中的 .pg-* */
// SMIL 路径动画不受 CSS 控制，需要单独遵循系统"减少动态效果"设置
const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function PainGlyph({ quality, size = 64, still: stillProp, x, y, overlay }: Props) {
  const still = stillProp || prefersReduced
  const c = QUALITY_BY_ID[quality].color
  return (
    <svg
      className={`pg pg-${quality}${still ? ' pg-still' : ''}`}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      x={x}
      y={y}
      role="img"
      aria-label={QUALITY_BY_ID[quality].name}
    >
      {!overlay && <rect width="64" height="64" rx="14" fill={c} opacity="0.08" />}
      {renderBody(quality, c, !!still)}
    </svg>
  )
}

function renderBody(q: QualityId, c: string, still: boolean) {
  switch (q) {
    case 'stabbing':
      return (
        <g>
          <circle className="hit" cx="32" cy="32" r="5" fill={c} />
          {[0, 120, 240].map((a, i) => (
            <g key={a} transform={`rotate(${a} 32 32)`}>
              <g className="needle" style={{ animationDelay: `${i * 0.12}s` }}>
                <line x1="32" y1="4" x2="32" y2="20" stroke={c} strokeWidth="3" strokeLinecap="round" />
                <path d="M28 20 L36 20 L32 27 Z" fill={c} />
              </g>
            </g>
          ))}
        </g>
      )
    case 'cutting':
      return (
        <g>
          <path className="cut-trail" d="M10 46 Q32 22 54 16" stroke={c} strokeWidth="4" fill="none" strokeLinecap="round" pathLength={100} />
          <path d="M0 -4 L14 0 L0 4 Z" fill={c} transform={still ? 'translate(46 18) rotate(-20)' : undefined}>
            {!still && <animateMotion dur="1.1s" repeatCount="indefinite" rotate="auto" path="M10 46 Q32 22 54 16" keyPoints="0;1;1" keyTimes="0;0.6;1" calcMode="linear" />}
          </path>
        </g>
      )
    case 'burning':
      return (
        <g>
          {[
            { d: 'M20 52 C12 40 22 34 20 24 C28 30 30 40 28 52 Z', delay: 0 },
            { d: 'M30 54 C22 38 34 28 32 12 C42 24 44 40 38 54 Z', delay: 0.2 },
            { d: 'M40 52 C36 42 44 36 44 28 C52 36 50 46 46 52 Z', delay: 0.4 },
          ].map((f, i) => (
            <path key={i} className="flame" d={f.d} fill={c} opacity={0.55 + i * 0.15} style={{ animationDelay: `${f.delay}s` }} />
          ))}
          <rect x="14" y="54" width="36" height="3" rx="1.5" fill={c} opacity="0.6" />
        </g>
      )
    case 'throbbing':
      return (
        <g>
          <circle className="ring" cx="32" cy="32" r="14" fill="none" stroke={c} strokeWidth="2" />
          <circle className="beat" cx="32" cy="32" r="12" fill={c} />
        </g>
      )
    case 'dull':
      return (
        <g>
          <circle className="heavy" cx="32" cy="34" r="20" fill={c} opacity="0.35" />
          <circle className="heavy core" cx="32" cy="34" r="11" fill={c} opacity="0.7" />
          <rect x="18" y="6" width="28" height="8" rx="3" fill={c} opacity="0.5" className="weight" />
        </g>
      )
    case 'sore':
      return (
        <g>
          <defs>
            <radialGradient id="pg-sore-g">
              <stop offset="0%" stopColor={c} stopOpacity="0.85" />
              <stop offset="100%" stopColor={c} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle className="diffuse" cx="32" cy="32" r="26" fill="url(#pg-sore-g)" />
          {[22, 32, 42].map((yy, i) => (
            <path key={yy} className="wave" d={`M14 ${yy} q4.5 -4 9 0 t9 0 t9 0 t9 0`} stroke={c} strokeWidth="2" fill="none" style={{ animationDelay: `${i * 0.4}s` }} />
          ))}
        </g>
      )
    case 'distending':
      return (
        <g>
          <circle className="swell" cx="32" cy="32" r="13" fill={c} opacity="0.75" />
          {[0, 90, 180, 270].map((a) => (
            <g key={a} transform={`rotate(${a} 32 32)`}>
              <g className="push">
                <line x1="32" y1="14" x2="32" y2="6" stroke={c} strokeWidth="3" strokeLinecap="round" />
                <path d="M27 9 L32 3 L37 9" stroke={c} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </g>
          ))}
        </g>
      )
    case 'cramping':
      return (
        <g className="twist">
          <path d="M32 32 m0 -4 a4 4 0 1 1 -4 4 a8 8 0 1 1 8 8 a12 12 0 1 1 -12 -12 a16 16 0 1 1 16 16 a20 20 0 0 1 -20 -20" stroke={c} strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </g>
      )
    case 'electric':
      return (
        <g>
          <path className="bolt" d="M36 4 L18 36 L30 36 L24 60 L46 26 L33 26 L40 4 Z" fill={c} />
          <circle className="spark" cx="14" cy="18" r="2.5" fill={c} />
          <circle className="spark s2" cx="50" cy="46" r="2.5" fill={c} />
        </g>
      )
    case 'radiating':
      return (
        <g>
          <circle cx="14" cy="14" r="6" fill={c} />
          <path d="M14 14 C30 18 30 40 52 52" stroke={c} strokeWidth="2" strokeDasharray="3 4" fill="none" opacity="0.6" />
          {still ? (
            <>
              <circle cx="30" cy="30" r="4" fill={c} />
              <circle cx="46" cy="48" r="3" fill={c} opacity="0.6" />
            </>
          ) : (
            [0, 0.4, 0.8].map((delay) => (
              <circle key={delay} r="4" fill={c}>
                <animateMotion dur="1.2s" begin={`${delay}s`} repeatCount="indefinite" path="M14 14 C30 18 30 40 52 52" />
                <animate attributeName="opacity" values="1;1;0" dur="1.2s" begin={`${delay}s`} repeatCount="indefinite" />
              </circle>
            ))
          )}
        </g>
      )
    case 'tingling':
      return (
        <g>
          {[
            [16, 18], [32, 12], [48, 20], [22, 32], [42, 34], [14, 46], [30, 48], [50, 50], [34, 28],
          ].map(([cx, cy], i) => (
            <circle key={i} className="twinkle" cx={cx} cy={cy} r="3" fill={c} style={{ animationDelay: `${(i * 0.37) % 1.2}s` }} />
          ))}
        </g>
      )
    case 'stiff':
      return (
        <g>
          <rect x="22" y="10" width="20" height="44" rx="8" fill={c} opacity="0.3" />
          {[20, 32, 44].map((yy, i) => (
            <rect key={yy} className="band" x="14" y={yy - 3} width="36" height="6" rx="3" fill={c} style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
        </g>
      )
  }
}

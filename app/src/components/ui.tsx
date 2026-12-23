import type { ReactNode } from 'react'

export function Chips<T extends string>({
  options, value, onChange, multi,
}: {
  options: readonly T[]
  value: T[] | T | null
  onChange: (v: T[] | T) => void
  multi?: boolean
}) {
  const selected = Array.isArray(value) ? value : value ? [value] : []
  return (
    <div className="chips" role={multi ? 'group' : 'radiogroup'}>
      {options.map((o) => {
        const on = selected.includes(o)
        return (
          <button
            key={o}
            type="button"
            className={`chip${on ? ' on' : ''}`}
            aria-pressed={on}
            onClick={() => {
              if (multi) onChange(on ? selected.filter((x) => x !== o) : [...selected, o])
              else onChange(o)
            }}
          >
            {on && <span aria-hidden>✓ </span>}
            {o}
          </button>
        )
      })}
    </div>
  )
}

export function Card({ title, children, extra }: { title?: ReactNode; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className="card">
      {(title || extra) && (
        <div className="card-head">
          {title && <h3>{title}</h3>}
          {extra}
        </div>
      )}
      {children}
    </section>
  )
}

/** 单个输入框用 label 包裹；一组按钮（group）用带名称的 role=group，避免标题被并入第一个按钮的名称 */
export function Field({ label, hint, children, group }: { label: string; hint?: string; children: ReactNode; group?: boolean }) {
  if (group) {
    return (
      <div className="field" role="group" aria-label={label}>
        <span className="field-label">{label}</span>
        {children}
        {hint && <span className="field-hint">{hint}</span>}
      </div>
    )
  }
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

/** 带文字的状态标签：颜色只作辅助，含义始终写在文字里 */
export function Tag({ tone, children }: { tone: 'ok' | 'warn' | 'muted' | 'bad'; children: ReactNode }) {
  return <span className={`tag tag-${tone}`}>{children}</span>
}

export function speak(text: string) {
  if (!('speechSynthesis' in window)) {
    alert('当前浏览器不支持朗读。')
    return
  }
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'zh-CN'
  u.rate = 0.9
  window.speechSynthesis.speak(u)
}

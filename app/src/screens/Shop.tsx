import { useState } from 'react'
import { useCurrentPatient, useStore } from '../store'
import { ARTICLES, PRODUCTS } from '../data/shop'
import { Card, Tag } from '../components/ui'

/** 好物：护理用品 + 科普（演示用的商业化模块，未接入商城） */
export function Shop() {
  const { state } = useStore()
  const patient = useCurrentPatient()
  const [open, setOpen] = useState<string | null>(null)
  const mine = state.episodes.filter((e) => e.patientId === patient.id && !e.endDate)
  const using = state.meds.filter((m) => m.active && mine.some((e) => e.id === m.episodeId)).map((m) => m.name)
  const hasWound = mine.some((e) => e.kind === '伤口')
  const usingSame = (keywords: string[]) => using.find((n) => keywords.some((k) => n.includes(k)))
  // 有伤口病程时，正在用同类的排前面
  const products = [...PRODUCTS].sort((a, b) => Number(!!usingSame(b.keywords)) - Number(!!usingSame(a.keywords)))

  return (
    <div className="screen">
      <h1>好物</h1>
      <p className="note">演示模块：商品图来自公开电商页面，价格为示例，点"去看看"不会下单。用什么、用多久请听医生的。</p>

      <h2>{hasWound ? `给${patient.name}的防疤护理` : '术后防疤护理'}</h2>
      <div className="shop-grid">
        {products.map((p) => {
          const same = usingSame(p.keywords)
          return (
            <article key={p.id} className="product">
              <img src={`${import.meta.env.BASE_URL}${p.img}`} alt={`${p.brand} ${p.name}`} loading="lazy" />
              <div className="product-body">
                <small className="muted">{p.brand}</small>
                <b>{p.name}</b>
                <small className="muted">{p.spec}</small>
                {same && <Tag tone="ok">正在用：{same}</Tag>}
                <small>{p.forWhat}</small>
                <div className="row between">
                  <span className="price">¥{p.price}<small className="muted inline"> 示例价</small></span>
                  <button className="btn small primary" onClick={() => alert(`演示：「${p.brand} ${p.name}」还没有接入商城。`)}>去看看</button>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      <h2>科普</h2>
      {ARTICLES.map((a) => (
        <Card key={a.id}>
          <button className="article-head" onClick={() => setOpen(open === a.id ? null : a.id)} aria-expanded={open === a.id}>
            <span>
              <Tag tone="muted">{a.tag}</Tag> <b>{a.title}</b>
              <small className="muted">约 {a.minutes} 分钟读完</small>
            </span>
            <span className="go" aria-hidden>{open === a.id ? '−' : '+'}</span>
          </button>
          {open === a.id && (
            <div className="article-body">
              {a.body.map((x, i) => <p key={i}>{x}</p>)}
              <p className="muted small">内容仅供参考，不能代替医生面诊。</p>
            </div>
          )}
        </Card>
      ))}
    </div>
  )
}

import type { QualityId } from '../types'

export interface PainQuality {
  id: QualityId
  name: string
  definition: string
  analogy: string
  /** 口语表达：只用于在讲述中提示对应标准词，不会自动写入 */
  colloquial: string[]
  color: string
}

// 参考 SF-MPQ-2 中文版及 DN4 常用描述，合并为 12 类，见 docs/方案-v1.1-修订稿.md 附录 A
export const PAIN_QUALITIES: PainQuality[] = [
  { id: 'stabbing', name: '刺痛', definition: '尖锐、点状，一下一下扎进去', analogy: '像针扎、像锥子戳', colloquial: ['针扎', '扎着疼', '扎得慌'], color: '#dc2626' },
  { id: 'cutting', name: '刀割样痛', definition: '锐利、成线状，像被划开', analogy: '像刀划', colloquial: ['刀割', '划着疼', '割着疼'], color: '#be123c' },
  { id: 'burning', name: '灼痛', definition: '发热发烫的痛', analogy: '像被烫着、火烧', colloquial: ['火辣辣', '烧着疼', '烫'], color: '#ea580c' },
  { id: 'throbbing', name: '跳痛', definition: '随脉搏一下一下地跳（搏动性痛）', analogy: '像心跳在那里', colloquial: ['一跳一跳', '突突', '跳着疼'], color: '#c026d3' },
  { id: 'dull', name: '钝痛', definition: '不尖锐、范围模糊、沉闷', analogy: '像被重物压着', colloquial: ['闷闷', '隐隐', '闷痛'], color: '#6d28d9' },
  { id: 'sore', name: '酸痛', definition: '酸软无力，劳累后加重', analogy: '像爬完山第二天', colloquial: ['酸', '酸溜溜', '酸软'], color: '#ca8a04' },
  { id: 'distending', name: '胀痛', definition: '由内向外撑着、发胀', analogy: '像要被撑开', colloquial: ['胀', '鼓着', '发胀'], color: '#0d9488' },
  { id: 'cramping', name: '绞痛', definition: '拧着、一阵一阵抽紧（痉挛痛）', analogy: '像拧毛巾', colloquial: ['拧着', '抽着', '揪着', '抽筋'], color: '#9333ea' },
  { id: 'electric', name: '电击样痛', definition: '突然、短促，像通电', analogy: '像碰到电', colloquial: ['过电', '电一下', '触电'], color: '#2563eb' },
  { id: 'radiating', name: '放射痛', definition: '从一点沿着一条线窜到别处', analogy: '像从腰窜到腿', colloquial: ['窜', '牵着疼', '串着疼'], color: '#0891b2' },
  { id: 'tingling', name: '麻木/针刺感', definition: '发麻、蚁走感、感觉变钝', analogy: '像腿坐麻了', colloquial: ['麻', '木', '蚂蚁爬'], color: '#4f46e5' },
  { id: 'stiff', name: '僵紧', definition: '发紧发僵、活动受限，晨起或久坐后明显', analogy: '像生锈的门轴', colloquial: ['僵', '发紧', '不灵活', '打不了弯'], color: '#475569' },
]

export const QUALITY_BY_ID = Object.fromEntries(PAIN_QUALITIES.map((q) => [q.id, q])) as Record<QualityId, PainQuality>

/** 从原话中找出口语表达，返回建议的标准词（需本人确认） */
export function suggestQualities(text: string): { quality: PainQuality; matched: string }[] {
  const out: { quality: PainQuality; matched: string }[] = []
  for (const q of PAIN_QUALITIES) {
    const hit = [q.name, ...q.colloquial].find((w) => text.includes(w))
    if (hit) out.push({ quality: q, matched: hit })
  }
  return out
}

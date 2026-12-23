/**
 * 好物（演示用的商业化模块）：商品图片取自公开的电商商品图，价格为示例，未接入任何商城。
 * keywords 用来和用户正在用的药 / 护理用品匹配，给出"你正在用同类"的提示。
 */
export interface Product {
  id: string
  name: string
  brand: string
  spec: string
  price: number
  img: string
  forWhat: string
  keywords: string[]
}

export interface Article {
  id: string
  title: string
  tag: string
  minutes: number
  body: string[]
}

export const PRODUCTS: Product[] = [
  {
    id: 'gel', name: '硅酮疤痕凝胶', brand: '芭克 Kelo-cote', spec: '6g/支', price: 169, img: 'demo/shop/gel.jpg',
    forWhat: '伤口闭合、拆线后使用；脸部、关节等不方便贴的地方', keywords: ['凝胶', '疤痕膏', '硅酮'],
  },
  {
    id: 'sheet', name: '硅酮疤痕贴', brand: '美皮护 Mepiform', spec: '5×7.5cm · 5片', price: 128, img: 'demo/shop/sheet.jpg',
    forWhat: '平整部位的线状疤痕，每天贴 12 小时以上，可清洗重复用', keywords: ['疤痕贴'],
  },
  {
    id: 'zipper', name: '拉链式减张器', brand: '可孚 Cofoe', spec: '1副 · 5扣', price: 59, img: 'demo/shop/zipper.jpg',
    forWhat: '拆线后减小切口两侧张力，防止疤痕被拉宽', keywords: ['减张器'],
  },
  {
    id: 'tape', name: '免缝胶带 / 减张贴', brand: '3M Steri-Strip', spec: '12×100mm · 6条', price: 39, img: 'demo/shop/tape.jpg',
    forWhat: '小切口对合、拆线后减张；可配合减张器使用', keywords: ['减张贴', '胶带'],
  },
]

export const ARTICLES: Article[] = [
  {
    id: 'a1', title: '拆线后多久开始防疤？要坚持多久？', tag: '时间线', minutes: 2,
    body: [
      '一般等伤口完全闭合、没有渗液和结痂脱落后再开始用硅酮类产品，多数是拆线后 1–2 周，具体以医生说的为准。',
      '疤痕在术后 3–6 个月最容易变宽、变红、增生，这段时间的减张和防疤最关键，通常建议坚持 3 个月以上。',
      '早期避免日晒：紫外线会让新疤颜色变深，出门涂防晒或遮挡。',
    ],
  },
  {
    id: 'a2', title: '减张器怎么戴？什么时候换？', tag: '减张', minutes: 2,
    body: [
      '减张器的作用是把切口两侧的皮肤往中间"拉住"，减少说话、笑、张嘴时对切口的牵拉，防止疤痕被拉宽。',
      '洗脸后把皮肤擦干再贴，两侧底座对称贴在切口两边，收紧到切口不受牵拉即可，不要勒得发白。',
      '边缘翘起、粘性变差或沾水后要更换；如果皮肤发红、起疹、起水疱，先停用并问医生。',
    ],
  },
  {
    id: 'a3', title: '疤痕凝胶和疤痕贴，怎么选？', tag: '防疤', minutes: 3,
    body: [
      '两者都是硅酮类，原理相近：在疤痕表面形成一层保护膜，保持水分，减少增生。',
      '凝胶适合脸部、关节等不方便贴的地方，薄涂一层、每天 2 次，干透后再涂防晒或化妆。',
      '疤痕贴适合平整部位，每天贴 12 小时以上，可以清洗后重复用；和减张器同一位置时，按医生建议选一种或交替。',
    ],
  },
  {
    id: 'a4', title: '这些情况，提前去复诊', tag: '提醒', minutes: 1,
    body: [
      '疤痕明显变宽、隆起变硬，或红、痒越来越重。',
      '切口处渗液、化脓、发热，或周围红肿范围扩大。',
      '用了减张器、凝胶后皮肤持续过敏。',
      '以上只是常见提醒，不能代替医生判断。',
    ],
  },
]

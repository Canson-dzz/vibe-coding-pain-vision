/**
 * 大模型接口（Vite 开发/预览服务器中间件）：
 *   POST /api/ai/intake   讲述 → 结构化信息 + 一个最该追问的问题（带快捷选项）
 *   POST /api/ai/summary  病程数据 → 给医生看的摘要
 *   POST /api/ai/scan     单据照片 → 就诊信息 + 药品清单（视觉识别）
 * 凭证只在服务端读取（ANTHROPIC_API_KEY，或 ANTHROPIC_AUTH_TOKEN + ANTHROPIC_BASE_URL），不会下发到浏览器。
 * 正式部署时把这两个处理函数挂到任意 Node 后端即可。
 */
import type { Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { REGIONS } from '../src/data/regions3d.ts'

const MODEL = 'claude-opus-5-5'

// 与前端 data/painQualities.ts 保持一致
const QUALITIES: [string, string][] = [
  ['stabbing', '刺痛'], ['cutting', '刀割样痛'], ['burning', '灼痛'], ['throbbing', '跳痛（搏动性）'],
  ['dull', '钝痛'], ['sore', '酸痛'], ['distending', '胀痛'], ['cramping', '绞痛（痉挛痛）'],
  ['electric', '电击样痛'], ['radiating', '放射痛'], ['tingling', '麻木/针刺感'], ['stiff', '僵紧'],
]
const REGION_IDS = REGIONS.map((r) => r.id) as [string, ...string[]]
const QUALITY_IDS = QUALITIES.map((q) => q[0]) as [string, ...string[]]

// ---------- 讲述 → 结构化 + 追问 ----------
const IntakeSchema = z.object({
  title: z.string().describe('给这次不舒服起的短名称，如"右侧头疼""左腰疼连着腿麻"，不含诊断'),
  startDate: z.string().nullable().describe('开始日期 YYYY-MM-DD；患者没说就 null'),
  startDateEvidence: z.string().nullable().describe('推出开始日期所依据的原话片段'),
  regions: z.array(z.object({ id: z.enum(REGION_IDS), evidence: z.string() })).describe('患者明确提到的部位，左右以患者自身为准'),
  sideUnclear: z.array(z.string()).describe('提到了但没说左右的部位口语，如"腰"'),
  qualities: z.array(z.object({ id: z.enum(QUALITY_IDS), evidence: z.string() })).describe('与患者原话明确对应的痛感，没把握就不要列'),
  triggers: z.array(z.string()),
  relief: z.array(z.string()),
  accompany: z.array(z.string()).describe('伴随症状'),
  history: z.array(z.string()).describe('既往经历原话（如旧伤、手术），不与本次因果挂钩'),
  uncertain: z.array(z.string()).describe('患者自己说记不清、不确定的内容'),
  redFlags: z.array(z.string()).describe('需要立即就医的危险信号（如胸痛伴呼吸困难、突发剧烈头痛、肢体无力、言语不清、大小便失禁），没有就空'),
  question: z
    .object({
      text: z.string().describe('一个最影响医生理解、且患者没说的问题，口语、简短'),
      options: z.array(z.string()).describe('2–5 个患者可直接点选的简短回答，最后一个通常是"记不清"'),
    })
    .nullable()
    .describe('信息已经足够就 null'),
})
export type IntakeResult = z.infer<typeof IntakeSchema>

const INTAKE_SYSTEM = `你是医院"诊前病史采集"助手，帮助老年患者和代记家属把疼痛说清楚。
只做信息整理和追问，绝不给出诊断、病因推测、用药或治疗建议。
规则：
- 只依据患者原话提取，不补充、不推断原话没有的内容；拿不准就不提取。
- 日期按"今天"换算成 YYYY-MM-DD；"10.23""10/23"表示月.日；比今天晚的月日属于去年。
- 部位用给定的分区 id，左右以患者自身为准；没说左右就放进 sideUnclear，不要猜。
- 每次只问一个问题，优先级：危险信号 > 部位/左右 > 开始时间 > 疼法 > 什么时候加重 > 伴随症状。已经问过、患者答过或说记不清的不要再问。
- 问题和选项用老人能懂的口语，选项要互斥、简短。
可用分区：${REGIONS.map((r) => `${r.id}=${r.label}`).join('；')}
可用痛感：${QUALITIES.map(([id, n]) => `${id}=${n}`).join('；')}`

// ---------- 病程 → 医生摘要 ----------
const SummarySchema = z.object({
  chiefComplaint: z.string().describe('主诉，一句话：部位 + 性质 + 时长，如"右侧颞部搏动性疼痛 2 月余"'),
  course: z.array(z.object({ date: z.string().describe('M/D 或 M/D–M/D，如 9/27、10/8–10/9'), text: z.string().describe('一句话，不超过 40 字') })).describe('按时间的关键转折，最多 6 条；只写变化，不逐日罗列'),
  currentStatus: z.string().describe('最近一周的情况，一到两句，带记录天数'),
  medication: z.string().describe('医嘱用药与自报服用情况，一到两句，只陈述，不评价疗效'),
  gaps: z.array(z.string()).describe('最值得医生追问的空缺或前后矛盾，最多 3 条，每条不超过 40 字'),
  redFlags: z.array(z.string()).describe('记录中出现的危险信号，每条不超过 40 字，没有就空'),
})
export type SummaryResult = z.infer<typeof SummarySchema>

const SUMMARY_SYSTEM = `你为门诊医生整理患者自报的病程（疼痛，或术后伤口/疤痕），医生只有 1 分钟阅读时间。
- kind 为"伤口"时，近况以伤口是否变宽（woundWidth）、有无拉扯感（tension）和护理（减张、凝胶等，见 tags 与用药）为主，疼痛只在有记录时提及。
- 有 phases 时按阶段组织病程转折（如 术前 / 术后 / 拆线后 / 减张防疤），每个阶段一句话。
- 只陈述记录中的事实，每条尽量带日期；不下诊断、不推测病因、不评价疗效、不给治疗建议。
- 区分"患者说""家属记录"；保留诊断原文中的"？""待排"。
- 数据不足就明说"记录不足"，不要编造趋势。
- 中文，简洁，用医生熟悉的表述（如"搏动性""放射至"）。整份摘要控制在 300 字以内。`

// ---------- 单据照片 → 就诊信息 / 药品清单 ----------
const ScannedMed = z.object({
  name: z.string().describe('药品通用名或商品名，照抄'),
  strength: z.string().nullable().describe('规格，如 0.3g/粒、5mg/片；看不清就 null'),
  dose: z.string().nullable().describe('每次用量数值，如 1、0.5、适量；只取个人医嘱'),
  doseUnit: z.string().nullable().describe('单位：粒、片、袋、mL 等'),
  route: z.string().nullable().describe('口服、外用、贴敷、注射等'),
  frequency: z.string().nullable().describe('如 每日1次、每日3次、每晚1次、疼痛时'),
  timing: z.string().nullable().describe('饭前、饭后、睡前、涂于患处等'),
  courseDays: z.number().int().nullable().describe('疗程天数，没写就 null'),
  prn: z.boolean().describe('是否按需（疼时、必要时）'),
  source: z.enum(['个人医嘱', '说明书通用用法', '看不清']).describe('用量和频次的来源：处方/药袋/医生手写为个人医嘱；药盒/说明书印刷的为说明书通用用法'),
  evidence: z.string().describe('照片上对应的原文片段'),
})
const ScanSchema = z.object({
  docType: z.enum(['门诊病历', '诊断书', '检查报告', '处方', '药袋/药盒', '其他']),
  patientName: z.string().nullable().describe('单据上的患者姓名，用于核对是不是这位家人'),
  date: z.string().nullable().describe('就诊或开具日期 YYYY-MM-DD'),
  hospital: z.string().nullable(),
  department: z.string().nullable(),
  doctor: z.string().nullable(),
  diagnosisText: z.string().nullable().describe('诊断原文，保留"？""待排""疑似"'),
  advice: z.string().nullable().describe('医嘱要点、检查安排，一两句'),
  nextVisitDate: z.string().nullable().describe('写明的复诊日期 YYYY-MM-DD；只写"X 周后复诊"时按就诊日期推算'),
  meds: z.array(ScannedMed),
  unreadable: z.array(z.string()).describe('看不清、拿不准的内容，供患者对照原件核对'),
})
export type ScanResult = z.infer<typeof ScanSchema>

const SCAN_SYSTEM = `你帮老年患者把门诊单据（病历、处方、药袋、药盒、检查报告）的照片录入成结构化信息。
- 只抄写照片上看得到的内容，不推断、不补全、不纠正医生写法；看不清就填 null 并写进 unreadable。
- 诊断照原文，保留"？""待排""疑似"。
- 用药最关键：每次用量、频次只能来自"个人医嘱"（处方、药袋标签、医生手写）。药盒或说明书上印刷的"用法用量"是通用用法，不是这位患者的医嘱：此时 dose/doseUnit/frequency/timing 填 null，source 填"说明书通用用法"。
- 规格（每粒/每片含量）和每次用量是两回事，不要把"0.3g"填进每次用量。
- 不给任何用药建议或诊断意见。`

let client: Anthropic | null = null
const getClient = () => (client ??= new Anthropic())

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

async function callStructured<T extends z.ZodType>(schema: T, system: string, user: string | Anthropic.Beta.BetaContentBlockParam[], effort: 'low' | 'medium'): Promise<z.infer<T>> {
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // 安全分类器拒答时由服务端自动换模型重试
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: 'user', content: user }],
  })
  if (response.stop_reason === 'refusal') throw new Error('模型拒绝回答（refusal）')
  if (response.stop_reason === 'max_tokens') throw new Error('输出被截断（max_tokens）')
  if (!response.parsed_output) throw new Error('模型输出无法解析为约定格式')
  return response.parsed_output as z.infer<T>
}

const IntakeBody = z.object({
  text: z.string().max(4000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  asked: z.array(z.object({ q: z.string(), a: z.string() })).max(20).default([]),
})

const SummaryBody = z.object({ today: z.string(), episode: z.unknown() })

const ScanBody = z.object({
  today: z.string(),
  images: z.array(z.object({ mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().max(6_000_000) })).min(1).max(4),
})

async function handle(req: IncomingMessage, res: ServerResponse, kind: 'intake' | 'summary' | 'scan') {
  if (req.method !== 'POST') return send(res, 405, { error: '仅支持 POST' })
  let body: unknown
  try {
    body = await readJson(req)
  } catch {
    return send(res, 400, { error: '请求体不是合法 JSON' })
  }
  try {
    if (kind === 'intake') {
      const p = IntakeBody.safeParse(body)
      if (!p.success) return send(res, 400, { error: '参数不合法', detail: p.error.issues })
      const { text, today, asked } = p.data
      const user = `今天是 ${today}。\n患者讲述：\n"""${text}"""\n${asked.length ? `已经问过：\n${asked.map((x) => `问：${x.q}\n答：${x.a}`).join('\n')}` : '还没有追问过。'}`
      return send(res, 200, { result: await callStructured(IntakeSchema, INTAKE_SYSTEM, user, 'low') })
    }
    if (kind === 'scan') {
      const p = ScanBody.safeParse(body)
      if (!p.success) return send(res, 400, { error: '参数不合法', detail: p.error.issues })
      const content: Anthropic.Beta.BetaContentBlockParam[] = [
        ...p.data.images.map((im) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: im.mediaType, data: im.data } })),
        { type: 'text', text: `今天是 ${p.data.today}。请录入这${p.data.images.length > 1 ? ' ' + p.data.images.length + ' 张' : '张'}单据照片。` },
      ]
      return send(res, 200, { result: await callStructured(ScanSchema, SCAN_SYSTEM, content, 'medium') })
    }
    const p = SummaryBody.safeParse(body)
    if (!p.success) return send(res, 400, { error: '参数不合法', detail: p.error.issues })
    const user = `今天是 ${p.data.today}。以下是患者自报的病程记录（JSON）：\n${JSON.stringify(p.data.episode)}`
    return send(res, 200, { result: await callStructured(SummarySchema, SUMMARY_SYSTEM, user, 'medium') })
  } catch (err) {
    // 区分可重试与不可重试，前端据此提示并退回本地规则
    if (err instanceof Anthropic.AuthenticationError) return send(res, 503, { error: '大模型凭证无效或未配置' })
    if (err instanceof Anthropic.RateLimitError) return send(res, 429, { error: '大模型请求过多，请稍后再试' })
    if (err instanceof Anthropic.APIConnectionError) return send(res, 502, { error: '无法连接大模型服务' })
    if (err instanceof Anthropic.APIError) return send(res, 502, { error: `大模型服务错误 ${err.status ?? ''}`.trim() })
    console.error(`[ai/${kind}] 处理失败`, err)
    return send(res, 500, { error: err instanceof Error ? err.message : '未知错误' })
  }
}

export function aiPlugin(): Plugin {
  const mount = (register: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => void) => {
    register('/api/ai/intake', (req, res) => void handle(req, res, 'intake'))
    register('/api/ai/summary', (req, res) => void handle(req, res, 'summary'))
    register('/api/ai/scan', (req, res) => void handle(req, res, 'scan'))
  }
  return {
    name: 'pain-vision-ai',
    configureServer(server) {
      mount((p, fn) => server.middlewares.use(p, fn))
    },
    configurePreviewServer(server) {
      mount((p, fn) => server.middlewares.use(p, fn))
    },
  }
}

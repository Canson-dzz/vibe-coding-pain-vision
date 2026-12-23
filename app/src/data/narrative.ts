import { REGION_BY_ID, type Region3D } from './regions3d'
import { suggestQualities } from './painQualities'
import { parseStartDate } from '../date'

/**
 * 首版用规则模拟"AI 追问"：把原话拆为本次症状 / 既往经历 / 不确定事项，
 * 识别部位、起病时间、诱因，并按优先级给出待追问的问题（界面每次只问一个）。
 * 后续替换为大模型时保持同样的输入输出。
 */
export interface DetectedRegion {
  region: Region3D
  word: string
  side: 'l' | 'r' | null
}

export interface ParsedNarrative {
  symptoms: string[]
  history: string[]
  uncertain: string[]
  regions: DetectedRegion[]
  startDate: string | null
  triggers: string[]
  accompany: string[]
  qualitySuggestions: ReturnType<typeof suggestQualities>
  title: string
  questions: string[]
}

const HISTORY_RE = /(年轻时|以前|过去|曾经|那年|摔过|做过手术|动过手术|老毛病|多年前|有.{0,4}病史)/
const UNCERTAIN_RE = /(记不清|不记得|忘了|好像|可能|大概|说不准|不确定)/
export const TRIGGER_WORDS = ['下楼', '上楼', '走路', '久站', '久坐', '起身', '蹲下', '弯腰', '转身', '抬手', '提重物', '咳嗽', '熬夜', '劳累', '受凉', '阴雨天', '吃饭后', '情绪紧张']
export const RELIEF_WORDS = ['休息', '躺着', '睡一觉', '热敷', '冷敷', '按摩', '活动开', '吃止痛药']
export const ACCOMPANY_WORDS = ['恶心', '呕吐', '怕光', '怕声音', '头晕', '发热', '麻木', '无力', '肿', '发红', '僵硬', '失眠']
export const TIME_WORDS = ['早上', '上午', '下午', '晚上', '夜里', '饭后', '没规律']

// 口语部位 → 分区（未说左右时先按右侧，并提示核对）
const PART_WORDS: [string, string][] = [
  ['太阳穴', 'temple'], ['额头', 'forehead'], ['脑门', 'forehead'], ['头顶', 'vertex'], ['后脑勺', 'occiput'], ['后脑', 'occiput'],
  ['偏头', 'temple'], ['半边头', 'temple'], ['头', 'temple'], ['耳朵', 'ear'], ['脸', 'face'], ['下巴', 'jaw'],
  ['脖子后', 'neck_back'], ['后脖子', 'neck_back'], ['脖子', 'neck_back'], ['颈椎', 'neck_back'],
  ['肩胛', 'scapula'], ['肩膀', 'shoulder_front'], ['肩', 'shoulder_front'],
  ['胸口', 'sternum'], ['胸', 'chest'], ['心窝', 'epigastric'], ['胃', 'epigastric'], ['肚脐', 'umbilical'], ['小肚子', 'suprapubic'], ['肚子', 'umbilical'],
  ['后背', 'thoracic_spine'], ['腰椎', 'lumbar_spine'], ['腰', 'lumbar'], ['尾巴骨', 'sacrum'], ['屁股', 'buttock'], ['臀', 'buttock'],
  ['大腿根', 'groin'], ['胯', 'hip_lateral'], ['髋', 'hip_lateral'],
  ['胳膊肘', 'elbow'], ['肘', 'elbow'], ['胳膊', 'upperarm_front'], ['手腕', 'wrist'], ['手指', 'hand'], ['手', 'hand'],
  ['膝盖后', 'popliteal'], ['腿弯', 'popliteal'], ['膝盖', 'knee_front'], ['膝', 'knee_front'],
  ['大腿', 'thigh_front'], ['小腿肚', 'calf'], ['小腿', 'calf'], ['腿', 'thigh_front'],
  ['脚踝', 'ankle'], ['脚后跟', 'heel'], ['脚跟', 'heel'], ['脚背', 'foot'], ['脚', 'foot'],
]

export function splitSentences(text: string): string[] {
  return text.split(/[。！？!?；;\n]/).map((s) => s.trim()).filter(Boolean)
}

export function detectRegions(text: string): DetectedRegion[] {
  const found: DetectedRegion[] = []
  const seen = new Set<string>()
  let rest = text
  for (const [word, key] of PART_WORDS) {
    let idx = rest.indexOf(word)
    while (idx >= 0) {
      const before = rest.slice(Math.max(0, idx - 4), idx)
      const side = /右/.test(before) ? 'r' : /左/.test(before) ? 'l' : null
      const id = REGION_BY_ID[key] ? key : `${key}_${side ?? 'r'}`
      if (REGION_BY_ID[id] && !seen.has(id)) {
        seen.add(id)
        found.push({ region: REGION_BY_ID[id], word, side: REGION_BY_ID[key] ? null : side })
      }
      // 已匹配的词替换为占位，避免"膝盖"再被"膝"匹配一次
      rest = rest.slice(0, idx) + '　'.repeat(word.length) + rest.slice(idx + word.length)
      idx = rest.indexOf(word)
    }
  }
  // 同一部位既有"左/右"又有未说明左右的提及（如"闪了腰……左边腰疼"），以说明了的为准
  return found.filter((f) => f.side !== null || f.region.side === 'c' || !found.some((g) => g !== f && g.region.part === f.region.part && g.side !== null))
}

export function parseNarrative(text: string): ParsedNarrative {
  const sentences = splitSentences(text)
  const symptoms: string[] = []
  const history: string[] = []
  const uncertain: string[] = []
  for (const s of sentences) {
    if (UNCERTAIN_RE.test(s)) uncertain.push(s)
    else if (HISTORY_RE.test(s)) history.push(s)
    else symptoms.push(s)
  }
  // 部位、时间只从本次症状里找，避免把旧伤当成这次的疼痛
  const current = symptoms.join('。')
  const regions = detectRegions(current.replace(/头晕|头发|手术|手机|脚步/g, '　'))
  const startDate = parseStartDate(current)
  const triggers = TRIGGER_WORDS.filter((w) => current.includes(w) || (w === '下楼' && /下楼梯/.test(current)))
  const accompany = ACCOMPANY_WORDS.filter((w) => current.includes(w) || (w === '怕光' && /见光|看见光|光.{0,2}难受/.test(current)) || (w === '恶心' && /想吐/.test(current)))
  const qualitySuggestions = suggestQualities(current)

  const first = regions[0]
  const sideWord = first?.side === 'r' ? '右' : first?.side === 'l' ? '左' : ''
  const painWord = /麻/.test(current) && !/疼|痛/.test(current) ? '麻' : '疼'
  const title = first ? `${sideWord}${first.word === '头' ? '头' : first.word}${painWord}` : ''

  const questions: string[] = []
  const ambiguous = regions.find((r) => r.region.side !== 'c' && r.side === null)
  if (regions.length === 0) questions.push('主要是身体哪个地方不舒服？')
  if (ambiguous) questions.push(`是左边还是右边的${ambiguous.word}？`)
  if (!startDate) questions.push('大概是从哪天开始的？')
  if (qualitySuggestions.length === 0) questions.push('是怎么个疼法？像针扎、发酸、发胀，还是一跳一跳的？')
  if (triggers.length === 0) questions.push('做什么的时候更疼？比如上下楼、起身、熬夜？')

  return { symptoms, history, uncertain, regions, startDate, triggers, accompany, qualitySuggestions, title, questions }
}

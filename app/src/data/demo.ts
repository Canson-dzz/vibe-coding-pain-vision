import type { AppState, BodyState, Entry, Episode, MedLog, MedPlan, PainMark, Visit } from '../types'
import { addDays, today } from '../date'
import { courseEnd } from './journey'

/** 可复现的伪随机 */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const BY = '家属：女儿'

const body = (marks: PainMark[], b: Partial<BodyState>): BodyState => ({
  marks, strokes: [], notes: [], qualities: [], noneMatch: false, ownWords: '', frequency: '', durationEach: '',
  timeOfDay: [], triggers: [], relief: [], accompany: [], ...b,
})

const entry = (e: Partial<Entry> & Pick<Entry, 'id' | 'episodeId' | 'date'>): Entry => ({
  recordedBy: BY, createdAt: e.date + 'T20:00:00', text: '', photos: [], noPain: false, intensity: null, change: null,
  activity: '', activityLevel: null, attacks: null, body: null, ...e,
})

const med = (m: Partial<MedPlan> & Pick<MedPlan, 'id' | 'episodeId' | 'name' | 'startDate'>): MedPlan => ({
  recordedBy: BY, strength: '', dose: '1', doseUnit: '片', route: '口服', frequency: '每日1次', timing: '饭后', courseDays: 0,
  prn: false, times: ['08:00'], confirmed: true, version: 1, active: true, ...m,
})

const shift = (hhmm: string, min: number) => {
  const total = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) + min
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * 按计划生成服药打卡：大多按时，偶尔晚吃、漏服、记不清或忘了打卡。
 * forgot 里的日子整天没打卡（模拟出门、忘记）。
 */
function doseLogs(m: MedPlan, until: string, rand: () => number, forgot: string[] = [], by = BY): MedLog[] {
  const out: MedLog[] = []
  const last = [courseEnd(m) ?? until, m.stoppedOn ?? until, until].sort()[0]
  for (let d = m.startDate; d <= last; d = addDays(d, 1)) {
    if (forgot.includes(d)) continue
    for (const slot of m.times) {
      const r = rand()
      if (r < 0.025) continue
      const status = r < 0.045 ? '未服' : r < 0.055 ? '记不清' : '已服'
      const late = rand() < 0.06
      out.push({
        id: `l-${m.id}-${d}-${slot}`, episodeId: m.episodeId, recordedBy: by, planId: m.id, date: d, slot, status,
        actualTime: status === '已服' ? shift(slot, late ? 90 + Math.round(rand() * 60) : Math.round(rand() * 20)) : undefined,
      })
    }
  }
  return out
}

/** 示例照片放在 public/demo/ 下 */
const pic = (path: string, caption: string) => ({ id: `demo/${path}`, caption })

/**
 * 虚构示例（日期相对今天生成；舟的记录是真实日期和照片）：
 * 1. 李建国 · 右侧头疼（约两个月前起，发作性跳痛，神经内科两次就诊，好转中）
 * 2. 李建国 · 右膝下楼疼（骨科就诊一次，明天复诊）
 * 3. 李建国 · 腰疼连着左腿麻（已痊愈）
 * 4. 李建国 · 腰椎退变，长期腰酸（慢性，已记录一年多）
 * 5. 王秀英 · 左肩疼抬不起手（刚开始记录，还没就诊）
 * 6. 舟 · 右脸颊皮脂腺痣切除术后（10/31 面诊 → 11/10 手术 → 11/17 拆线 → 长期减张防疤；真实照片，只写本人说过的）
 */
/** 示例数据改版时加一，已保存的示例病程会自动换成新版（用户自己建的不动） */
export const DEMO_VERSION = 5

export function createDemoState(): AppState {
  const t = today()
  const d = (n: number) => addDays(t, n)
  const rand = rng(7)
  const P1 = 'p-li'
  const P2 = 'p-wang'
  const P3 = 'p-zhou'
  const until = d(-1)

  // ---------- 1. 头疼：按天补记的发病经过 + 每日记录 ----------
  const e1: Episode = {
    id: 'e-head', patientId: P1, title: '右侧头疼', startDate: d(-65), status: '好转中',
    story: '开始是右边太阳穴一小块隐隐地疼，后来一跳一跳地疼，一疼就是大半天，看见光就难受，有时候想吐。熬夜以后更容易犯。',
    history: ['以前没这么疼过'], uncertain: [], createdBy: '本人', createdAt: d(-62) + 'T20:10:00',
  }
  const headBody = (freq: string, dur: string, extra: Partial<BodyState> = {}) =>
    body([{ id: 'hm1', regionId: 'temple_r', form: '片状' }], {
      qualities: ['throbbing'], frequency: freq, durationEach: dur, timeOfDay: ['下午'], triggers: ['熬夜', '劳累'],
      relief: ['躺着', '睡一觉'], accompany: ['怕光', '恶心'], ...extra,
    })
  const n1: Entry[] = [
    entry({ id: 'h-65', episodeId: e1.id, date: d(-65), recordedBy: '本人', intensity: 2, text: '右边太阳穴一小块隐隐地疼，没在意。',
      body: body([{ id: 'hm0', regionId: 'temple_r', form: '点状' }], { qualities: ['dull'], frequency: '偶尔', durationEach: '几分钟' }) }),
    entry({ id: 'h-64', episodeId: e1.id, date: d(-64), recordedBy: '本人', intensity: 5, text: '下午开始一跳一跳的，躺下翻身更疼。', attacks: 1 }),
    entry({ id: 'h-63', episodeId: e1.id, date: d(-63), recordedBy: '本人', intensity: 7, attacks: 1, text: '变成跳着疼，看手机屏幕刺眼，想吐。',
      body: headBody('每周两三次', '4–6 小时', { marks: [{ id: 'hm1', regionId: 'temple_r', form: '片状' }, { id: 'hm2', regionId: 'forehead', form: '片状' }] }) }),
    entry({ id: 'h-62', episodeId: e1.id, date: d(-62), recordedBy: '本人', intensity: 4, attacks: 1, change: '好些', text: '在家休息了半天，好一些。' }),
  ]
  for (let n = -61; n <= -1; n++) {
    if (rand() < 0.2) continue
    const progress = (n + 61) / 61
    const attack = n === -40 || rand() < 0.42 - progress * 0.3
    n1.push(entry({
      id: `h${n}`, episodeId: e1.id, date: d(n), recordedBy: rand() < 0.5 ? '本人' : BY, noPain: !attack,
      intensity: attack ? Math.max(2, Math.round(7 - progress * 4 + (rand() - 0.5) * 2)) : 0,
      change: attack ? (progress > 0.4 ? '好些' : '差不多') : null, activity: '看书看电视',
      activityLevel: attack ? (progress > 0.5 ? '有点疼' : '很疼') : '轻松', attacks: attack ? 1 : 0,
      text: n === -40 ? '没以前那么厉害了，吃了止痛药两小时缓解。' : n === -3 ? '这周只疼了一次，睡一觉就好了。' : '',
      body: n === -40 ? headBody('每周一次', '2–4 小时') : n === -5 ? headBody('两周一次', '1–2 小时') : null,
    }))
  }
  const v1: Visit[] = [
    {
      id: 'v-h1', episodeId: e1.id, recordedBy: BY, date: d(-53), hospital: '市第一人民医院', department: '神经内科', doctor: '张医生',
      diagnosisText: '偏头痛？', advice: '查头颅 MRI；记录头痛日记；避免熬夜。', nextVisitDate: d(-39),
      docs: [{ id: 'dh1', type: '门诊病历', status: '已核对' }, { id: 'dh2', type: '处方', status: '已核对' }],
    },
    {
      id: 'v-h2', episodeId: e1.id, recordedBy: BY, date: d(-39), hospital: '市第一人民医院', department: '神经内科', doctor: '张医生',
      diagnosisText: '偏头痛（无先兆）', advice: 'MRI 未见明显异常。开始预防用药，6 周后复诊。', nextVisitDate: d(4),
      docs: [{ id: 'dh3', type: '检查报告', status: '已核对' }, { id: 'dh4', type: '门诊病历', status: '已核对' }, { id: 'dh5', type: '处方', status: '待核对' }],
    },
  ]
  // 第一次：止痛 + 止吐（按需）；第二次确诊后加预防用药，急性期换成曲普坦
  const m1: MedPlan[] = [
    med({ id: 'med-ibu', episodeId: e1.id, visitId: 'v-h1', name: '布洛芬缓释胶囊', strength: '0.3g/粒', doseUnit: '粒', frequency: '头痛时', prn: true, times: [], startDate: d(-53) }),
    med({ id: 'med-dom', episodeId: e1.id, visitId: 'v-h1', name: '多潘立酮片', strength: '10mg/片', frequency: '恶心时', timing: '饭前', prn: true, times: [], startDate: d(-53) }),
    med({ id: 'med-flu', episodeId: e1.id, visitId: 'v-h2', name: '盐酸氟桂利嗪胶囊', strength: '5mg/粒', doseUnit: '粒', frequency: '每晚1次', timing: '睡前', courseDays: 56, times: ['21:30'], startDate: d(-39) }),
    med({ id: 'med-b2', episodeId: e1.id, visitId: 'v-h2', name: '维生素B2片', strength: '10mg/片', frequency: '每日3次', courseDays: 56, times: ['08:00', '12:30', '18:30'], startDate: d(-39) }),
    med({ id: 'med-zol', episodeId: e1.id, visitId: 'v-h2', name: '佐米曲普坦片', strength: '2.5mg/片', frequency: '头痛发作时', timing: '不限', prn: true, times: [], startDate: d(-39) }),
  ]
  const headForgot = [d(-33), d(-21), d(-20), d(-8)]
  const l1: MedLog[] = [
    ...doseLogs(m1[2], until, rand, headForgot),
    ...doseLogs(m1[3], until, rand, headForgot),
  ]
  for (const e of n1) {
    if (!(e.attacks ?? 0) || e.date < d(-53)) continue
    // 确诊前用布洛芬，之后头痛发作先用曲普坦
    const plan = e.date >= d(-39) ? 'med-zol' : 'med-ibu'
    l1.push({ id: `l-${plan}-${e.date}`, episodeId: e1.id, recordedBy: '本人', planId: plan, date: e.date, slot: 'prn', status: '已服', actualTime: '15:30' })
    if ((e.intensity ?? 0) >= 6) l1.push({ id: `l-dom-${e.date}`, episodeId: e1.id, recordedBy: '本人', planId: 'med-dom', date: e.date, slot: 'prn', status: '已服', actualTime: '15:35' })
  }
  const headPhoto = n1.find((e) => e.date >= d(-30))
  if (headPhoto) {
    headPhoto.photos = [pic('gen/meds.jpg', '按周分好的药盒，晚上那格是氟桂利嗪')]
    headPhoto.text ||= '女儿把一周的药分好了，省得忘。'
  }

  // ---------- 2. 右膝 ----------
  const e2: Episode = {
    id: 'e-knee', patientId: P1, title: '右膝下楼疼', startDate: d(-15), status: '进行中',
    story: '我年轻时摔过。最近两个星期右膝疼，走平路还行，下楼最疼，膝盖里面酸酸的。',
    history: ['我年轻时摔过'], uncertain: [], createdBy: '本人', createdAt: d(-15) + 'T09:00:00',
  }
  const kneeBody = body(
    [{ id: 'mk1', regionId: 'knee_medial_r', form: '片状' }, { id: 'mk2', regionId: 'knee_front_r', form: '点状' }],
    { qualities: ['sore', 'dull'], ownWords: '膝盖里面酸酸的', frequency: '每天多次', durationEach: '下楼时持续，停下几分钟缓解',
      timeOfDay: ['早上'], triggers: ['下楼', '起身'], relief: ['休息', '热敷'], accompany: ['僵硬'] },
  )
  kneeBody.notes = [{ id: 'kn1', regionId: 'knee_medial_r', text: '一按这里就疼' }]
  const kneePlan: [number, Entry['change'], Entry['activityLevel'], number, string][] = [
    [-13, '差不多', '很疼', 6, ''], [-11, '差不多', '很疼', 6, '夜里也有点胀'], [-8, '好些', '很疼', 5, ''], [-6, '好些', '有点疼', 4, ''],
    [-4, '差不多', '有点疼', 4, '阴天更明显'], [-2, '好些', '有点疼', 3, ''], [-1, '好些', '有点疼', 3, '走平路轻松了，下楼还是疼'],
  ]
  const n2: Entry[] = [
    entry({ id: 'k-15', episodeId: e2.id, date: d(-15), recordedBy: '本人', intensity: 6, activity: '下楼', activityLevel: '很疼', text: '下楼梯右膝里面酸疼。', body: kneeBody,
      photos: [pic('gen/knee.jpg', '右膝内侧比左边肿一点')] }),
    ...kneePlan.map(([n, change, activityLevel, intensity, text], i) =>
      entry({ id: `k${n}`, episodeId: e2.id, date: d(n), recordedBy: i % 2 ? '本人' : BY, intensity, change, activity: '下楼', activityLevel,
        text: n === -8 ? '晚上涂了药膏再热敷，舒服些。' : text, photos: n === -8 ? [pic('gen/knee2.jpg', '涂药膏后，旁边是热敷袋')] : [] })),
  ]
  const v2: Visit[] = [{
    id: 'v-k1', episodeId: e2.id, recordedBy: BY, date: d(-13), hospital: '区中医院', department: '骨科', doctor: '李医生',
    diagnosisText: '右膝骨关节炎？', advice: '拍右膝 X 光；少爬楼；做股四头肌锻炼。', nextVisitDate: d(1),
    docs: [{ id: 'dk1', type: '门诊病历', status: '已核对' }, { id: 'dk2', type: '处方', status: '已核对' }],
  }]
  // 止痛 + 护胃 + 软骨保护 + 补钙，外加外用药膏
  const m2: MedPlan[] = [
    med({ id: 'med-cel', episodeId: e2.id, visitId: 'v-k1', name: '塞来昔布胶囊', strength: '0.2g/粒', doseUnit: '粒', timing: '早饭后', courseDays: 14, times: ['08:30'], startDate: d(-13) }),
    med({ id: 'med-ome', episodeId: e2.id, visitId: 'v-k1', name: '奥美拉唑肠溶胶囊', strength: '20mg/粒', doseUnit: '粒', timing: '早饭前', courseDays: 14, times: ['07:30'], startDate: d(-13) }),
    med({ id: 'med-gls', episodeId: e2.id, visitId: 'v-k1', name: '硫酸氨基葡萄糖胶囊', strength: '0.25g/粒', dose: '2', doseUnit: '粒', frequency: '每日3次', timing: '饭时', courseDays: 42, times: ['08:00', '12:30', '18:30'], startDate: d(-13) }),
    med({ id: 'med-cad', episodeId: e2.id, visitId: 'v-k1', name: '碳酸钙D3片', strength: '600mg/片', timing: '午饭后', times: ['12:30'], startDate: d(-13) }),
    med({ id: 'med-dic', episodeId: e2.id, visitId: 'v-k1', name: '双氯芬酸二乙胺乳胶剂', strength: '20g/支', dose: '适量', doseUnit: '', route: '外用', frequency: '疼痛时', timing: '涂于右膝', prn: true, times: [], startDate: d(-13) }),
  ]
  const kneeForgot = [d(-9), d(-5)]
  const l2: MedLog[] = m2.filter((m) => !m.prn).flatMap((m) => doseLogs(m, until, rand, kneeForgot))
  for (const n of [-12, -10, -8, -4]) l2.push({ id: `l-dic${n}`, episodeId: e2.id, recordedBy: '本人', planId: 'med-dic', date: d(n), slot: 'prn', status: '已服', actualTime: '20:00' })

  // ---------- 3. 腰疼（已痊愈） ----------
  const s3 = -150
  const e3: Episode = {
    id: 'e-back', patientId: P1, title: '腰疼连着左腿麻', startDate: d(s3), status: '已痊愈', endDate: d(s3 + 69),
    story: '搬花盆闪了一下腰，左边腰疼，疼起来像过电一样窜到左边小腿，小腿外侧发麻。',
    history: [], uncertain: ['具体是哪天搬的花盆记不清'], createdBy: BY, createdAt: d(s3) + 'T10:00:00',
  }
  const n3: Entry[] = [
    entry({ id: 'b0', episodeId: e3.id, date: d(s3), intensity: 8, text: '弯腰咳嗽都疼，晚上翻身疼醒。',
      body: body([{ id: 'mb1', regionId: 'lumbar_l', form: '片状' }, { id: 'mb2', regionId: 'buttock_l', form: '放射', endRegionId: 'calf_l' }],
        { qualities: ['electric', 'radiating', 'tingling'], ownWords: '像过电一样窜到小腿', frequency: '一直疼', durationEach: '一直疼', timeOfDay: ['夜里'], triggers: ['弯腰', '咳嗽', '久坐'], relief: ['躺着'], accompany: ['麻木'] }) }),
  ]
  for (let n = s3 + 1; n <= s3 + 69; n += 3) {
    const p = (n - s3) / 69
    const intensity = Math.max(0, Math.round(8 - p * 9))
    n3.push(entry({
      id: `b${n}`, episodeId: e3.id, date: d(n), noPain: intensity === 0, intensity, change: intensity === 0 ? null : '好些', activity: '弯腰',
      activityLevel: intensity >= 6 ? '做不了' : intensity >= 4 ? '很疼' : intensity >= 1 ? '有点疼' : '轻松',
      text: n === s3 + 31 ? '腿不麻了，腰还有点酸。' : '',
      body: n === s3 + 31 ? body([{ id: 'mb3', regionId: 'lumbar_l', form: '片状' }], { qualities: ['dull'], frequency: '每天一两次', durationEach: '几分钟', triggers: ['久坐'], relief: ['活动开'] }) : null,
    }))
  }
  const v3: Visit[] = [
    {
      id: 'v-b1', episodeId: e3.id, recordedBy: BY, date: d(s3 + 2), hospital: '市第一人民医院', department: '骨科', doctor: '王医生',
      diagnosisText: '腰椎间盘突出症（L4/5）？', advice: '腰椎 MRI；卧床休息；理疗。', nextVisitDate: d(s3 + 16), docs: [{ id: 'db1', type: '门诊病历', status: '已核对' }],
    },
    {
      id: 'v-b2', episodeId: e3.id, recordedBy: BY, date: d(s3 + 16), hospital: '市第一人民医院', department: '骨科', doctor: '王医生',
      diagnosisText: '腰椎间盘突出症 L4/5', advice: '继续理疗 2 周；之后做腰背肌锻炼。', docs: [{ id: 'db2', type: '检查报告', status: '已核对' }],
    },
  ]
  const m3: MedPlan[] = [
    med({ id: 'med-mec', episodeId: e3.id, visitId: 'v-b1', name: '甲钴胺片', strength: '0.5mg/片', frequency: '每日3次', courseDays: 30, times: ['08:00', '12:30', '18:30'], startDate: d(s3 + 2), active: false, stoppedOn: d(s3 + 31) }),
    med({ id: 'med-lox', episodeId: e3.id, visitId: 'v-b1', name: '洛索洛芬钠片', strength: '60mg/片', frequency: '每日3次', courseDays: 7, times: ['08:00', '12:30', '18:30'], startDate: d(s3 + 2), active: false, stoppedOn: d(s3 + 8) }),
    med({ id: 'med-epe', episodeId: e3.id, visitId: 'v-b1', name: '盐酸乙哌立松片', strength: '50mg/片', frequency: '每日3次', courseDays: 14, times: ['08:00', '12:30', '18:30'], startDate: d(s3 + 2), active: false, stoppedOn: d(s3 + 15) }),
  ]
  const l3: MedLog[] = m3.flatMap((m) => doseLogs(m, until, rand))

  // ---------- 4. 长期：腰酸（慢性，一年多） ----------
  const s4 = -420
  const e4: Episode = {
    id: 'e-chronic', patientId: P1, title: '长期腰酸（腰椎退变）', startDate: d(s4), status: '进行中',
    story: '这几年腰一直酸，久坐、阴雨天更明显，活动开会好一些。',
    history: ['医生说是腰椎退变'], uncertain: [], createdBy: BY, createdAt: d(s4) + 'T10:00:00',
  }
  const n4: Entry[] = [
    entry({ id: 'c0', episodeId: e4.id, date: d(s4), intensity: 4, text: '开始记录。',
      body: body([{ id: 'mc1', regionId: 'lumbar_spine', form: '片状' }, { id: 'mc2', regionId: 'lumbar_l', form: '片状' }, { id: 'mc3', regionId: 'lumbar_r', form: '片状' }],
        { qualities: ['sore', 'stiff'], frequency: '每天一两次', durationEach: '半小时内', timeOfDay: ['早上'], triggers: ['久坐', '阴雨天'], relief: ['活动开', '热敷'] }) }),
  ]
  for (let n = s4 + 7; n <= -1; n += 7) {
    if (rand() < 0.25) continue
    const winter = Math.cos(((n % 365) / 365) * Math.PI * 2) // 季节波动
    n4.push(entry({
      id: `c${n}`, episodeId: e4.id, date: d(n), intensity: Math.max(1, Math.round(3.5 + winter * 1.2 + (rand() - 0.5) * 2)),
      change: '差不多', activity: '久坐后起身', activityLevel: '有点疼', text: n === -63 ? '天冷了，早上起来腰发僵，活动十来分钟好些。' : '',
    }))
  }

  const backPhoto = n4.find((e) => e.date >= d(-63))
  if (backPhoto) {
    backPhoto.photos = [pic('gen/back.jpg', '早上起来腰僵，趴着热敷一会儿')]
    backPhoto.text ||= '天冷了，早上起来腰发僵，热敷十来分钟好些。'
  }
  const v4: Visit[] = [{
    id: 'v-c1', episodeId: e4.id, recordedBy: BY, date: d(s4 + 3), hospital: '市第一人民医院', department: '骨科', doctor: '王医生',
    diagnosisText: '腰椎退行性变', advice: '坚持腰背肌锻炼；避免久坐；疼时外用止痛贴。', docs: [{ id: 'dc1', type: '门诊病历', status: '已核对' }],
  }]
  const m4: MedPlan[] = [
    med({ id: 'med-loxp', episodeId: e4.id, visitId: 'v-c1', name: '洛索洛芬钠凝胶贴膏', strength: '100mg/贴', doseUnit: '贴', route: '贴敷', frequency: '疼痛时', timing: '贴于腰部，每天不超过1次', prn: true, times: [], startDate: d(s4 + 3) }),
  ]
  const l4: MedLog[] = [-60, -45, -30, -16, -6].map((n) => ({ id: `l-loxp${n}`, episodeId: e4.id, recordedBy: BY, planId: 'med-loxp', date: d(n), slot: 'prn', status: '已服' as const, actualTime: '09:00' }))

  // ---------- 5. 王秀英 · 左肩 ----------
  const e5: Episode = {
    id: 'e-shoulder', patientId: P2, title: '左肩疼抬不起手', startDate: d(-20), status: '进行中',
    story: '左边肩膀疼了快三个星期，梳头抬不起手，夜里压着睡会疼醒。',
    history: [], uncertain: [], createdBy: '本人', createdAt: d(-20) + 'T19:00:00',
  }
  const n5: Entry[] = [
    entry({ id: 's-20', episodeId: e5.id, date: d(-20), recordedBy: '本人', intensity: 5, activity: '抬手梳头', activityLevel: '很疼', text: '梳头抬不起手。',
      body: body([{ id: 'ms1', regionId: 'shoulder_front_l', form: '片状' }, { id: 'ms2', regionId: 'shoulder_back_l', form: '片状' }],
        { qualities: ['sore', 'stiff'], frequency: '每天多次', durationEach: '几分钟', timeOfDay: ['夜里'], triggers: ['抬手'], relief: ['热敷'], accompany: ['失眠'] }) }),
    ...[-18, -15, -12, -9, -6, -3, -1].map((n, i) =>
      entry({ id: `s${n}`, episodeId: e5.id, date: d(n), recordedBy: '本人', intensity: 5 + (i % 2), change: '差不多', activity: '抬手梳头', activityLevel: '很疼',
        text: i === 6 ? '还是抬不起来，想去医院看看。' : i === 2 ? '夜里压着左边睡又疼醒了。自己买了膏药贴上。' : '',
        photos: i === 2 ? [pic('gen/shoulder.jpg', '左肩后面贴的膏药')] : [] })),
  ]
  // 还没看医生：自己买的膏药，没有关联就诊
  const m5: MedPlan[] = [
    med({ id: 'med-msk', episodeId: e5.id, recordedBy: '本人', name: '麝香壮骨膏', doseUnit: '贴', route: '贴敷', frequency: '每日1次', timing: '贴于左肩', prn: false, times: ['21:00'], startDate: d(-12) }),
  ]
  const l5 = doseLogs(m5[0], until, rand, [d(-7)], '本人')

  // ---------- 6. 舟 · 右脸颊皮脂腺痣切除术后（真实日期 + 照片；只写本人说过的事） ----------
  const e6: Episode = {
    id: 'e-face', patientId: P3, title: '右脸颊皮脂腺痣切除术后', startDate: '2026-10-31', status: '进行中', kind: '伤口',
    story: '右脸颊的皮脂腺痣感觉变大了，去面诊后做了切除缝合手术。现在手术做完了，感觉疤可能被拉宽了；要长期戴减张器、贴减张贴。',
    history: [], uncertain: [], createdBy: '本人', createdAt: '2026-10-31T20:00:00',
    phases: [
      { id: 'ph1', name: '术前准备', start: '2026-10-31', note: '面诊；术前 7 天开始吃头孢' },
      { id: 'ph2', name: '手术与缝合', start: '2026-11-10', note: '切除缝合；术后一周有疼' },
      { id: 'ph3', name: '拆线后护理', start: '2026-11-17', note: '拆线；红霉素软膏 + 生理盐水擦一周' },
      { id: 'ph4', name: '减张防疤', start: '2026-11-24', note: '只用减张器和疤痕凝胶' },
    ],
    customTags: ['戴了减张器', '换了减张贴', '涂了凝胶'],
  }
  const faceBody = body([{ id: 'mf1', regionId: 'face_r', form: '点状' }], {})
  const zp = (name: string, caption: string) => pic(`zhou/${name}.jpg`, caption)
  const fe = (date: string, x: Partial<Entry>) => entry({ id: `f${date.slice(5).replace('-', '')}`, episodeId: e6.id, date, recordedBy: '本人', ...x })
  const n6: Entry[] = [
    fe('2026-10-31', { text: '感觉痣变大了，去面诊。', photos: [zp('20261031-1', '10月31日 术前')], body: faceBody }),
    // 本人说术后一周有疼，程度和疼法没说，不写分数
    fe('2026-11-10', { text: '做了切除缝合手术。术后一周有疼，之后就不疼了。', photos: [zp('20261110-1', '11月10日 术后当天')] }),
    fe('2026-11-17', { noPain: true, intensity: 0, text: '拆线。开始用红霉素软膏 + 生理盐水擦。', tags: ['戴了减张器'] }),
    fe('2026-11-22', { photos: [zp('20261122-1', '11月22日')], tags: ['戴了减张器'] }),
    fe('2026-11-23', { photos: [zp('20261123-1', '11月23日'), zp('20261123-2', '11月23日 另一张')], tags: ['戴了减张器'] }),
    fe('2026-11-24', { text: '红霉素和生理盐水擦满一周，停了。之后只用减张器和疤痕凝胶。', photos: [zp('20261124-2', '11月24日')], tags: ['戴了减张器', '涂了凝胶'] }),
    fe('2026-11-25', { photos: [zp('20261125-1', '11月25日')], tags: ['涂了凝胶'] }),
    fe('2026-11-30', { photos: [zp('20261130-1', '11月30日'), zp('20261130-2', '11月30日 另一张')], tags: ['戴了减张器', '涂了凝胶'] }),
    fe('2026-12-03', { width: '有点变宽', text: '感觉疤可能被拉宽了。', photos: [zp('20261203-1', '12月3日'), zp('20261203-2', '12月3日 另一张')], tags: ['戴了减张器', '涂了凝胶'] }),
    fe('2026-12-14', { text: '复诊，苏医生说恢复得不错，这两个月可以先不来复诊。', photos: [zp('20261214-1', '12月14日'), zp('20261214-2', '12月14日 另一张')] }),
    fe('2026-12-18', { photos: [zp('20261218-1', '12月18日'), zp('20261218-2', '12月18日 另一张')] }),
    fe('2026-12-20', { width: '有点变宽', text: '感觉有点拉宽。', photos: [zp('20261220-1', '12月20日'), zp('20261220-2', '12月20日 另一张')] }),
    fe('2026-12-23', { text: '感觉还行。', photos: [zp('20261223-1', '12月23日'), zp('20261223-2', '12月23日 另一张')] }),
  ]
  // 只有科室和医生是本人说的，医院没说
  const SU = { hospital: '', department: '整形外科', doctor: '苏医生' }
  const v6: Visit[] = [
    { id: 'v-f0', episodeId: e6.id, recordedBy: '本人', date: '2026-10-31', ...SU, diagnosisText: '右面部皮脂腺痣',
      advice: '手术切除缝合；术前 7 天开始吃头孢。', nextVisitDate: '2026-11-10', docs: [] },
    { id: 'v-f1', episodeId: e6.id, recordedBy: '本人', date: '2026-11-10', ...SU, diagnosisText: '右面部皮脂腺痣切除缝合术', advice: '', nextVisitDate: '2026-11-17', docs: [] },
    { id: 'v-f2', episodeId: e6.id, recordedBy: '本人', date: '2026-11-17', ...SU, diagnosisText: '拆线',
      advice: '红霉素软膏 + 生理盐水擦一周；之后戴减张器、涂疤痕凝胶。', docs: [] },
    // 医生说两个月内可以先不来，没有约具体日期，所以不填下次复诊
    { id: 'v-f3', episodeId: e6.id, recordedBy: '本人', date: '2026-12-14', ...SU, diagnosisText: '恢复得不错',
      advice: '这两个月可以先不来复诊。', docs: [] },
  ]
  const m6: MedPlan[] = [
    med({ id: 'med-cef', episodeId: e6.id, visitId: 'v-f0', recordedBy: '本人', name: '头孢（术前开始）', frequency: '按医嘱', times: [], startDate: '2026-11-03', active: false, stoppedOn: '2026-11-16', confirmed: false }),
    med({ id: 'med-ery', episodeId: e6.id, visitId: 'v-f2', recordedBy: '本人', name: '红霉素软膏', dose: '适量', doseUnit: '', route: '外用', frequency: '每日2次', timing: '生理盐水擦后涂', courseDays: 7, times: ['09:00', '21:00'], startDate: '2026-11-17', active: false, stoppedOn: '2026-11-23' }),
    med({ id: 'med-nacl', episodeId: e6.id, visitId: 'v-f2', recordedBy: '本人', name: '生理盐水（擦伤口）', dose: '适量', doseUnit: '', route: '外用', frequency: '每日2次', timing: '', courseDays: 7, times: ['09:00', '21:00'], startDate: '2026-11-17', active: false, stoppedOn: '2026-11-23' }),
    med({ id: 'med-zip', episodeId: e6.id, visitId: 'v-f2', recordedBy: '本人', name: '减张器 / 减张贴', dose: '1', doseUnit: '副', route: '贴敷', frequency: '长期佩戴', timing: '', times: ['09:00'], startDate: '2026-11-17' }),
    med({ id: 'med-sil', episodeId: e6.id, visitId: 'v-f2', recordedBy: '本人', name: '疤痕凝胶', dose: '适量', doseUnit: '', route: '外用', frequency: '每日2次', timing: '', times: ['09:00', '21:00'], startDate: '2026-11-24' }),
  ]
  const l6: MedLog[] = m6.filter((m) => m.confirmed && !m.prn).flatMap((m) => doseLogs(m, until, rand, [], '本人'))

  return {
    version: 3,
    demoVersion: DEMO_VERSION,
    patients: [{ id: P1, name: '李建国', age: 72, sex: '男' }, { id: P2, name: '王秀英', age: 69, sex: '女' }, { id: P3, name: '舟', age: 30, sex: '男' }],
    currentPatientId: P1,
    recorder: BY,
    staticMode: false,
    episodes: [e1, e2, e3, e4, e5, e6],
    entries: [...n1, ...n2, ...n3, ...n4, ...n5, ...n6],
    visits: [...v1, ...v2, ...v3, ...v4, ...v6],
    meds: [...m1, ...m2, ...m3, ...m4, ...m5, ...m6],
    medLogs: [...l1, ...l2, ...l3, ...l4, ...l5, ...l6],
    questions: { [e1.id]: '预防的药要吃多久？能不能停？', [e2.id]: '止痛药要一直吃吗？下楼疼能不能去锻炼？' },
    summaries: {},
  }
}

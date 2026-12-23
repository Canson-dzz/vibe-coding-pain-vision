import { useEffect, useMemo, useRef, useState } from 'react'
import type { Nav } from '../App'
import type { BodyState } from '../types'
import { uid, useStore } from '../store'
import { fmtDate, nowLocal, nowTime, today } from '../date'
import { REGION_BY_ID } from '../data/regions3d'
import { QUALITY_BY_ID } from '../data/painQualities'
import { intake, type Intake } from '../ai'
import { BodyEditor, bodyComplete, emptyBody } from '../components/BodyEditor'
import { Card, Field, Tag, speak } from '../components/ui'

const DRAFT_KEY = 'pain-vision:new-chat'
const EXAMPLES = [
  '10.23开始腰疼，翻身的时候最疼',
  '9月27号开始右边太阳穴一跳一跳地疼，看见光就难受',
  '我年轻时摔过。最近两个星期右膝疼，下楼最疼',
]

interface Msg {
  role: 'user' | 'ai'
  text: string
  options?: string[]
}

// Web Speech API 的类型在 TS DOM 库里不完整，这里只声明用到的部分
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>; resultIndex: number }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
type SRCtor = new () => Recognition
const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor }
const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition

export function NewEpisode({ nav }: { nav: Nav }) {
  const { state, update } = useStore()
  const [step, setStep] = useState<1 | 2>(1)
  const [msgs, setMsgs] = useState<Msg[]>(() => JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '[]') as Msg[])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ data: Intake; source: 'ai' | 'local'; note?: string } | null>(null)
  const [title, setTitle] = useState<string | null>(null)
  const [startDate, setStartDate] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const [body, setBody] = useState<BodyState | null>(null)
  const [intensity, setIntensity] = useState(5)
  const recRef = useRef<Recognition | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (msgs.length) localStorage.setItem(DRAFT_KEY, JSON.stringify(msgs))
    else localStorage.removeItem(DRAFT_KEY)
  }, [msgs])

  // 患者说的所有话合起来就是"讲述"；每个 AI 问题和紧随的回答是一组问答
  const story = msgs.filter((m) => m.role === 'user').map((m) => m.text).join('。')
  const asked = useMemo(() => {
    const out: { q: string; a: string }[] = []
    msgs.forEach((m, i) => m.role === 'ai' && m.options && msgs[i + 1]?.role === 'user' && out.push({ q: m.text, a: msgs[i + 1].text }))
    return out
  }, [msgs])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || busy) return
    const next: Msg[] = [...msgs, { role: 'user', text: t }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    const all = next.filter((m) => m.role === 'user').map((m) => m.text).join('。')
    const qa = [...asked, ...(msgs.at(-1)?.role === 'ai' && msgs.at(-1)?.options ? [{ q: msgs.at(-1)!.text, a: t }] : [])]
    const r = await intake(all, qa)
    setResult(r)
    setBusy(false)
    setMsgs((m) => [
      ...m,
      r.data.question
        ? { role: 'ai', text: r.data.question.text, options: r.data.question.options }
        : { role: 'ai', text: '好的，我整理好了。核对一下下面的内容，然后在人体上标出来。' },
    ])
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 50)
  }

  // 再次打开草稿时，重新整理一次
  useEffect(() => {
    if (msgs.length && !result && !busy) {
      void intake(story, asked).then(setResult)
    }
    // 仅在首次挂载时执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleVoice = () => {
    if (!SR) return setVoiceNote('当前浏览器不支持语音输入，请直接打字。')
    if (listening) return recRef.current?.stop()
    const rec = new SR()
    rec.lang = 'zh-CN'
    rec.continuous = true
    rec.interimResults = false
    rec.onresult = (e) => {
      let chunk = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) chunk += e.results[i][0].transcript
      if (chunk) setInput((x) => x + chunk)
    }
    rec.onerror = (e) => {
      setVoiceNote(e.error === 'not-allowed' ? '没有麦克风权限，可以直接打字。' : `语音识别出错（${e.error}），可以直接打字。`)
      setListening(false)
    }
    rec.onend = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
    setVoiceNote('正在听…说完再点一下话筒。')
  }

  const data = result?.data
  const effTitle = title ?? data?.title ?? ''
  const effDate = startDate ?? data?.startDate ?? ''
  const waitingAnswer = msgs.at(-1)?.role === 'ai' && !!msgs.at(-1)?.options

  const goStep2 = () => {
    if (!body) {
      const b = emptyBody()
      b.marks = (data?.regions ?? []).map((r) => ({ id: uid(), regionId: r.id, form: '片状' as const }))
      b.triggers = data?.triggers ?? []
      b.relief = data?.relief ?? []
      b.accompany = data?.accompany ?? []
      setBody(b)
    }
    setStep(2)
    window.scrollTo(0, 0)
  }

  const create = () => {
    if (!body) return
    const id = uid()
    const by = state.recorder
    const t = today()
    update((s) => ({
      ...s,
      episodes: [...s.episodes, {
        id, patientId: s.currentPatientId, title: effTitle.trim() || '新的不舒服', startDate: effDate && effDate <= t ? effDate : t, status: '进行中',
        story, history: data?.history ?? [], uncertain: [...(data?.uncertain ?? []), ...asked.filter((x) => /记不清|说不清|不知道/.test(x.a)).map((x) => `${x.q}（记不清）`)],
        createdBy: by, createdAt: nowLocal(),
      }],
      entries: [...s.entries, {
        id: uid(), episodeId: id, date: t, time: nowTime(), recordedBy: by, createdAt: nowLocal(), text: '', photos: [],
        noPain: false, intensity, change: null, activity: body.triggers[0] ?? '', activityLevel: null, attacks: null, body,
      }],
    }))
    localStorage.removeItem(DRAFT_KEY)
    nav.replace({ name: 'episode', id })
  }

  if (step === 2 && body) {
    const spokenSides = (data?.regions ?? []).flatMap((r) => {
      const reg = REGION_BY_ID[r.id]
      return reg && reg.side !== 'c' ? [{ part: reg.part, side: reg.side as 'l' | 'r', label: reg.label }] : []
    })
    const suggestions = (data?.qualities ?? []).flatMap((q) => (QUALITY_BY_ID[q.id] ? [{ quality: QUALITY_BY_ID[q.id], matched: q.evidence }] : []))
    return (
      <div className="screen with-actions">
        <p className="step-tag">第 2 步，共 2 步</p>
        <h1>在人体上标出来</h1>
        <p className="muted">
          {effTitle || '新的不舒服'} · {effDate ? `${fmtDate(effDate)}开始` : '开始日期未填'} ·{' '}
          <button className="link inline" onClick={() => setStep(1)}>回去改</button>
        </p>
        <Card title="现在有多疼？">
          <input type="range" min={0} max={10} value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} aria-label="疼痛强度" />
          <p className="center"><b>{intensity}</b> / 10</p>
        </Card>
        <BodyEditor value={body} onChange={setBody} intensity={intensity} spokenSides={spokenSides} suggestions={suggestions} focusRegion={body.marks[0]?.regionId} />
        <div className="actions">
          <button className="btn primary" disabled={!bodyComplete(body)} onClick={create}>完成，开始记录这次病程</button>
          {!bodyComplete(body) && <p className="muted small center">{body.marks.length || body.strokes.length ? '再选一种疼法，或选"都不像"' : '请先在人体上标出位置'}</p>}
        </div>
      </div>
    )
  }

  return (
    <div className="screen with-actions">
      <p className="step-tag">第 1 步，共 2 步</p>
      <h1>说说哪里不舒服</h1>

      <div className="chat" aria-live="polite">
        {msgs.length === 0 && (
          <div className="bubble ai">
            从哪天开始、哪里不舒服、怎么个疼法，想到什么说什么。说不清的我会再问。
            <div className="chips">
              {EXAMPLES.map((ex) => (
                <button key={ex} className="chip small" onClick={() => void send(ex)}>{ex}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.text}
            {m.options && i === msgs.length - 1 && !busy && (
              <div className="chips">
                {m.options.map((o) => (
                  <button key={o} className="chip" onClick={() => void send(o)}>{o}</button>
                ))}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="bubble ai typing">正在整理…</div>}
        <div ref={endRef} />
      </div>

      <div className="composer">
        <button className={`mic-round${listening ? ' on' : ''}`} onClick={toggleVoice} aria-label={listening ? '停止语音输入' : '语音输入'}>
          {listening ? '■' : '🎙'}
        </button>
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), void send(input))}
          placeholder={msgs.length === 0 ? '比如：10月23号开始腰疼…' : waitingAnswer ? '也可以直接打字回答' : '还想补充什么？'}
          aria-label="输入"
        />
        <button className="btn primary" onClick={() => void send(input)} disabled={!input.trim() || busy}>发送</button>
      </div>
      {voiceNote && <p className="note">{voiceNote}</p>}

      {data && (
        <Card
          title="整理结果"
          extra={
            <span className="row">
              <Tag tone={result?.source === 'ai' ? 'ok' : 'muted'}>{result?.source === 'ai' ? '大模型整理' : '本地规则整理'}</Tag>
              <button className="link" onClick={() => speak(`${effTitle}，${effDate ? fmtDate(effDate) + '开始' : '开始日期未知'}。${data.regions.map((r) => REGION_BY_ID[r.id]?.label).join('、')}。我记得对吗？`)}>🔊 读给我听</button>
            </span>
          }
        >
          {result?.source === 'local' && result.note && <p className="muted small">大模型暂不可用（{result.note}），先用本地规则整理，结果可能不全。</p>}
          {data.redFlags.length > 0 && (
            <p className="note danger">提到了需要尽快就医的情况：{data.redFlags.join('、')}。请点右上角"紧急求助"或尽快去医院，不要等记录完。</p>
          )}
          <Field label="名称">
            <input value={effTitle} onChange={(e) => setTitle(e.target.value)} placeholder="如：腰疼" />
          </Field>
          <Field label="从哪天开始" hint={data.startDateEvidence && !startDate ? `依据"${data.startDateEvidence}"推算` : undefined}>
            <input type="date" value={effDate} max={today()} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <dl className="facts-dl">
            <dt>部位</dt>
            <dd>
              {data.regions.map((r) => REGION_BY_ID[r.id]?.label).join('、') || '—'}
              {data.sideUnclear.length > 0 && <span className="muted">（{data.sideUnclear.join('、')}：左右未说明）</span>}
            </dd>
            {data.qualities.length > 0 && (<><dt>疼法</dt><dd>{data.qualities.map((q) => `${QUALITY_BY_ID[q.id]?.name}（"${q.evidence}"）`).join('、')}</dd></>)}
            {data.triggers.length > 0 && (<><dt>加重</dt><dd>{data.triggers.join('、')}</dd></>)}
            {data.accompany.length > 0 && (<><dt>伴随</dt><dd>{data.accompany.join('、')}</dd></>)}
            {data.history.length > 0 && (<><dt>既往</dt><dd>{data.history.join('；')}<small className="muted">（与本次关系由医生判断）</small></dd></>)}
            {data.uncertain.length > 0 && (<><dt>不确定</dt><dd>{data.uncertain.join('；')}</dd></>)}
          </dl>
        </Card>
      )}

      <div className="actions">
        <button className="btn primary" disabled={!data || busy} onClick={goStep2}>
          下一步：在人体上标出来
        </button>
      </div>
    </div>
  )
}

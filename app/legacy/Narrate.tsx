import { useEffect, useMemo, useRef, useState } from 'react'
import type { Nav } from '../App'
import { uid, usePatientData, useStore } from '../store'
import { parseNarrative } from '../data/narrative'
import { Card, Tag, speak } from '../components/ui'
import { nowLocal } from '../date'

export const DRAFT_KEY = 'pain-vision:draft:'
const EXAMPLE = '我年轻时摔过。最近两个星期右膝疼，走平路还行，下楼最疼。'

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
const SR: (new () => Recognition) | undefined =
  (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition })
    .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition

export function Narrate({ nav }: { nav: Nav }) {
  const { update } = useStore()
  const { patient, recorder } = usePatientData()
  const key = DRAFT_KEY + patient.id
  const [text, setText] = useState(() => localStorage.getItem(key) ?? '')
  const [answer, setAnswer] = useState('')
  const [skipped, setSkipped] = useState<string[]>([])
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState(SR ? '' : '当前浏览器不支持语音输入，请直接打字。')
  const recRef = useRef<Recognition | null>(null)

  useEffect(() => {
    if (text) localStorage.setItem(key, text)
    else localStorage.removeItem(key)
  }, [text, key])

  const parsed = useMemo(() => parseNarrative(text), [text])
  const question = text.trim() ? parsed.questions.find((q) => !skipped.includes(q)) : null

  // 点一下开始、再点一下结束，避免老人一直按住
  const toggleVoice = () => {
    if (!SR) return
    if (listening) {
      recRef.current?.stop()
      return
    }
    const rec = new SR()
    rec.lang = 'zh-CN'
    rec.continuous = true
    rec.interimResults = false
    rec.onresult = (e) => {
      let chunk = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) chunk += e.results[i][0].transcript
      if (chunk) setText((t) => (t ? t + (/[。！？]$/.test(t) ? '' : '。') : '') + chunk)
    }
    rec.onerror = (e) => {
      setVoiceNote(e.error === 'not-allowed' ? '没有麦克风权限，可以直接打字。' : `语音识别出错（${e.error}），可以直接打字。`)
      setListening(false)
    }
    rec.onend = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
    setVoiceNote('正在听…说完再点一下按钮结束。')
  }

  const append = (s: string) => setText((t) => (t.trim() ? t.replace(/[。，,\s]*$/, '') + '。' : '') + s)

  const submitAnswer = () => {
    if (!answer.trim()) return
    append(answer.trim())
    setAnswer('')
  }

  const save = () => {
    update((s) => ({
      ...s,
      narratives: [
        ...s.narratives,
        {
          id: uid(), patientId: patient.id, recordedBy: recorder, at: nowLocal(), rawText: text,
          symptoms: parsed.symptoms, history: parsed.history,
          uncertain: [...parsed.uncertain, ...skipped.map((q) => `${q}（本人表示记不清）`)],
          confirmed: true,
        },
      ],
    }))
    setText('')
    nav('pain')
  }

  const readBack = () => {
    const parts = [
      parsed.symptoms.length && `这次的情况：${parsed.symptoms.join('；')}`,
      parsed.history.length && `以前的经历：${parsed.history.join('；')}`,
      parsed.uncertain.length && `不确定的：${parsed.uncertain.join('；')}`,
    ].filter(Boolean)
    speak(parts.join('。') + '。我记得对吗？')
  }

  return (
    <div className="screen">
      <h1>说说哪里不舒服</h1>

      <div className="voice-row">
        <button className={`mic${listening ? ' on' : ''}`} onClick={toggleVoice} disabled={!SR}>
          {listening ? '■ 说完了' : '🎙 点一下开始说'}
        </button>
        {!text && (
          <button className="link" onClick={() => setText(EXAMPLE)}>
            填入示例
          </button>
        )}
      </div>
      {voiceNote && <p className="note">{voiceNote}</p>}

      <textarea
        className="big-input"
        rows={5}
        value={text}
        placeholder="比如：最近两个星期右膝疼，下楼最疼…"
        onChange={(e) => setText(e.target.value)}
        aria-label="讲述内容，可以修改"
      />

      {question && (
        <Card title={<>🤖 想再问您一个问题</>}>
          <p className="ask">{question}</p>
          <div className="row">
            <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="直接回答" onKeyDown={(e) => e.key === 'Enter' && submitAnswer()} />
            <button className="btn" onClick={submitAnswer}>
              回答
            </button>
          </div>
          <button className="link" onClick={() => setSkipped((s) => [...s, question])}>
            记不清，跳过
          </button>
        </Card>
      )}

      {text.trim() && (
        <Card title="我是这样理解的" extra={<button className="link" onClick={readBack}>🔊 读给我听</button>}>
          <dl className="draft">
            <dt>
              <Tag tone="ok">这次的情况</Tag>
            </dt>
            <dd>{parsed.symptoms.join('；') || '—'}</dd>
            <dt>
              <Tag tone="muted">以前的经历</Tag>
            </dt>
            <dd>{parsed.history.join('；') || '—'}<small className="muted">（和这次的关系由医生判断）</small></dd>
            <dt>
              <Tag tone="warn">不确定的</Tag>
            </dt>
            <dd>{[...parsed.uncertain, ...skipped].join('；') || '—'}</dd>
          </dl>
          <div className="facts">
            {parsed.regions.map((r) => (
              <span key={r.region.id} className="fact">
                部位：{r.sideFromText === null && r.region.side !== 'c' ? `${r.region.part}（左右未说明）` : r.region.label}
              </span>
            ))}
            {parsed.onset && <span className="fact">时间：{parsed.onset}</span>}
            {parsed.triggers.map((t) => (
              <span key={t} className="fact">
                诱因：{t}
              </span>
            ))}
          </div>
          {parsed.qualitySuggestions.length > 0 && (
            <p className="note">
              您说的
              {parsed.qualitySuggestions.map((s) => `"${s.matched}"`).join('、')}
              ，下一步可以在痛感卡片里确认是否为
              {parsed.qualitySuggestions.map((s) => `「${s.quality.name}」`).join('、')}。
            </p>
          )}
          <p className="muted small">听错了？直接在上面的文字框里改那一句就行。</p>
        </Card>
      )}

      <div className="actions">
        <button className="btn primary" disabled={!text.trim()} onClick={save}>
          对，保存并去标记部位
        </button>
      </div>
    </div>
  )
}

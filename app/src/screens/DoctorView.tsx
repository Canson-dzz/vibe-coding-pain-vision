import { useState } from 'react'
import { useCurrentPatient, useEpisode, useStore } from '../store'
import { addDays, diffDays, fmtDate, today } from '../date'
import { adherence, bodyAsOf, describeBody, isWound, painSeries, periodSummary, phaseRanges, statusSentence, woundAsOf, woundWords } from '../data/journey'
import { QUALITY_BY_ID } from '../data/painQualities'
import { summarize } from '../ai'
import { Body3D, type DisplayMark } from '../components/Body3D'
import { PainGlyph } from '../components/PainGlyph'
import { PhotoStrip } from '../components/Photos'
import { DailyBars, WoundStrip } from '../components/Trend'
import { Tag } from '../components/ui'

const RANGES = [14, 30, 0] as const // 0 = 全程

/** 模型给的条目常自带句号，拼接前去掉，避免出现"。；" */
const joinItems = (items: string[]) => items.map((x) => x.replace(/[。；;.\s]+$/, '')).join('；') + '。'

export function DoctorView({ episodeId }: { episodeId: string }) {
  const { state, update } = useStore()
  const patient = useCurrentPatient()
  const { episode: e, entries, visits, meds, medLogs } = useEpisode(episodeId)
  const [range, setRange] = useState<(typeof RANGES)[number]>(30)
  const [showRaw, setShowRaw] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  if (!e) return <div className="screen">找不到这次病程。</div>

  const t = today()
  const end = e.endDate ?? t
  const from = range === 0 || addDays(end, -(range - 1)) < e.startDate ? e.startDate : addDays(end, -(range - 1))
  const first = entries.find((x) => x.body)
  const latest = bodyAsOf(entries)
  const series = painSeries(entries, from, end)
  const inRange = entries.filter((x) => x.date >= from && x.date <= end)
  const notes = inRange.filter((x) => x.text || x.photos.length)
  const pendingDocs = visits.flatMap((v) => v.docs.filter((d) => d.status === '待核对').map((d) => `${fmtDate(v.date)} ${d.type}`))
  const pendingMeds = meds.filter((m) => m.active && !m.confirmed)
  const marks: DisplayMark[] = latest ? latest.body.marks.map((m) => ({ ...m, quality: isWound(e) ? undefined : latest.body.qualities[0], intensity: latest.entry.intensity ?? 5 })) : []
  const wound = isWound(e)
  const lastWound = woundAsOf(entries)
  const phases = phaseRanges(e)
  const woundDays: { date: string; width?: (typeof entries)[number]['width']; tension?: (typeof entries)[number]['tension'] }[] = []
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const day = entries.filter((x) => x.date === d && (x.width || x.tension)).at(-1)
    woundDays.push({ date: d, width: day?.width, tension: day?.tension })
  }
  const summary = state.summaries[e.id]
  const stale = summary && entries.some((x) => x.createdAt > summary.generatedAt.slice(0, 19))

  const generate = async () => {
    setBusy(true)
    setNote('')
    const r = await summarize({ episode: e, entries, visits, meds, medLogs, patient })
    update((s) => ({ ...s, summaries: { ...s.summaries, [e.id]: r.data } }))
    if (r.source === 'local') setNote(`大模型暂不可用（${r.note}），先用本地规则汇总。`)
    setBusy(false)
  }

  return (
    <div className="screen doctor">
      <div className="no-print controls">
        <h1>给医生看</h1>
        <div className="row wrap">
          <div className="seg">
            {RANGES.map((r) => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r ? `近${r}天` : '全程'}</button>
            ))}
          </div>
          <label className="switch"><input type="checkbox" checked={showRaw} onChange={(ev) => setShowRaw(ev.target.checked)} />含原话和照片</label>
        </div>
        <p className="muted small">可当面出示，或打印 / 存为 PDF。导出的文件无法远程撤回。</p>
      </div>

      <article className="sheet">
        <header className="sheet-head">
          <div>
            <h2>{e.title}</h2>
            <small>{patient.sex} · {patient.age}岁 ｜ {fmtDate(e.startDate)}起，{e.endDate ? `${fmtDate(e.endDate)}结束` : `第 ${diffDays(e.startDate, t) + 1} 天`} ｜ {e.status}</small>
          </div>
          <Tag tone="muted">患者自报 · 未经医护审核</Tag>
        </header>

        <section className="ai-summary">
          <div className="row between">
            <h3>摘要</h3>
            <button className="btn small no-print" onClick={() => void generate()} disabled={busy}>
              {busy ? '生成中…' : summary ? '重新生成' : '用大模型生成'}
            </button>
          </div>
          {note && <p className="muted small">{note}</p>}
          {summary ? (
            <>
              <p className="muted small">
                {summary.source === 'ai' ? '由大模型根据记录整理' : '由本地规则汇总'} · {fmtDate(summary.generatedAt.slice(0, 10))} {summary.generatedAt.slice(11, 16)}
                {stale && ' · 之后有新记录，可重新生成'} · 请对照下方原始记录核对
              </p>
              <p><b>主诉：</b>{summary.chiefComplaint}</p>
              <ol className="course">
                {summary.course.map((c, i) => <li key={i}><b>{c.date.length === 10 ? fmtDate(c.date) : c.date}</b> {c.text}</li>)}
              </ol>
              <p><b>近况：</b>{summary.currentStatus}</p>
              <p><b>用药：</b>{summary.medication}</p>
              {summary.gaps.length > 0 && <p><b>待追问：</b>{joinItems(summary.gaps)}</p>}
              {summary.redFlags.length > 0 && <p className="note danger"><b>危险信号：</b>{joinItems(summary.redFlags)}</p>}
            </>
          ) : (
            !busy && <p className="muted">还没有生成。摘要只整理记录里的事实，不做诊断。</p>
          )}
        </section>

        {phases.length > 0 && (
          <section>
            <h3>分阶段小结</h3>
            <ol className="phase-sum">
              {phases.map((r) => {
                const list = entries.filter((x) => x.date >= r.from && x.date <= r.to)
                const used = meds.filter((m) => m.startDate <= r.to && (m.stoppedOn ?? '9999') >= r.from && !m.replacedBy).map((m) => m.name)
                const visit = visits.filter((v) => v.date >= r.from && v.date <= r.to).map((v) => `${fmtDate(v.date)} ${v.diagnosisText}`)
                return (
                  <li key={r.phase.id}>
                    <p><b>{r.phase.name}</b> <span className="muted">{fmtDate(r.from)}–{r.current ? '至今' : fmtDate(r.to)} · {diffDays(r.from, r.to) + 1} 天</span></p>
                    {r.phase.note && <p className="muted">{r.phase.note}</p>}
                    <p>{list.length ? periodSummary(list) : '无记录'}</p>
                    {visit.length > 0 && <p>就诊：{visit.join('；')}</p>}
                    {used.length > 0 && <p>用药 / 护理：{used.join('、')}</p>}
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        <section className="sheet-grid">
          <div>
            <Body3D marks={marks} strokes={latest?.body.strokes} notes={latest?.body.notes} height={250} controls={false} still={state.staticMode} focusRegion={latest?.body.marks[0]?.regionId} />
          </div>
          <div>
            <h3>{wound ? '部位与伤口' : '部位与疼法'}（{latest ? fmtDate((lastWound && lastWound.date > latest.entry.date ? lastWound : latest.entry).date) : '—'}）</h3>
            {wound && lastWound && (
              <p className="glyph-row">
                {woundWords(lastWound).map((w) => <Tag key={w.text} tone={w.tone}>{w.text}</Tag>)}
                {lastWound.tags?.map((tg) => <span key={tg} className="etag">{tg}</span>)}
              </p>
            )}
            {latest ? (
              <>
                <p><b>{describeBody(latest.body).where}</b></p>
                {!wound && (
                  <>
                    <p className="glyph-row">
                      {latest.body.qualities.map((q) => <span key={q} className="qtag"><PainGlyph quality={q} size={24} still />{QUALITY_BY_ID[q].name}</span>)}
                    </p>
                    <p>形态：{[...new Set(latest.body.marks.map((m) => m.form))].join('、') || '手绘'}</p>
                    <p>{latest.body.frequency || '频次未填'} · 每次 {latest.body.durationEach || '未填'}{latest.body.timeOfDay.length ? ` · ${latest.body.timeOfDay.join('、')}明显` : ''}</p>
                  </>
                )}
                {latest.body.triggers.length > 0 && <p>加重：{latest.body.triggers.join('、')}</p>}
                {latest.body.relief.length > 0 && <p>缓解：{latest.body.relief.join('、')}</p>}
                {latest.body.accompany.length > 0 && <p>伴随：{latest.body.accompany.join('、')}</p>}
                {latest.body.notes.length > 0 && <p>标注：{latest.body.notes.map((n) => `"${n.text}"`).join('、')}</p>}
              </>
            ) : <p className="muted">未标记</p>}
          </div>
        </section>

        <section>
          <h3>变化（{fmtDate(from)}–{fmtDate(end)}）</h3>
          {wound && <WoundStrip days={woundDays} />}
          {(!wound || series.points.some((p) => (p.value ?? 0) > 0)) && <DailyBars data={series.points} unit={series.unit} height={70} />}
          {!wound && <p>{statusSentence(entries, Math.min(14, diffDays(e.startDate, end) + 1), end).text}</p>}
          {inRange.length > 0 && <p className="muted">区间内：{periodSummary(inRange)}</p>}
          {first?.body && latest && first !== latest.entry && (
            <table className="cmp">
              <thead><tr><th></th><th>首次（{fmtDate(first.date)}）</th><th>最近（{fmtDate(latest.entry.date)}）</th></tr></thead>
              <tbody>
                <tr><th>强度</th><td>{first.intensity ?? '—'}/10</td><td>{latest.entry.intensity ?? '—'}/10</td></tr>
                <tr><th>频次</th><td>{first.body.frequency || '—'}</td><td>{latest.body.frequency || '—'}</td></tr>
                <tr><th>每次</th><td>{first.body.durationEach || '—'}</td><td>{latest.body.durationEach || '—'}</td></tr>
                <tr><th>部位</th><td>{describeBody(first.body).where}</td><td>{describeBody(latest.body).where}</td></tr>
                <tr><th>疼法</th><td>{describeBody(first.body).how}</td><td>{describeBody(latest.body).how}</td></tr>
              </tbody>
            </table>
          )}
        </section>

        {showRaw && (
          <section>
            <h3>患者原话</h3>
            <p className="quote">"{e.story}"</p>
            {notes.length > 0 && (
              <ul className="raw-notes">
                {notes.map((x) => (
                  <li key={x.id}>
                    <b>{fmtDate(x.date)}</b> {x.text}
                    <PhotoStrip photos={x.photos} />
                  </li>
                ))}
              </ul>
            )}
            {e.history.length > 0 && <p className="muted">提及的经历：{e.history.join('；')}（与本次关系未判断）</p>}
          </section>
        )}

        <section>
          <h3>就诊经过</h3>
          {visits.length === 0 && <p className="muted">尚未就诊。</p>}
          {visits.map((v) => (
            <div key={v.id} className="visit-line">
              <b>{fmtDate(v.date)}</b> {v.hospital} {v.department}{v.doctor && ` · ${v.doctor}`}
              <div>诊断原文："{v.diagnosisText || '未填'}"</div>
              {v.advice && <div className="muted">医嘱：{v.advice}</div>}
            </div>
          ))}
        </section>

        {meds.length > 0 && (
          <section>
            <h3>用药：医嘱 与 自报实记</h3>
            {meds.filter((m) => m.confirmed).map((m) => {
              const a = adherence(m, medLogs, from, end)
              return (
                <div key={m.id} className="med-line">
                  <b>{m.name}</b> {m.strength} · 每次{m.dose}{m.doseUnit} · {m.route} {m.frequency} {m.timing}{m.courseDays ? ` · ${m.courseDays}天` : ''}
                  {!m.active && <Tag tone="muted">{m.replacedBy ? '已调整' : '已停用'}</Tag>}
                  <div className="muted">
                    {a.prn ? `按需：区间内使用 ${a.used} 次` : a.planned === 0 ? '区间内无计划剂次' : `${fmtDate(a.start)}–${fmtDate(a.last)} 计划 ${a.planned} 次：已服 ${a.taken}，未服 ${a.missed}，记不清 ${a.unsure}，无记录 ${a.none}`}
                  </div>
                </div>
              )
            })}
            <p className="muted small">用药与疼痛记录按时间并列，不代表疗效或因果关系。</p>
          </section>
        )}

        {(pendingDocs.length > 0 || pendingMeds.length > 0 || e.uncertain.length > 0) && (
          <section className="pending">
            <h3>待确认事项</h3>
            <ul>
              {e.uncertain.map((u, i) => <li key={'u' + i}>患者不确定：{u}</li>)}
              {pendingDocs.map((d) => <li key={d}>{d}：待核对</li>)}
              {pendingMeds.map((m) => <li key={m.id}>{m.name}：用法待核对，未启用提醒</li>)}
            </ul>
          </section>
        )}

        <section>
          <h3>患者想问</h3>
          <textarea
            className="no-print"
            rows={2}
            value={state.questions[e.id] ?? ''}
            onChange={(ev) => update((s) => ({ ...s, questions: { ...s.questions, [e.id]: ev.target.value } }))}
            placeholder="复诊时想问医生的问题"
          />
          <p className="print-only">{state.questions[e.id] || '—'}</p>
        </section>
      </article>

      <button className="btn primary block no-print" onClick={() => window.print()}>打印 / 存为 PDF</button>
    </div>
  )
}

import { useState } from 'react'
import { scanDocs, type Scan } from '../ai'
import { savePhotos } from './Photos'

/** 拍照识别：照片先存进照片库（作为就诊材料保留），再交给大模型识别 */
export function ScanButton({ label, onResult }: { label: string; onResult: (r: { photoIds: string[]; scan: Scan | null; error?: string }) => void }) {
  const [state, setState] = useState<'idle' | 'saving' | 'reading'>('idle')

  const pick = async (files: FileList | null) => {
    if (!files?.length) return
    setState('saving')
    try {
      const { ids, blobs } = await savePhotos(files)
      setState('reading')
      const r = await scanDocs(blobs)
      onResult('data' in r ? { photoIds: ids, scan: r.data } : { photoIds: ids, scan: null, error: r.error })
    } catch (err) {
      onResult({ photoIds: [], scan: null, error: err instanceof Error ? err.message : '照片处理失败' })
    } finally {
      setState('idle')
    }
  }

  return (
    <label className={`scan-btn${state !== 'idle' ? ' busy' : ''}`}>
      <input type="file" accept="image/*" multiple disabled={state !== 'idle'} onChange={(e) => (void pick(e.target.files), (e.target.value = ''))} />
      <span className="scan-icon" aria-hidden>📷</span>
      <span>
        <b>{state === 'saving' ? '正在保存照片…' : state === 'reading' ? '正在识别，大约 10–20 秒…' : label}</b>
        <small>{state === 'idle' ? '可一次选多张；识别后逐项核对再保存' : '识别完会自动填好'}</small>
      </span>
    </label>
  )
}

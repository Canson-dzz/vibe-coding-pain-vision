import { useEffect, useState } from 'react'
import type { Photo } from '../types'
import { uid } from '../store'
import { compressToBlob, deletePhoto, photoUrl, putPhoto } from '../photoStore'

/** 从照片库读取并显示一张图 */
export function StoredImage({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void photoUrl(id).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [id])
  if (url === undefined) return <span className={`img-loading ${className ?? ''}`} aria-label="加载中" />
  if (url === null) return <span className={`img-missing ${className ?? ''}`}>照片不在这台设备上</span>
  return <img src={url} alt={alt} className={className} />
}

/** 选图、压缩、存入照片库，返回照片 id */
export async function savePhotos(files: FileList | File[]): Promise<{ ids: string[]; blobs: Blob[] }> {
  const ids: string[] = []
  const blobs: Blob[] = []
  for (const f of Array.from(files)) {
    const blob = await compressToBlob(f)
    const id = uid()
    await putPhoto(id, blob)
    ids.push(id)
    blobs.push(blob)
  }
  return { ids, blobs }
}

/** 照片：可多张，可加说明（如"红肿的位置"） */
export function PhotoPicker({ photos, onChange }: { photos: Photo[]; onChange: (p: Photo[]) => void }) {
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<Photo | null>(null)

  const add = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    try {
      const { ids } = await savePhotos(files)
      onChange([...photos, ...ids.map((id) => ({ id, caption: '' }))])
    } catch (err) {
      alert(err instanceof Error ? `照片保存失败：${err.message}` : '照片保存失败')
    } finally {
      setBusy(false)
    }
  }

  const remove = (p: Photo) => {
    onChange(photos.filter((x) => x.id !== p.id))
    void deletePhoto(p.id).catch((err) => console.error('删除照片失败', err))
  }

  return (
    <div className="photos">
      <div className="photo-grid">
        {photos.map((p) => (
          <figure key={p.id}>
            <button className="photo-thumb" onClick={() => setView(p)} aria-label="查看大图">
              <StoredImage id={p.id} alt={p.caption || '照片'} />
            </button>
            <input value={p.caption} onChange={(e) => onChange(photos.map((x) => (x.id === p.id ? { ...x, caption: e.target.value } : x)))} placeholder="说明" aria-label="照片说明" />
            <button className="photo-del" aria-label="删除照片" onClick={() => remove(p)}>✕</button>
          </figure>
        ))}
        <label className="photo-add">
          <input type="file" accept="image/*" multiple onChange={(e) => void add(e.target.files)} />
          <span aria-hidden>＋</span>
          {busy ? '保存中…' : '加照片'}
        </label>
      </div>
      {view && <Lightbox id={view.id} caption={view.caption} onClose={() => setView(null)} />}
    </div>
  )
}

export function PhotoStrip({ photos }: { photos: { id: string; caption: string }[] }) {
  const [view, setView] = useState<{ id: string; caption: string } | null>(null)
  if (!photos.length) return null
  return (
    <>
      <div className="photo-strip">
        {photos.map((p) => (
          <button key={p.id} onClick={(e) => (e.stopPropagation(), setView(p))} aria-label={`查看照片${p.caption ? '：' + p.caption : ''}`}>
            <StoredImage id={p.id} alt={p.caption || '照片'} />
          </button>
        ))}
      </div>
      {view && <Lightbox id={view.id} caption={view.caption} onClose={() => setView(null)} />}
    </>
  )
}

export function Lightbox({ id, caption, onClose }: { id: string; caption: string; onClose: () => void }) {
  return (
    <div className="lightbox" role="dialog" aria-label="照片" onClick={(e) => (e.stopPropagation(), onClose())}>
      <StoredImage id={id} alt={caption || '照片'} />
      {caption && <p>{caption}</p>}
      <button className="btn">关闭</button>
    </div>
  )
}

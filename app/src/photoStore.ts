/**
 * 本地存储：照片和全部记录都放在 IndexedDB，而不是 localStorage。
 * localStorage 只有约 5MB 且只能存字符串；IndexedDB 能直接存 Blob，可用空间通常是磁盘剩余空间的一部分（数百 MB 到数 GB）。
 * 应用状态里只保存照片 id，图片本体按需读取。
 */
const DB_NAME = 'pain-vision-photos'
const STORE = 'photos'
/** 应用状态（病程、记录、用药……）整份存在这里，键为 'state' */
const KV = 'kv'

let dbPromise: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2)
    req.onupgradeneeded = () => {
      const names = req.result.objectStoreNames
      if (!names.contains(STORE)) req.result.createObjectStore(STORE)
      if (!names.contains(KV)) req.result.createObjectStore(KV)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(new Error(`无法打开本地数据库：${req.error?.message ?? '未知错误'}`))
  })
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(store, mode)
        const req = fn(t.objectStore(store))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(new Error(`照片库操作失败：${req.error?.message ?? '未知错误'}`))
      }),
  )
}

export async function putPhoto(id: string, blob: Blob) {
  await tx('readwrite', (s) => s.put(blob, id))
  void requestPersist()
}

export const getPhoto = (id: string) => tx<Blob | undefined>('readonly', (s) => s.get(id))
export const deletePhoto = (id: string) => tx('readwrite', (s) => s.delete(id))

export const loadState = <T>() => tx<T | undefined>('readonly', (s) => s.get('state'), KV)
export const saveState = (state: unknown) => tx('readwrite', (s) => s.put(state, 'state'), KV)

/** 示例照片随应用一起发布在 public/demo/ 下，id 即相对路径，不进照片库 */
export const isDemoPhoto = (id: string) => id.startsWith('demo/')

/**
 * 示例照片地址：本机 public/demo/private/ 下有同名真实照片时优先用它（该目录不进仓库），
 * 否则用仓库里的示意图。开发服务器对不存在的路径会返回 index.html，所以要看返回的是不是图片。
 */
async function demoPhotoUrl(id: string): Promise<string> {
  const base = import.meta.env.BASE_URL
  const priv = `${base}${id.replace(/^demo\//, 'demo/private/')}`
  try {
    const r = await fetch(priv, { method: 'HEAD' })
    if (r.ok && r.headers.get('content-type')?.startsWith('image/')) return priv
  } catch (err) {
    console.warn('检查本机示例照片失败，改用示意图', err)
  }
  return `${base}${id}`
}

/** 已解码的对象 URL 缓存，避免列表滚动时反复读库 */
const urlCache = new Map<string, Promise<string | null>>()
export function photoUrl(id: string): Promise<string | null> {
  if (!urlCache.has(id)) {
    urlCache.set(
      id,
      (isDemoPhoto(id) ? demoPhotoUrl(id) : getPhoto(id).then((b) => (b ? URL.createObjectURL(b) : null))).catch((err) => {
        console.error('读取照片失败', id, err)
        return null
      }),
    )
  }
  return urlCache.get(id)!
}

/** 申请持久存储：浏览器空间紧张时不会自动清掉照片（用户可在浏览器设置里拒绝） */
let persistAsked = false
export async function requestPersist() {
  if (persistAsked || !navigator.storage?.persist) return
  persistAsked = true
  try {
    await navigator.storage.persist()
  } catch (err) {
    console.warn('申请持久存储失败', err)
  }
}

export async function storageInfo() {
  const est = await navigator.storage?.estimate?.()
  const persisted = (await navigator.storage?.persisted?.()) ?? false
  return { usage: est?.usage ?? 0, quota: est?.quota ?? 0, persisted }
}

/** 压缩到长边 maxSide 的 JPEG；处方文字要能看清，默认 1600 */
export function compressToBlob(file: Blob, maxSide = 1600, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      try {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * k)
        c.height = Math.round(img.height * k)
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('图片压缩失败'))), 'image/jpeg', quality)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('无法读取这张图片'))
    }
    img.src = url
  })
}

/** 发给大模型识别用：长边不超过 1568（Claude 视觉推荐尺寸），返回 base64 */
export async function blobToBase64(blob: Blob, maxSide = 1568): Promise<{ mediaType: 'image/jpeg'; data: string }> {
  const small = await compressToBlob(blob, maxSide, 0.85)
  const buf = new Uint8Array(await small.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { mediaType: 'image/jpeg', data: btoa(bin) }
}

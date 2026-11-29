import type { VisionAssets, WasmVariant } from './types'

// These sizes and file signatures belong to the pinned SDK and model bundles.
const hand = { title: 'hand model', path: 'models/gesture_recognizer.task', bytes: 8373440, magic: [0,0,80,75] }
const pose = { title: 'pose model', path: 'models/pose_landmarker_lite.task', bytes: 5777746, magic: [0,0,80,75] }
const wasm = {
  simd: { title: 'vision runtime', path: 'runtime/wasm/vision_wasm_internal.wasm', bytes: 11453626, magic: [0,97,115,109] },
  basic: { title: 'vision runtime', path: 'runtime/wasm/vision_wasm_nosimd_internal.wasm', bytes: 10647962, magic: [0,97,115,109] },
}
interface Download {
  received: number
  result: Promise<Uint8Array<ArrayBuffer>>
  listeners: Set<() => void>
}
const downloads = new Map<string, Download>()
const IDLE_MS = 60_000

async function readAsset(url: string, asset: typeof hand, onBytes: (count: number) => void) {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  function guard() {
    clearTimeout(timer)
    timer = setTimeout(() => abort.abort(), IDLE_MS)
  }
  guard()
  try {
    const response = await fetch(url, { credentials: 'same-origin', signal: abort.signal })
    if (!response.ok) throw new Error('The ' + asset.title + ' request returned HTTP ' + response.status + '.')
    if (response.headers.get('Content-Type')?.includes('text/html')) throw new Error('The site returned a web page for the ' + asset.title + ' download.')
    const bytes = new Uint8Array(asset.bytes)
    let received = 0
    const append = (part: Uint8Array) => {
      if (received + part.length > bytes.length) throw new Error('Unexpected ' + asset.title + ' file length.')
      bytes.set(part, received)
      received += part.length
      guard()
      onBytes(received)
    }
    if (response.body) {
      const reader = response.body.getReader()
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        append(value)
      }
    } else append(new Uint8Array(await response.arrayBuffer()))
    if (received !== bytes.length || !asset.magic.every((b,i) => bytes[i] === b)) throw new Error('The ' + asset.title + ' download is incomplete or invalid.')
    return bytes
  } catch (error) {
    if (abort.signal.aborted) throw new Error('The ' + asset.title + ' download stopped receiving data. Retry to resume setup.')
    abort.abort()
    throw error
  } finally { clearTimeout(timer!) }
}

function getDownload(base: string, asset: typeof hand): Download {
  const url = new URL(asset.path, base).href
  const existing = downloads.get(url)
  if (existing) return existing
  const listeners = new Set<() => void>()
  const download: Download = {
    received: 0, listeners,
    result: readAsset(url, asset, count => {
      download.received = count
      for (const listener of listeners) listener()
    }).catch(error => { downloads.delete(url); throw error }),
  }
  downloads.set(url, download)
  return download
}

/** One authenticated download per asset per document, shared across camera starts and retries. */
export async function loadVisionAssets(base: string, variant: WasmVariant, progress: (percent: number) => void, signal: AbortSignal): Promise<VisionAssets> {
  const assets = [hand, pose, wasm[variant]]
  const jobs = assets.map(asset => getDownload(base, asset))
  const total = assets.reduce((n, asset) => n + asset.bytes, 0)
  let lastPercent = -1
  const update = () => {
    const percent = Math.floor(100 * jobs.reduce((n, job) => n + job.received, 0) / total)
    if (percent !== lastPercent && !signal.aborted) { lastPercent = percent; progress(percent) }
  }
  const unsubscribe = () => jobs.forEach(job => job.listeners.delete(update))
  jobs.forEach(job => job.listeners.add(update))
  signal.addEventListener('abort', unsubscribe, { once: true })
  update()
  try {
    const [handBytes, poseBytes, wasmBytes] = await Promise.all(jobs.map(job => job.result))
    signal.throwIfAborted()
    // Transfer only private copies. A canceled session cannot detach the document cache.
    return { hand: handBytes.slice(), pose: poseBytes.slice(), wasm: wasmBytes.slice() }
  } finally { unsubscribe(); signal.removeEventListener('abort', unsubscribe) }
}

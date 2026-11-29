import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { VisionFrame, WorkerReply, WorkerRequest } from './types'
import { loadVisionAssets } from './loadAssets'
import workerUrl from './generated/landmarks.worker.js?url'

export type FrameListener = (frame: VisionFrame | null) => void
export type Subscribe = (listener: FrameListener) => () => void
type TrackerState = 'loading' | 'ready' | 'error'
const base = new URL(import.meta.env.BASE_URL, window.location.origin).href
export type Sample = 'open-palm' | 'upper-body' | 'asl-a'
export const sampleUrl = (sample: Sample) => base + 'media/' + sample + '.jpg'

export function useVision(stream: MediaStream | null, sample: Sample, videoRef: RefObject<HTMLVideoElement | null>, imageRef: RefObject<HTMLImageElement | null>) {
  const [state, setState] = useState<TrackerState>('loading')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('Starting tracker')
  const [attempt, setAttempt] = useState(0)
  const [frame, setFrame] = useState<VisionFrame | null>(null)
  const [fps, setFps] = useState<number | null>(null)
  const listeners = useRef(new Set<FrameListener>())
  const latest = useRef<VisionFrame | null>(null)
  const activeSample = stream ? null : sample
  const subscribe: Subscribe = useCallback(listener => {
    listeners.current.add(listener)
    listener(latest.current)
    return () => { listeners.current.delete(listener) }
  }, [])

  useEffect(() => {
    const video = videoRef.current, image = imageRef.current
    if (!video || !image) return
    let disposed = false, failed = false, ready = false, busy = false
    let generation = 0, forcedCPU = false
    let delegate: 'CPU' | 'GPU' | undefined
    let subscription = new AbortController()
    let raf = 0, videoCallback = 0, lastMediaTime = -1, lastReport = 0
    let watchdog: ReturnType<typeof setTimeout>
    let worker: Worker | undefined
    const times: number[] = []
    const publish = (next: VisionFrame | null) => {
      latest.current = next
      listeners.current.forEach(fn => fn(next))
    }
    function retire() {
      generation++
      subscription.abort()
      clearTimeout(watchdog)
      cancelAnimationFrame(raf)
      if (videoCallback) video?.cancelVideoFrameCallback(videoCallback)
      worker?.terminate()
      worker = undefined
      raf = videoCallback = 0
      ready = busy = false
    }
    function fail(message: string) {
      if (disposed || failed) return
      failed = true
      retire()
      publish(null)
      setFrame(null)
      setFps(null)
      setError(message)
      setState('error')
    }
    const guard = (phase: string, timeout: number) => {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => {
        if (document.hidden) { guard(phase, timeout); return }
        if (delegate === 'GPU' && !forcedCPU && stream) launch(true)
        else fail('No response while ' + phase + '. Retry the tracker.')
      }, timeout)
    }
    function schedule() {
      if (disposed || failed || !ready || busy || document.hidden) return
      if (!stream) { if (!latest.current) void capture(); return }
      if (!video || videoCallback || raf) return
      if (typeof video.requestVideoFrameCallback === 'function') {
        videoCallback = video.requestVideoFrameCallback(() => { videoCallback = 0; void capture() })
      } else {
        raf = requestAnimationFrame(() => { raf = 0; void capture() })
      }
    }
    async function capture() {
      if (disposed || failed || busy || !video || !image || !worker) return
      if (stream && (video.readyState < 2 || video.currentTime === lastMediaTime)) { schedule(); return }
      const token = generation
      const mediaTime = video.currentTime
      busy = true
      try {
        if (!stream) await image.decode()
        if (disposed || failed || token !== generation) return
        const width = stream ? video.videoWidth : image.naturalWidth
        const height = stream ? video.videoHeight : image.naturalHeight
        const ratio = Math.min(1, 960 / Math.max(width, height))
        const bitmap = await createImageBitmap(stream ? video : image, {
          resizeWidth: Math.max(1, Math.round(width * ratio)), resizeHeight: Math.max(1, Math.round(height * ratio)), resizeQuality: 'low',
        })
        if (disposed || failed || token !== generation) { bitmap.close(); return }
        lastMediaTime = mediaTime
        const request: WorkerRequest = { type: 'frame', timestamp: performance.now(), bitmap, source: stream ? 'camera' : 'sample' }
        guard('processing a frame on ' + delegate, delegate === 'GPU' ? 25_000 : 60_000)
        worker.postMessage(request, [bitmap])
      } catch (err) { if (token === generation) fail(err instanceof Error ? err.message : 'Could not read this frame.') }
    }
    function launch(cpuOnly: boolean) {
      retire()
      const token = generation
      subscription = new AbortController()
      forcedCPU = cpuOnly
      delegate = undefined
      times.length = 0
      lastMediaTime = -1
      publish(null)
      setFrame(null)
      setFps(null)
      setError('')
      setState('loading')
      setProgress(cpuOnly ? 'Restarting tracker on CPU' : 'Starting tracking worker')
      try {
      if (!('OffscreenCanvas' in window) || !('createImageBitmap' in window)) throw new Error('This tracker needs a browser with OffscreenCanvas and ImageBitmap support.')
      const session = new Worker(workerUrl, { name: 'signa-landmarks' })
      worker = session
      session.onerror = event => { if (token === generation) fail(event.message || 'The vision worker could not load.') }
      session.onmessageerror = () => { if (token === generation) fail('The browser could not read a tracker response.') }
      session.onmessage = async ({ data }: MessageEvent<WorkerReply>) => {
        if (disposed || failed || token !== generation) return
        clearTimeout(watchdog)
        if (data.type === 'error') { fail(data.message); return }
        if (data.type === 'load') {
          try {
            const assets = await loadVisionAssets(base, data.variant, n => setProgress('Loading tracking files · ' + n + '%'), subscription.signal)
            if (token !== generation) return
            guard('opening the tracking files', 60_000)
            session.postMessage({type:'assets', assets} satisfies WorkerRequest, [assets.hand.buffer, assets.pose.buffer, assets.wasm.buffer])
          } catch (err) { if (token === generation) fail(err instanceof Error ? err.message : 'Could not download tracking files.') }
          return
        }
        if (data.type === 'phase') {
          delegate = data.delegate
          setProgress(data.message)
          guard(data.message.toLowerCase(), data.delegate === 'GPU' ? 25_000 : 90_000)
          return
        }
        if (data.type === 'ready') {
          ready = true
          delegate = data.delegate
          setProgress('Reading first frame')
          setState('ready')
          if (!document.hidden && (!stream || (video?.readyState ?? 0) >= 2)) void capture()
          else schedule()
          return
        }
        busy = false
        publish(data.frame)
        const now = performance.now()
        if (stream) {
          times.push(now)
          while (times.length > 2 && times[0] < now - 1000) times.shift()
        }
        if (!stream || now - lastReport >= 125) {
          setFrame(data.frame)
          setFps(times.length < 2 ? null : (times.length - 1) * 1000 / Math.max(1, now - times[0]))
          lastReport = now
        }
        schedule()
      }
      guard('starting the tracking worker', 45_000)
      session.postMessage({ type: 'init', assetBase: base, source: stream ? 'camera' : 'sample', cpuOnly } satisfies WorkerRequest)
      } catch (err) { fail(err instanceof Error ? err.message : 'Vision tracking could not start.') }
    }
    video.srcObject = stream
    if (stream) void video.play().catch(err => fail('Video playback failed. ' + err.message))
    launch(false)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      disposed = true
      retire()
      document.removeEventListener('visibilitychange', schedule)
      video.srcObject = null
    }
  }, [stream, activeSample, videoRef, imageRef, attempt])

  return { state, error, progress, frame, fps, subscribe, latest, retry: () => setAttempt(a => a + 1) }
}

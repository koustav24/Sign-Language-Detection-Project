import { useCallback, useEffect, useRef, useState } from 'react'
import type { CameraState } from './types'

function cameraMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow camera access in your browser, then start the camera again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Camera unavailable. Connect a camera or choose another input, then try again.'
  if (name === 'NotReadableError' || name === 'AbortError') return 'The camera could not start. Close other apps using it or choose another camera.'
  return error instanceof Error ? error.message : 'The camera could not start. Try another input.'
}

export function useCamera() {
  const [status, setStatus] = useState<CameraState>('off')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState('')
  const [error, setError] = useState('')
  const active = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const mounted = useRef(true)

  const refreshDevices = useCallback(async () => {
    try {
      const inputs = await navigator.mediaDevices?.enumerateDevices()
      if (mounted.current && inputs) setDevices(inputs.filter(d => d.kind === 'videoinput' && d.deviceId))
    } catch { /* Browsers may hide the device list until permission is granted. */ }
  }, [])

  const release = useCallback(() => {
    generation.current++
    active.current?.getTracks().forEach(track => { track.onended = null; track.stop() })
    active.current = null
  }, [])
  const stop = useCallback(() => {
    release()
    setStream(null)
    setStatus('off')
  }, [release])
  const start = useCallback(async (id: string) => {
    stop()
    const token = generation.current
    setStatus('starting')
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost and a browser with camera support.')
      const next = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {
          width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 },
          ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'user' } }),
        },
      })
      if (token !== generation.current) { next.getTracks().forEach(t => t.stop()); return }
      active.current = next
      next.getVideoTracks()[0].onended = () => {
        if (generation.current === token) { stop(); setError('Camera disconnected. Reconnect it or select another input.') }
      }
      setStream(next)
      setStatus('live')
      void refreshDevices()
    } catch (err) {
      if (token === generation.current) { setStatus('off'); setError(cameraMessage(err)) }
    }
  }, [refreshDevices, stop])

  useEffect(() => {
    mounted.current = true
    void refreshDevices()
    navigator.mediaDevices?.addEventListener('devicechange', refreshDevices)
    window.addEventListener('pagehide', stop)
    return () => {
      mounted.current = false
      navigator.mediaDevices?.removeEventListener('devicechange', refreshDevices)
      window.removeEventListener('pagehide', stop)
      release()
    }
  }, [refreshDevices, release, stop])
  function choose(id: string) {
    setDeviceId(id)
    if (status !== 'off') void start(id)
  }
  return { status, stream, devices, deviceId, choose, start: () => start(deviceId), stop, error, dismiss: () => setError('') }
}

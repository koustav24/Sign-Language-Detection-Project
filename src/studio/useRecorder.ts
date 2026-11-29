import { useCallback, useEffect, useRef, useState } from 'react'
import type { Language } from '../languages/profiles'
import type { VisionFrame } from '../vision/types'
import type { Subscribe } from '../vision/useVision'

type RecordFrame = ReturnType<typeof serializeFrame>
function serializeFrame(frame: VisionFrame, start: number) {
  return {
    timeMs: Math.round(frame.timestamp - start), features: Array.from(frame.features.vector),
    present: [...frame.features.present], wristOffsets: Array.from(frame.features.wristOffsets),
    wristSeparation: [...frame.features.wristSeparation],
  }
}
interface Clip { id: string; label: string; language: Language; frames: RecordFrame[] }
export function downloadJSON(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], {type:'application/json'}))
  const link = document.createElement('a')
  link.href = url; link.download = name; link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function useRecorder(language: Language, stream: MediaStream | null, subscribe: Subscribe) {
  const [clips, setClips] = useState<Clip[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const active = useRef<{ label: string; frames: RecordFrame[]; start: number } | null>(null)
  const cancel = useCallback(() => {
    if (active.current) { active.current = null; setProgress(null); setNotice('Recording canceled.') }
  }, [])
  useEffect(() => {
    cancel()
    const unsubscribe = subscribe(frame => {
      const recording = active.current
      if (!recording) return
      if (!frame) { cancel(); return }
      if (!frame.hands.length) {
        recording.frames = []; setProgress(0); setNotice('Bring a hand into view to capture 30 consecutive frames.')
        return
      }
      if (!recording.frames.length) recording.start = frame.timestamp
      recording.frames.push(serializeFrame(frame, recording.start))
      setProgress(recording.frames.length)
      if (recording.frames.length === 30) {
        setClips(all => [...all, { id: crypto.randomUUID(), label: recording.label, language, frames: recording.frames }])
        active.current = null; setProgress(null); setNotice('Saved 30 frames to this session.')
      }
    })
    return unsubscribe
  }, [cancel, language, stream, subscribe])
  function record(label: string) {
    if (!stream || !label.trim() || active.current) return
    active.current = { label: label.trim(), frames: [], start: 0 }
    setNotice('Recording hand landmarks.'); setProgress(0)
  }
  return { clips: clips.filter(clip => clip.language === language), progress, record, cancel, notice }
}

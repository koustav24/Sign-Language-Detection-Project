import { useEffect, useState } from 'react'
import type { Language } from '../languages/profiles'
import { classify, stabilization } from '../languages/recognition'
import type { Calibration, SignMatch } from '../languages/recognition'
import type { Subscribe } from '../vision/useVision'

type Reading = { candidate: SignMatch | null; stable: boolean }
const empty: Reading = { candidate:null, stable:false }

export function useRecognition(language: Language, active: boolean, subscribe: Subscribe,
  calibration: Calibration, append: (letter: string) => void) {
  const [reading, setReading] = useState<Reading>(empty)
  useEffect(() => {
    setReading(empty)
    if (!active) return
    let previous = empty
    const stabilize = stabilization()
    return subscribe(frame => {
      const result = stabilize(frame ? classify(frame,language,calibration) : null,frame?.timestamp ?? performance.now())
      if (previous.candidate?.label !== result.candidate?.label || previous.candidate?.source !== result.candidate?.source || previous.stable !== result.stable) {
        previous = {candidate:result.candidate,stable:result.stable}
        setReading(previous)
      }
      if (result.commit) append(result.commit)
    })
  },[language,active,subscribe,calibration,append])
  return reading
}

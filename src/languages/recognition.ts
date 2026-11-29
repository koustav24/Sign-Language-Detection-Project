import type { Language } from './profiles.ts'
import type { VisionFrame } from '../vision/types.ts'

type Vec = [number, number, number]
export type Calibration = Partial<Record<Language, Record<string, number[][]>>>
export type SignMatch = { label: string; source: 'Built-in ASL' | 'Personal model' }
export const builtInLetters = ['A', 'B', 'I', 'L', 'V', 'Y']
const fingers = [[5,6,7,8], [9,10,11,12], [13,14,15,16], [17,18,19,20]] as const
const sub = (a: Vec, b: Vec): Vec => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
const mag = (v: Vec) => Math.hypot(...v)
const dist = (a: Vec, b: Vec) => mag(sub(a,b))
const dot = (a: Vec, b: Vec) => a.reduce((sum,v,i) => sum + v*b[i], 0)
const projection = (v: Vec, axis: Vec) => dot(v,axis) / Math.max(1e-6, mag(axis))
const hand = (vec: ArrayLike<number>, offset: number): Vec[] =>
  Array.from({length:21}, (_,i) => [vec[offset + i*3],vec[offset + i*3 + 1],vec[offset + i*3 + 2]])
const norm = (p: Vec[], start: number, end: number) => dist(p[start],p[end])
function chord(p: Vec[], [base, pip, dip, tip]: readonly number[]) {
  return norm(p,base,tip) / Math.max(1e-6,norm(p,base,pip)+norm(p,pip,dip)+norm(p,dip,tip))
}

/** Recognition for a deliberately limited set of static ASL handshapes, not all sign language. */
export function recognizeAsl(frame: VisionFrame): string | null {
  const {present,vector} = frame.features
  if (present[0] === present[1]) return null
  const p = hand(vector, present[0] ? 0 : 63)
  const width = norm(p,5,17)
  if (!(width > 0.09)) return null
  const up = sub(p[9],p[0])
  // The palm should point mostly up in the image. This rejects some other signs
  // that share finger shapes but use a sideways or downward orientation.
  if (!(mag(up) > .09) || up[1] / mag(up) > -0.47) return null
  const curls = fingers.map(f => chord(p,f))
  const extendsFinger = curls.map((c,i) => c >= .86 && projection(sub(p[fingers[i][3]],p[fingers[i][0]]),up) > width*.34)
  const foldsFinger = curls.map((c,i) => c <= .83 && projection(sub(p[fingers[i][3]],p[fingers[i][0]]),up) < width*.48)
  const follows = (mask: boolean[]) => mask.every((extended,i) => extended ? extendsFinger[i] : foldsFinger[i])
  const across = sub(p[5],p[17])
  const thumbOut = projection(sub(p[4],p[5]),across) / width
  const thumbUp = projection(sub(p[4],p[5]),up) / width
  const thumbAlignedUp = projection(sub(p[4],p[2]),up) / width
  const thumbStraight = chord(p,[1,2,3,4]) >= .85
  const thumbSpread = thumbStraight && thumbOut > .37 && norm(p,4,5) > .70 * width
  const acrossPalm = thumbOut < -.06
  if (follows([false,false,false,false]) && thumbStraight && thumbOut >= -.03 &&
      thumbOut <= .68 && thumbUp >= -.18 && thumbUp <= .85 && thumbAlignedUp >= .30) return 'A'
  if (follows([true,true,true,true]) && acrossPalm && norm(p,8,20) < width*1.42) return 'B'
  if (follows([true,false,false,false]) && thumbSpread && Math.abs(thumbUp) < .70) return 'L'
  if (follows([true,true,false,false]) && acrossPalm && norm(p,8,12) > width*.56) return 'V'
  if (follows([false,false,false,true]) && thumbSpread) return 'Y'
  if (follows([false,false,false,true]) && acrossPalm) return 'I'
  return null
}

function pointPairs(p: Vec[]) {
  const width = norm(p,5,17)
  if (!(width > .09)) return null
  const ratios: number[] = []
  // Chords capture flexion; landmark distances capture the thumb/finger
  // placement without relying on scale, rotation or handedness.
  for (const f of [[1,2,3,4], ...fingers]) ratios.push(chord(p,f))
  for (const a of [4,8,12,16,20]) for (const b of [0,5,9,13,17,4,8,12,16,20]) {
    if (a > b || b === 17) ratios.push(Math.min(4,dist(p[a],p[b])/width))
  }
  return ratios
}

export function signature(frame: VisionFrame, language: Language): number[] | null {
  const {present,vector,wristSeparation} = frame.features
  if (language === 'ASL') {
    if (present[0] === present[1]) return null
    const offset = present[0] ? 0 : 63
    const p = hand(vector,offset)
    const shape = pointPairs(p)
    if (!shape) return null
    const up = sub(p[9],p[0])
    return [...shape, up[1]/Math.max(1e-6,mag(up)), Math.abs(up[0])/Math.max(1e-6,mag(up))]
  }
  // For two-hand calibration preserve position relative to the other hand,
  // as touching different fingers can change the sign.
  if (!present[0] || !present[1] || !hand(vector,0).every(p => p.every(Number.isFinite))
      || !hand(vector,63).every(p => p.every(Number.isFinite))) return null
  return [...vector.slice(0,126), ...wristSeparation.map(x => x*.75)]
}

const isVector = (x: unknown): x is number[] =>
  Array.isArray(x) && x.length >= 20 && x.length <= 128 && x.every(v => Number.isFinite(v) && Math.abs(v) <= 20)
export const isCalibration = (value: unknown): value is Calibration =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.entries(value).every(([key,m]) => ['ASL','ISL','BSL'].includes(key) && !!m && typeof m === 'object' &&
    !Array.isArray(m) && Object.entries(m).length <= 36 &&
    Object.entries(m).every(([label,examples]) => /^[A-Z0-9]$/.test(label) &&
      Array.isArray(examples) && examples.length <= 12 && examples.every(isVector)))

export function classify(frame: VisionFrame, language: Language, calibration: Calibration): SignMatch | null {
  const point = signature(frame, language)
  const model = calibration[language] ?? {}
  if (point) {
    const ranked = Object.entries(model).filter(([, examples]) => examples.length >= 3).map(([label,examples]) => ({
      label,
      distances: examples.filter(example => example.length === point.length).map(example =>
        Math.sqrt(example.reduce((sum,v,i) => sum + (v-point[i])**2,0)/point.length)).sort((a,b) => a-b)
    })).filter(p => p.distances.length >= 3).map(p => ({label:p.label,distance:(p.distances[0]+p.distances[1])*.5}))
      .sort((a,b) => a.distance-b.distance)
    if (ranked[0] && ranked[0].distance < (language === 'ASL' ? .16 : .105)
      && (!ranked[1] || ranked[1].distance > ranked[0].distance * 1.30 + .015)) {
      return {label:ranked[0].label,source:'Personal model'}
    }
  }
  const label = language === 'ASL' ? recognizeAsl(frame) : null
  return label ? {label, source:'Built-in ASL'} : null
}

export function stabilization() {
  let active: SignMatch | null = null
  let lastTime = 0, firstTime = 0, frames = 0, blankFrames = 0
  let appended = ''
  return (candidate: SignMatch | null, time: number) => {
    // Do not treat frames separated by long gaps as a continuous hold.
    if (lastTime && time-lastTime > 1400) {
      active = null; frames = 0; blankFrames = 0
    }
    lastTime = time
    if (!candidate) {
      active = null; frames = 0
      if (++blankFrames >= 2) appended = ''
      return {candidate:null, stable:false, commit:''}
    }
    blankFrames = 0
    if (active?.label !== candidate.label) { active = candidate; firstTime = time; frames = 0 }
    frames++
    const stable = frames >= 3 && time-firstTime >= 450
    const commit = stable && candidate.label !== appended && time-firstTime >= 800 ? candidate.label : ''
    if (commit) appended = commit
    return {candidate, stable, commit}
  }
}

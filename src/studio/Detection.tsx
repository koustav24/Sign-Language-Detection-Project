import { Activity, ChevronDown, Fingerprint, Hand, HandMetal, HandFist, MousePointer2, Scan, ThumbsDown, ThumbsUp } from 'lucide-react'
import type { VisionFrame } from '../vision/types'
import type { Language } from '../languages/profiles'
import { builtInLetters } from '../languages/recognition'
import type { SignMatch } from '../languages/recognition'

const names: Record<string, string> = {
  Open_Palm: 'Open palm', Closed_Fist: 'Closed fist', Pointing_Up: 'Pointing up',
  Thumb_Down: 'Thumb down', Thumb_Up: 'Thumb up', Victory: 'Victory', ILoveYou: 'ILY handshape', None: 'Unclassified',
}
const icons = { Open_Palm: Hand, Closed_Fist: HandFist, Pointing_Up: MousePointer2, Thumb_Down: ThumbsDown, Thumb_Up: ThumbsUp, ILoveYou: HandMetal }

export function Detection({ frame, live, failed, language, reading, trained, train }: {
  frame: VisionFrame | null; live: boolean; failed: boolean; language: Language
  reading: {candidate: SignMatch | null; stable: boolean}; trained: string[]; train: () => void
}) {
  const sorted = [...(frame?.hands ?? [])].sort((a, b) => (b.predictions[0]?.score ?? 0) - (a.predictions[0]?.score ?? 0))
  const hand = sorted.find(h => h.predictions[0] && h.predictions[0].label !== 'None') ?? sorted[0]
  const prediction = hand?.predictions[0]
  const recognized = prediction && prediction.label !== 'None'
  const percent = recognized ? prediction.score * 100 : null
  const title = recognized ? names[prediction.label] ?? prediction.label : failed ? 'Tracker offline' : !frame ? 'Reading frame' : hand ? 'Unclassified' : 'No hand in view'
  const Icon = recognized ? icons[prediction.label as keyof typeof icons] ?? Hand : Scan
  const alternatives = hand?.predictions.slice(1, 4) ?? []
  return <section className="panel detection" aria-labelledby="detection-heading">
    <div className="panel-head"><h2 id="detection-heading"><Activity className="heading-icon"/>Current detection</h2><span className="source-tag">{live ? 'Camera' : 'Sample'}</span></div>
    <div className="detection-body">
      <div className="sign-readout">
        <div className="eyelabel">Recognized letter</div>
        <strong data-testid="recognized-letter" aria-live="polite">{reading.stable ? reading.candidate?.label : '—'}</strong>
        <div className="sign-status">{reading.stable ? reading.candidate?.source
          : reading.candidate ? 'Hold steady…'
          : !live ? 'Start the camera to recognize a letter.'
          : language !== 'ASL' && !trained.length ? 'Tracking only. Add examples to recognize signs.'
          : !hand ? 'Bring your hand into view.'
          : 'No supported sign matched.'}</div>
        <p>{language === 'ASL' ? 'Built-in static ASL: ' + builtInLetters.join(', ') + '.' : 'No built-in ' + language + ' alphabet.'}
          {trained.length ? ' Personal labels: ' + trained.join(', ') + '.' : ''} <button className="text-button sign-train" onClick={train}>Train a sign</button></p>
      </div>
      <div className="detection-main">
        <div className="hand-tile" aria-hidden="true"><Icon strokeWidth={1.45}/></div>
        <div><div className="eyelabel">{hand ? hand.side + ' hand · ' : ''}Handshape</div><h3 aria-live="polite" data-testid="detected-handshape">{title}</h3></div>
      </div>
      <div className="confidence-caption"><span>Handshape confidence</span><b className="mono">{percent === null ? '—' : percent.toFixed(1) + '%'}</b></div>
      <div className="confidence-track" role="meter" aria-label="Handshape confidence" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined} aria-valuetext={percent === null ? 'No score' : percent.toFixed(1) + ' percent'}><div style={{width: (percent ?? 0) + '%'}} /></div>
      <details className="scores"><summary><Fingerprint size={15}/><span>Alternative predictions</span><ChevronDown size={14}/></summary>
        {alternatives.length ? <ol>{alternatives.map(p => <li key={p.label}><span>{names[p.label] ?? p.label}</span><span className="mono">{(p.score * 100).toFixed(1)}%</span></li>)}</ol> : <p>{hand ? 'The handshape model returned a single candidate.' : 'Scores appear when the model finds a hand.'}</p>}
      </details>
    </div>
  </section>
}

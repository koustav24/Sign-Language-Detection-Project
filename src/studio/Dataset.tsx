import { useState } from 'react'
import type { Dispatch, SetStateAction, RefObject } from 'react'
import { Braces, Circle, Download, Layers3, ScanLine } from 'lucide-react'
import type { Language } from '../languages/profiles'
import type { VisionFrame } from '../vision/types'
import { signature } from '../languages/recognition'
import type { Calibration } from '../languages/recognition'
import { FEATURE_LENGTH } from '../vision/normalize'
import { downloadJSON, useRecorder } from './useRecorder'

interface Props {
  language: Language; frame: VisionFrame | null; live: boolean; recorder: ReturnType<typeof useRecorder>
  latest: RefObject<VisionFrame | null>; calibration: Calibration; setCalibration: Dispatch<SetStateAction<Calibration>>
}
export function Dataset({ language, frame, live, recorder, latest, calibration, setCalibration }: Props) {
  const [label, setLabel] = useState('')
  const [letter, setLetter] = useState('A')
  const [learningNotice, setLearningNotice] = useState('')
  const [lastCapture, setLastCapture] = useState(-1)
  const examples = calibration[language]?.[letter]?.length ?? 0
  function learn() {
    const current = latest.current
    if (!live || !current || !/^[A-Z0-9]$/.test(letter)) return
    if (current.timestamp === lastCapture) { setLearningNotice('Wait for another camera frame before capturing.'); return }
    const sample = signature(current,language)
    if (!sample) { setLearningNotice(language === 'ASL' ? 'Show exactly one hand.' : 'Show both hands.'); return }
    setLastCapture(current.timestamp)
    setCalibration(previous => ({...previous,[language]:{...previous[language],
      [letter]:[...(previous[language]?.[letter] ?? []),sample].slice(-12)}}))
    setLearningNotice(examples >= 2 ? letter + ' is ready. Close Dataset and hold the sign in Live studio.' : 'Captured. Slightly vary your position, then capture again.')
  }
  const [slot, setSlot] = useState('Right')
  const offset = slot === 'Left' ? 0 : 63
  return <>
    <div className="drawer-kicker"><span className="code-pill">{language}</span>{live ? 'Camera input' : 'Sample input'}</div>
    <h3 className="drawer-subtitle">Train a static sign</h3>
    <p className="drawer-copy">Choose a letter or digit and capture at least three examples with {language === 'ASL' ? 'one hand' : 'both hands'} in view. Keep settings consistent and vary the angle slightly between captures. The nearest-examples model learns only your captured labels; samples stay in this browser.</p>
    <label className="stack-label">Training letter<input value={letter} maxLength={1} onChange={e => setLetter(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label>
    <div className="record-actions">
      <button className="primary-button" onClick={learn} disabled={!live || !letter || !frame}>Capture example</button>
      <button className="secondary-button" disabled={!examples} onClick={() => {
        setCalibration(previous => {
          const model = {...previous[language]}
          delete model[letter]
          return {...previous,[language]:model}
        })
        setLearningNotice('Cleared examples for ' + letter + '.')
      }}>Clear this letter</button>
    </div>
    <p className="inline-message" role="status">{letter && examples + ' example' + (examples === 1 ? '' : 's') + ' for ' + letter + '. '}{!live ? 'Start the camera to train.' : learningNotice}</p>
    <h3 className="drawer-subtitle">Landmark inspector</h3>
    <p className="drawer-copy">{FEATURE_LENGTH} features per frame. Each hand uses its wrist as the origin and its bounding-box diagonal as the unit of distance.</p>
    <div className="data-summary"><span><Braces/>Hand slots <b>2 × 63</b></span><span><ScanLine/>Pose anchors <b>3 × 3</b></span></div>
    <div className="inspector-title"><h4>Normalized points</h4><select aria-label="Inspect hand" value={slot} onChange={e => setSlot(e.target.value)}><option>Left</option><option>Right</option></select></div>
    <div className="points-scroll" tabIndex={0} aria-label="Hand landmark coordinates">
      <table><thead><tr><th>Point</th><th>x</th><th>y</th><th>z</th></tr></thead>
      <tbody>{Array.from({length:21}, (_, i) => <tr key={i}><th>{i === 0 ? '0 · Wrist' : i}</th>{[0,1,2].map(axis => <td key={axis}>{frame ? frame.features.vector[offset + i * 3 + axis].toFixed(3) : '—'}</td>)}</tr>)}</tbody></table>
    </div>
    <h4 className="drawer-section-title"><Layers3 size={18}/>Sequence recorder</h4>
    <p className="drawer-copy">Record 30 consecutive webcam frames with a sign label. Export this session’s samples before closing the page.</p>
    <label className="stack-label">Sign label<input value={label} maxLength={80} onChange={e => setLabel(e.target.value)} placeholder="e.g. a letter or a word" disabled={recorder.progress !== null}/></label>
    <div className="record-actions">{recorder.progress === null
      ? <button className="primary-button" onClick={() => recorder.record(label)} disabled={!live || !label.trim() || !frame}><Circle size={15}/>Record sequence</button>
      : <button className="secondary-button" onClick={recorder.cancel}>Cancel · {recorder.progress}/30</button>}
      <button className="secondary-button" disabled={!recorder.clips.length} onClick={() => downloadJSON('signa-' + language.toLowerCase() + '-sequences.json', { schema: 'signa.landmarks.v1', language, featureLength: FEATURE_LENGTH, clips: recorder.clips })}><Download size={15}/>Export JSON</button></div>
    <p className="inline-message" role="status">{!live ? 'Start the camera to record a sequence.' : recorder.notice}</p>
    {recorder.clips.length > 0 && <div className="clip-list"><h4>Session samples</h4>{recorder.clips.map(clip => <div key={clip.id}><strong>{clip.label}</strong><span>30 frames</span></div>)}</div>}
  </>
}

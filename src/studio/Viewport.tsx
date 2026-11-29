import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { BoxSelect, Check, ChevronDown, FlipHorizontal2, Focus, Maximize, Minimize, Network, PersonStanding, ScanLine } from 'lucide-react'
import { drawFrame } from '../vision/draw'
import type { OverlayOptions, VisionFrame } from '../vision/types'
import { sampleUrl } from '../vision/useVision'
import type { Sample, Subscribe } from '../vision/useVision'

interface Props {
  live: boolean
  sample: Sample
  onSample: (sample: Sample) => void
  videoRef: RefObject<HTMLVideoElement | null>
  imageRef: RefObject<HTMLImageElement | null>
  subscribe: Subscribe
  options: OverlayOptions
  toggle: (key: keyof OverlayOptions) => void
  frame: VisionFrame | null
  state: 'loading' | 'ready' | 'error'
  progress: string
}

export function Viewport({ live, sample, onSample, videoRef, imageRef, subscribe, options, toggle, frame, state, progress }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const panel = useRef<HTMLElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [viewError, setViewError] = useState('')
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let last: VisionFrame | null = null
    const render = () => drawFrame(canvas, last, options)
    const observer = new ResizeObserver(render)
    observer.observe(canvas)
    const unsubscribe = subscribe(next => { last = next; render() })
    return () => { observer.disconnect(); unsubscribe() }
  }, [subscribe, options])
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === panel.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  async function fullscreen() {
    try {
      if (expanded) await document.exitFullscreen()
      else await panel.current?.requestFullscreen()
    } catch { setViewError('Fullscreen is unavailable in this browser view.') }
  }
  const overlays = [
    { key: 'skeleton', name: 'Landmarks', icon: Network },
    { key: 'bounds', name: 'Bounds', icon: BoxSelect },
    { key: 'pose', name: 'Pose', icon: PersonStanding },
  ] as const
  const imageSize = imageRef.current
  const width = live ? videoRef.current?.videoWidth : imageSize?.naturalWidth
  const height = live ? videoRef.current?.videoHeight : imageSize?.naturalHeight
  return <section className="panel viewport" ref={panel} aria-labelledby="vision-heading">
    <div className="panel-head">
      <h2 id="vision-heading"><Focus className="heading-icon" />Vision feed</h2>
      <div className="panel-tools">{width ? <span className="mono subtle resolution">{width} × {height}</span> : null}
        <button className="icon-button" onClick={fullscreen} aria-label={expanded ? 'Exit fullscreen' : 'Expand vision feed'} title={expanded ? 'Exit fullscreen' : 'Expand vision feed'}>{expanded ? <Minimize /> : <Maximize />}</button>
      </div>
    </div>
    <div className="feed-stage">
      <img className={'feed-media' + (options.mirror ? ' mirrored' : '')} src={sampleUrl(sample)} alt={sample === 'open-palm' ? 'Sample input showing a raised open palm' : sample === 'asl-a' ? 'Photograph of the ASL letter A' : 'Sample input showing both hands and the upper body'} ref={imageRef} hidden={live} />
      <video className={'feed-media' + (options.mirror ? ' mirrored' : '')} ref={videoRef} autoPlay muted playsInline hidden={!live} aria-label="Local camera feed" />
      <div className="feed-grid" aria-hidden="true" />
      <canvas className="skeleton" ref={canvasRef} aria-hidden="true" />
      <div className={'source-badge ' + (live ? 'source-live' : '')}>
        {live ? <><span className="status-dot" /> Live camera</> : <><span className="sample-dot" /> Sample frame <ChevronDown size={12} /><select aria-label="Sample frame" value={sample} onChange={e => onSample(e.target.value as Sample)}><option value="open-palm">Open palm</option><option value="upper-body">Two hands and pose</option><option value="asl-a">ASL letter A photo</option></select></>}
      </div>
      <div className="feed-caption"><span><ScanLine size={14} />{state === 'error' ? 'Tracker offline' : frame ? frame.hands.length + (frame.hands.length === 1 ? ' hand tracked' : ' hands tracked') : progress}</span></div>
    </div>
    <div className="overlay-bar">
      <span className="control-caption">Overlays</span>
      <div className="overlay-options">{overlays.map(({ key, name, icon: Icon }) =>
        <button key={key} className={'overlay-toggle ' + (options[key] ? 'enabled' : '')} onClick={() => toggle(key)} aria-pressed={options[key]}><Icon size={15} />{name}{options[key] && <Check className="toggle-check" size={12}/>}</button>
      )}</div>
      <button className={'mirror-toggle ' + (options.mirror ? 'enabled' : '')} onClick={() => toggle('mirror')} aria-pressed={options.mirror} aria-label="Mirror view" title="Mirror view"><FlipHorizontal2 size={16}/><span>Mirror</span></button>
    </div>
    {!live && sample === 'asl-a' && <p className="sample-credit"><a href={import.meta.env.BASE_URL + 'media/ASL-A-CREDIT.txt'} target="_blank" rel="noreferrer">ASL A photo: Mario Carneiro · CC BY-SA 3.0</a></p>}
    {viewError && <p role="status" className="inline-message">{viewError}</p>}
  </section>
}

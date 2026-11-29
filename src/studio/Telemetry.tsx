import { Activity, Aperture, Clock3, Hand, Layers3, PersonStanding, TableProperties } from 'lucide-react'
import type { VisionFrame } from '../vision/types'

export function Telemetry({ frame, fps }: { frame: VisionFrame | null; fps: number | null }) {
  return <div className="telemetry" aria-label="Tracking telemetry">
    <span title="Processed camera frames per second"><Activity/>{fps == null ? '—' : fps.toFixed(0)} <small>FPS</small></span>
    <span title="Hand and pose inference time"><Clock3/>{frame ? Math.round(frame.latency) : '—'} <small>ms</small></span>
    <span title="Number of tracked hands"><Hand/>{frame ? frame.hands.length : '—'} <small>{frame?.hands.length === 1 ? 'hand' : 'hands'}</small></span>
  </div>
}

export function Channels({ frame, inspect }: { frame: VisionFrame | null; inspect: () => void }) {
  const anchors = frame?.features.present.slice(2).filter(Boolean).length ?? 0
  return <section className="panel channels" aria-labelledby="channels-heading">
    <div className="panel-head"><h2 id="channels-heading"><Layers3 className="heading-icon"/>Tracking channels</h2><button className="text-button" onClick={inspect}><TableProperties size={14}/>Inspect data</button></div>
    <div className="channel-grid">
      {(['Left','Right'] as const).map(side => {
        const hand = frame?.hands.find(h => h.side === side)
        return <div className={'channel ' + (side === 'Left' ? 'left-channel' : 'right-channel')} key={side}>
          <span className="channel-icon"><Hand size={19} style={side === 'Left' ? {transform:'scaleX(-1)'} : undefined}/></span>
          <div><h3>{side} hand</h3><p><i className={hand ? 'present' : ''}/>{!frame ? 'Awaiting frame' : hand ? '21 landmarks' : 'Out of frame'}</p></div>
        </div>
      })}
      <div className="channel pose-channel"><span className="channel-icon"><PersonStanding size={20}/></span><div><h3>Upper body</h3><p><i className={anchors ? 'present' : ''}/>{!frame ? 'Awaiting frame' : anchors ? anchors + ' pose anchors' : 'Out of frame'}</p></div></div>
    </div>
  </section>
}

export function CameraSelect({ deviceId, devices, onChange }: { deviceId: string; devices: MediaDeviceInfo[]; onChange: (id: string) => void }) {
  return <label className="camera-select"><Aperture size={16}/><select aria-label="Camera input" value={deviceId} onChange={e => onChange(e.target.value)}>
    <option value="">Default camera</option>{devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera ' + (i + 1)}</option>)}
    {deviceId && !devices.some(d => d.deviceId === deviceId) && <option value={deviceId}>Selected camera (unavailable)</option>}
  </select><span className="select-caret" aria-hidden="true"/></label>
}

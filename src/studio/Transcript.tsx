import { useEffect, useRef, useState } from 'react'
import { AudioLines, Check, ChevronDown, Copy, Delete, SlidersHorizontal, Space, Square, TextCursorInput, Trash2, Volume2 } from 'lucide-react'

export function Transcript({ locale, value, setValue }: { locale: string; value: string; setValue: (value: string) => void }) {
  const [copied, setCopied] = useState(false)
  const [settings, setSettings] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voice, setVoice] = useState('')
  const [speed, setSpeed] = useState('1')
  const [speaking, setSpeaking] = useState(false)
  const [message, setMessage] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const speech = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  useEffect(() => {
    if (!speech) return
    const sync = () => setVoices(speech.getVoices())
    sync()
    speech.addEventListener('voiceschanged', sync)
    return () => { speech.removeEventListener('voiceschanged', sync); speech.cancel(); clearTimeout(timer.current) }
  }, [speech])
  useEffect(() => { speech?.cancel(); setSpeaking(false); setVoice('') }, [locale, speech])
  function edit(kind: 'space' | 'delete') {
    const field = editor.current
    if (!field) return
    let start = field.selectionStart
    const end = field.selectionEnd
    if (kind === 'delete' && start === end && start > 0) {
      const before = Array.from(value.slice(0, start))
      start -= before[before.length - 1].length
    }
    const insert = kind === 'space' ? ' ' : ''
    setValue(value.slice(0, start) + insert + value.slice(end))
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + insert.length, start + insert.length) })
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true); setMessage('Copied transcript.')
      clearTimeout(timer.current); timer.current = setTimeout(() => { setCopied(false); setMessage('') }, 1800)
    } catch { editor.current?.select(); setMessage('Transcript selected. Use your device’s copy command.') }
  }
  function speak() {
    if (!speech) return
    if (speaking) { speech.cancel(); setSpeaking(false); return }
    const next = new SpeechSynthesisUtterance(value)
    const selected = voices.find(v => v.voiceURI === voice) ?? voices.find(v => v.lang === locale && v.localService) ?? voices.find(v => v.lang === locale)
    if (selected) next.voice = selected
    next.lang = selected?.lang ?? locale
    next.rate = Number(speed)
    next.onend = () => { setSpeaking(false); utterance.current = null }
    next.onerror = event => { setSpeaking(false); if (!['interrupted','canceled'].includes(event.error)) setMessage('Speech playback failed. Choose another device voice.') }
    utterance.current = next
    setMessage(''); setSpeaking(true); speech.speak(next)
  }
  const count = value.trim() ? value.trim().split(/\s+/u).length : 0
  return <section className="panel transcript" aria-labelledby="transcript-heading">
    <div className="panel-head"><h2 id="transcript-heading"><TextCursorInput className="heading-icon"/>Sentence builder</h2><span className="mono subtle word-count">{count} {count === 1 ? 'word' : 'words'}</span></div>
    <div className="transcript-body">
      <textarea ref={editor} aria-label="Sentence transcript" placeholder="Hold a sign or type here…" value={value} onChange={e => setValue(e.target.value)}/>
      <div className="edit-tools">
        <button onClick={() => edit('space')} title="Insert a space"><Space/>Space</button>
        <button onClick={() => edit('delete')} disabled={!value} title="Backspace" aria-label="Backspace"><Delete/></button>
        <button onClick={() => { setValue(''); speech?.cancel(); setSpeaking(false); editor.current?.focus() }} disabled={!value} title="Clear transcript" aria-label="Clear transcript"><Trash2/></button>
        <button onClick={copy} disabled={!value} title="Copy transcript" aria-label="Copy transcript" className="copy-button">{copied ? <Check/> : <Copy/>}</button>
      </div>
      <div className="speech-actions"><button className="speak-button" onClick={speak} disabled={!speech || (!value.trim() && !speaking)}>{speaking ? <Square size={15}/> : <Volume2 size={16}/>} {speaking ? 'Stop speech' : 'Speak transcript'}</button>
        <button className={'icon-button speech-settings' + (settings ? ' selected' : '')} aria-label="Voice and speed settings" aria-expanded={settings} onClick={() => setSettings(!settings)} title="Voice and speed settings"><SlidersHorizontal/></button>
      </div>
      {settings && <div className="voice-settings">
        <label>Voice<span className="select-shell"><AudioLines size={14}/><select value={voice} onChange={e => setVoice(e.target.value)}><option value="">System default</option>{voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name}{v.localService ? '' : ' · online'}</option>)}</select><ChevronDown size={12}/></span></label>
        <label>Speed<span className="select-shell"><select value={speed} onChange={e => setSpeed(e.target.value)}>{[0.75,1,1.25,1.5,2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select><ChevronDown size={12}/></span></label>
      </div>}
      {!speech && <p className="inline-message">This browser has no speech playback service.</p>}
      {message && <p className="inline-message" role="status">{message}</p>}
    </div>
  </section>
}

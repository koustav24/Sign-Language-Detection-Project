import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { AlertCircle, BookOpen, Cpu, Database, Focus, Languages, LoaderCircle, Moon, RotateCcw, ShieldCheck, Square, Sun, Video, X } from 'lucide-react'
import { languages, profiles } from '../languages/profiles'
import type { Language } from '../languages/profiles'
import { isCalibration, recognizeAsl } from '../languages/recognition'
import type { Calibration } from '../languages/recognition'
import { useRecognition } from './useRecognition'
import type { OverlayOptions } from '../vision/types'
import { useCamera } from '../vision/useCamera'
import { useVision } from '../vision/useVision'
import type { Sample } from '../vision/useVision'
import { Dataset } from './Dataset'
import { Detection } from './Detection'
import { Drawer } from './Drawer'
import { Reference } from './Reference'
import { CameraSelect, Channels, Telemetry } from './Telemetry'
import { Transcript } from './Transcript'
import { Viewport } from './Viewport'
import { usePreference } from './preferences'
import { useRecorder } from './useRecorder'

type Page = 'studio' | 'reference' | 'dataset'
const pages = [{id:'studio',label:'Live studio',icon:Focus},{id:'reference',label:'Reference',icon:BookOpen},{id:'dataset',label:'Dataset',icon:Database}] as const
const isLanguage = (x: unknown): x is Language => languages.includes(x as Language)
const isTheme = (x: unknown): x is 'dark' | 'light' => x === 'dark' || x === 'light'
const isOptions = (x: unknown): x is OverlayOptions => !!x && typeof x === 'object' && ['skeleton','bounds','pose','mirror'].every(k => typeof (x as Record<string, unknown>)[k] === 'boolean')

export function Studio() {
  const [language, setLanguage] = usePreference<Language>('language', 'ASL', isLanguage)
  const [theme, setTheme] = usePreference<'dark' | 'light'>('theme', 'dark', isTheme)
  const [options, setOptions] = usePreference<OverlayOptions>('overlays', { skeleton: true, bounds: true, pose: true, mirror: true }, isOptions)
  const [calibration, setCalibration] = usePreference<Calibration>('calibration-v1', {}, isCalibration)
  const [transcript, setTranscript] = useState('')
  const append = useCallback((letter: string) => setTranscript(text => text + letter), [])
  const [page, setPage] = useState<Page>('studio')
  const [sample, setSample] = useState<Sample>(language === 'ASL' ? 'open-palm' : 'upper-body')
  const videoRef = useRef<HTMLVideoElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const camera = useCamera()
  const vision = useVision(camera.stream, sample, videoRef, imageRef)
  const recorder = useRecorder(language, camera.stream, vision.subscribe)
  const live = camera.status === 'live'
  const reading = useRecognition(language, live, vision.subscribe, calibration, append)
  const trained = Object.keys(calibration[language] ?? {}).filter(key => (calibration[language]?.[key]?.length ?? 0) >= 3)
  const demoA = !live && sample === 'asl-a' && language === 'ASL' && vision.frame && recognizeAsl(vision.frame)
  const display = demoA ? { candidate: { label: demoA, source: 'Built-in ASL' as const }, stable:true } : reading
  const profile = profiles[language]
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101115' : '#f6f6fa')
  }, [theme])
  function changeLanguage(next: Language) {
    if (next === language) return
    setLanguage(next)
    if (!camera.stream) setSample(next === 'ASL' ? 'open-palm' : 'upper-body')
  }
  function setVisionSample(next: Sample) {
    if (next === 'asl-a') setLanguage('ASL')
    setSample(next)
  }
  function applySample(next: Sample) {
    camera.stop(); camera.dismiss(); setVisionSample(next); setPage('studio')
  }
  return <MotionConfig reducedMotion="user">
    <a className="skip-link" href="#workspace">Skip to studio</a>
    <header className="app-header">
      <div className="header-inner">
        <a className="brand" href="#workspace" onClick={() => setPage('studio')} aria-label="Signa Studio home"><img src={import.meta.env.BASE_URL + 'signa.svg'} alt=""/><span>Signa<span className="brand-light">Studio</span></span></a>
        <nav aria-label="Workspace navigation">{pages.map(({ id, label, icon: Icon }) =>
          <button key={id} className={'nav-button ' + (page === id ? 'active' : '')} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}><Icon size={16}/>{label}</button>
        )}</nav>
        <div className="header-end"><span className="device-badge"><span className="status-dot"/>On-device</span><span className="header-divider"/><button className="icon-button theme-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{theme === 'dark' ? <Sun/> : <Moon/>}</button></div>
      </div>
    </header>
    <main className="page" id="workspace">
      <div className="page-title">
        <div><h1>Live studio<span className="title-dot">.</span></h1><p>Track hand movements and build your sign language transcript.</p></div>
        <button className={'primary-button camera-button ' + (live ? 'stop-button' : '')} onClick={camera.status === 'off' ? camera.start : camera.stop}>
          {live ? <Square size={15}/> : camera.status === 'starting' ? <LoaderCircle className="spin" size={17}/> : <Video size={18}/>}
          {live ? 'Stop camera' : camera.status === 'starting' ? 'Cancel start' : 'Start camera'}
        </button>
      </div>
      <div className="control-bar">
        <div className="language-control"><span className="control-label"><Languages size={17}/>Sign language</span>
          <div className="segments" role="group" aria-label="Sign language">{languages.map(code =>
            <button key={code} aria-pressed={language === code} title={profiles[code].name} onClick={() => changeLanguage(code)} className={language === code ? 'chosen' : ''}>
              {language === code && <motion.span className="segment-active" layoutId="active-language" transition={{type:'spring',stiffness:500,damping:38}}/>}<span>{code}</span>
            </button>
          )}</div>
        </div>
        <span className="control-divider"/>
        <CameraSelect deviceId={camera.deviceId} devices={camera.devices} onChange={camera.choose}/>
        <Telemetry frame={vision.frame} fps={vision.fps}/>
      </div>
      <AnimatePresence>{(camera.error || vision.state === 'error') && <motion.div className="error-box" role="alert" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}>
        <AlertCircle size={18}/><div>{camera.error && <p>{camera.error}</p>}{vision.state === 'error' && <p>Tracking unavailable. {vision.error}</p>}</div>
        {vision.state === 'error' && <button className="text-button" onClick={vision.retry}><RotateCcw size={14}/>Retry tracker</button>}
        {camera.error && <button className="icon-button" onClick={camera.dismiss} aria-label="Dismiss camera message"><X/></button>}
      </motion.div>}</AnimatePresence>
      <div className="studio-grid">
        <div className="vision-column">
          <Viewport live={live} sample={sample} onSample={setVisionSample} videoRef={videoRef} imageRef={imageRef} subscribe={vision.subscribe} options={options}
            toggle={key => setOptions(previous => ({...previous, [key]:!previous[key]}))} frame={vision.frame} state={vision.state} progress={vision.progress}/>
          <Channels frame={vision.frame} inspect={() => setPage('dataset')}/>
        </div>
        <aside className="translation-column" aria-label="Detection and transcript"><Detection frame={vision.frame} live={live} failed={vision.state === 'error'} language={language} reading={display} trained={trained} train={() => setPage('dataset')}/><Transcript locale={profile.locale} value={transcript} setValue={setTranscript}/></aside>
      </div>
      <div className="workspace-foot"><span><ShieldCheck size={15}/>Camera frames stay on your device</span><span><Cpu size={14}/>MediaPipe {vision.frame?.delegate ?? 'Vision'}<span className="foot-separator">/</span>{language} workspace</span></div>
    </main>
    <Drawer open={page !== 'studio'} close={() => setPage('studio')} title={page === 'reference' ? 'Reference guide' : 'Dataset studio'}>
      {page === 'reference' ? <Reference language={language} applySample={applySample}/> : page === 'dataset' ? <Dataset language={language} frame={vision.frame} live={live} recorder={recorder} latest={vision.latest} calibration={calibration} setCalibration={setCalibration}/> : null}
    </Drawer>
    <div className="sr-only" role="status" aria-live="polite">{profile.name} workspace. {profile.fingerspellingHands === 2 ? 'Two-hand' : 'One-hand'} fingerspelling. Camera {camera.status}.</div>
  </MotionConfig>
}

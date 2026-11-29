import { BookOpen, ExternalLink, Hand, Image as ImageIcon } from 'lucide-react'
import { profiles } from '../languages/profiles'
import type { Language } from '../languages/profiles'
import { sampleUrl } from '../vision/useVision'
import type { Sample } from '../vision/useVision'

export function Reference({ language, applySample }: { language: Language; applySample: (sample: Sample) => void }) {
  const profile = profiles[language]
  return <>
    <div className="drawer-kicker"><span className="code-pill">{language}</span>Camera framing</div>
    <h3 className="drawer-subtitle">{profile.name}</h3><p className="drawer-copy">{profile.framing}</p>
    <div className="guide-callout"><Hand/><div><strong>{profile.fingerspellingHands === 2 ? 'Two-handed' : 'One-handed'} fingerspelling</strong><p>Both hand channels stay available in every workspace.</p></div></div>
    <h4 className="drawer-section-title"><BookOpen size={17}/>Language reference</h4>
    <a className="resource-link" href={profile.referenceUrl} target="_blank" rel="noreferrer">{profile.referenceTitle}<ExternalLink size={15}/></a>
    <h4 className="drawer-section-title"><ImageIcon size={17}/>Tracking samples</h4>
    <p className="drawer-copy">Inspect a single hand or a full signing space using the local tracker. Selecting a sample stops the camera.</p>
    <div className="sample-choices">{([{ id: 'open-palm', name: 'Open palm' }, { id: 'upper-body', name: 'Two hands and pose' }, ...(language === 'ASL' ? [{id: 'asl-a' as const, name: 'ASL letter A photo'}] : [])] as const).map(s =>
      <button key={s.id} onClick={() => applySample(s.id)}><img src={sampleUrl(s.id)} alt=""/><span>{s.name}</span></button>
    )}</div>
  </>
}

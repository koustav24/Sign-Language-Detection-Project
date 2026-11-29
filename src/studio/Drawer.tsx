import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export function Drawer({ open, close, title, children }: { open: boolean; close: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog?.open) dialog?.showModal()
    if (!open && dialog?.open) dialog.close()
    if (open) {
      const original = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      return () => { document.body.style.overflow = original }
    }
  }, [open])
  return <dialog ref={ref} className="drawer" aria-labelledby="drawer-title" onCancel={e => { e.preventDefault(); close() }} onClick={e => {
    if (e.target === ref.current && e.clientX < (ref.current?.getBoundingClientRect().left ?? 0)) close()
  }}>
    <div className="drawer-head"><h2 id="drawer-title">{title}</h2><button autoFocus className="icon-button" onClick={close} aria-label="Close drawer"><X/></button></div>
    <div className="drawer-content">{children}</div>
  </dialog>
}

import { useEffect, useLayoutEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// El selector de [tabindex] también casa con desactivados u ocultos: se filtran aquí
// (sin getClientRects, que en jsdom siempre está vacío)
const focusables = (panel) =>
  [...panel.querySelectorAll(FOCUSABLE)].filter(
    (el) => !el.disabled && !el.closest('[hidden]') && el.type !== 'hidden',
  )

// Diálogo modal accesible (D18): retiene el foco, Escape cierra salvo con `locked`
// y al cerrar devuelve el foco a quien lo tenía al abrir (si sigue en el DOM)
export default function Modal({ open, labelledBy, onClose, locked = false, initialFocusRef, children }) {
  const panelRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const lockedRef = useRef(locked)
  lockedRef.current = locked

  useLayoutEffect(() => {
    if (!open) return undefined
    const opener = document.activeElement
    const panel = panelRef.current
    const first = panel ? focusables(panel)[0] : undefined
    ;(initialFocusRef?.current ?? first ?? panel)?.focus()
    return () => {
      if (opener?.isConnected) opener.focus()
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (!lockedRef.current) onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      const items = panel ? focusables(panel) : []
      if (items.length === 0) {
        e.preventDefault()
        panel?.focus()
        return
      }
      const firstEl = items[0]
      const lastEl = items[items.length - 1]
      const active = document.activeElement
      if (!panel.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? lastEl : firstEl).focus()
      } else if (e.shiftKey && active === firstEl) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className="w-full max-w-sm rounded-lg bg-white p-4 shadow-lg focus:outline-none"
      >
        {children}
      </div>
    </div>
  )
}

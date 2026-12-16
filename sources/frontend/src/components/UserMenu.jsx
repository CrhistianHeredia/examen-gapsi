import { useEffect, useId, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronDown, faRightFromBracket, faUser } from '@fortawesome/free-solid-svg-icons'

// Primera letra de las dos primeras palabras del nombre (o del correo si no hay nombre)
export function initials(person) {
  const source = person.name?.trim() || person.email?.trim() || ''
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0]?.toUpperCase() ?? '')
    .join('')
}

// Menu button de WAI-ARIA (D21): foto o iniciales, nombre (oculto en pantallas estrechas),
// flecha; al abrir, nombre, correo y «Cerrar sesión» con el foco en esa opción
export default function UserMenu({ person, onSignOut }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const identityId = `${id}-identity`
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const itemRef = useRef(null)

  useEffect(() => {
    if (open) itemRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' && !open) {
      e.preventDefault()
      setOpen(true)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      buttonRef.current?.focus()
      setOpen(false)
    } else if (e.key === 'Tab' && open) {
      buttonRef.current?.focus()
      // Shift+Tab: el foco se queda en el botón; Tab: sigue desde el botón hacia delante
      if (e.shiftKey) e.preventDefault()
      setOpen(false)
    }
  }

  const who = person.name || person.email
  const label = who ? `${who}, menú de usuario` : 'Menú de usuario'
  const letters = initials(person)

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full border border-slate-300 py-1 pl-1 pr-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
      >
        {person.picture ? (
          <img src={person.picture} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full" />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700"
          >
            {letters || <FontAwesomeIcon icon={faUser} />}
          </span>
        )}
        <span className="hidden max-w-40 truncate sm:inline" aria-hidden="true">
          {person.name}
        </span>
        <FontAwesomeIcon
          icon={faChevronDown}
          aria-hidden="true"
          className={`text-xs text-slate-500 transition-transform duration-150 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      <div
        id={id}
        role="menu"
        aria-label="Menú de usuario"
        aria-hidden={!open}
        className={`absolute right-0 z-20 mt-2 w-64 origin-top-right rounded-lg border border-slate-200 bg-white py-1 shadow-lg transition-[opacity,scale,visibility] duration-150 motion-reduce:transition-none ${
          open ? 'visible scale-100 opacity-100 ease-out' : 'pointer-events-none invisible scale-95 opacity-0 ease-in'
        }`}
      >
        <div id={identityId} role="none" className="px-3 py-2 text-sm leading-tight">
          <p className="break-words font-medium text-slate-900">{person.name}</p>
          <p className="break-all text-slate-600">{person.email}</p>
        </div>
        <hr role="separator" className="my-1 border-slate-200" />
        <button
          ref={itemRef}
          type="button"
          role="menuitem"
          tabIndex={open ? 0 : -1}
          aria-describedby={identityId}
          onClick={() => {
            setOpen(false)
            onSignOut()
          }}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 focus:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-slate-500"
        >
          <FontAwesomeIcon icon={faRightFromBracket} aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
    </div>
  )
}

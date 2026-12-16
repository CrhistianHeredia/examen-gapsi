// Aviso breve: error (role="alert") o informativo, con acciones opcionales
export default function Notice({ kind = 'info', message, onRetry, onClose }) {
  const isError = kind === 'error'
  const tone = isError
    ? 'border-red-200 bg-red-50 text-red-800'
    : 'border-sky-200 bg-sky-50 text-sky-800'
  const button =
    'rounded-md border border-current px-2.5 py-1 text-sm font-medium hover:bg-white/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500'
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between ${tone}`}
    >
      <p className="min-w-0 break-words">{message}</p>
      {(onRetry || onClose) && (
        <div className="flex shrink-0 gap-2">
          {onRetry && (
            <button type="button" onClick={onRetry} className={button}>
              Reintentar
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} className={button}>
              Cerrar
            </button>
          )}
        </div>
      )}
    </div>
  )
}

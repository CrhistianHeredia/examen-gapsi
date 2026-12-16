import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGoogle } from '@fortawesome/free-brands-svg-icons'

// Presentacional: solo pinta y avisa con onSignIn
export default function LoginScreen({ expired, error, onSignIn }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 text-center shadow-md sm:p-8">
        <h1 className="mb-6 text-2xl font-semibold text-slate-900">Task Manager</h1>
        {expired && (
          <p role="alert" className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Tu sesión expiró
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 font-medium text-white hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
        >
          <FontAwesomeIcon icon={faGoogle} />
          Continuar con Google
        </button>
      </div>
    </main>
  )
}

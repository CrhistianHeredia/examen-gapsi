import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import * as firebase from '../lib/firebase'
import { ApiError } from '../api/ApiError.js'

export const AuthContext = createContext(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return value
}

const toUser = (u) => ({
  uid: u.uid,
  name: u.displayName,
  email: u.email,
  picture: u.photoURL,
})

const IGNORED_SIGN_IN_CODES = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])
const SIGN_IN_ERROR = 'No se pudo iniciar sesión. Inténtalo de nuevo.'

// PATTERN: Context/Provider — un solo dueño de la sesión y del token
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [user, setUser] = useState(null)
  const [expired, setExpired] = useState(false)
  const [signInError, setSignInError] = useState(null)

  useEffect(() => {
    return firebase.onIdTokenChanged(firebase.auth, (fbUser) => {
      setUser(fbUser ? toUser(fbUser) : null)
      setStatus(fbUser ? 'signedIn' : 'signedOut')
    })
  }, [])

  const signIn = useCallback(async () => {
    setExpired(false)
    setSignInError(null)
    try {
      await firebase.signInWithPopup(firebase.auth, new firebase.GoogleAuthProvider())
    } catch (err) {
      // Cerrar o repetir el popup es una decisión del usuario: no es un error
      if (IGNORED_SIGN_IN_CODES.has(err?.code)) return
      setSignInError(SIGN_IN_ERROR)
    }
  }, [])

  const signOut = useCallback(() => firebase.signOut(firebase.auth), [])

  // Sin usuario (p. ej. peticiones en curso tras cerrar sesión) se rechaza con 401;
  // httpClient no la trata como 401 del gateway, así que no dispara «sesión expirada»
  const getToken = useCallback((force) => {
    const current = firebase.auth.currentUser
    if (!current) return Promise.reject(new ApiError({ status: 401, title: 'Unauthorized' }))
    return current.getIdToken(force)
  }, [])

  // FE-06: el gateway devolvió 401 aun tras renovar el token
  const handleUnauthorized = useCallback(() => {
    setExpired(true)
    return firebase.signOut(firebase.auth)
  }, [])

  const value = useMemo(
    () => ({ status, user, expired, signInError, signIn, signOut, getToken, handleUnauthorized }),
    [status, user, expired, signInError, signIn, signOut, getToken, handleUnauthorized],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

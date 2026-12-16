import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import * as firebase from '../lib/firebase'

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

// PATTERN: Context/Provider — un solo dueño de la sesión y del token
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading')
  const [user, setUser] = useState(null)
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    return firebase.onIdTokenChanged(firebase.auth, (fbUser) => {
      setUser(fbUser ? toUser(fbUser) : null)
      setStatus(fbUser ? 'signedIn' : 'signedOut')
    })
  }, [])

  const signIn = useCallback(async () => {
    setExpired(false)
    await firebase.signInWithPopup(firebase.auth, new firebase.GoogleAuthProvider())
  }, [])

  const signOut = useCallback(() => firebase.signOut(firebase.auth), [])

  const getToken = useCallback((force) => firebase.auth.currentUser.getIdToken(force), [])

  // FE-06: el gateway devolvió 401 aun tras renovar el token
  const handleUnauthorized = useCallback(() => {
    setExpired(true)
    return firebase.signOut(firebase.auth)
  }, [])

  const value = useMemo(
    () => ({ status, user, expired, signIn, signOut, getToken, handleUnauthorized }),
    [status, user, expired, signIn, signOut, getToken, handleUnauthorized],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthProvider.jsx'
import { ApiError } from '../api/ApiError.js'

const fb = vi.hoisted(() => ({
  auth: { currentUser: null },
  cb: null,
  unsubscribe: vi.fn(),
}))

vi.mock('../lib/firebase', () => ({
  auth: fb.auth,
  onIdTokenChanged: vi.fn((_auth, cb) => {
    fb.cb = cb
    return fb.unsubscribe
  }),
  signInWithPopup: vi.fn().mockResolvedValue({}),
  signOut: vi.fn().mockResolvedValue(undefined),
  GoogleAuthProvider: class {},
}))

import * as firebase from '../lib/firebase'

let ctx
function Probe() {
  ctx = useAuth()
  return (
    <p>
      {ctx.status}|{ctx.user?.name ?? '-'}|{String(ctx.expired)}
    </p>
  )
}

const renderAuth = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  fb.auth.currentUser = null
})

describe('AuthProvider', () => {
  it('status loading → signedOut cuando Firebase no tiene usuario', () => {
    renderAuth()
    expect(screen.getByText('loading|-|false')).toBeInTheDocument()
    act(() => fb.cb(null))
    expect(screen.getByText('signedOut|-|false')).toBeInTheDocument()
  })

  it('signedIn con user cuando llega un usuario', () => {
    renderAuth()
    act(() =>
      fb.cb({ uid: 'u1', displayName: 'Ana Pérez', email: 'a@x.com', photoURL: 'http://p/1.png' }),
    )
    expect(screen.getByText('signedIn|Ana Pérez|false')).toBeInTheDocument()
    expect(ctx.user).toEqual({
      uid: 'u1',
      name: 'Ana Pérez',
      email: 'a@x.com',
      picture: 'http://p/1.png',
    })
  })

  it('signIn abre el popup de Google', async () => {
    renderAuth()
    act(() => fb.cb(null))
    await act(() => ctx.signIn())
    expect(firebase.signInWithPopup).toHaveBeenCalledTimes(1)
    expect(firebase.signInWithPopup.mock.calls[0][0]).toBe(fb.auth)
  })

  it('signOut llama a firebase signOut', async () => {
    renderAuth()
    await act(() => ctx.signOut())
    expect(firebase.signOut).toHaveBeenCalledWith(fb.auth)
  })

  it('onUnauthorized marca expired y cierra sesión', async () => {
    renderAuth()
    act(() => fb.cb({ uid: 'u1', displayName: 'Ana', email: 'a@x.com' }))
    await act(async () => ctx.handleUnauthorized())
    expect(ctx.expired).toBe(true)
    expect(firebase.signOut).toHaveBeenCalledWith(fb.auth)
  })

  it('signIn limpia expired', async () => {
    renderAuth()
    await act(async () => ctx.handleUnauthorized())
    expect(ctx.expired).toBe(true)
    await act(() => ctx.signIn())
    expect(ctx.expired).toBe(false)
  })

  it('getToken(force) pide el ID token del usuario actual', async () => {
    fb.auth.currentUser = { getIdToken: vi.fn().mockResolvedValue('tok') }
    renderAuth()
    await expect(ctx.getToken(true)).resolves.toBe('tok')
    expect(fb.auth.currentUser.getIdToken).toHaveBeenCalledWith(true)
  })

  it('getToken sin usuario rechaza con ApiError 401', async () => {
    renderAuth()
    await expect(ctx.getToken(false)).rejects.toMatchObject({ name: 'ApiError', status: 401 })
    await expect(ctx.getToken(false)).rejects.toBeInstanceOf(ApiError)
    expect(ctx.expired).toBe(false)
  })

  it('signIn con popup bloqueado guarda signInError y se limpia al reintentar', async () => {
    firebase.signInWithPopup.mockRejectedValueOnce({ code: 'auth/popup-blocked' })
    renderAuth()
    await act(() => ctx.signIn())
    expect(ctx.signInError).toBe('No se pudo iniciar sesión. Inténtalo de nuevo.')
    await act(() => ctx.signIn())
    expect(ctx.signInError).toBeNull()
  })

  it.each(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])(
    'signIn ignora en silencio %s',
    async (code) => {
      firebase.signInWithPopup.mockRejectedValueOnce({ code })
      renderAuth()
      await act(() => ctx.signIn())
      expect(ctx.signInError).toBeNull()
    },
  )

  it('se desuscribe al desmontar', () => {
    const { unmount } = renderAuth()
    unmount()
    expect(fb.unsubscribe).toHaveBeenCalled()
  })
})

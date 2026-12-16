import { initializeApp } from 'firebase/app'
import {
  getAuth,
  connectAuthEmulator,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
} from 'firebase/auth'
import { config } from '../config.js'

const app = initializeApp(config.firebase)
export const auth = getAuth(app)

// Con emulador local no se usa el Firebase real
if (config.authEmulatorHost) {
  connectAuthEmulator(auth, 'http://' + config.authEmulatorHost, { disableWarnings: true })
}

// Se reexporta para poder mockear un solo módulo en los tests
export { onIdTokenChanged, signInWithPopup, signOut, GoogleAuthProvider }

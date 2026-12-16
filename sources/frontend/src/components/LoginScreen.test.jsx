import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import LoginScreen from './LoginScreen.jsx'

describe('LoginScreen', () => {
  it('sin error no muestra alerta', () => {
    render(<LoginScreen onSignIn={() => {}} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('muestra el error de inicio de sesión con role alert', () => {
    render(<LoginScreen error="No se pudo iniciar sesión. Inténtalo de nuevo." onSignIn={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo iniciar sesión. Inténtalo de nuevo.')
  })
})

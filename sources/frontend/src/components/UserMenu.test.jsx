import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import UserMenu from './UserMenu.jsx'

const ana = { name: 'Ana Pérez', email: 'ana.perez@gmail.com' }
const setup = (person = ana, onSignOut = vi.fn()) => {
  render(
    <div>
      <button type="button">fuera</button>
      <UserMenu person={person} onSignOut={onSignOut} />
    </div>,
  )
  return { onSignOut, trigger: screen.getByRole('button', { name: /Ana Pérez|ana\.perez/ }) }
}

describe('UserMenu', () => {
  it('muestra la foto del usuario y aria-expanded=false', () => {
    const { trigger } = setup({ ...ana, picture: 'https://x.test/a.png' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    const img = trigger.querySelector('img')
    expect(img).toHaveAttribute('src', 'https://x.test/a.png')
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')
  })

  it('sin picture muestra las iniciales «AP»', () => {
    const { trigger } = setup()
    expect(trigger.querySelector('img')).toBeNull()
    expect(trigger).toHaveTextContent('AP')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('sin nombre usa la inicial del correo', () => {
    render(<UserMenu person={{ name: '', email: 'luis@gmail.com' }} onSignOut={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveTextContent('L')
  })

  it('clic abre el menú con nombre, correo y «Cerrar sesión» enfocado', async () => {
    const { trigger } = setup()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await userEvent.click(trigger)
    const menu = screen.getByRole('menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', menu.id)
    expect(menu).toHaveTextContent('ana.perez@gmail.com')
    expect(menu).toHaveTextContent('Ana Pérez')
    expect(screen.getByRole('menuitem', { name: 'Cerrar sesión' })).toHaveFocus()
  })

  it.each([['{Enter}'], [' '], ['{ArrowDown}']])('la tecla %j abre el menú desde el teclado', async (key) => {
    const { trigger } = setup()
    trigger.focus()
    await userEvent.keyboard(key)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Cerrar sesión' })).toHaveFocus()
  })

  it('Escape cierra y devuelve el foco al botón', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('un clic fuera cierra el menú', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.click(screen.getByRole('button', { name: 'fuera' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Tab cierra el menú', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('un segundo clic en el botón cierra el menú', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.click(trigger)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('elegir «Cerrar sesión» llama a onSignOut y cierra', async () => {
    const { onSignOut } = setup()
    await userEvent.click(screen.getByRole('button', { name: /Ana Pérez/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cerrar sesión' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Shift+Tab desde el item cierra y deja el foco en el botón', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.tab({ shift: true })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('Tab hacia delante cierra y el foco sale del botón', async () => {
    const { trigger } = setup()
    await userEvent.click(trigger)
    await userEvent.tab()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).not.toHaveFocus()
  })

  it('el botón se llama «nombre, menú de usuario» y el item se describe con la identidad', async () => {
    const { trigger } = setup()
    expect(trigger).toHaveAccessibleName('Ana Pérez, menú de usuario')
    await userEvent.click(trigger)
    expect(screen.getByRole('menuitem')).toHaveAccessibleDescription('Ana Pérez ana.perez@gmail.com')
  })

  it('sin nombre ni correo: nombre «Menú de usuario» e icono en lugar de iniciales', () => {
    render(<UserMenu person={{}} onSignOut={vi.fn()} />)
    const b = screen.getByRole('button')
    expect(b).toHaveAccessibleName('Menú de usuario')
    expect(b.querySelector('svg[data-icon="user"]')).toBeInTheDocument()
  })

  it('iniciales sin partir pares sustitutos', () => {
    render(<UserMenu person={{ name: '𝒜na', email: 'a@x.test' }} onSignOut={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveTextContent('𝒜')
  })

  it('cerrado: panel invisible, aria-hidden y item no enfocable; abierto: visible y flecha rotate-180', async () => {
    const { trigger } = setup()
    const panel = document.querySelector('[role="menu"]')
    expect(panel).toHaveAttribute('aria-hidden', 'true')
    expect(panel).toHaveClass('invisible', 'opacity-0', 'pointer-events-none')
    expect(panel.querySelector('[role="menuitem"]')).toHaveAttribute('tabindex', '-1')
    const arrow = trigger.querySelector('svg[data-icon="chevron-down"]')
    expect(arrow).not.toHaveClass('rotate-180')
    await userEvent.click(trigger)
    expect(panel).not.toHaveAttribute('aria-hidden', 'true')
    expect(panel).toHaveClass('visible', 'opacity-100')
    expect(panel).not.toHaveClass('invisible')
    expect(arrow).toHaveClass('rotate-180')
  })

  it('el panel anima también visibility para que el cierre se vea; las transiciones son motion-safe', () => {
    const { trigger } = setup()
    const panel = document.querySelector('[role="menu"]')
    expect(panel.className).toMatch(/transition-\[opacity,scale,visibility\]/)
    expect(panel.className).toMatch(/motion-reduce:transition-none/)
    expect(trigger.querySelector('svg').className.baseVal).toMatch(/motion-reduce:transition-none/)
  })
})

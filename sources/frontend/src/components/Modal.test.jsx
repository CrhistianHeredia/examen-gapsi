import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import Modal from './Modal.jsx'

const Panel = (props) => (
  <Modal open labelledBy="t" onClose={() => {}} {...props}>
    <h2 id="t">Título</h2>
    <button>Uno</button>
    <button>Dos</button>
    <button>Tres</button>
  </Modal>
)

describe('Modal', () => {
  it('con open=false no renderiza nada', () => {
    render(<Panel open={false} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('es un diálogo modal etiquetado', () => {
    render(<Panel />)
    const d = screen.getByRole('dialog', { name: 'Título' })
    expect(d).toHaveAttribute('aria-modal', 'true')
  })

  it('foco inicial en el primer enfocable si no hay initialFocusRef', () => {
    render(<Panel />)
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus()
  })

  it('foco inicial en initialFocusRef', () => {
    const Wrapper = () => {
      const ref = useRef(null)
      return (
        <Modal open labelledBy="t" onClose={() => {}} initialFocusRef={ref}>
          <h2 id="t">T</h2>
          <button>Uno</button>
          <button ref={ref}>Dos</button>
        </Modal>
      )
    }
    render(<Wrapper />)
    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus()
  })

  it('Tab en el último vuelve al primero y Shift+Tab en el primero va al último', async () => {
    const user = userEvent.setup()
    render(<Panel />)
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Tres' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus()
  })

  it('Escape llama a onClose; con locked no', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { rerender } = render(<Panel onClose={onClose} />)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(<Panel onClose={onClose} locked />)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('al cerrar devuelve el foco a quien lo tenía, si sigue en el DOM', async () => {
    const user = userEvent.setup()
    const Host = () => {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>Abrir</button>
          <Modal open={open} labelledBy="t" onClose={() => setOpen(false)}>
            <h2 id="t">T</h2>
            <button onClick={() => setOpen(false)}>Cerrar</button>
          </Modal>
        </>
      )
    }
    render(<Host />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus()
  })

  it('el ciclo de Tab omite botones desactivados y elementos ocultos', async () => {
    const user = userEvent.setup()
    render(
      <Modal open labelledBy="t" onClose={() => {}}>
        <h2 id="t">T</h2>
        <button>Uno</button>
        <button>Dos</button>
        <button disabled>Muerto</button>
        <div tabIndex={0} hidden>Oculto</div>
        <div hidden><a href="#x">Dentro</a></div>
      </Modal>,
    )
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Dos' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus()
  })
})

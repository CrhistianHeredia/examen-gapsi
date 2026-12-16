import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfirmDialog from './ConfirmDialog.jsx'

const setup = (props = {}) => {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  render(<ConfirmDialog open title="Comprar pan" onConfirm={onConfirm} onCancel={onCancel} {...props} />)
  return { onConfirm, onCancel }
}

describe('ConfirmDialog', () => {
  it('cerrado no pinta nada', () => {
    setup({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('es un diálogo modal etiquetado con el texto de confirmación', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: '¿Eliminar "Comprar pan"?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('el foco inicial está en Cancelar', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })

  it('Cancelar, Eliminar y Escape llaman a su callback', async () => {
    const user = userEvent.setup()
    const { onConfirm, onCancel } = setup()
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('con pending desactiva Cancelar y Escape no cancela', async () => {
    const { onCancel } = setup({ pending: true })
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    await userEvent.setup().keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('con pending desactiva Eliminar', () => {
    setup({ pending: true })
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeDisabled()
  })
})

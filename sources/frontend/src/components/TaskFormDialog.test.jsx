import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TaskFormDialog from './TaskFormDialog.jsx'

describe('TaskFormDialog', () => {
  it('cerrado no renderiza nada', () => {
    render(<TaskFormDialog open={false} onSubmit={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('abierto muestra «Nueva tarea» con el foco en Título', () => {
    render(<TaskFormDialog open onSubmit={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Nueva tarea' })).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveFocus()
  })

  it('«Cancelar» y Escape llaman a onClose', async () => {
    const onClose = vi.fn()
    render(<TaskFormDialog open onSubmit={vi.fn()} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('con pending Escape no cierra y «Cancelar» está desactivado', async () => {
    const onClose = vi.fn()
    render(<TaskFormDialog open pending onSubmit={vi.fn()} onClose={onClose} />)
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
    await userEvent.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('error general se muestra con role=alert', () => {
    render(<TaskFormDialog open onSubmit={vi.fn()} onClose={vi.fn()} error="Falló" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Falló')
  })
})

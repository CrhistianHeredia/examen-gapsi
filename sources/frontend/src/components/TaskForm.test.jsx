import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TaskForm from './TaskForm.jsx'

describe('TaskForm', () => {
  it('título "   " muestra error y no llama a onSubmit', async () => {
    const onSubmit = vi.fn()
    render(<TaskForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Título'), '   ')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(screen.getByText('El título es obligatorio')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveAttribute('aria-invalid', 'true')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('contadores 0/120 y 0/1000; no deja pasar de 120 y 1000', async () => {
    render(<TaskForm onSubmit={vi.fn()} />)
    expect(screen.getByText('0/120')).toBeInTheDocument()
    expect(screen.getByText('0/1000')).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Título'))
    await userEvent.paste('a'.repeat(130))
    expect(screen.getByLabelText('Título')).toHaveValue('a'.repeat(120))
    expect(screen.getByText('120/120')).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Descripción'))
    await userEvent.paste('b'.repeat(1010))
    expect(screen.getByLabelText('Descripción')).toHaveValue('b'.repeat(1000))
    expect(screen.getByText('1000/1000')).toBeInTheDocument()
  })

  it('envía título recortado y vacía el formulario al resolver', async () => {
    const onSubmit = vi.fn().mockResolvedValue()
    render(<TaskForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Título'), '  Comprar pan ')
    await userEvent.type(screen.getByLabelText('Descripción'), 'integral')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    expect(onSubmit).toHaveBeenCalledWith({ title: 'Comprar pan', description: 'integral' })
    await vi.waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue(''))
    expect(screen.getByLabelText('Descripción')).toHaveValue('')
  })

  it('si onSubmit rechaza conserva los valores', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('x'))
    render(<TaskForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Título'), 'Hola')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar' }))
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(screen.getByLabelText('Título')).toHaveValue('Hola')
  })

  it('fieldErrors.title se muestra bajo el título', () => {
    render(<TaskForm onSubmit={vi.fn()} fieldErrors={{ title: 'Título demasiado largo' }} />)
    const input = screen.getByLabelText('Título')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(expect.stringContaining('Título demasiado largo'))
  })

  it('doble clic en Agregar → onSubmit una vez', async () => {
    let resolve
    const onSubmit = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)))
    render(<TaskForm onSubmit={onSubmit} />)
    await userEvent.type(screen.getByLabelText('Título'), 'Hola')
    await userEvent.dblClick(screen.getByRole('button', { name: 'Agregar' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    resolve()
  })

  it('Agregar deshabilitado mientras pending', () => {
    render(<TaskForm onSubmit={vi.fn()} pending />)
    expect(screen.getByRole('button', { name: 'Agregar' })).toBeDisabled()
  })

  it('«Cancelar» llama a onCancel; sin onCancel no hay botón', async () => {
    const onCancel = vi.fn()
    const { rerender } = render(<TaskForm onSubmit={vi.fn()} onCancel={onCancel} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    rerender(<TaskForm onSubmit={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument()
  })

  it('«Cancelar» desactivado mientras pending', () => {
    render(<TaskForm onSubmit={vi.fn()} onCancel={vi.fn()} pending />)
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
  })

  it('error general se muestra con role=alert', () => {
    render(<TaskForm onSubmit={vi.fn()} error="Demasiadas peticiones, prueba en 30 s" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Demasiadas peticiones, prueba en 30 s')
  })
})

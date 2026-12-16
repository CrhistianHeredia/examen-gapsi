import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EmptyState from './EmptyState.jsx'

describe('EmptyState', () => {
  it('sin búsqueda invita a crear la primera tarea', () => {
    render(<EmptyState />)
    expect(screen.getByText('Aún no tienes tareas. Crea la primera.')).toBeInTheDocument()
  })
  it('con búsqueda indica que no hay resultados', () => {
    render(<EmptyState q="pan" />)
    expect(screen.getByText('No hay tareas que coincidan con «pan».')).toBeInTheDocument()
  })
  it('sin búsqueda y con onCreate muestra «Agregar tarea», que lo invoca', async () => {
    const onCreate = vi.fn()
    render(<EmptyState onCreate={onCreate} />)
    await userEvent.click(screen.getByRole('button', { name: 'Agregar tarea' }))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })
  it('con búsqueda no muestra el botón', () => {
    render(<EmptyState q="pan" onCreate={vi.fn()} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

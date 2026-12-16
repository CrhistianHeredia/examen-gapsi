import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import EmptyState from './EmptyState.jsx'

describe('EmptyState', () => {
  it('sin búsqueda invita a crear la primera tarea', () => {
    render(<EmptyState />)
    expect(screen.getByText('Aún no tienes tareas. Crea la primera.')).toBeInTheDocument()
  })
  it('con búsqueda indica que no hay resultados', () => {
    render(<EmptyState q="pan" />)
    expect(screen.getByText('No hay tareas con «pan».')).toBeInTheDocument()
  })
})

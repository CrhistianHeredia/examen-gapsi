import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import TaskItem from './TaskItem.jsx'

const base = { id: '1', title: 'Comprar pan', description: '', completed: false, createdAt: '2026-12-16T15:04:00' }

describe('TaskItem', () => {
  it('título tachado si completed', () => {
    render(<TaskItem task={{ ...base, completed: true }} />)
    expect(screen.getByText('Comprar pan')).toHaveClass('line-through')
    expect(screen.getByRole('checkbox', { name: 'Completar «Comprar pan»' })).toBeChecked()
  })

  it('título sin tachar si no está completada', () => {
    render(<TaskItem task={base} />)
    expect(screen.getByText('Comprar pan')).not.toHaveClass('line-through')
  })

  it('fecha 16-Dec-26 15:04 y descripción solo si no está vacía', () => {
    const { rerender } = render(<TaskItem task={base} />)
    expect(screen.getByText('16-Dec-26 15:04')).toBeInTheDocument()
    expect(screen.getByText('16-Dec-26 15:04').tagName).toBe('TIME')
    expect(screen.queryByText('Integral')).not.toBeInTheDocument()
    rerender(<TaskItem task={{ ...base, description: 'Integral' }} />)
    expect(screen.getByText('Integral')).toBeInTheDocument()
  })

  it('checkbox y eliminar deshabilitados sin handlers; con handlers los llaman', () => {
    const { rerender } = render(<TaskItem task={base} />)
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Eliminar «Comprar pan»' })).toBeDisabled()
    const onToggle = vi.fn()
    const onDelete = vi.fn()
    rerender(<TaskItem task={base} onToggle={onToggle} onDelete={onDelete} />)
    screen.getByRole('checkbox').click()
    screen.getByRole('button', { name: 'Eliminar «Comprar pan»' }).click()
    expect(onToggle).toHaveBeenCalledWith(base)
    expect(onDelete).toHaveBeenCalledWith(base)
  })

  it('el checkbox se deshabilita mientras toggling', () => {
    render(<TaskItem task={base} onToggle={vi.fn()} toggling />)
    expect(screen.getByRole('checkbox')).toBeDisabled()
  })
})

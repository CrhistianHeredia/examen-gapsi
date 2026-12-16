import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TaskItem from './TaskItem.jsx'

const base = { id: '1', title: 'Comprar pan', description: '', completed: false, createdAt: '2026-12-16T15:04:00' }

// jsdom: React escucha la variante con prefijo de animationend
const animationEnd = (el) => fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))

describe('TaskItem', () => {
  it('título tachado si completed', () => {
    render(<TaskItem task={{ ...base, completed: true }} />)
    expect(screen.getByText('Comprar pan')).toHaveAttribute('data-completed', 'true')
    expect(screen.getByText('Comprar pan')).toHaveClass('task-strike')
    expect(screen.getByRole('checkbox', { name: 'Completar «Comprar pan»' })).toBeChecked()
  })

  it('título sin tachar si no está completada', () => {
    render(<TaskItem task={base} />)
    expect(screen.getByText('Comprar pan')).toHaveAttribute('data-completed', 'false')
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

  it('al marcar, la casilla recibe check-pop con motion-safe; no al montar ya completada', async () => {
    const onToggle = vi.fn()
    const { rerender } = render(<TaskItem task={{ ...base, completed: true }} onToggle={onToggle} />)
    const box = screen.getByRole('checkbox')
    expect(box.className).not.toMatch(/animate-check-pop/)
    await userEvent.click(box)
    expect(box).toHaveClass('motion-safe:animate-check-pop')
    rerender(<TaskItem task={base} onToggle={onToggle} />)
  })

  it('el item entra con fade-in; con isNew usa task-in; ambos con motion-safe', () => {
    const { unmount } = render(<ul><TaskItem task={base} /></ul>)
    const li = screen.getByRole('listitem')
    expect(li).toHaveClass('motion-safe:animate-fade-in')
    expect(li).not.toHaveClass('motion-safe:animate-task-in')
    unmount()
    render(<ul><TaskItem task={base} isNew /></ul>)
    expect(screen.getByRole('listitem')).toHaveClass('motion-safe:animate-task-in')
    expect(screen.getByRole('listitem')).not.toHaveClass('motion-safe:animate-fade-in')
  })

  it('onAnimationEnd propio avisa con el id; el de la casilla no', () => {
    const onAnimationEnd = vi.fn()
    render(<ul><TaskItem task={base} isNew onAnimationEnd={onAnimationEnd} /></ul>)
    animationEnd(screen.getByRole('checkbox'))
    expect(onAnimationEnd).not.toHaveBeenCalled()
    animationEnd(screen.getByRole('listitem'))
    expect(onAnimationEnd).toHaveBeenCalledWith('1')
  })

  it('el pulso de la casilla desaparece tras animationend y un re-render no lo repite', async () => {
    const onToggle = vi.fn()
    const { rerender } = render(<TaskItem task={base} onToggle={onToggle} />)
    const box = screen.getByRole('checkbox')
    await userEvent.click(box)
    expect(box).toHaveClass('motion-safe:animate-check-pop')
    animationEnd(box)
    expect(box.className).not.toMatch(/animate-check-pop/)
    rerender(<TaskItem task={{ ...base, completed: true }} onToggle={onToggle} />)
    expect(screen.getByRole('checkbox').className).not.toMatch(/animate-check-pop/)
  })

  it('la animación de entrada se fija al montar: ni el toggle ni quitar isNew la reinician', () => {
    const { rerender } = render(<ul><TaskItem task={base} isNew /></ul>)
    const li = screen.getByRole('listitem')
    rerender(<ul><TaskItem task={{ ...base, completed: true }} isNew /></ul>)
    rerender(<ul><TaskItem task={{ ...base, completed: true }} /></ul>)
    expect(screen.getByRole('listitem')).toBe(li)
    expect(li).toHaveClass('motion-safe:animate-task-in')
    expect(li).not.toHaveClass('motion-safe:animate-fade-in')
  })

  it('el fade-in no cambia al hacer toggle (misma instancia, misma clase)', () => {
    const { rerender } = render(<ul><TaskItem task={base} /></ul>)
    const li = screen.getByRole('listitem')
    const before = li.className
    rerender(<ul><TaskItem task={{ ...base, completed: true }} /></ul>)
    expect(screen.getByRole('listitem')).toBe(li)
    expect(li.className).toBe(before)
  })
})

import { describe, it, expect } from 'vitest'
import { formatTaskDate } from './formatDate'

describe('formatTaskDate', () => {
  it('formatea dd-MMM-yy HH:mm', () => {
    expect(formatTaskDate('2026-12-16T15:04:05Z')).toBe('16-Dec-26 15:04')
    expect(formatTaskDate('2026-01-05T00:09:00Z')).toBe('05-Jan-26 00:09')
  })

  it('usa la abreviatura de 3 letras en septiembre', () => {
    expect(formatTaskDate('2026-09-03T08:00:00Z')).toBe('03-Sep-26 08:00')
  })
})

import { describe, it, expect } from 'vitest'
import { normalizeText, matchesSearch } from './searchQuery'

const t = (title, description = '') => ({ title, description })

describe('normalizeText', () => {
  it('quita acentos (también combinados) y pasa a minúsculas', () => {
    expect(normalizeText('CAFÉ')).toBe('cafe')
    expect(normalizeText('café')).toBe('cafe')
  })
})

describe('matchesSearch', () => {
  it('«nu» encuentra «Nueva tarea» (subcadena)', () => {
    expect(matchesSearch(t('Nueva tarea'), 'nu')).toBe(true)
    expect(matchesSearch(t('Nueva tarea'), 'zz')).toBe(false)
  })

  it('«CAFE» y «café» encuentran «café»', () => {
    expect(matchesSearch(t('Comprar café'), 'CAFE')).toBe(true)
    expect(matchesSearch(t('Comprar café'), 'café')).toBe(true)
  })

  it('busca también en la descripción', () => {
    expect(matchesSearch(t('Compras', 'Leche y pan'), 'pan')).toBe(true)
  })

  it('varias palabras exigen todas, en cualquier campo', () => {
    expect(matchesSearch(t('Compras', 'Leche y pan'), 'comp pan')).toBe(true)
    expect(matchesSearch(t('Compras', 'Leche y pan'), 'comp queso')).toBe(false)
  })

  it('vacío o solo espacios = todas', () => {
    expect(matchesSearch(t('Algo'), '')).toBe(true)
    expect(matchesSearch(t('Algo'), '   ')).toBe(true)
  })

  it('tolera descripción ausente', () => {
    expect(matchesSearch({ title: 'Algo' }, 'alg')).toBe(true)
  })
})

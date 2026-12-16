import { describe, it, expect } from 'vitest'
import { normalizeSearch } from './searchQuery'

describe('normalizeSearch', () => {
  it('recorta y acepta una palabra', () => {
    expect(normalizeSearch('  demo ')).toEqual({ q: 'demo', valid: true })
    expect(normalizeSearch('Demó')).toEqual({ q: 'demó', valid: true })
  })

  it('vacío es válido y significa sin filtro', () => {
    expect(normalizeSearch('')).toEqual({ q: '', valid: true })
    expect(normalizeSearch('   ')).toEqual({ q: '', valid: true })
  })

  it('rechaza varias palabras, símbolos y más de 50 caracteres', () => {
    expect(normalizeSearch('pan dulce').valid).toBe(false)
    expect(normalizeSearch('pan-dulce').valid).toBe(false)
    expect(normalizeSearch('a'.repeat(51)).valid).toBe(false)
    expect(normalizeSearch('a'.repeat(50)).valid).toBe(true)
  })

  it('devuelve el texto recortado cuando es inválido', () => {
    expect(normalizeSearch(' pan dulce ')).toEqual({ q: 'pan dulce', valid: false })
  })
})

describe('normalizeSearch minúsculas', () => {
  it('«Demo» y «DEMO» se normalizan a «demo»', () => {
    expect(normalizeSearch('Demo').q).toBe('demo')
    expect(normalizeSearch(' DEMO ').q).toBe('demo')
  })
})

describe('normalizeSearch y el pattern del contrato 0.4.0', () => {
  it('acepta acentos combinados (NFD) y sigue rechazando símbolos', () => {
    expect(normalizeSearch('café').valid).toBe(true)
    expect(normalizeSearch('café!').valid).toBe(false)
  })
})

import { describe, it, expect } from 'vitest'
import { prependTask, replaceTask, removeTask, patchTask } from './cacheUpdates.js'

const t = (id, extra = {}) => ({ id, title: `T${id}`, description: '', completed: false, createdAt: '2026-12-16T10:00:00Z', ...extra })
const data = () => ({
  pages: [
    { items: [t('1'), t('2')], nextCursor: 'c' },
    { items: [t('3')], nextCursor: null },
  ],
  pageParams: [undefined, 'c'],
})

describe('cacheUpdates', () => {
  it('prependTask pone la tarea al inicio de la primera página', () => {
    const next = prependTask(data(), t('9'))
    expect(next.pages[0].items.map((x) => x.id)).toEqual(['9', '1', '2'])
    expect(next.pages[1].items.map((x) => x.id)).toEqual(['3'])
    expect(next.pageParams).toEqual([undefined, 'c'])
  })

  it('prependTask no duplica un id existente', () => {
    const d = data()
    expect(prependTask(d, t('2'))).toBe(d)
  })

  it('replaceTask cambia la tarea en cualquier página', () => {
    const next = replaceTask(data(), t('3', { completed: true }))
    expect(next.pages[1].items[0].completed).toBe(true)
    expect(next.pages[0].items.map((x) => x.id)).toEqual(['1', '2'])
  })

  it('replaceTask devuelve el mismo data si el id no existe', () => {
    const d = data()
    expect(replaceTask(d, t('42'))).toBe(d)
  })

  it('removeTask la quita de cualquier página', () => {
    const next = removeTask(data(), '3')
    expect(next.pages[1].items).toEqual([])
    expect(removeTask(data(), '1').pages[0].items.map((x) => x.id)).toEqual(['2'])
  })

  it('removeTask devuelve el mismo data si el id no existe', () => {
    const d = data()
    expect(removeTask(d, 'zz')).toBe(d)
  })

  it('las tres toleran data undefined', () => {
    expect(prependTask(undefined, t('1'))).toBeUndefined()
    expect(replaceTask(undefined, t('1'))).toBeUndefined()
    expect(removeTask(undefined, '1')).toBeUndefined()
  })

  it('patchTask aplica los cambios a la tarea y conserva el resto', () => {
    const d = data()
    const next = patchTask(d, '3', { completed: true })
    expect(next.pages[1].items[0]).toEqual(t('3', { completed: true }))
    expect(next.pages[0]).toBe(d.pages[0])
  })

  it('patchTask devuelve el mismo data si no existe y tolera undefined', () => {
    const d = data()
    expect(patchTask(d, 'zz', { completed: true })).toBe(d)
    expect(patchTask(undefined, '1', {})).toBeUndefined()
    // una tarea ya eliminada no resucita
    const without = removeTask(d, '2')
    expect(patchTask(without, '2', { completed: false })).toBe(without)
  })
})

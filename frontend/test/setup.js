import '@testing-library/jest-dom/vitest'
import { vi, afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Sin globals de vitest, RTL no limpia solo el DOM entre tests
afterEach(cleanup)

// IntersectionObserver falso: guarda las instancias para disparar la intersección en tests
class FakeIntersectionObserver {
  static instances = []

  constructor(callback) {
    this.callback = callback
    this.observe = vi.fn()
    this.unobserve = vi.fn()
    this.disconnect = vi.fn()
    FakeIntersectionObserver.instances.push(this)
  }

  trigger(isIntersecting) {
    this.callback([{ isIntersecting }], this)
  }
}

globalThis.IntersectionObserver = FakeIntersectionObserver

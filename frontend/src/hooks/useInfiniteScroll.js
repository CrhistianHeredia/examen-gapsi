import { useCallback, useEffect, useRef, useState } from 'react'

// Devuelve un ref de callback para el centinela del final de la lista.
// Observa solo mientras `enabled`; cada observador dispara como máximo una vez,
// así un centinela visible varias veces durante la carga no duplica peticiones.
export function useInfiniteScroll({ onLoadMore, enabled }) {
  const [node, setNode] = useState(null)
  const onLoadMoreRef = useRef(onLoadMore)
  const enabledRef = useRef(enabled)

  useEffect(() => {
    onLoadMoreRef.current = onLoadMore
    enabledRef.current = enabled
  })

  useEffect(() => {
    if (!node || !enabled) return undefined
    let fired = false
    const observer = new IntersectionObserver((entries) => {
      if (fired || !enabledRef.current) return
      if (entries.some((e) => e.isIntersecting)) {
        fired = true
        onLoadMoreRef.current()
      }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, enabled])

  return useCallback((el) => setNode(el), [])
}

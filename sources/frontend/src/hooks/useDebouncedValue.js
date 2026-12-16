import { useEffect, useState } from 'react'

// PATTERN: Custom Hooks — reutiliza el debounce sin acoplarlo a la búsqueda
export function useDebouncedValue(value, ms) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

// Lista vacía: sin tareas, o sin resultados para la búsqueda q
export default function EmptyState({ q = '' }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center text-slate-600">
      {q ? `No hay tareas con «${q}».` : 'Aún no tienes tareas. Crea la primera.'}
    </p>
  )
}

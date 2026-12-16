import { useTasks } from '../tasks/useTasks.js'
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.js'
import { errorMessage } from '../api/ApiError.js'
import TaskList from '../components/TaskList.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Notice from '../components/Notice.jsx'
import TaskForm from '../components/TaskForm.jsx'
import { useCreateTask } from '../tasks/useTaskMutations.js'

// PATTERN: Container/Presentational — datos y estado aquí; components/ solo recibe props
export default function TasksPage() {
  const q = '' // la búsqueda llega en la Tarea 9
  const {
    tasks,
    fetchNextPage,
    hasNextPage,
    isPending,
    isFetchingNextPage,
    isFetchNextPageError,
    isError,
    error,
    refetch,
  } = useTasks(q)

  const create = useCreateTask()
  // 400: errores por campo (el primero de cada uno); otros errores: aviso general
  const isValidation = create.error?.status === 400
  const fieldErrors = {}
  if (isValidation) {
    for (const { field, message } of create.error.errors ?? []) fieldErrors[field] ??= message
  }

  // D9: el centinela solo pide mientras hay más páginas y no hay carga ni error en curso
  const sentinelRef = useInfiniteScroll({
    onLoadMore: fetchNextPage,
    enabled: Boolean(hasNextPage) && !isFetchingNextPage && !isError,
  })

  let body
  if (isPending) {
    body = <p className="py-6 text-center text-slate-600">Cargando…</p>
  } else if (isError && !isFetchNextPageError && tasks.length === 0) {
    body = <Notice kind="error" message={errorMessage(error)} onRetry={refetch} />
  } else if (tasks.length === 0) {
    body = <EmptyState q={q} />
  } else {
    body = (
      <>
        <TaskList tasks={tasks} />
        {isFetchingNextPage && <p className="py-4 text-center text-slate-600">Cargando más…</p>}
        {isFetchNextPageError && (
          <div className="pt-3">
            <Notice kind="error" message={errorMessage(error)} onRetry={() => fetchNextPage()} />
          </div>
        )}
        <div ref={sentinelRef} aria-hidden="true" className="h-1" />
      </>
    )
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <h1 className="mb-4 text-xl font-semibold text-slate-900">Tus tareas</h1>
      <TaskForm onSubmit={(v) => create.mutateAsync(v)} pending={create.isPending} fieldErrors={fieldErrors} />
      {create.isError && !isValidation && (
        <div className="mb-4">
          <Notice kind="error" message={errorMessage(create.error)} onClose={create.reset} />
        </div>
      )}
      {body}
    </main>
  )
}

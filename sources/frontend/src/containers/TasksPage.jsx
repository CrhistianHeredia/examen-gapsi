import { useEffect, useRef, useState } from 'react'
import { useTasks } from '../tasks/useTasks.js'
import { useInfiniteScroll } from '../hooks/useInfiniteScroll.js'
import { errorMessage } from '../api/ApiError.js'
import TaskList from '../components/TaskList.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Notice from '../components/Notice.jsx'
import TaskFormDialog from '../components/TaskFormDialog.jsx'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlus } from '@fortawesome/free-solid-svg-icons'
import SearchBar from '../components/SearchBar.jsx'
import { useDebouncedValue } from '../hooks/useDebouncedValue.js'
import { normalizeSearch } from '../lib/searchQuery.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { useCreateTask, useToggleTask, useDeleteTask } from '../tasks/useTaskMutations.js'

const SEARCH_ERROR = 'Busca una sola palabra (letras y números)'

// PATTERN: Container/Presentational — datos y estado aquí; components/ solo recibe props
export default function TasksPage() {
  const [text, setText] = useState('')
  const debounced = useDebouncedValue(text, 300)
  const { q, valid } = normalizeSearch(debounced)
  // Si el texto es inválido se sigue mostrando el último filtro válido, sin pedir nada
  const [lastValidQ, setLastValidQ] = useState('')
  if (valid && q !== lastValidQ) setLastValidQ(q)
  const activeQ = valid ? q : lastValidQ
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
  } = useTasks(activeQ)

  const create = useCreateTask()
  // 400: errores por campo (el primero de cada uno); otros errores: aviso general
  const isValidation = create.error?.status === 400
  const fieldErrors = {}
  if (isValidation) {
    for (const { field, message } of create.error.errors ?? []) fieldErrors[field] ??= message
  }

  // 400 sin mensaje para title/description: se muestra el mensaje general
  const createError =
    create.isError && !(isValidation && (fieldErrors.title || fieldErrors.description))
      ? errorMessage(create.error)
      : undefined
  const [creating, setCreating] = useState(false)
  // Al abrir y al cerrar se limpia la mutación para no arrastrar errores anteriores
  const openCreate = () => {
    create.reset()
    setCreating(true)
  }
  const closeCreate = () => {
    setCreating(false)
    create.reset()
  }
  // Resuelve → cerrar; rechaza → sigue abierto con el error (TaskForm lo captura)
  const submitCreate = async (values) => {
    await create.mutateAsync(values)
    closeCreate()
    setAddFocusTick((n) => n + 1)
  }
  // Si quien abrió el diálogo (p. ej. el botón del estado vacío) ya no existe, Modal no puede
  // devolver el foco: pasa al botón de la barra. Va en un efecto del padre para ejecutarse después
  const addRef = useRef(null)
  const [addFocusTick, setAddFocusTick] = useState(0)
  useEffect(() => {
    if (addFocusTick > 0 && (!document.activeElement || document.activeElement === document.body)) {
      addRef.current?.focus()
    }
  }, [addFocusTick])

  const toggle = useToggleTask()
  const remove = useDeleteTask()
  const [togglingIds, setTogglingIds] = useState(() => new Set())
  const [toDelete, setToDelete] = useState(null)
  const [actionNotice, setActionNotice] = useState(null)
  const [headingFocusTick, setHeadingFocusTick] = useState(0)
  const headingRef = useRef(null)

  const fail = (err) =>
    setActionNotice(
      err?.status === 404
        ? { kind: 'info', message: 'La tarea ya no existe' }
        : { kind: 'error', message: errorMessage(err) },
    )
  const setToggling = (id, on) =>
    setTogglingIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const onToggle = async (task) => {
    setActionNotice(null)
    setToggling(task.id, true)
    try {
      await toggle.mutateAsync({ id: task.id, completed: !task.completed })
    } catch (err) {
      fail(err)
    } finally {
      setToggling(task.id, false)
    }
  }

  const openDelete = (task) => setToDelete(task)
  // Modal devuelve el foco a quien abrió el diálogo al cerrarse
  const closeDelete = () => setToDelete(null)
  // La tarea borrada (y su botón) desaparece: el foco pasa al encabezado de la lista.
  // Va en un efecto del padre para ejecutarse después de que Modal restaure el foco
  useEffect(() => {
    if (headingFocusTick > 0) headingRef.current?.focus()
  }, [headingFocusTick])
  const confirmDelete = async () => {
    const { id } = toDelete
    setActionNotice(null)
    let gone = false
    try {
      await remove.mutateAsync(id)
      gone = true
    } catch (err) {
      fail(err)
      // 404: onError ya quitó la tarea de la caché y su botón no existe; igual que un borrado exitoso
      gone = err?.status === 404
    }
    closeDelete()
    if (gone) setHeadingFocusTick((n) => n + 1)
  }

  // D9: el centinela solo pide mientras hay más páginas y no hay carga ni error en curso
  const sentinelRef = useInfiniteScroll({
    onLoadMore: fetchNextPage,
    enabled: Boolean(hasNextPage) && !isFetchingNextPage && !isFetchNextPageError,
  })

  let body
  if (isPending) {
    body = <p className="py-6 text-center text-slate-600">Cargando…</p>
  } else if (isError && !isFetchNextPageError && tasks.length === 0) {
    body = <Notice kind="error" message={errorMessage(error)} onRetry={refetch} />
  } else if (tasks.length === 0) {
    body = <EmptyState q={activeQ || undefined} onCreate={openCreate} />
  } else {
    body = (
      <>
        {isError && !isFetchNextPageError && (
          <div className="mb-3">
            <Notice kind="error" message={errorMessage(error)} onRetry={() => refetch()} />
          </div>
        )}
        <TaskList tasks={tasks} onToggle={onToggle} onDelete={openDelete} togglingIds={togglingIds} />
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
      <h1 ref={headingRef} tabIndex={-1} className="mb-4 text-xl font-semibold text-slate-900 focus:outline-none">Tus tareas</h1>
      <div className="mb-4 flex items-start gap-2">
        <SearchBar value={text} onChange={setText} error={valid ? undefined : SEARCH_ERROR} />
        <button
          ref={addRef}
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-transparent bg-slate-900 px-3 py-2 text-sm font-medium leading-6 text-white hover:bg-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 sm:px-4"
        >
          <FontAwesomeIcon icon={faPlus} aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Agregar tarea</span>
        </button>
      </div>
      {actionNotice && (
        <div className="mb-4">
          <Notice kind={actionNotice.kind} message={actionNotice.message} onClose={() => setActionNotice(null)} />
        </div>
      )}
      {body}
      <TaskFormDialog
        open={creating}
        onSubmit={submitCreate}
        onClose={closeCreate}
        pending={create.isPending}
        fieldErrors={fieldErrors}
        error={createError}
      />
      <ConfirmDialog
        open={toDelete !== null}
        title={toDelete?.title ?? ''}
        pending={remove.isPending}
        onConfirm={confirmDelete}
        onCancel={closeDelete}
      />
    </main>
  )
}

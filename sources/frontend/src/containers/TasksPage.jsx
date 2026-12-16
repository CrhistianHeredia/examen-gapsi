import { useEffect, useMemo, useRef, useState } from 'react'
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
import { matchesSearch, searchWords } from '../lib/searchQuery.js'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import { useCreateTask, useToggleTask, useDeleteTask } from '../tasks/useTaskMutations.js'

// PATTERN: Container/Presentational — datos y estado aquí; components/ solo recibe props
export default function TasksPage() {
  const [text, setText] = useState('')
  // D22: una sola caché (lista completa); el filtro se aplica en el navegador al instante
  const filter = text.trim()
  const filtering = filter !== ''
  const {
    tasks: allTasks,
    fetchNextPage,
    hasNextPage,
    isPending,
    isFetchingNextPage,
    isFetchNextPageError,
    isError,
    error,
    refetch,
  } = useTasks('')

  // D26: la tarea recién creada entra deslizándose. El id se fija antes de que la tarea entre en la
  // caché y se limpia a los 400 ms (o al cambiar el filtro) para que no quede un id obsoleto
  const [newTaskId, setNewTaskId] = useState(null)
  useEffect(() => {
    if (!newTaskId) return undefined
    const timer = setTimeout(() => setNewTaskId(null), 400)
    return () => clearTimeout(timer)
  }, [newTaskId])
  const changeText = (value) => {
    setNewTaskId(null)
    setText(value)
  }

  const create = useCreateTask({ onCreated: (task) => setNewTaskId(task.id) })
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

  const tasks = useMemo(
    () => {
      if (!filtering) return allTasks
      const words = searchWords(filter)
      return allTasks.filter((t) => matchesSearch(t, words))
    },
    [allTasks, filter, filtering],
  )

  // D24: con filtro se cargan las páginas restantes, una a la vez; un error detiene la carga
  // hasta que el usuario pulse «Reintentar»
  const searchingRest = filtering && Boolean(hasNextPage) && !isFetchNextPageError
  useEffect(() => {
    if (searchingRest && !isFetchingNextPage) fetchNextPage()
  }, [searchingRest, isFetchingNextPage, fetchNextPage])

  // D9: el centinela solo pide mientras hay más páginas y no hay carga ni error en curso;
  // con filtro lo reemplaza la carga automática de arriba
  const sentinelRef = useInfiniteScroll({
    onLoadMore: fetchNextPage,
    enabled: !filtering && Boolean(hasNextPage) && !isFetchingNextPage && !isFetchNextPageError,
  })

  // Mientras se reintenta se oculta el botón: varios clics no gastan lecturas
  const retryNextPage = isFetchingNextPage ? (
    <p role="status" className="py-4 text-center text-slate-600">
      {filtering ? 'Buscando en todas tus tareas…' : 'Cargando más…'}
    </p>
  ) : (
    <div className="pt-3">
      <Notice kind="error" message={errorMessage(error)} onRetry={() => fetchNextPage()} />
    </div>
  )

  let body
  if (isPending) {
    body = <p className="py-6 text-center text-slate-600">Cargando…</p>
  } else if (isError && !isFetchNextPageError && allTasks.length === 0) {
    body = <Notice kind="error" message={errorMessage(error)} onRetry={refetch} />
  } else if (tasks.length === 0 && searchingRest) {
    body = <p role="status" className="py-6 text-center text-slate-600">Buscando en todas tus tareas…</p>
  } else if (tasks.length === 0 && isFetchNextPageError && filtering) {
    body = retryNextPage
  } else if (tasks.length === 0) {
    body = <EmptyState q={filtering ? filter : undefined} onCreate={openCreate} />
  } else {
    body = (
      <>
        {isError && !isFetchNextPageError && (
          <div className="mb-3">
            <Notice kind="error" message={errorMessage(error)} onRetry={() => refetch()} />
          </div>
        )}
        <TaskList
          tasks={tasks}
          onToggle={onToggle}
          onDelete={openDelete}
          togglingIds={togglingIds}
          newTaskId={newTaskId}
          onNewSeen={(id) => setNewTaskId((cur) => (cur === id ? null : cur))}
        />
        {!filtering && isFetchingNextPage && <p role="status" className="py-4 text-center text-slate-600">Cargando más…</p>}
        {filtering && searchingRest && (
          <p role="status" className="py-4 text-center text-slate-600">Buscando en todas tus tareas…</p>
        )}
        {isFetchNextPageError && retryNextPage}
        {!filtering && <div ref={sentinelRef} aria-hidden="true" className="h-1" />}
      </>
    )
  }

  return (
    <main className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4 pt-6">
      <div className="shrink-0">
      <h1 ref={headingRef} tabIndex={-1} className="mb-4 text-xl font-semibold text-slate-900 focus:outline-none">Tus tareas</h1>
      <div className="mb-4 flex items-start gap-2">
        <SearchBar value={text} onChange={changeText} />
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
      </div>
      {/* D29: solo el listado se desplaza; el centinela vive dentro, así el observador respeta el recorte */}
      <div
        data-testid="task-scroll"
        role="region"
        aria-label="Lista de tareas"
        tabIndex={0}
        className="min-h-32 flex-1 overflow-y-auto overscroll-contain pb-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-500"
      >
        {body}
      </div>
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

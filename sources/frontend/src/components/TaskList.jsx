import TaskItem from './TaskItem.jsx'

// Presentacional: solo pinta las tareas que recibe
export default function TaskList({ tasks, onToggle, onDelete, togglingIds }) {
  return (
    <ul className="flex flex-col gap-2">
      {tasks.map((task) => (
        <TaskItem
          key={task.id}
          task={task}
          onToggle={onToggle}
          onDelete={onDelete}
          toggling={togglingIds?.has(task.id) ?? false}
        />
      ))}
    </ul>
  )
}

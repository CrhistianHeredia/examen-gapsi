// Formato dd-MMM-yy HH:mm con mes en inglés, en la zona horaria del navegador
const formatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function formatTaskDate(iso) {
  const p = Object.fromEntries(
    formatter.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]),
  )
  // en-GB puede devolver "Sept": se fuerza la abreviatura de 3 letras
  const month = p.month.slice(0, 3)
  return `${p.day}-${month}-${p.year} ${p.hour}:${p.minute}`
}

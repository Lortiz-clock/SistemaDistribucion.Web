export const formatoQuetzales = (valor: number) =>
  `Q ${valor.toLocaleString('es-GT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`

const parseFecha = (fecha: string) => {
  const f = fecha.trim()
  const tieneZona = /([zZ]|[+-]\d{2}:?\d{2})$/.test(f)
  return new Date(tieneZona ? f : `${f}Z`)
}

export const formatoFecha = (fecha: string | null) =>
  fecha ? parseFecha(fecha).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' }) : 'N/A'

export const formatoFechaHora = (fecha: string | null) =>
  fecha ? parseFecha(fecha).toLocaleString('es-GT', { timeZone: 'America/Guatemala' }) : 'N/A'
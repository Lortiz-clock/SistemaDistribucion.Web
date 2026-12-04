export const formatCantidad = (cantidad: number, unidadesCaja?: number | null) => {
  const cant = Number(cantidad || 0)
  const factor = Number(unidadesCaja || 0)
  if (factor > 1 && cant > 0 && cant % factor === 0) {
    const cajas = cant / factor
    return `${cajas} ${cajas === 1 ? 'caja' : 'cajas'} (${cant} ud.)`
  }
  return `${cant} ${cant === 1 ? 'unidad' : 'unidades'}`
}

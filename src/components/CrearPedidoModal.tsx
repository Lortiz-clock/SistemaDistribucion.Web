import { useEffect, useMemo, useState } from 'react'
import { Search, Trash2, Plus, CheckCircle2 } from 'lucide-react'
import { isAxiosError } from 'axios'
import { obtenerProductosConStock, agregarPedido, editarPedido } from '../services/pedidosService'
import type { PedidoAgregarRespuesta } from '../interfaces/PedidoAgregar'
import type { PedidoBuscar } from '../interfaces/PedidoBuscar'
import type { ProductoConStock } from '../interfaces/ProductoConStock'

interface Linea {
  producto: ProductoConStock
  cantidad: number
  precioVenta: number
  modoCaja: boolean
  cantidadOriginal?: number
}

interface Props {
  codigoCliente: number
  nombreCliente: string
  onClose: () => void
  onExito: () => void
  /** Cuando se pasa, el modal abre en modo ediciÃ³n con los datos del pedido existente */
  pedidoExistente?: PedidoBuscar
}

function formatearQ(n: number): string {
  return new Intl.NumberFormat('es-GT', {
    style: 'currency', currency: 'GTQ', maximumFractionDigits: 2,
  }).format(n)
}

function colorPrecio(precio: number, sugerido: number, minimo: number): string {
  if (precio < minimo) return '#ef4444'
  if (precio >= sugerido) return '#22c55e'
  return '#eab308'
}

function textoPrecio(precio: number, sugerido: number, minimo: number): string {
  if (precio < minimo) return 'Por debajo del mÃ­nimo (rechazado)'
  if (precio >= sugerido) return 'Buen precio'
  return 'Por debajo del sugerido'
}

export function CrearPedidoModal({ codigoCliente, nombreCliente, onClose, onExito, pedidoExistente }: Props) {
  const [productos, setProductos] = useState<ProductoConStock[]>([])
  const [cargando, setCargando] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const [lineas, setLineas] = useState<Linea[]>(() => {
    if (pedidoExistente?.detalle) {
      const agrupado = new Map<number, Linea>()
      for (const d of pedidoExistente.detalle) {
        const cantidadReal = d.esFaltante ? 0 : d.cantidad
        const existente = agrupado.get(d.codigoProducto)
        if (existente) {
          existente.cantidad += d.cantidad
          existente.cantidadOriginal = (existente.cantidadOriginal ?? 0) + cantidadReal
        } else {
          agrupado.set(d.codigoProducto, {
            producto: {
              codigoProducto: d.codigoProducto,
              nombre: `Producto ${d.codigoProducto}`,
              precioSugerido: d.precioVenta,
              precioMinimo: 0,
              existenciaDisponible: cantidadReal,
              stockPrimerLote: d.cantidad,
            } as unknown as ProductoConStock,
            cantidad: d.cantidad,
            cantidadOriginal: cantidadReal,
            precioVenta: d.precioVenta,
            modoCaja: false,
          })
        }
      }
      return Array.from(agrupado.values())
    }
    return []
  })
  const [observaciones, setObservaciones] = useState(
    pedidoExistente?.encabezado.observaciones ?? ''
  )
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<PedidoAgregarRespuesta | null>(null)


  useEffect(() => {
    void cargarProductos()
  }, [])

  async function cargarProductos() {
    setCargando(true)
    try {
      const res = await obtenerProductosConStock()
      if (res.exito && res.datos) {
        setProductos(res.datos)
        if (pedidoExistente?.detalle) {
          setLineas(prev => prev.map(l => {
            const p = res.datos!.find(x => x.codigoProducto === l.producto.codigoProducto)
            if (!p) return l
            const original = l.cantidadOriginal ?? l.cantidad
            return { ...l, producto: { ...p, existenciaDisponible: p.existenciaDisponible + original } }
          }))
        }
      }
      else setError(res.mensaje)
    } catch (err) {
      setError(
        isAxiosError(err) && err.response?.data?.mensaje
          ? err.response.data.mensaje
          : 'No se pudieron cargar los productos.'
      )
    } finally {
      setCargando(false)
    }
  }

  const productosFiltrados = useMemo(() => {
    if (!busqueda.trim()) return productos
    const q = busqueda.toLowerCase()
    return productos.filter((p) => p.nombre.toLowerCase().includes(q))
  }, [productos, busqueda])

  const productosDisponibles = useMemo(() => {
    const enCarrito = new Set(lineas.map((l) => l.producto.codigoProducto))
    return productosFiltrados.filter((p) => !enCarrito.has(p.codigoProducto))
  }, [productosFiltrados, lineas])

  function agregarLinea(producto: ProductoConStock) {
    const porCaja = (producto.unidadesCaja || 1) > 1
    setLineas((prev) => [
      { producto, cantidad: porCaja ? (producto.unidadesCaja || 1) : 1, precioVenta: producto.precioSugerido, modoCaja: porCaja },
      ...prev,
    ])
    setBusqueda('')
  }

  function actualizarLinea(index: number, cambios: Partial<Linea>) {
    setLineas((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...cambios } : l))
    )
  }

  function quitarLinea(index: number) {
    setLineas((prev) => prev.filter((_, i) => i !== index))
  }

  const factorCaja = (p: ProductoConStock) => Math.max(1, p.unidadesCaja || 1)
  const total = lineas.reduce((sum, l) => sum + l.cantidad * l.precioVenta, 0)

  async function guardar() {
    setError(null)

    if (lineas.length === 0) {
      setError('Agrega al menos un producto al pedido.')
      return
    }

    for (const l of lineas) {
      if (l.cantidad <= 0) {
        setError(`La cantidad de ${l.producto.nombre} debe ser mayor a 0.`)
        return
      }
      
      if (l.precioVenta <= 0) {
        setError(`El precio de ${l.producto.nombre} debe ser mayor a 0.`)
        return
      }
      if (l.precioVenta < l.producto.precioMinimo) {
        setError(`El precio de venta de ${l.producto.nombre} esta por debajo del minimo permitido.`)
        return
      }
    }

    setGuardando(true)
    try {
      if (pedidoExistente) {
        const res = await editarPedido({
          codigoPedido: pedidoExistente.encabezado.codigoPedido,
          observaciones: observaciones.trim() || undefined,
          lineas: lineas.map((l) => ({
            codigoProducto: l.producto.codigoProducto,
            cantidad: l.cantidad,
            precioVenta: l.precioVenta,
          })),
        })
        if (!res.exito) {
          setError(res.mensaje)
          return
        }
        onExito()
      } else {
        const res = await agregarPedido({
          codigoCliente,
          observaciones: observaciones.trim() || undefined,
          lineas: lineas.map((l) => ({
            codigoProducto: l.producto.codigoProducto,
            cantidad: l.cantidad,
            precioVenta: l.precioVenta,
          })),
        })

        if (!res.exito || !res.datos) {
          setError(res.mensaje)
          return
        }

        setResultado(res.datos)
        setTimeout(() => onExito(), 1500)
      }
    } catch (err) {
      setError(
        isAxiosError(err) && err.response?.data?.mensaje
          ? err.response.data.mensaje
          : pedidoExistente
            ? 'No se pudo editar el pedido. Revisa tu conexion.'
            : 'No se pudo guardar el pedido. Revisa tu conexion.'
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="modal d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}>
      <div className="modal-dialog modal-fullscreen">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">
              {pedidoExistente ? 'Editar pedido' : '  '}{' '}
              <span className="text-primary">{nombreCliente}</span>
              {pedidoExistente && (
                <span className="badge bg-info ms-2">#{pedidoExistente.encabezado.codigoPedido}</span>
              )}
            </h5>
            <button type="button" className="btn-close" onClick={onClose} disabled={guardando} />
          </div>

          <div className="modal-body">
            {resultado && (
              <div className="alert alert-success d-flex align-items-center gap-2">
                <CheckCircle2 size={20} />
                <div>Pedido #{resultado.codigoPedido} creado correctamente. Cerrando</div>
              </div>
            )}

            {error && <div className="alert alert-danger">{error}</div>}

            {!resultado && (
              <>
                <div className="border-secondary rounded mb-3">
                  <div className="p-3 bg-light">
                    <div className="input-group shadow-sm rounded-pill overflow-hidden border"
                    style={{backgroundColor: '"ffffff'}}
                    > 
                    {/*cambios en el buscador shadow agrega una sombra, rounded redondea los extermos, overflow osulta las esquinas que salen*/}
                      <span className="d-flex align-items-center text-success ps-3 pe-1" style={{ backgroundColor: '#ffffff', color: '#198754' }}><Search size={18} /></span>
                      <input
                        type="text"
                        className="flex-grow-1 border-0 py-2 px-3"
                        placeholder="Buscar producto por nombre..."
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        disabled={cargando}
                      />
                    </div>
                  </div>
                  {cargando ? (
                    <div className="text-center text-muted py-3">
                      <span className="spinner-border spinner-border-sm me-2" />
                      Cargando productos...
                    </div>
                  ) : (
                    <div style={{ maxHeight: 190, overflowY: 'auto' }}>
                      {productosDisponibles.length === 0 ? (
                        <div className="text-center text-muted py-3 small">
                          {busqueda ? 'No se encontraron productos con ese nombre.' : 'Todos los productos ya estan en el pedido.'}
                        </div>
                      ) : (
                        <ul className="list-group list-group-flush">
                          {productosDisponibles.slice(0, 20).map((p) => (
                            <li key={p.codigoProducto} className="list-group-item d-flex align-items-center justify-content-between py-2">
                              <div>
                                <div className="fw-semibold">{p.nombre}</div>
                                <small className="text-muted">
                                  Disponible:{''}
                                  <span className={p.existenciaDisponible > 0 ? 'text-success' : 'text-danger fw-semibold'}> {/*color rojo para existencias en 0 */}
                                    {p.existenciaDisponible} unidades   
                                    </span>{''} 
                                  · Sugerido: {formatearQ(p.precioSugerido)}
                                </small>
                              </div>
                              <button className="btn btn-sm btn-success" onClick={() => agregarLinea(p)}>
                                <Plus size={14} className="me-1" />
                                Pedido
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <label className="form-label fw-semibold">
                  Lineas del pedido ({lineas.length})
                </label>
                {lineas.length === 0 ? (
                  <div className="text-center text-muted py-3 border rounded small">
                    No hay productos en el pedido. Agrega uno desde el buscador.
                  </div>
                ) : (
                  <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                    <div className="table-responsive">
                      <table className="table table-sm align-middle" style={{ backgroundColor: '#e8f4fd' }}>
                        <thead>
                          <tr style={{ verticalAlign: 'middle', backgroundColor: '#d6ecfa', color: '#000' }}>
                            <th style={{ color: '#000' }}>Producto</th>
                            <th style={{ minWidth: 140, color: '#000' }}>Tipo</th>
                            <th style={{ minWidth: 95, color: '#000' }}>Cant.</th>
                            <th style={{ minWidth: 190, color: '#000' }}>Precio</th>
                            <th style={{ minWidth: 100, color: '#000' }}>Subtotal</th>
                            <th style={{ width: 40 }} />
                          </tr>
                        </thead>
                        <tbody>
                          {lineas.map((l, i) => {
                            const fc = factorCaja(l.producto)
                            const porCaja = l.modoCaja && fc > 1
                            const precioMostrado = porCaja ? l.precioVenta * fc : l.precioVenta
                            const sugMostrado = porCaja ? l.producto.precioSugerido * fc : l.producto.precioSugerido
                            const minMostrado = porCaja ? l.producto.precioMinimo * fc : l.producto.precioMinimo
                            const color = colorPrecio(precioMostrado, sugMostrado, minMostrado)
                            const texto = textoPrecio(precioMostrado, sugMostrado, minMostrado)
                            return (
                              <tr key={l.producto.codigoProducto} style={{ backgroundColor: '#e8f4fd' }}>
                                <td style={{ backgroundColor: '#e8f4fd' }}>
                                  <div className="fw-semibold small" style={{ color: '#000' }}>{l.producto.nombre}</div>
                                  <small style={{ color: '#333' }}>
                                    Disp: {porCaja
                                      ? `${Math.floor(Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0)) / fc)} cajas (${Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0)) % fc} und)`
                                      : `${Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0))} unidades`} | Sug: {formatearQ(sugMostrado)}{porCaja ? '/caja' : '/und'}
                                  </small>
                                </td>
                                <td style={{ backgroundColor: '#e8f4fd' }}>
                                  {fc > 1 ? (
                                    <select className="form-select form-select-sm" style={{ width: "100%", minWidth: 120, backgroundColor: '#fff', color: '#000' }} value={porCaja ? 'caja' : 'unidad'} onChange={e => {
                                      const esCaja = e.target.value === 'caja'
                                      actualizarLinea(i, { modoCaja: esCaja, cantidad: esCaja ? fc : 1 })
                                    }}>
                                      <option value="unidad">Unidad</option>
                                      <option value="caja">Caja ({fc})</option>
                                    </select>
                                  ) : <span className="small" style={{ color: '#333' }}>Unidad</span>}
                                </td>
                                <td style={{ backgroundColor: '#e8f4fd' }}>
                                  <input type="number" className="form-control form-control-sm" style={{ width: "100%", minWidth: 75, backgroundColor: '#fff', color: '#000' }} min={1}
                                    max={porCaja ? Math.floor(l.producto.existenciaDisponible / fc) : l.producto.existenciaDisponible}
                                    value={porCaja ? (Math.round(l.cantidad / fc) || '') : (l.cantidad || '')}
                                    onChange={(e) => { const raw = e.target.value; const v = raw === '' ? 0 : parseInt(raw, 10); actualizarLinea(i, { cantidad: porCaja ? (Number.isNaN(v) ? 0 : v * fc) : (Number.isNaN(v) ? 0 : v) }) }} />
                                  <div style={{ minHeight: 18 }}><small style={{ color: '#333' }}>{porCaja ? `${l.cantidad} und` : ""}</small></div>
                                </td>
                                <td style={{ backgroundColor: '#e8f4fd' }}>
                                  <div className="d-flex align-items-center gap-1">
                                    <input type="number" step="0.01" className="form-control form-control-sm" style={{ width: "100%", minWidth: 110, backgroundColor: '#fff', color: '#000' }} min={0}
                                      value={precioMostrado === 0 ? '' : Number(precioMostrado.toFixed(2))}
                                      onChange={(e) => { const raw = e.target.value; const v = raw === '' ? 0 : parseFloat(raw); actualizarLinea(i, { precioVenta: porCaja ? (Number.isNaN(v) ? 0 : v / fc) : (Number.isNaN(v) ? 0 : v) }) }} />
                                    <div className="rounded-circle flex-shrink-0" style={{ width: 14, height: 14, backgroundColor: color, boxShadow: `0 0 6px ${color}80` }} title={texto} />
                                  </div>
                                  <div style={{ minHeight: 18 }}><small style={{ color: '#333' }}>{porCaja ? `${formatearQ(l.precioVenta)}/und` : texto}</small></div>
                                </td>
                                <td className="fw-semibold" style={{ backgroundColor: '#e8f4fd', color: '#000' }}>{formatearQ(l.cantidad * l.precioVenta)}</td>
                                <td style={{ backgroundColor: '#e8f4fd' }}><button className="btn btn-sm btn-danger p-1" onClick={() => quitarLinea(i)}><Trash2 size={14} /></button></td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="mb-3">
                  <label className="form-label small fw-semibold">Observaciones (opcional)</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    maxLength={500}
                    value={observaciones}
                    onChange={(e) => setObservaciones(e.target.value)}
                    placeholder="Notas internas para este pedido"
                  />
                </div>
              </>
            )}
          </div>

          <div className="modal-footer d-flex justify-content-between align-items-center">
            <div className="d-flex align-items-center gap-3">
              <div className="rounded px-3 py-2 shadow-sm" style={{ backgroundColor: '#ffffff', border: '1px solid #ced4da' }}>
                <span className="fw-bold me-2" style={{ color: '#212529' }}>Total del pedido:</span>
                <span className="h5 mb-0 fw-bold" style={{ color: '#212529' }}>{formatearQ(total)}</span>
              </div>
              <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={guardando}>
                {resultado ? 'Cerrar' : 'Cancelar'}
              </button>
            </div>
            {!resultado && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={guardar}
                disabled={guardando || lineas.length === 0}
              >
                {guardando ? (
                  <><span className="spinner-border spinner-border-sm me-1" />Guardandoâ€¦</>
                ) : (
                  pedidoExistente ? 'Guardar cambios' : 'Guardar pedido'
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

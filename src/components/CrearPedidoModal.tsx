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
  /** Cuando se pasa, el modal abre en modo edición con los datos del pedido existente */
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
  if (precio < minimo) return 'Por debajo del mínimo (rechazado)'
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
      } else {
        setError(res.mensaje)
      }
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
          {/* ENCABEZADO */}
          <div
            className="modal-header py-3 px-4"
            style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}
          >
            <div>
              <div
                className="small text-uppercase fw-semibold"
                style={{ color: '#94a3b8', letterSpacing: '0.5px', fontSize: '0.75rem' }}
              >
                {pedidoExistente ? 'Editando pedido' : 'Nuevo pedido · Cliente'}
              </div>
              <div className="d-flex align-items-center gap-2 mt-1">
                <h4 className="mb-0 fw-bold text-white">{nombreCliente}</h4>
                {pedidoExistente && (
                  <span className="badge rounded-pill bg-info text-dark px-3">
                    #{pedidoExistente.encabezado.codigoPedido}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn-close btn-close-white"
              onClick={onClose}
              disabled={guardando}
            />
          </div>

          <div className="modal-body">
            {resultado && (
              <div className="alert alert-success d-flex align-items-center gap-2">
                <CheckCircle2 size={20} />
                <div>Pedido #{resultado.codigoPedido} creado correctamente. Cerrando...</div>
              </div>
            )}

            {error && <div className="alert alert-danger">{error}</div>}

            {!resultado && (
              <>
                {/* BUSCADOR Y PRODUCTOS DISPONIBLES */}
                <div className="rounded mb-3">
                  <div className="p-3">
                    <div
                      className="input-group shadow-sm rounded-pill overflow-hidden border"
                      style={{ backgroundColor: '#ffffff' }}
                    >
                      <span
                        className="d-flex align-items-center text-success ps-3 pe-1"
                        style={{ backgroundColor: '#ffffff', color: '#198754' }}
                      >
                        <Search size={18} />
                      </span>
                      <input
                        type="text"
                        className="flex-grow-1 border-0 py-2 px-3"
                        placeholder="Buscar producto por nombre..."
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        disabled={cargando}
                        style={{ backgroundColor: '#ffffff', color: '#000000', outline: 'none' }}
                      />
                      {busqueda && (
                        <button
                          type="button"
                          className="border-0 bg-transparent text-muted pe-3"
                          onClick={() => setBusqueda('')}
                          title="Limpiar búsqueda"
                        >
                          ✕
                        </button>
                      )}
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
                        <div className="d-flex flex-column gap-2 px-3 pb-3">
                          {productosDisponibles.slice(0, 20).map((p) => (
                            <div
                              key={p.codigoProducto}
                              className="d-flex align-items-center justify-content-between p-3 rounded-3"
                              style={{
                                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid rgba(255, 255, 255, 0.12)',
                              }}
                            >
                              <div>
                                <div className="fw-semibold text-white">{p.nombre}</div>
                                <div className="d-flex align-items-center gap-2 mt-2 small">
                                  <span
                                    className={`px-2 py-1 rounded-2 ${
                                      p.existenciaDisponible > 0 ? 'text-success fw-bold' : 'text-danger fw-semibold'
                                    }`}
                                    style={{ backgroundColor: 'rgba(0, 0, 0, 0.25)' }}
                                  >
                                    Disp: {p.existenciaDisponible} unid.
                                  </span>

                                  <span
                                    className="px-2 py-1 rounded-2 text-info fw-semibold"
                                    style={{ backgroundColor: 'rgba(0, 0, 0, 0.25)' }}
                                  >
                                    {formatearQ(p.precioSugerido)}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm btn-success rounded-pill px-3"
                                onClick={() => agregarLinea(p)}
                              >
                                <Plus size={14} className="me-1" />
                                Pedido
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* LÍNEAS DEL PEDIDO */}
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="fw-semibold text-white">Líneas del pedido</span>
                  <span className="badge rounded-pill bg-success px-3">
                    {lineas.length} {lineas.length === 1 ? 'producto' : 'productos'}
                  </span>
                </div>

                {lineas.length === 0 ? (
                  <div
                    className="text-center py-4 rounded-3 small mb-3"
                    style={{
                      color: '#94a3b8',
                      backgroundColor: 'rgba(255, 255, 255, 0.02)',
                      border: '1px dashed rgba(255, 255, 255, 0.15)',
                    }}
                  >
                    No hay productos en el pedido. Agrega uno desde el buscador.
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-2 mb-3" style={{ maxHeight: 280, overflowY: 'auto' }}>
                    {lineas.map((l, i) => {
                      const fc = factorCaja(l.producto)
                      const porCaja = l.modoCaja && fc > 1
                      const precioMostrado = porCaja ? l.precioVenta * fc : l.precioVenta
                      const sugMostrado = porCaja ? l.producto.precioSugerido * fc : l.producto.precioSugerido
                      const minMostrado = porCaja ? l.producto.precioMinimo * fc : l.producto.precioMinimo
                      const color = colorPrecio(precioMostrado, sugMostrado, minMostrado)
                      const texto = textoPrecio(precioMostrado, sugMostrado, minMostrado)

                      return (
                        <div
                          key={l.producto.codigoProducto}
                          className="p-3 rounded-3"
                          style={{
                            backgroundColor: 'rgba(255, 255, 255, 0.04)',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                          }}
                        >
                          {/* Fila superior: Nombre + Botón eliminar */}
                          <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div>
                              <div className="fw-semibold text-white">{l.producto.nombre}</div>
                              <small style={{ color: '#94a3b8' }}>
                                Disp: {porCaja
                                  ? `${Math.floor(Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0)) / fc)} cajas (${Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0)) % fc} und)`
                                  : `${Math.max(0, l.producto.existenciaDisponible - (l.cantidadOriginal ?? 0))} und`}{' '}
                                · Sug: {formatearQ(sugMostrado)}{porCaja ? '/caja' : '/und'}
                              </small>
                            </div>

                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger rounded-circle p-1 d-flex align-items-center justify-content-center"
                              style={{ width: 30, height: 30 }}
                              onClick={() => quitarLinea(i)}
                              title="Quitar producto"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>

                          {/* Fila inferior: 4 controles compactos */}
                          <div
                            className="row g-2 align-items-end pt-2"
                            style={{ borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}
                          >
                            {/* 1. Tipo */}
                            <div className="col-6 col-sm-3">
                              <label className="small d-block mb-1" style={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                Tipo
                              </label>
                              {fc > 1 ? (
                                <select
                                  className="w-100 rounded-2 border-0 px-2 py-1"
                                  style={{ backgroundColor: '#ffffff', color: '#000000', fontSize: '0.875rem' }}
                                  value={porCaja ? 'caja' : 'unidad'}
                                  onChange={(e) => {
                                    const esCaja = e.target.value === 'caja'
                                    actualizarLinea(i, { modoCaja: esCaja, cantidad: esCaja ? fc : 1 })
                                  }}
                                >
                                  <option value="unidad">Unidad</option>
                                  <option value="caja">Caja ({fc})</option>
                                </select>
                              ) : (
                                <div className="small text-white fw-semibold py-1">Unidad</div>
                              )}
                            </div>

                            {/* 2. Cantidad */}
                            <div className="col-6 col-sm-3">
                              <label className="small d-block mb-1" style={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                Cant. {porCaja && `(${l.cantidad} und)`}
                              </label>
                              <input
                                type="number"
                                className="w-100 rounded-2 border-0 px-2 py-1"
                                style={{ backgroundColor: '#ffffff', color: '#000000', fontSize: '0.875rem', outline: 'none' }}
                                min={1}
                                max={porCaja ? Math.floor(l.producto.existenciaDisponible / fc) : l.producto.existenciaDisponible}
                                value={porCaja ? (Math.round(l.cantidad / fc) || '') : (l.cantidad || '')}
                                onChange={(e) => {
                                  const raw = e.target.value
                                  const v = raw === '' ? 0 : parseInt(raw, 10)
                                  actualizarLinea(i, {
                                    cantidad: porCaja ? (Number.isNaN(v) ? 0 : v * fc) : (Number.isNaN(v) ? 0 : v),
                                  })
                                }}
                              />
                            </div>

                            {/* 3. Precio + Semáforo */}
                            <div className="col-7 col-sm-4">
                              <label
                                className="small d-flex align-items-center justify-content-between mb-1"
                                style={{ color: '#94a3b8', fontSize: '0.75rem' }}
                              >
                                <span>Precio</span>
                                <span style={{ color, fontSize: '0.7rem' }}>
                                  {porCaja ? `${formatearQ(l.precioVenta)}/u` : texto}
                                </span>
                              </label>
                              <div className="d-flex align-items-center gap-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  className="w-100 rounded-2 border-0 px-2 py-1"
                                  style={{ backgroundColor: '#ffffff', color: '#000000', fontSize: '0.875rem', outline: 'none' }}
                                  min={0}
                                  value={precioMostrado === 0 ? '' : Number(precioMostrado.toFixed(2))}
                                  onChange={(e) => {
                                    const raw = e.target.value
                                    const v = raw === '' ? 0 : parseFloat(raw)
                                    actualizarLinea(i, {
                                      precioVenta: porCaja ? (Number.isNaN(v) ? 0 : v / fc) : (Number.isNaN(v) ? 0 : v),
                                    })
                                  }}
                                />
                                <div
                                  className="rounded-circle flex-shrink-0"
                                  style={{ width: 12, height: 12, backgroundColor: color, boxShadow: `0 0 6px ${color}` }}
                                  title={texto}
                                />
                              </div>
                            </div>

                            {/* 4. Subtotal */}
                            <div className="col-5 col-sm-2 text-end">
                              <div className="small mb-1" style={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                Subtotal
                              </div>
                              <div className="fw-bold text-info py-1">{formatearQ(l.cantidad * l.precioVenta)}</div>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* OBSERVACIONES */}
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

          {/* PIE DEL MODAL */}
          <div
            className="modal-footer d-flex justify-content-between align-items-center py-3 px-4"
            style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}
          >
            <div>
              <div
                className="small text-uppercase fw-semibold"
                style={{ color: '#94a3b8', letterSpacing: '0.5px', fontSize: '0.7rem' }}
              >
                Total del pedido
              </div>
              <div className="fs-4 fw-bold text-white">{formatearQ(total)}</div>
            </div>

            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-outline-light rounded-pill px-4"
                onClick={onClose}
                disabled={guardando}
              >
                {resultado ? 'Cerrar' : 'Cancelar'}
              </button>

              {!resultado && (
                <button
                  type="button"
                  className="btn btn-success rounded-pill px-4 fw-semibold"
                  onClick={guardar}
                  disabled={guardando || lineas.length === 0}
                >
                  {guardando ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2" />
                      Guardando...
                    </>
                  ) : pedidoExistente ? (
                    'Guardar cambios'
                  ) : (
                    'Guardar pedido'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
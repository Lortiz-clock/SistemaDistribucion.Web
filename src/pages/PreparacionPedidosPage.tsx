import { useEffect, useState, useCallback } from 'react'
import { jsPDF } from 'jspdf'
import autoTable, { type CellHookData } from 'jspdf-autotable'
import { confirmarPreparado, obtenerPreparacion } from '../services/operacionesPedidoService'
import { buscarPedido, obtenerProductosConStock } from '../services/pedidosService'
import { CrearPedidoModal } from '../components/CrearPedidoModal'
import { tienePermiso } from '../utils/permisos'
import { formatoFecha, formatoQuetzales } from '../utils/formato'
import type { PedidoBuscar } from '../interfaces/PedidoBuscar'
import type { PedidoOperacion } from '../interfaces/OperacionesPedido'
import type { PedidoDetalle } from '../interfaces/PedidoConsulta'

const formatoHora = (valor: string) =>
  new Date(valor).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })

export default function PreparacionPedidosPage() {
  const [items, setItems] = useState<PedidoOperacion[]>([])
  const [detalles, setDetalles] = useState<Record<number, PedidoDetalle[]>>({})
  const [abierto, setAbierto] = useState<number | null>(null)
  const [cargandoDetalle, setCargandoDetalle] = useState<number | null>(null)
  const [msg, setMsg] = useState('')
  const [generandoPdf, setGenerandoPdf] = useState(false)
  const [pedidoParaEditar, setPedidoParaEditar] = useState<PedidoBuscar | null>(null)
  const [editarAbierto, setEditarAbierto] = useState(false)
  const puedeEditar = tienePermiso('/dashboard/preparacion', 'permiteEditar')

  const cargar = useCallback(async () => {
    const r = await obtenerPreparacion()
    if (r.exito && r.datos) setItems(r.datos)
    else setMsg(r.mensaje || 'Error')
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const verDetalle = async (codigoPedido: number) => {
    if (abierto === codigoPedido) { setAbierto(null); return }
    setAbierto(codigoPedido)
    if (detalles[codigoPedido]) return
    setCargandoDetalle(codigoPedido)
    try {
      const r = await buscarPedido(codigoPedido)
      if (r.exito && r.datos) setDetalles(prev => ({ ...prev, [codigoPedido]: r.datos!.detalle }))
      else setMsg(r.mensaje || 'Error al cargar detalle')
    } finally { setCargandoDetalle(null) }
  }

  const confirmar = async (id: number) => {
    const r = await confirmarPreparado(id)
    setMsg(r.mensaje || '')
    if (r.exito) { setDetalles(prev => { const n = { ...prev }; delete n[id]; return n }); setAbierto(null) }
    await cargar()
  }

  const imprimirPedidos = async (codigos?: number[]) => {
    const lista = codigos?.length ? items.filter(p => codigos.includes(p.codigoPedido)) : items
    if (!lista.length) { setMsg('No hay pedidos para imprimir.'); return }
    setGenerandoPdf(true)
    setMsg('')
    try {
      const pedidos: PedidoBuscar[] = []
      for (const p of lista) {
        const r = await buscarPedido(p.codigoPedido)
        if (!r.exito || !r.datos) { setMsg(r.mensaje || `No se pudo cargar el pedido ${p.codigoPedido}.`); return }
        if ((r.datos.detalle || []).length) pedidos.push(r.datos)
      }
      if (!pedidos.length) { setMsg('Los pedidos no tienen productos para imprimir.'); return }

      const productos = await obtenerProductosConStock()
      const unidadesPorProducto = new Map<number, number>()
      if (productos.exito && productos.datos) {
        for (const producto of productos.datos) unidadesPorProducto.set(producto.codigoProducto, producto.unidadesCaja)
      }

      const doc = new jsPDF({ unit: 'cm', format: 'a4' })
      const docConTabla = doc as typeof doc & { lastAutoTable?: { finalY: number } }
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      let separador = ''
      while (doc.getTextWidth(separador) < 17) separador += '-'
      const margenArriba = 2
      const margenAbajo = 2
      const limiteAbajo = 29.7 - margenAbajo
      const bordesGuion = (data: CellHookData) => {
        const { cell } = data
        doc.setDrawColor(150)
        doc.setLineWidth(0.03)
        doc.setLineDashPattern([0.12, 0.08], 0)
        doc.line(cell.x, cell.y, cell.x + cell.width, cell.y)
        doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height)
        doc.line(cell.x, cell.y, cell.x, cell.y + cell.height)
        doc.line(cell.x + cell.width, cell.y, cell.x + cell.width, cell.y + cell.height)
        doc.setLineDashPattern([], 0)
      }
      let y = margenArriba

      pedidos.forEach((pedido, indice) => {
        if (y + 5 > limiteAbajo) { doc.addPage(); y = margenArriba }
        const h = pedido.encabezado
        doc.setFont('helvetica', 'normal')
        if (indice > 0) {
          doc.setFontSize(8)
          doc.text(separador, 2, y)
          y += 0.6
        }
        doc.setFontSize(10)
        doc.text(`Fecha: ${formatoFecha(h.fechaPedido)}`, 2, y + 0.8)
        doc.text(`Nombre: ${h.nombreCliente || '-'}`, 2, y + 1.6)
        doc.text(`Dirección: ${h.direccion || '-'}`, 2, y + 2.4)
        doc.text(`NIT: ${h.nit || '-'}`, 2, y + 3.2)
        doc.text(`Pedido número: ${h.codigoPedido}`, 19, y + 0.8, { align: 'right' })
        doc.text(`Hora: ${formatoHora(h.fechaPedido)}`, 19, y + 1.6, { align: 'right' })
        y += 4

        const agrupado = new Map<number, { nombre: string; unidadesCaja: number; cantidad: number; precio: number }>()
        for (const d of (pedido.detalle || [])) {
          const unidadesCaja = d.unidadesCaja || unidadesPorProducto.get(d.codigoProducto) || 0
          const cantidadLinea = d.cantidadEntregada ?? d.cantidad
          const actual = agrupado.get(d.codigoProducto)
          if (actual) {
            actual.cantidad += cantidadLinea
          } else {
            agrupado.set(d.codigoProducto, {
              nombre: d.nombreProducto || `Producto ${d.codigoProducto}`,
              unidadesCaja,
              cantidad: cantidadLinea,
              precio: Number(d.precioVenta)
            })
          }
        }
        const filas = Array.from(agrupado.values()).map(d => {
          const esCaja = d.unidadesCaja > 1 && d.cantidad >= d.unidadesCaja && d.cantidad % d.unidadesCaja === 0
          const cantidad = esCaja ? d.cantidad / d.unidadesCaja : d.cantidad
          return [
            String(cantidad),
            esCaja ? 'Caja' : 'Unidad',
            d.nombre,
            formatoQuetzales(d.precio),
            formatoQuetzales(d.cantidad * d.precio)
          ]
        })
        const totalPedido = Array.from(agrupado.values()).reduce((acc, d) => acc + (d.cantidad * d.precio), 0)

        autoTable(doc, {
          head: [['Cantidad', 'Medida', 'Descripción', 'Precio', 'Total']],
          body: filas,
          foot: [['', '', '', 'TOTAL', formatoQuetzales(totalPedido)]],
          startY: y,
          margin: { left: 2, right: 2, top: margenArriba, bottom: margenAbajo },
          theme: 'plain',
          styles: { fontSize: 8, cellPadding: 0.15 },
          headStyles: { fontStyle: 'bold', fontSize: 8, halign: 'center', textColor: 0 },
          footStyles: { fontStyle: 'bold', fontSize: 8, halign: 'right', textColor: 0 },
          columnStyles: {
            0: { cellWidth: 2.2, halign: 'center' },
            1: { cellWidth: 2.2, halign: 'center' },
            2: { cellWidth: 3 },
            3: { cellWidth: 4.6, halign: 'right' },
            4: { cellWidth: 5, halign: 'right' }
          },
          didDrawCell: bordesGuion
        })
        y = (docConTabla.lastAutoTable?.finalY ?? y) + 0.9
        if (indice === pedidos.length - 1 && pedidos.length > 1) {
          if (y + 0.6 > limiteAbajo) { doc.addPage(); y = margenArriba }
          doc.setFontSize(8)
          doc.text(separador, 2, y)
        }
      })
      window.open(doc.output('bloburl').toString(), '_blank')
    } catch {
      setMsg('No se pudo generar el PDF.')
    } finally {
      setGenerandoPdf(false)
    }
  }

  const imprimirPendientes = () => void imprimirPedidos()

  const abrirEdicion = async (codigoPedido: number) => {
    const r = await buscarPedido(codigoPedido)
    if (r.exito && r.datos) { setPedidoParaEditar(r.datos); setEditarAbierto(true) }
    else setMsg(r.mensaje || 'No se pudo cargar el pedido para editar.')
  }

  const cerrarEdicion = () => {
    setEditarAbierto(false)
    setPedidoParaEditar(null)
  }

  const trasEditar = async () => {
    const codigo = pedidoParaEditar?.encabezado.codigoPedido
    cerrarEdicion()
    setAbierto(null)
    if (codigo) setDetalles(prev => { const n = { ...prev }; delete n[codigo]; return n })
    await cargar()
  }

  return (
    <div className="container-fluid">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h3 className="mb-0">Preparación de pedidos</h3>
        <button className="btn btn-outline-primary btn-sm" onClick={() => void imprimirPendientes()} disabled={generandoPdf || !items.length}>
          {generandoPdf ? 'Generando...' : 'Imprimir preparación/envíos'}
        </button>
      </div>
      {msg && <div className="alert alert-info py-2">{msg}</div>}
      <div className="table-responsive" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
        <table className="table table-sm table-hover align-middle">
          <thead className="table-light" style={{ position: 'sticky', top: 0, zIndex: 1 }}>
            <tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Entrega prog.</th><th>Unidades</th><th>Estado</th><th></th></tr>
          </thead>
          <tbody>
            {items.map(p => (
              <>
                <tr key={p.codigoPedido}>
                  <td>{p.codigoPedido}</td>
                  <td>{p.nombreCliente}</td>
                  <td>{new Date(p.fechaPedido).toLocaleString()}</td>
                  <td>{p.fechaEntregaProgramada ? new Date(p.fechaEntregaProgramada).toLocaleDateString() : ''}</td>
                  <td>{p.totalUnidades}</td>
                  <td>{p.nombreEstado}</td>
                  <td className="d-flex gap-2">
                    <button className="btn btn-sm btn-outline-secondary" onClick={() => void verDetalle(p.codigoPedido)}>
                      {abierto === p.codigoPedido ? 'Ocultar' : 'Ver productos'}
                    </button>
                    {p.codigoEstadoPedido === 2 && puedeEditar && <button className="btn btn-sm btn-outline-warning" onClick={() => void abrirEdicion(p.codigoPedido)}>Editar productos</button>}
                     {p.codigoEstadoPedido === 2 && <button className="btn btn-sm btn-primary" onClick={() => void confirmar(p.codigoPedido)}>Confirmar preparado</button>}
                     <button className="btn btn-sm btn-outline-secondary ms-1" onClick={() => void imprimirPedidos([p.codigoPedido])} disabled={generandoPdf}>Imprimir</button>
                  </td>
                </tr>
                {abierto === p.codigoPedido && (
                  <tr key={`${p.codigoPedido}-det`}>
                    <td colSpan={7} className="bg-light">
                      {cargandoDetalle === p.codigoPedido ? <div className="text-muted">Cargando productos...</div> : (
                        <table className="table table-sm mb-0">
                          <thead><tr><th>Producto</th><th className="text-end">Cantidad</th><th className="text-end">Precio</th><th>Faltante</th></tr></thead>
                          <tbody>
                            {(detalles[p.codigoPedido] || []).map(d => (
                              <tr key={d.codigoPedidoDetalle}>
                                <td data-label="Producto">{d.nombreProducto || `Producto ${d.codigoProducto}`}</td>
                                <td data-label="Cantidad" className="text-end">{d.cantidad}</td>
                                <td data-label="Precio" className="text-end">{Number(d.precioVenta).toFixed(2)}</td>
                                <td data-label="Faltante">{d.esFaltante ? <span className="badge text-bg-warning">Faltante</span> : <span className="badge text-bg-success">OK</span>}</td>
                              </tr>
                            ))}
                            {!detalles[p.codigoPedido]?.length && <tr><td colSpan={4} className="text-muted">Sin detalle</td></tr>}
                          </tbody>
                        </table>
                      )}
                    </td>
                  </tr>
                )}
              </>
            ))}
            {!items.length && <tr><td colSpan={7} className="text-muted">No hay pedidos en preparación</td></tr>}
          </tbody>
        </table>
      </div>

      {editarAbierto && pedidoParaEditar && (
        <CrearPedidoModal
          codigoCliente={pedidoParaEditar.encabezado.codigoCliente}
          nombreCliente={pedidoParaEditar.encabezado.nombreCliente}
          pedidoExistente={pedidoParaEditar}
          onClose={cerrarEdicion}
          onExito={() => void trasEditar()}
        />
      )}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useState } from 'react'
import { isAxiosError } from 'axios'
import { jsPDF } from 'jspdf'
import autoTable, { type CellHookData } from 'jspdf-autotable'
import { asignarDespacho, confirmarCargaDespacho, consultarRepartidores, desasignarDespacho, obtenerCarga } from '../services/operacionesPedidoService'
import { buscarPedido, obtenerProductosConStock } from '../services/pedidosService'
import type { PedidoOperacion, LineaNoDespachada } from '../interfaces/OperacionesPedido'
import type { PedidoDetalle } from '../interfaces/PedidoConsulta'
import type { PedidoBuscar } from '../interfaces/PedidoBuscar'
import type { RepartidorConsulta } from '../interfaces/RepartidorConsulta'
import { useConfirm } from '../hooks/useConfirm'
import { ConfirmModal } from '../components/ConfirmModal'
import { formatoFecha, formatoQuetzales } from '../utils/formato'
import { formatCantidad } from '../utils/cantidad'

export default function DespachoCargaPage() {
  const [items, setItems] = useState<PedidoOperacion[]>([])
  const [sel, setSel] = useState<number[]>([])
  const [rep, setRep] = useState(0)
  const [repartidores, setRepartidores] = useState<RepartidorConsulta[]>([])
  const [msg, setMsg] = useState('')
  const [detalles, setDetalles] = useState<Record<number, PedidoDetalle[]>>({})
  const [abierto, setAbierto] = useState<number | null>(null)
  const [cargandoDetalle, setCargandoDetalle] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [generandoPdf, setGenerandoPdf] = useState(false)
  const [seleccionadosImpresion, setSeleccionadosImpresion] = useState<number[]>([])
  const [filtroVendedor, setFiltroVendedor] = useState(0)
  const { abierto: confirmAbierto, mensaje: confirmMensaje, confirmar: confirmarAccion, ejecutar: ejecutarConfirmar, cancelar: cancelarConfirmar } = useConfirm()

  const cargar = useCallback(async () => {
    const r = await obtenerCarga()
    if (r.exito && r.datos) setItems(r.datos)
    else setMsg(r.mensaje || 'Error al cargar pedidos')
  }, [])

  useEffect(() => { void cargar() }, [cargar])
  useEffect(() => {
    const cargarRepartidores = async () => {
      const r = await consultarRepartidores()
      if (r.exito && r.datos) setRepartidores(r.datos.filter(x => x.estado))
    }
    void cargarRepartidores()
  }, [])

  const toggle = (id: number) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])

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

  const asignar = async () => {
    setOcupado(true)
    try {
      const r = await asignarDespacho({ codigoRepartidor: rep, pedidos: sel })
      setMsg(r.mensaje || '')
      if (r.exito) setSel([])
      await cargar()
    } finally { setOcupado(false) }
  }

  const desasignarUno = (codigoPedido: number, nombreCliente: string) => {
    confirmarAccion(`¿Desasignar el pedido #${codigoPedido} (${nombreCliente})? Volverá a estado "Preparado".`, async () => {
      const r = await desasignarDespacho([codigoPedido])
      setMsg(r.mensaje || '')
      if (r.exito) await cargar()
    })
  }

  const confirmarCarga = async (codigoDespacho: number) => {
    setOcupado(true)
    try {
      const r = await confirmarCargaDespacho(codigoDespacho)
      if (r.exito && r.datos) {
        const d = r.datos
        let mensaje = `Carga confirmada. Pedidos cargados: ${d.pedidosCargados}`
        if (d.pedidosSinStock > 0) mensaje += `, Pedidos sin stock: ${d.pedidosSinStock}`
        if (d.lineasExcluidas > 0) mensaje += `, Líneas excluidas: ${d.lineasExcluidas}`
        setMsg(mensaje)

        if (d.lineasNoDespachadas.length > 0) {
          const lineasPorPedido = d.lineasNoDespachadas.reduce((acc: Record<number, LineaNoDespachada[]>, l) => {
            if (!acc[l.codigoPedido]) acc[l.codigoPedido] = []
            acc[l.codigoPedido].push(l)
            return acc
          }, {})

          let detalleMsg = '\n\nDetalle de líneas no despachadas:\n'
          for (const [pedido, lineas] of Object.entries(lineasPorPedido)) {
            detalleMsg += `Pedido ${pedido}:\n`
            for (const l of lineas) {
              detalleMsg += `  - ${l.nombre} (req: ${l.cantidadRequerida}, stock: ${l.stockFisicoDisponible}) [${l.motivo}]\n`
            }
          }
          setMsg(prev => prev + detalleMsg)
        }
      } else {
        setMsg(r.mensaje || 'Error al confirmar carga')
      }
      await cargar()
    } catch (error: any) {
      setMsg(isAxiosError(error) && error.response?.data?.mensaje
        ? error.response.data.mensaje
        : 'No se pudo confirmar la carga.')
    } finally { setOcupado(false) }
  }

const formatoHora = (valor: string) =>
  new Date(valor).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit' })

const nombreCorto = (nombre?: string | null) => {
  const partes = (nombre || '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return '-'
  if (partes.length === 1) return partes[0]
  if (partes.length === 2) return `${partes[0]} ${partes[1]}`
  return `${partes[0]} ${partes[2]}`
}

  const toggleImpresion = (id: number) => setSeleccionadosImpresion(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])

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

      const doc = new jsPDF({ orientation: 'landscape', unit: 'cm', format: [13.97, 21.59] })
      const docConTabla = doc as typeof doc & { lastAutoTable?: { finalY: number } }
      doc.setFont('helvetica', 'normal')
      const margenArriba = 0.8
      const margenAbajo = 0.8
      const lineaInferior = (data: CellHookData) => {
        const { cell } = data
        doc.setDrawColor(180)
        doc.setLineWidth(0.02)
        doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height)
      }
      let y = margenArriba

      pedidos.forEach((pedido, index) => {
        if (index > 0) { doc.addPage(); y = margenArriba }
        const h = pedido.encabezado

        const agrupado = new Map<number, { nombre: string; unidadesCaja: number; cantidad: number; precio: number }>()
        for (const d of (pedido.detalle || [])) {
          const unidadesCaja = d.unidadesCaja || unidadesPorProducto.get(d.codigoProducto) || 0
          const cantidadLinea = d.cantidadEntregada ?? d.cantidad
          const actual = agrupado.get(d.codigoProducto)
          if (actual) { actual.cantidad += cantidadLinea }
          else {
            agrupado.set(d.codigoProducto, { nombre: d.nombreProducto || `Producto ${d.codigoProducto}`, unidadesCaja, cantidad: cantidadLinea, precio: Number(d.precioVenta) })
          }
        }
        const filas = Array.from(agrupado.values()).map(d => {
          const esCaja = d.unidadesCaja > 1 && d.cantidad >= d.unidadesCaja && d.cantidad % d.unidadesCaja === 0
          const cantidad = esCaja ? d.cantidad / d.unidadesCaja : d.cantidad
          return [String(cantidad), esCaja ? 'Caja' : 'Unidad', d.nombre, formatoQuetzales(d.precio), formatoQuetzales(d.cantidad * d.precio)]
        })
        const totalPedido = Array.from(agrupado.values()).reduce((acc, d) => acc + (d.cantidad * d.precio), 0)

        doc.setFont('helvetica', 'normal')
        doc.setFontSize(10)
        const itemLista = lista.find(x => x.codigoPedido === h.codigoPedido)
        const vendedor = nombreCorto(h.nombreVendedor || itemLista?.nombreVendedor)
        const codigoVendedor = h.codigoEmpleado || itemLista?.codigoEmpleado || ''
        doc.text(`Fecha: ${formatoFecha(h.fechaPedido)}`, 1.2, y + 0.5)
        doc.text(`Cliente: ${h.nombreCliente || '-'}`, 1.2, y + 1.0)
        doc.text(`Dirección: ${h.direccion || '-'}`, 1.2, y + 1.5)
        doc.text(`NIT: ${h.nit || '-'}`, 1.2, y + 2.0)
        doc.text(`Pedido: ${h.codigoPedido}`, 20.39, y + 0.5, { align: 'right' })
        doc.text(`Hora: ${formatoHora(h.fechaPedido)}`, 20.39, y + 1.0, { align: 'right' })
        doc.text(`Vendedor: ${codigoVendedor} ${vendedor}`.trim(), 20.39, y + 1.5, { align: 'right' })
        y += 2.6

        autoTable(doc, {
          head: [['Cant.', 'Medida', 'Descripción', 'Precio', 'Total']],
          body: filas,
          foot: [['', '', '', 'TOTAL', formatoQuetzales(totalPedido)]],
          startY: y,
          margin: { left: 1.2, right: 1.2, top: margenArriba, bottom: margenAbajo },
          theme: 'plain',
          showHead: 'everyPage',
          styles: { fontSize: 7, cellPadding: 0.06, lineColor: [180, 180, 180], lineWidth: 0, overflow: 'linebreak' },
          headStyles: { fontStyle: 'bold', fontSize: 7, halign: 'center', textColor: 0 },
          footStyles: { fontStyle: 'bold', fontSize: 7, halign: 'right', textColor: 0 },
          columnStyles: { 0: { cellWidth: 1.2, halign: 'center' }, 1: { cellWidth: 1.5, halign: 'center' }, 2: { cellWidth: 10.8 }, 3: { cellWidth: 2.8, halign: 'right' }, 4: { cellWidth: 2.89, halign: 'right' } },
          didDrawCell: lineaInferior
        })
        y = (docConTabla.lastAutoTable?.finalY ?? y) + 0.5
      })
      window.open(doc.output('bloburl').toString(), '_blank')
    } catch {
      setMsg('No se pudo generar el PDF.')
    } finally {
      setGenerandoPdf(false)
    }
  }

  const imprimirNotaCarga = (codigos?: number[]) => {
    const lista = codigos?.length ? items.filter(p => codigos.includes(p.codigoPedido)) : items
    if (!lista.length) { setMsg('No hay pedidos para imprimir la nota de carga.'); return }
    const doc = new jsPDF({ unit: 'cm', format: 'letter' })
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(14)
    doc.text('NOTA DE CARGA', 10.8, 2, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.text(`Fecha: ${new Date().toLocaleDateString('es-GT')}`, 2, 2.8)
    doc.text(`Total pedidos: ${lista.length}`, 2, 3.2)
    const filas = lista.map(p => [p.nombreCliente || '-', formatoQuetzales(p.totalVenta)])
    const total = lista.reduce((acc, p) => acc + Number(p.totalVenta || 0), 0)
    autoTable(doc, {
      head: [['Cliente', 'Total del pedido']],
      body: filas,
      foot: [['TOTAL', formatoQuetzales(total)]],
      startY: 3.6,
      margin: { left: 2, right: 2 },
      theme: 'plain',
      styles: { fontSize: 10, cellPadding: 0.2 },
      headStyles: { fontStyle: 'bold', fontSize: 10, halign: 'left', textColor: 0 },
      footStyles: { fontStyle: 'bold', fontSize: 10, halign: 'right', textColor: 0 },
      columnStyles: { 0: { cellWidth: 11 }, 1: { cellWidth: 6, halign: 'right' } },
      didDrawCell: (data) => {
        const { cell } = data
        doc.setDrawColor(150)
        doc.setLineWidth(0.02)
        doc.line(cell.x, cell.y, cell.x + cell.width, cell.y)
        doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height)
      }
    })
    window.open(doc.output('bloburl').toString(), '_blank')
  }

  const abrirImpresion = (titulo: string, html: string, ticket = false) => {
    const w = window.open('', '_blank', 'width=1000,height=800')
    if (!w) { setMsg('Permite ventanas emergentes para imprimir.'); return }
    const estilo = ticket ? `
        @page{size:80mm auto;margin:3mm}
        body{font-family:Arial,sans-serif;margin:0;color:#111;width:74mm;font-size:11px}
        h1,h2,h3{margin:0 0 4px;font-size:13px}
        table{width:100%;border-collapse:collapse;margin:4px 0 8px}
        th,td{border-bottom:1px dashed #999;padding:2px 0;font-size:10px;vertical-align:top}
        th{font-weight:bold}
        .muted{color:#333;font-size:10px;margin-bottom:4px}
        .pedido{page-break-inside:avoid;border-top:1px dashed #333;padding-top:6px;margin-bottom:8px}
        .tot{font-size:12px;font-weight:bold;text-align:right;margin-top:4px}
        .noprint{margin-bottom:8px}
        @media print{.noprint{display:none} body{width:74mm}}
    ` : `
        @page{size:letter;margin:12mm}
        body{font-family:Arial,sans-serif;margin:24px;color:#111}
        h1,h2,h3{margin:0 0 8px} table{width:100%;border-collapse:collapse;margin:8px 0 16px}
        th,td{border:1px solid #ccc;padding:6px;font-size:12px;vertical-align:top} th{background:#f5f5f5}
        .muted{color:#555;font-size:12px} .pedido{page-break-inside:avoid;border:1px solid #ddd;padding:12px;margin-bottom:16px}
        .tot{font-size:14px;font-weight:bold;text-align:right} .noprint{margin-bottom:12px}
        @media print{.noprint{display:none} body{margin:0}}
    `
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${titulo}</title>
      <style>${estilo}</style></head><body>
      <div class="noprint"><button onclick="window.print()">Imprimir</button> <small>${ticket ? 'Formato ticket 80mm' : 'Formato carta'}</small></div>
      ${html}</body></html>`)
    w.document.close()
  }

  const imprimirHojaRuta = async (g: { nombreRepartidor: string; codigoDespacho?: number | null; pedidos: PedidoOperacion[] }, ticket = false) => {
    setOcupado(true)
    try {
      const total = g.pedidos.reduce((a, p) => a + Number(p.totalVenta || 0), 0)
      const filas = g.pedidos.map(p => `<tr><td>${p.nombreCliente}</td><td style="text-align:right">Q ${Number(p.totalVenta || 0).toFixed(2)}</td></tr>`).join('')
      abrirImpresion('Hoja de ruta', `
        <h2>Hoja de ruta</h2>
        <div class="muted">Repartidor: ${g.nombreRepartidor} ${g.codigoDespacho ? `| Despacho: ${g.codigoDespacho}` : ''} | Fecha: ${new Date().toLocaleString()}</div>
        <table><thead><tr><th>Cliente</th><th style="${ticket ? 'width:70px' : 'width:160px'};text-align:right">Total</th></tr></thead><tbody>${filas}</tbody></table>
        <div class="tot">Total ruta: Q ${total.toFixed(2)}</div>`, ticket)
    } finally { setOcupado(false) }
  }

  const vendedores = useMemo(() => {
    const m = new Map<number, string>()
    for (const p of items) if (p.codigoEmpleado) m.set(p.codigoEmpleado, p.nombreVendedor || `Empleado ${p.codigoEmpleado}`)
    return Array.from(m.entries()).map(([codigoEmpleado, nombre]) => ({ codigoEmpleado, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre))
  }, [items])

  const itemsFiltrados = useMemo(() => filtroVendedor ? items.filter(p => p.codigoEmpleado === filtroVendedor) : items, [items, filtroVendedor])

  const grupos = useMemo(() => {
    const m = new Map<string, { key: string; codigoDespacho?: number | null; estadoDespacho?: string; codigoRepartidor?: number | null; nombreRepartidor: string; pedidos: PedidoOperacion[] }>()
    for (const p of itemsFiltrados) {
      const key = p.codigoDespacho ? `d-${p.codigoDespacho}` : p.codigoRepartidor ? `r-${p.codigoRepartidor}` : 'sin'
      const actual = m.get(key) || 
      { key, codigoDespacho: p.codigoDespacho, estadoDespacho: p.estadoDespacho, codigoRepartidor: p.codigoRepartidor, nombreRepartidor: p.nombreRepartidor || (p.codigoRepartidor ? `Repartidor ${p.codigoRepartidor}` : 'Sin asignar'), pedidos: [] }
      actual.pedidos.push(p)
      m.set(key, actual)
    }
    return Array.from(m.values()).sort((a, b) => (a.codigoRepartidor || 999999) - (b.codigoRepartidor || 999999))
  }, [itemsFiltrados])

  const sinAsignar = itemsFiltrados.filter(p => p.codigoEstadoPedido === 3 && !p.codigoRepartidor)

  return (
    <div className="container-fluid">
      <h3>Despacho / Carga</h3>
      {msg && <div className="alert alert-info py-2">{msg}</div>}

      <div className="card mb-3">
        <div className="card-body d-flex gap-2 align-items-end flex-wrap">
          <div>
            <label className="form-label mb-1">Repartidor</label>
            <select className="form-select" style={{ minWidth: 280 }} value={rep || ''} onChange=
            {e => setRep(Number(e.target.value))}>
              <option value="">Seleccione repartidor...</option>
              {repartidores.map(r => <option key={r.codigoRepartidor} value=
              {r.codigoRepartidor}>{r.nombreEmpleado}</option>)}
            </select>
          </div>
          <button className="btn btn-primary" onClick=
          {() => void asignar()} disabled={ocupado || !rep || sel.length === 0}>Asignar pedidos</button>
          <span className="text-muted small">
            Selecciona pedidos preparados sin repartidor. La carga se confirma despues.</span>
        </div>
      </div>

      <div className="d-flex gap-2 flex-wrap mb-3 align-items-end">
        <div>
          <label className="form-label mb-1 small">Vendedor</label>
          <select className="form-select form-select-sm" style={{ minWidth: 220 }} value={filtroVendedor || ''} onChange={e => setFiltroVendedor(Number(e.target.value))}>
            <option value="">Todos los vendedores</option>
            {vendedores.map(v => <option key={v.codigoEmpleado} value={v.codigoEmpleado}>{v.nombre}</option>)}
          </select>
        </div>
        <button className="btn btn-outline-primary btn-sm" onClick={() => void imprimirPedidos(seleccionadosImpresion.length ? seleccionadosImpresion : undefined)} disabled={generandoPdf || !itemsFiltrados.length}>
          {generandoPdf ? 'Generando...' : `Imprimir pedidos${seleccionadosImpresion.length ? ` (${seleccionadosImpresion.length})` : ''}`}
        </button>
        <button className="btn btn-outline-dark btn-sm" onClick={() => imprimirNotaCarga(seleccionadosImpresion.length ? seleccionadosImpresion : undefined)} disabled={!itemsFiltrados.length}>
          Nota de carga{seleccionadosImpresion.length ? ` (${seleccionadosImpresion.length})` : ''}
        </button>
        {seleccionadosImpresion.length > 0 && (
          <button className="btn btn-outline-secondary btn-sm" onClick={() => setSeleccionadosImpresion([])}>Limpiar selección</button>
        )}
        <span className="text-muted small ms-auto">Pedidos: {itemsFiltrados.length}</span>
      </div>

      {grupos.map(g => (
        <div className="card mb-3" key={g.key}>
          <div className="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
            <div>
              <strong>{g.nombreRepartidor}</strong>
              {g.codigoDespacho ? <span className="ms-2 badge text-bg-secondary">Despacho {g.codigoDespacho}

              </span> : null}
              {g.estadoDespacho ? <span className="ms-2 badge text-bg-info">{g.estadoDespacho}

              </span> : <span className="ms-2 badge text-bg-warning">SIN ASIGNAR</span>}
            </div>
            <div className="d-flex gap-2 flex-wrap">
              {g.key !== 'sin' && <button className="btn btn-sm btn-outline-dark" style={{ minWidth: 130 }} disabled={ocupado} onClick=
              {() => void imprimirHojaRuta(g, false)}>Hoja ruta carta</button>}
              {g.key !== 'sin' && <button className="btn btn-sm btn-outline-dark" style={{ minWidth: 130 }} disabled={ocupado} onClick=
              {() => void imprimirHojaRuta(g, true)}>Hoja ruta ticket</button>}
              <button className="btn btn-sm btn-outline-primary" style={{ minWidth: 130 }} disabled={generandoPdf} onClick={() => void imprimirPedidos(g.pedidos.map(p => p.codigoPedido))}>Imprimir pedidos</button>
              <button className="btn btn-sm btn-outline-secondary" style={{ minWidth: 130 }} disabled={!g.pedidos.length} onClick={() => imprimirNotaCarga(g.pedidos.map(p => p.codigoPedido))}>Nota de carga</button>
              {g.codigoDespacho && g.estadoDespacho === 'PLANIFICADO' && (
                <button className="btn btn-sm btn-success" style={{ minWidth: 130 }} disabled={ocupado} onClick={() => 
                  void confirmarCarga(g.codigoDespacho!)}>Confirmar carga</button>
              )}
            </div>
          </div>
          <div className="table-responsive" style={{ maxHeight: '45vh', overflowY: 'auto' }}>
            <table className="table table-sm align-middle mb-0">
              <thead className="table-light" style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                <tr><th title="Seleccionar para imprimir/nota de carga">Imp.</th><th></th><th>Pedido</th><th>Cliente</th><th>Vendedor</th><th>Direccion</th><th>Entrega</th>
                <th className="text-end">Unidades</th><th className="text-end">Total</th>
                <th>Estado</th><th></th><th></th></tr>
              </thead>
              <tbody>
                {g.pedidos.map(p => (
                  <>
                    <tr key={p.codigoPedido}>
                      <td><input type="checkbox" checked={seleccionadosImpresion.includes(p.codigoPedido)} onChange={() => toggleImpresion(p.codigoPedido)} title="Seleccionar para imprimir / nota de carga" /></td>
                      <td>{p.codigoEstadoPedido === 3 && !p.codigoRepartidor ? 
                        <input type="checkbox" checked={sel.includes(p.codigoPedido)} onChange={() =>
                         toggle(p.codigoPedido)} /> : null}</td>
                      <td>{p.codigoPedido}</td>
                      <td>{p.nombreCliente}</td>
                      <td className="small">{p.nombreVendedor || '-'}</td>
                      <td className="small">{p.direccion}</td>
                      <td>{p.fechaEntregaProgramada ? new Date(p.fechaEntregaProgramada).toLocaleDateString() : ''}

                      </td>
                      <td className="text-end">{p.totalUnidades}</td>
                      <td className="text-end">Q {Number(p.totalVenta).toFixed(2)}</td>
                      <td>{p.nombreEstado}</td>
                      <td><button className="btn btn-sm btn-outline-secondary" onClick={() => 
                        void verDetalle(p.codigoPedido)}>{abierto === p.codigoPedido ? 'Ocultar' : 'Productos'}
                        </button></td>
                      <td>{p.codigoRepartidor ? (
                        <button className="btn btn-sm btn-outline-danger" disabled={ocupado} onClick={() => void desasignarUno(p.codigoPedido, p.nombreCliente)}>
                          Desasignar
                        </button>
                      ) : null}</td>
                    </tr>
                    {abierto === p.codigoPedido && (
                      <tr key={`${p.codigoPedido}-det`}><td colSpan={12} className="bg-light p-0">
                        <div style={{ position: 'relative', zIndex: 0, padding: '.5rem' }}>
                        {cargandoDetalle === p.codigoPedido ? <div className="text-muted">Cargando...</div> : (
                          <table className="table table-sm mb-0"><thead><tr><th>Producto</th><th className="text-end">Cantidad</th><th className="text-end">Precio</th><th>Faltante</th></tr></thead><tbody>
                            {(detalles[p.codigoPedido] || []).map(d => <tr key={d.codigoPedidoDetalle}><td data-label="Producto">{d.nombreProducto || `Producto ${d.codigoProducto}`}</td><td data-label="Cantidad" className="text-end">{formatCantidad(d.cantidad, d.unidadesCaja)}</td><td data-label="Precio" className="text-end">{Number(d.precioVenta).toFixed(2)}</td><td data-label="Faltante">{d.esFaltante ? <span className="badge text-bg-warning">Faltante</span> : 'OK'}</td></tr>)}
                            {!detalles[p.codigoPedido]?.length && <tr><td colSpan={4} className="text-muted">Sin detalle</td></tr>}
                          </tbody></table>
                        )}
                        </div>
                      </td></tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {!items.length && <div className="text-muted">No hay pedidos preparados/cargados.</div>}
      {!!sinAsignar.length && <div className="text-muted small">Pedidos preparados sin asignar: {sinAsignar.length}</div>}
      <ConfirmModal abierto={confirmAbierto} mensaje={confirmMensaje} onConfirmar={ejecutarConfirmar} onCancelar={cancelarConfirmar} />
    </div>
  )
}




import { useEffect, useState } from 'react'
import { Navigation } from 'lucide-react'
import { jsPDF } from 'jspdf'
import autoTable, { type CellHookData } from 'jspdf-autotable'
import { consultarRepartidores, marcarEntregado, obtenerMiRepartidor, obtenerMisEntregas, registrarDevolucion, registrarRechazo, revertirAEntregado } from '../services/operacionesPedidoService'
import { buscarPedido } from '../services/pedidosService'
import { consultarMotivosNoVisita } from '../services/motivoNoVisitaServices'
import type { PedidoOperacion } from '../interfaces/OperacionesPedido'
import type { PedidoDetalle } from '../interfaces/PedidoConsulta'
import type { MotivoNoVisitaConsulta } from '../interfaces/MotivoNoVisitaConsulta'
import type { RepartidorConsulta } from '../interfaces/RepartidorConsulta'
import { formatCantidad } from '../utils/cantidad'
import { formatoFecha, formatoQuetzales } from '../utils/formato'

type ResumenRep = { repartidor: RepartidorConsulta; pendientes: number; entregados: number; rechazados: number; total: number; error?: string }

const mensajeError = (error: unknown, fallback: string) => {
  if (typeof error !== 'object' || error === null) return fallback
  const e = error as { response?: { data?: { mensaje?: string } }; message?: string }
  return e.response?.data?.mensaje || e.message || fallback
}

const nombreCorto = (nombre?: string | null) => {
  const partes = (nombre || '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return '-'
  if (partes.length === 1) return partes[0]
  if (partes.length === 2) return `${partes[0]} ${partes[1]}`
  return `${partes[0]} ${partes[2]}`
}

export default function MisEntregasPage() {
  const [items, setItems] = useState<PedidoOperacion[]>([])
  const [msg, setMsg] = useState('')
  const [codigoRepartidor, setCodigoRepartidor] = useState<number | null>(null)
  const [esAdmin, setEsAdmin] = useState(false)
  const [repartidores, setRepartidores] = useState<ResumenRep[]>([])
  const [cargando, setCargando] = useState(true)
  const [detalles, setDetalles] = useState<Record<number, PedidoDetalle[]>>({})
  const [cargandoDetalle, setCargandoDetalle] = useState<number | null>(null)
  const [motivos, setMotivos] = useState<MotivoNoVisitaConsulta[]>([])
  const [rechazo, setRechazo] = useState<{ codigoPedido: number; motivoSel: string; otro: string } | null>(null)
  const [devolucion, setDevolucion] = useState<{ codigoPedido: number; motivoSel: string; otro: string; cantidades: Record<number, number>; modos: Record<number, 'UNIDAD' | 'CAJA'> } | null>(null)
  const [procesando, setProcesando] = useState<number | null>(null)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null)
  const [pdfPreviewTitulo, setPdfPreviewTitulo] = useState('')

  const cargar = async (codRep?: number | null) => {
    const c = codRep ?? codigoRepartidor
    if (!c) { setItems([]); return }
    setCargando(true)
    try {
      const r = await obtenerMisEntregas(c)
      if (r.exito && r.datos) {
        setItems(r.datos)
        const detallesArr = await Promise.all(r.datos.map(async p => {
          try { const d = await buscarPedido(p.codigoPedido); return d.exito && d.datos ? [p.codigoPedido, d.datos.detalle || []] as const : null } catch { return null }
        }))
        setDetalles(prev => {
          const n = { ...prev }
          for (const x of detallesArr) if (x) n[x[0]] = x[1]
          return n
        })
      }
      else { setItems([]); setMsg(r.mensaje || 'No se pudieron cargar entregas.') }
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'Error cargando entregas.') }
    finally { setCargando(false) }
  }

  const cargarRepartidores = async () => {
    setCargando(true)
    try {
      const rr = await consultarRepartidores()
      if (!rr.exito) { setMsg(rr.mensaje || 'No se pudieron cargar repartidores.'); setRepartidores([]); return }
      const reps = (rr.datos || []).filter(r => r.estado)
      const resumen = await Promise.all(reps.map(async rep => {
        try {
          const r = await obtenerMisEntregas(rep.codigoRepartidor)
          if (!r.exito) return { repartidor: rep, pendientes: 0, entregados: 0, rechazados: 0, total: 0, error: r.mensaje }
          const list = r.datos || []
          return { repartidor: rep, pendientes: list.filter(x => x.codigoEstadoPedido === 4).length, entregados: list.filter(x => x.codigoEstadoPedido === 7).length, rechazados: list.filter(x => x.codigoEstadoPedido === 6).length, total: list.length }
        } catch (e: any) { return { repartidor: rep, pendientes: 0, entregados: 0, rechazados: 0, total: 0, error: e?.response?.data?.mensaje || e?.message } }
      }))
      const errores = resumen.map(r => r.error).filter(Boolean)
      if (errores.length) setMsg(`Aviso: ${errores[0]}`)
      setRepartidores(resumen)
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudieron cargar repartidores.') }
    finally { setCargando(false) }
  }

  useEffect(() => () => { if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl) }, [pdfPreviewUrl])

  useEffect(() => {
    void (async () => {
      try {
        const [r, m] = await Promise.all([obtenerMiRepartidor(), consultarMotivosNoVisita()])
        if (m.exito && m.datos) setMotivos(m.datos.filter(x => x.estado))
        const mi = r.exito ? (r.datos ?? null) : null
        const rol = (localStorage.getItem('nombreRol') || '').toLowerCase()
        const admin = rol === 'admin' || rol === 'administradores'
        setEsAdmin(admin)
        if (!admin && mi) {
          setCodigoRepartidor(mi)
          await cargar(mi)
        } else if (admin) {
          await cargarRepartidores()
        } else {
          setMsg('Tu usuario no tiene repartidor asociado.')
        }
      } catch (e: any) {
        const rol = (localStorage.getItem('nombreRol') || '').toLowerCase()
        const admin = rol === 'admin' || rol === 'administradores'
        setEsAdmin(admin)
        setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo identificar el repartidor.')
        if (admin) { await cargarRepartidores() }
      }
      finally { setCargando(false) }
    })()
  }, [])

  const seleccionarRepartidor = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const cod = Number(e.target.value)
    if (!cod || Number.isNaN(cod)) { setCodigoRepartidor(null); setItems([]); setDetalles({}); setMsg(''); return }
    setCodigoRepartidor(cod)
    setDetalles({})
    setMsg('')
    void cargar(cod)
  }

  const abrirPreviewPdf = (doc: jsPDF, titulo: string) => {
    if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl)
    setPdfPreviewUrl(doc.output('bloburl').toString())
    setPdfPreviewTitulo(titulo)
  }

  const verDetalle = async (codigoPedido: number) => {
    setCargandoDetalle(codigoPedido); setMsg('')
    try {
      let det = detalles[codigoPedido]
      let enc = items.find(x => x.codigoPedido === codigoPedido)
      const r = await buscarPedido(codigoPedido)
      if (r.exito && r.datos) {
        det = det || r.datos.detalle || []
        enc = { ...enc, ...r.datos.encabezado } as PedidoOperacion
        if (!detalles[codigoPedido]) setDetalles(prev => ({ ...prev, [codigoPedido]: r.datos!.detalle || [] }))
      } else if (!det) {
        setMsg(r.mensaje || 'No se pudo cargar el detalle.'); return
      }
      const p = enc
      const doc = new jsPDF({ orientation: 'landscape', unit: 'cm', format: [13.97, 21.59] })
      const docConTabla = doc as typeof doc & { lastAutoTable?: { finalY: number } }
      const margenArriba = 0.8
      const margenAbajo = 0.8
      const lineaInferior = (data: CellHookData) => { const { cell } = data; doc.setDrawColor(180); doc.setLineWidth(0.02); doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height) }
      let y = margenArriba
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
      doc.text(`Fecha: ${formatoFecha(p?.fechaPedido || null)}`, 1.5, y + 0.6)
      doc.text(`Nombre: ${p?.nombreCliente || '-'}`, 1.5, y + 1.2)
      doc.text(`Direccion: ${p?.direccion || '-'}`, 1.5, y + 1.8)
      doc.text(`Pedido numero: ${codigoPedido}`, 20, y + 0.6, { align: 'right' })
      doc.text(`Vendedor: ${(p?.codigoEmpleado ? `${p.codigoEmpleado} ` : '')}${nombreCorto(p?.nombreVendedor)}`.trim(), 20, y + 1.2, { align: 'right' })
      y += 2.6
      const filas = (det || []).map(d => {
        const dev = Number(d.cantidadDevuelta || 0) + Number(d.cantidadRechazada || 0)
        const ent = Math.max(0, Number(d.cantidad || 0) - dev)
        const factor = Number(d.unidadesCaja || 0)
        const fmt = (n: number) => factor > 1 && n > 0 && n % factor === 0 ? `${n / factor} caja${n / factor === 1 ? '' : 's'}` : `${n} ud.`
        return [fmt(Number(d.cantidad || 0)), fmt(ent), d.nombreProducto || `Producto ${d.codigoProducto}`, formatoQuetzales(Number(d.precioVenta || 0)), formatoQuetzales(ent * Number(d.precioVenta || 0))]
      })
      const total = (det || []).reduce((a, d) => a + (Math.max(0, Number(d.cantidad || 0) - Number(d.cantidadDevuelta || 0) - Number(d.cantidadRechazada || 0)) * Number(d.precioVenta || 0)), 0)
      autoTable(doc, { head: [['Pedido', 'Entregado', 'Descripcion', 'Precio', 'Total']], body: filas, foot: [['', '', '', 'TOTAL', formatoQuetzales(total)]], startY: y, margin: { left: 0.5, right: 0.5, top: margenArriba, bottom: margenAbajo }, theme: 'plain', showHead: 'everyPage', styles: { fontSize: 7, cellPadding: 0.08, lineColor: [180, 180, 180], lineWidth: 0, overflow: 'linebreak' }, headStyles: { fontStyle: 'bold', fontSize: 7, halign: 'center', textColor: 0 }, footStyles: { fontStyle: 'bold', fontSize: 7, halign: 'right', textColor: 0 }, columnStyles: { 0: { cellWidth: 2.2, halign: 'center' }, 1: { cellWidth: 2.2, halign: 'center' }, 2: { cellWidth: 8.0 }, 3: { cellWidth: 4.0, halign: 'right' }, 4: { cellWidth: 4.19, halign: 'right' } }, didDrawCell: lineaInferior })
      y = docConTabla.lastAutoTable?.finalY ?? y
      void y
      abrirPreviewPdf(doc, `Pedido #${codigoPedido}`)
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo cargar el detalle.') }
    finally { setCargandoDetalle(null) }
  }

  const entregar = async (codigoPedido: number) => {
    setProcesando(codigoPedido); setMsg('')
    try {
      const r = await marcarEntregado(codigoPedido)
      setMsg(r.exito ? `Pedido #${codigoPedido} marcado como entregado.` : (r.mensaje || 'No se pudo marcar entregado.'))
      if (r.exito) await cargar()
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo marcar entregado.') }
    finally { setProcesando(null) }
  }

  const revertir = async (codigoPedido: number) => {
    setProcesando(codigoPedido); setMsg('')
    try {
      const r = await revertirAEntregado(codigoPedido)
      setMsg(r.exito ? `Pedido #${codigoPedido} marcado como entregado.` : (r.mensaje || 'No se pudo cambiar el estado.'))
      if (r.exito) await cargar()
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo cambiar el estado.') }
    finally { setProcesando(null) }
  }

  const abrirRechazo = (codigoPedido: number) => { setRechazo({ codigoPedido, motivoSel: '', otro: '' }); setMsg('') }

  const confirmarRechazo = async () => {
    if (!rechazo) return
    const motivo = rechazo.motivoSel === '__otro__' ? rechazo.otro.trim() : rechazo.motivoSel.trim()
    if (!motivo) { setMsg('Selecciona un motivo de rechazo.'); return }
    setProcesando(rechazo.codigoPedido); setMsg('')
    try {
      const r = await registrarRechazo({ codigoPedido: rechazo.codigoPedido, motivo, esParcial: false, detalles: [] })
      setMsg(r.exito ? `Pedido #${rechazo.codigoPedido} rechazado.` : (r.mensaje || 'No se pudo registrar rechazo.'))
      if (r.exito) { setRechazo(null); await cargar() }
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo registrar rechazo.') }
    finally { setProcesando(null) }
  }

  const abrirDevolucion = async (codigoPedido: number) => {
    setMsg('')
    if (!detalles[codigoPedido]) {
      setCargandoDetalle(codigoPedido)
      try {
        const r = await buscarPedido(codigoPedido)
        if (r.exito && r.datos) setDetalles(prev => ({ ...prev, [codigoPedido]: r.datos!.detalle || [] }))
        else { setMsg(r.mensaje || 'No se pudo cargar el detalle.'); return }
      } catch (e: unknown) { setMsg(mensajeError(e, 'No se pudo cargar el detalle.')); return }
      finally { setCargandoDetalle(null) }
    }
    setDevolucion({ codigoPedido, motivoSel: '', otro: '', cantidades: {}, modos: {} })
  }

  const confirmarDevolucion = async () => {
    if (!devolucion) return
    const detalles = Object.entries(devolucion.cantidades)
      .map(([codigo, cantidad]) => ({ codigoPedidoDetalle: Number(codigo), cantidadDevuelta: Number(cantidad) }))
      .filter(d => d.cantidadDevuelta > 0)
    if (!detalles.length) { setMsg('Indica la cantidad devuelta de al menos un producto.'); return }
    const motivo = devolucion.motivoSel === '__otro__' ? devolucion.otro.trim() : devolucion.motivoSel.trim()
    if (!motivo) { setMsg('Selecciona un motivo de devolución para continuar.'); window.alert('Selecciona un motivo de devolución.'); return }
    setProcesando(devolucion.codigoPedido); setMsg('')
    try {
      const r = await registrarDevolucion({ codigoPedido: devolucion.codigoPedido, motivo, detalles })
      setMsg(r.exito ? `Devolución del pedido #${devolucion.codigoPedido} registrada.` : (r.mensaje || 'No se pudo registrar la devolución.'))
      if (r.exito) {
        setDevolucion(null)
        const actualizado = await buscarPedido(devolucion.codigoPedido)
        if (actualizado.exito && actualizado.datos) setDetalles(prev => ({ ...prev, [devolucion.codigoPedido]: actualizado.datos!.detalle || [] }))
        await cargar()
      }
    } catch (e: unknown) { setMsg(mensajeError(e, 'No se pudo registrar la devolución.')) }
    finally { setProcesando(null) }
  }

  const setCantidadDevolucion = (codigoPedidoDetalle: number, cantidad: number, maximo: number, factor = 1) => {
    const unidades = Math.max(0, Math.min(maximo, Math.floor(Number(cantidad || 0)) * factor))
    setDevolucion(d => d ? { ...d, cantidades: { ...d.cantidades, [codigoPedidoDetalle]: unidades } } : d)
  }

  const setModoDevolucion = (codigoPedidoDetalle: number, modo: 'UNIDAD' | 'CAJA') => {
    setDevolucion(d => d ? { ...d, modos: { ...d.modos, [codigoPedidoDetalle]: modo }, cantidades: { ...d.cantidades, [codigoPedidoDetalle]: 0 } } : d)
  }

  const totalPedido = (p: PedidoOperacion) => {
    const det = detalles[p.codigoPedido]
    if (!det) return Number(p.totalVenta || 0)
    return det.reduce((acc, d) => acc + (Math.max(0, Number(d.cantidad || 0) - Number(d.cantidadRechazada || 0) - Number(d.cantidadDevuelta || 0)) * Number(d.precioVenta || 0)), 0)
  }
  const totalDevueltoPedido = (p: PedidoOperacion) => {
    const det = detalles[p.codigoPedido]
    if (!det) return 0
    return det.reduce((acc, d) => acc + ((Number(d.cantidadRechazada || 0) + Number(d.cantidadDevuelta || 0)) * Number(d.precioVenta || 0)), 0)
  }
  const tieneDevolucionParcial = (p: PedidoOperacion) => (detalles[p.codigoPedido] || []).some(d => Number(d.cantidadDevuelta || 0) > 0 || Number(d.cantidadRechazada || 0) > 0) && (detalles[p.codigoPedido] || []).some(d => Math.max(0, Number(d.cantidad || 0) - Number(d.cantidadRechazada || 0) - Number(d.cantidadDevuelta || 0)) > 0)

  const pendientes = items.filter(p => p.codigoEstadoPedido === 4)
  const atendidos = items.filter(p => p.codigoEstadoPedido !== 4)
  const totalDevolucion = items.reduce((a, p) => a + totalDevueltoPedido(p), 0)
  const total = items.reduce((a, p) => a + totalPedido(p), 0)
  const totalLiquidacion = total + totalDevolucion

  const verEntregasRep = async (cod: number) => { setCodigoRepartidor(cod); setDetalles({}); setMsg(''); await cargar(cod) }
  const volverLista = async () => { setCodigoRepartidor(null); setItems([]); setDetalles({}); setMsg(''); await cargarRepartidores() }

  const renderFila = (p: PedidoOperacion) => (<>
    <tr key={p.codigoPedido}>
      <td data-label="Pedido">{p.codigoPedido}</td>
      <td data-label="Cliente">{p.nombreCliente}</td>
      <td data-label="Dirección">{p.direccion}</td>
      <td data-label="Ubicación">{p.latitud && p.longitud ? <a href={`https://waze.com/ul?ll=${p.latitud},${p.longitud}&navigate=yes`} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline-info" title="Navegar con Waze"><Navigation size={14} /></a> : ''}</td>
      <td data-label="Total" className="text-end">{formatoQuetzales(totalPedido(p))}{detalles[p.codigoPedido] && tieneDevolucionParcial(p) && <div className="small text-muted">Antes: {formatoQuetzales(Number(p.totalVenta || 0))}</div>}</td>
      <td data-label="Estado"><span className={`badge ${p.codigoEstadoPedido === 4 ? 'text-bg-warning' : p.codigoEstadoPedido === 7 ? 'text-bg-success' : p.codigoEstadoPedido === 6 ? 'text-bg-danger' : 'text-bg-secondary'}`}>{p.nombreEstado}</span></td>
      <td data-label="Detalle"><button className="btn btn-sm btn-outline-primary" disabled={cargandoDetalle === p.codigoPedido} onClick={() => void verDetalle(p.codigoPedido)}>{cargandoDetalle === p.codigoPedido ? 'Cargando...' : 'Detalle'}</button></td>
      <td data-label="Acción" className="col-acciones">
        {p.codigoEstadoPedido === 4 && <div className="d-flex gap-1 flex-wrap">
          <button className="btn btn-sm btn-success" disabled={procesando === p.codigoPedido} onClick={() => void entregar(p.codigoPedido)}>{procesando === p.codigoPedido ? '...' : 'Entregar'}</button>
          <button className="btn btn-sm btn-outline-warning" disabled={procesando === p.codigoPedido} onClick={() => void abrirDevolucion(p.codigoPedido)}>Devolver</button>
          <button className="btn btn-sm btn-outline-danger" disabled={procesando === p.codigoPedido} onClick={() => abrirRechazo(p.codigoPedido)}>Rechazado</button>
        </div>}
        {p.codigoEstadoPedido === 6 && <div className="d-flex gap-1 flex-wrap">
          <button className="btn btn-sm btn-success" disabled={procesando === p.codigoPedido} onClick={() => void revertir(p.codigoPedido)}>{procesando === p.codigoPedido ? '...' : 'Marcar entregado'}</button>
        </div>}
        {p.codigoEstadoPedido === 7 && <div className="d-flex gap-1 flex-wrap">
          <button className="btn btn-sm btn-outline-warning" disabled={procesando === p.codigoPedido} onClick={() => void abrirDevolucion(p.codigoPedido)}>Devolver producto</button>
          {tieneDevolucionParcial(p) && <button className="btn btn-sm btn-outline-primary" disabled={cargandoDetalle === p.codigoPedido} onClick={() => void verDetalle(p.codigoPedido)}>{cargandoDetalle === p.codigoPedido ? 'Cargando...' : 'Ver nuevo pedido'}</button>}
        </div>}
        {p.codigoEstadoPedido !== 4 && p.codigoEstadoPedido !== 6 && p.codigoEstadoPedido !== 7 && <span className="text-muted small">-</span>}
      </td>
    </tr>
  </>)

  return <div className="container-fluid">
    <div className="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
      <div className="d-flex gap-2 align-items-center flex-wrap">
        {esAdmin && <button className="btn btn-outline-secondary btn-sm" onClick={() => void volverLista()} disabled={cargando}>Volver</button>}
        <h4 className="mb-0">{esAdmin ? 'Entregas por repartidor' : 'Mis entregas'}</h4>
      </div>
      <div className="d-flex gap-2 align-items-center flex-wrap">
        <span className="badge text-bg-warning">Pendientes {pendientes.length}</span>
        <span className="badge text-bg-success">Entregados {items.filter(x => x.codigoEstadoPedido === 7).length}</span>
        <span className="badge text-bg-danger">Rechazados {items.filter(x => x.codigoEstadoPedido === 6).length}</span>
        <button className="btn btn-outline-secondary btn-sm" onClick={() => void cargar()} disabled={cargando}>Refrescar</button>
        {codigoRepartidor && <div className="d-flex gap-2 flex-wrap align-items-end justify-content-end">
          <div className="px-2 py-1 border rounded bg-light small"><span className="text-muted">Liquidacion:</span> <strong>{formatoQuetzales(totalLiquidacion)}</strong></div>
          <div className="px-2 py-1 border rounded bg-light small"><span className="text-muted">Devolucion:</span> <strong className="text-danger">{formatoQuetzales(totalDevolucion)}</strong></div>
          <div className="px-2 py-1 border rounded bg-success text-white small"><span className="text-white-50">Total:</span> <strong className="text-white">{formatoQuetzales(total)}</strong></div>
        </div>}
      </div>
    </div>

    {esAdmin && (
      <div className="mb-3">
        <label className="form-label fw-semibold">Repartidor</label>
        <select className="form-select" value={codigoRepartidor ?? ''} onChange={seleccionarRepartidor}>
          <option value="">Repartidor</option>
          {repartidores.map(r => (
            <option key={r.repartidor.codigoRepartidor} value={r.repartidor.codigoRepartidor}>
              {r.repartidor.nombreEmpleado}
            </option>
          ))}
        </select>
      </div>
    )}

    {msg && <div className="alert alert-info py-2">{msg}</div>}

    {esAdmin && !codigoRepartidor && (
      <div className="card mb-3">
        <div className="card-header fw-semibold">Resumen por repartidor</div>
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead><tr><th>Repartidor</th><th className="text-end">Pendientes</th><th className="text-end">Entregados</th><th className="text-end">Rechazados</th><th className="text-end">Total</th><th>Acción</th></tr></thead>
            <tbody>
              {repartidores.map(r => <tr key={r.repartidor.codigoRepartidor}>
                <td data-label="Repartidor">{r.repartidor.nombreEmpleado || `Repartidor ${r.repartidor.codigoRepartidor}`}</td>
                <td data-label="Pendientes" className="text-end"><span className="badge text-bg-warning">{r.pendientes}</span></td>
                <td data-label="Entregados" className="text-end"><span className="badge text-bg-success">{r.entregados}</span></td>
                <td data-label="Rechazados" className="text-end"><span className="badge text-bg-danger">{r.rechazados}</span></td>
                <td data-label="Total" className="text-end">{r.total}</td>
                <td data-label="Acción" className="text-end"><button className="btn btn-sm btn-primary" onClick={() => void verEntregasRep(r.repartidor.codigoRepartidor)}>Ver entregas</button></td>
              </tr>)}
              {!repartidores.length && <tr><td colSpan={6} className="text-muted sin-registros">No hay repartidores activos.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    )}

    {rechazo && <div className="card mb-3 border-danger"><div className="card-body py-3">
      <div className="fw-semibold mb-2">Rechazar pedido #{rechazo.codigoPedido}</div>
      <div className="row g-2 align-items-end">
        <div className="col-md-6">
          <label className="form-label small mb-1">Motivo de no recepcion</label>
          <select className="form-select" value={rechazo.motivoSel} onChange={e => setRechazo(r => r ? { ...r, motivoSel: e.target.value } : r)}>
            <option value="">Seleccione un motivo...</option>
            {motivos.map(m => <option key={m.codigoMotivo} value={m.nombre}>{m.nombre}</option>)}
            <option value="__otro__">Otro motivo</option>
          </select>
        </div>
        {rechazo.motivoSel === '__otro__' && <div className="col-md-6">
          <label className="form-label small mb-1">Especifique el motivo</label>
          <input className="form-control" value={rechazo.otro} onChange={e => setRechazo(r => r ? { ...r, otro: e.target.value } : r)} placeholder="Escriba el motivo" />
        </div>}
        <div className="col-12 d-flex gap-2">
          <button className="btn btn-danger" onClick={() => void confirmarRechazo()} disabled={procesando === rechazo.codigoPedido}>{procesando === rechazo.codigoPedido ? 'Guardando...' : 'Confirmar rechazo'}</button>
          <button className="btn btn-outline-secondary" onClick={() => setRechazo(null)} disabled={procesando === rechazo.codigoPedido}>Cancelar</button>
        </div>
      </div>
      <div className="text-muted small mt-2">Rechazo total: libera reserva antes de liquidar y queda en historial para reportes.</div>
    </div></div>}

    {devolucion && <div className="card mb-3 border-warning"><div className="card-body py-3">
      <div className="fw-semibold mb-2">Devolución parcial del pedido #{devolucion.codigoPedido}</div>
      <div className="row g-2 align-items-end mb-3">
        <div className="col-md-6">
          <label className="form-label small mb-1">Motivo de la devolución</label>
          <select className="form-select" value={devolucion.motivoSel} onChange={e => setDevolucion(d => d ? { ...d, motivoSel: e.target.value } : d)}>
            <option value="">Seleccione un motivo...</option>
            {motivos.map(m => <option key={m.codigoMotivo} value={m.nombre}>{m.nombre}</option>)}
            <option value="__otro__">Otro motivo</option>
          </select>
        </div>
        {devolucion.motivoSel === '__otro__' && <div className="col-md-6">
          <label className="form-label small mb-1">Especifique el motivo</label>
          <input className="form-control" value={devolucion.otro} onChange={e => setDevolucion(d => d ? { ...d, otro: e.target.value } : d)} placeholder="Escriba el motivo" />
        </div>}
      </div>
      {cargandoDetalle === devolucion.codigoPedido ? <div className="text-muted">Cargando detalle...</div> :
        <div className="table-responsive"><table className="table table-sm mb-2"><thead><tr><th>Producto</th><th className="text-end">Pendiente</th><th className="text-center">Tipo</th><th className="text-end">Devolver</th></tr></thead><tbody>
          {(detalles[devolucion.codigoPedido] || []).map(d => {
            const maximo = Number(d.cantidad || 0) - Number(d.cantidadRechazada || 0) - Number(d.cantidadDevuelta || 0)
            const factor = Number(d.unidadesCaja || 0) > 1 ? Number(d.unidadesCaja) : 1
            const permiteCaja = factor > 1
            const modo = permiteCaja ? (devolucion.modos[d.codigoPedidoDetalle] || 'UNIDAD') : 'UNIDAD'
            const aDevolver = Number(devolucion.cantidades[d.codigoPedidoDetalle] || 0)
            const maxModo = modo === 'CAJA' ? Math.floor(maximo / factor) : maximo
            const valorModo = aDevolver > 0 ? Math.floor(aDevolver / (modo === 'CAJA' ? factor : 1)) : ''
            return <tr key={d.codigoPedidoDetalle}>
              <td data-label="Producto">{d.nombreProducto || `Producto ${d.codigoProducto}`}</td>
              <td data-label="Pendiente" className="text-end">{formatCantidad(maximo, d.unidadesCaja)}</td>
              <td data-label="Tipo" className="text-center">
                <select className="form-select form-select-sm" value={modo} disabled={maximo <= 0 || !permiteCaja} onChange={e => setModoDevolucion(d.codigoPedidoDetalle, e.target.value as 'UNIDAD' | 'CAJA')}>
                  <option value="UNIDAD">Unidades</option>
                  {permiteCaja && <option value="CAJA">Cajas</option>}
                </select>
              </td>
              <td data-label="Devolver" className="text-end">
                <input className="form-control form-control-sm" type="number" min={0} max={maxModo} value={valorModo} disabled={maximo <= 0 || maxModo <= 0} onChange={e => setCantidadDevolucion(d.codigoPedidoDetalle, Number(e.target.value), maximo, modo === 'CAJA' ? factor : 1)} />
                {aDevolver > 0 && <div className="small text-muted">{formatCantidad(aDevolver, d.unidadesCaja)}</div>}
              </td>
            </tr>
          })}
          {!detalles[devolucion.codigoPedido]?.length && <tr><td colSpan={4} className="text-muted sin-registros">Sin detalle</td></tr>}
        </tbody></table></div>}
      <div className="d-flex gap-2">
        <button className="btn btn-warning" onClick={() => void confirmarDevolucion()} disabled={procesando === devolucion.codigoPedido || cargandoDetalle === devolucion.codigoPedido}>{procesando === devolucion.codigoPedido ? 'Guardando...' : 'Confirmar devolución'}</button>
        <button className="btn btn-outline-secondary" onClick={() => setDevolucion(null)} disabled={procesando === devolucion.codigoPedido}>Cancelar</button>
      </div>
      <div className="text-muted small mt-2"></div>
    </div></div>}

    {codigoRepartidor && (
      <>
        <div className="card mb-3"><div className="card-header fw-semibold">Pendientes de entregar</div>
          <div className="table-responsive" style={{ maxHeight: '25vh', overflowY: 'auto' }}><table className="table table-sm align-middle mb-0">
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Dirección</th><th>Ubicación</th><th className="text-end">Total</th><th>Estado</th><th>Detalle</th><th>Acción</th></tr></thead>
            <tbody>
              {pendientes.map(renderFila)}
              {!pendientes.length && !cargando && <tr><td colSpan={8} className="text-muted sin-registros">No hay pedidos pendientes.</td></tr>}
            </tbody>
          </table></div>
        </div>

        <div className="card"><div className="card-header fw-semibold">Entregados y rechazados</div>
          <div className="table-responsive" style={{ maxHeight: '25vh', overflowY: 'auto' }}><table className="table table-sm align-middle mb-0">
            <thead><tr><th>Pedido</th><th>Cliente</th><th>Dirección</th><th>Ubicación</th><th className="text-end">Total</th><th>Estado</th><th>Detalle</th><th>Acción</th></tr></thead>
            <tbody>
              {atendidos.map(renderFila)}
              {!atendidos.length && !cargando && <tr><td colSpan={8} className="text-muted sin-registros">No hay pedidos entregados o rechazados.</td></tr>}
            </tbody>
          </table></div>
        </div>
      </>
    )}
      {pdfPreviewUrl && (
        <div className="modal d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} onClick={() => setPdfPreviewUrl(null)}>
          <div className="modal-dialog modal-xl modal-dialog-centered" onClick={e => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-header py-2">
                <h5 className="modal-title">Vista previa - {pdfPreviewTitulo}</h5>
                <button type="button" className="btn-close" onClick={() => setPdfPreviewUrl(null)} />
              </div>
              <div className="modal-body p-0">
                <iframe src={pdfPreviewUrl} title="Vista previa PDF" style={{ width: '100%', height: '75vh', border: 0 }} />
              </div>
            </div>
          </div>
        </div>
      )}
  </div>
}

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { crearLiquidacion, despachosPendientesLiquidacion, detalleDespachoLiquidacion } from '../services/operacionesPedidoService'
import type { DespachoPendienteLiquidacion, LiquidacionDespachoDetalle } from '../interfaces/OperacionesPedido'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

const q = (n: number) => `Q ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const DENOMS: { denominacion: number; tipo: 'BILLETE' | 'MONEDA'; label: string }[] = [
  { denominacion: 100, tipo: 'BILLETE', label: 'Q100' }, { denominacion: 50, tipo: 'BILLETE', label: 'Q50' }, { denominacion: 20, tipo: 'BILLETE', label: 'Q20' },
  { denominacion: 10, tipo: 'BILLETE', label: 'Q10' }, { denominacion: 5, tipo: 'BILLETE', label: 'Q5' },
  { denominacion: 1, tipo: 'MONEDA', label: 'Q1' }, { denominacion: 0.5, tipo: 'MONEDA', label: 'Q0.50' }, { denominacion: 0.25, tipo: 'MONEDA', label: 'Q0.25' }, { denominacion: 0.1, tipo: 'MONEDA', label: 'Q0.10' }, { denominacion: 0.05, tipo: 'MONEDA', label: 'Q0.05' },
]
const BILLETES = DENOMS.filter(d => d.tipo === 'BILLETE')
const MONEDAS = DENOMS.filter(d => d.tipo === 'MONEDA')
type Deposito = { banco: string; numeroBoleta: string; monto: number }
type Draft = { efectivo: Record<string, number>; depositos: Deposito[]; secciones: { billetes: boolean; monedas: boolean; depositos: boolean } }
const draftKey = (id: number) => `liq-draft-${id}`
const draftVacio = (): Draft => ({ efectivo: {}, depositos: [], secciones: { billetes: true, monedas: false, depositos: false } })
const cargarDraft = (id: number): Draft => { try { const raw = localStorage.getItem(draftKey(id)); if (!raw) return draftVacio(); const d = JSON.parse(raw); return { ...draftVacio(), ...d, secciones: { ...draftVacio().secciones, ...(d.secciones || {}) } } } catch { return draftVacio() } }

const generarPDFDespacho = (detalle: LiquidacionDespachoDetalle, totalNotaCarga: number, totalEntregado: number, totalRechazado: number, totalLiquidar: number) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' })
  const pageWidth = doc.internal.pageSize.getWidth()

  // Encabezado
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text('LIQUIDACIÓN DE NOTA DE CARGA', pageWidth / 2, 15, { align: 'center' })

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(`Nota: ${detalle.codigoDespacho}`, 20, 25)
  doc.text(`Repartidor: ${detalle.nombreRepartidor}`, 20, 32)
  doc.text(`Fecha: ${new Date().toLocaleDateString('es-GT')}`, 20, 39)
  doc.text(`Fecha liquidación: ${new Date().toLocaleDateString('es-GT')}`, 110, 25)

  // Tabla de pedidos
  const tablaPedidos = detalle.pedidos.map(p => (
    [
      p.codigoPedido,
      p.nombreCliente,
      p.nombreEstado,
      q(p.totalPedido),
      q(p.totalEntregado),
      q(p.totalRechazado),
      p.yaLiquidado ? 'Sí' : 'No'
    ]
  ))

  autoTable(doc, {
    startY: 45,
    head: [['Pedido', 'Cliente', 'Estado', 'Total Pedido', 'Entregado', 'Rechazado/Dev.', 'Liquidado']],
    body: tablaPedidos,
    theme: 'striped',
    headStyles: { fillColor: [41, 128, 185], textColor: 255 },
    alternateRowStyles: { fillColor: [235, 245, 251] },
    columnStyles: {
      0: { cellWidth: 20 },
      1: { cellWidth: 45 },
      2: { cellWidth: 30 },
      3: { cellWidth: 30, halign: 'right' },
      4: { cellWidth: 30, halign: 'right' },
      5: { cellWidth: 30, halign: 'right' },
      6: { cellWidth: 25, halign: 'center' }
    }
  })

  // Resumen de totales
  const finalY = (doc as any).lastAutoTable.finalY + 15
  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.text('Resumen de Cuadre', 20, finalY)

  const resumen = [
    ['Total nota', q(totalNotaCarga)],
    ['Entregado', q(totalEntregado)],
    ['Rechazado/Dev.', q(totalRechazado)],
    ['A liquidar', q(totalLiquidar)]
  ]

  autoTable(doc, {
    startY: finalY + 5,
    head: [['Concepto', 'Monto']],
    body: resumen,
    theme: 'grid',
    columnStyles: { 0: { cellWidth: 100 }, 1: { cellWidth: 40, halign: 'right' } }
  })

  // Detalle de devoluciones/rechazos si existen
  const novs = detalle.novedades || []
  if (novs.length > 0) {
    const yFinal = (doc as any).lastAutoTable.finalY + 15
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.text('Detalle de Devoluciones/Rechazos', 20, yFinal)

    const tablaNovedades = novs.map((n, idx) => {
      const cant = Number(n.cantidadRechazada || 0) + Number(n.cantidadDevuelta || 0)
      const uc = Number(n.unidadesCaja || 1)
      const cantTxt = uc > 1 ? cant + ' und (' + (cant / uc).toLocaleString('es-GT', { maximumFractionDigits: 2 }) + ' cajas)' : cant + ' und'
      return [
        idx + 1,
        n.codigoPedido,
        n.nombreProducto || `Producto ${n.codigoPedidoDetalle}`,
        n.tipoMovimiento === 'DEVOLUCION' ? 'Devolución' : ((n.motivo || '').toLowerCase().includes('parcial') ? 'Devolución parcial' : 'Rechazo'),
        cantTxt,
        q(n.totalNovedad),
        n.motivo || '-'
      ]
    })

    autoTable(doc, {
      startY: yFinal + 5,
      head: [['#', 'Pedido', 'Producto', 'Movimiento', 'Cantidad', 'Monto', 'Motivo']],
      body: tablaNovedades,
      theme: 'striped',
      headStyles: { fillColor: [192, 57, 43], textColor: 255 },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 20 },
        2: { cellWidth: 40 },
        3: { cellWidth: 25 },
        4: { cellWidth: 25 },
        5: { cellWidth: 25, halign: 'right' },
        6: { cellWidth: 30 }
      }
    })
  }

  doc.save(`Liquidacion_${detalle.codigoDespacho}.pdf`)
}

export default function LiquidacionPage() {
  const nav = useNavigate()
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const [despachos, setDespachos] = useState<DespachoPendienteLiquidacion[]>([])
  const [codigoDespacho, setCodigoDespacho] = useState(0)
  const [detalle, setDetalle] = useState<LiquidacionDespachoDetalle | null>(null)
  const [msg, setMsg] = useState('')
  const [cargando, setCargando] = useState(false)
  const [efectivo, setEfectivo] = useState<Record<string, number>>({})
  const [depositos, setDepositos] = useState<Deposito[]>([])
  const [secciones, setSecciones] = useState<Draft['secciones']>(draftVacio().secciones)
  const [depBanco, setDepBanco] = useState(''); const [depBoleta, setDepBoleta] = useState(''); const [depMonto, setDepMonto] = useState(0)
  const [res, setRes] = useState<{ codigoLiquidacion: number; totalVenta: number; totalRechazado: number; totalLiquidado: number } | null>(null)
  const [pedidoDetalle, setPedidoDetalle] = useState<number | null>(null)
  const [devolucionVerificada, setDevolucionVerificada] = useState(false)
  const [denomEdit, setDenomEdit] = useState<Record<string, boolean>>({})

  useEffect(() => { if (!codigoDespacho) return; localStorage.setItem(draftKey(codigoDespacho), JSON.stringify({ efectivo, depositos, secciones })) }, [codigoDespacho, efectivo, depositos, secciones])

  const cargarDespachos = async () => { setCargando(true); setMsg(''); try { const r = await despachosPendientesLiquidacion(); if (r.exito && r.datos) setDespachos(r.datos); else { setDespachos([]); setMsg(r.mensaje || 'No se pudieron cargar despachos pendientes.') } } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'Error al cargar despachos.') } finally { setCargando(false) } }
  useEffect(() => { void cargarDespachos() }, [])

  const cargarDetalle = async (id: number, irPaso2 = true) => {
    setCodigoDespacho(id); setDetalle(null); setRes(null); setMsg(''); setPedidoDetalle(null); setDevolucionVerificada(false)
    const d = cargarDraft(id); setEfectivo(d.efectivo); setDepositos(d.depositos); setSecciones(d.secciones)
    if (!id) return
    setCargando(true)
    try {
      const r = await detalleDespachoLiquidacion(id)
      if (r.exito && r.datos) { setDetalle(r.datos); if (irPaso2) setPaso(2) }
      else setMsg(r.mensaje || 'No se pudo cargar el detalle del despacho.')
    }
    catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'Error al cargar detalle.') }
    finally { setCargando(false) }
  }

  const pedidosLiquidables = useMemo(() => (detalle?.pedidos || []).filter(p => (p.codigoEstadoPedido === 7 || p.codigoEstadoPedido === 6) && !p.yaLiquidado), [detalle])
  const totalNotaCarga = detalle?.totalNotaCarga || 0
  const totalEntregado = useMemo(() => (detalle?.pedidos || []).reduce((a, p) => a + Number(p.totalEntregado || 0), 0), [detalle])
  const totalRechazado = useMemo(() => (detalle?.pedidos || []).reduce((a, p) => a + Number(p.totalRechazado || 0), 0), [detalle])
  const totalEfectivo = useMemo(() => DENOMS.reduce((a, d) => a + d.denominacion * Number(efectivo[`${d.tipo}-${d.denominacion}`] || 0), 0), [efectivo])
  const totalDepositos = useMemo(() => depositos.reduce((a, d) => a + Number(d.monto || 0), 0), [depositos])
  const totalRecibido = totalEfectivo + totalDepositos
  const totalLiquidar = totalEntregado
  const diferencia = totalRecibido - totalLiquidar
  const hayDevoluciones = (detalle?.novedades || []).length > 0 || (detalle?.pedidos || []).some(p => Number(p.totalRechazado || 0) > 0 || p.codigoEstadoPedido === 6)

  const toggleSeccion = (k: keyof Draft['secciones']) => setSecciones(s => ({ ...s, [k]: !s[k] }))
  const setCant = (tipo: string, denom: number, cant: number) => {
    const k = `${tipo}-${denom}`
    const v = Math.max(0, Math.floor(cant))
    setEfectivo(prev => ({ ...prev, [k]: v }))
  }
  const addDeposito = () => { const banco = depBanco.trim(); const numeroBoleta = depBoleta.trim(); const monto = Number(depMonto || 0); if (!banco || !numeroBoleta || monto <= 0) { setMsg('Completa banco, n?mero de boleta y monto.'); return } setDepositos(d => [...d, { banco, numeroBoleta, monto }]); setDepBanco(''); setDepBoleta(''); setDepMonto(0); setMsg('') }

  const liquidar = async () => {
    if (!detalle) return
    if (pedidosLiquidables.length === 0) { setMsg('No hay pedidos entregados/rechazados pendientes de liquidar en este despacho.'); return }
    if (Math.abs(diferencia) > 0.01) { setMsg(`El cuadre no coincide. Diferencia: ${q(diferencia)}. Ajusta efectivo o depositos.`); return }
    setCargando(true); setMsg('')
    try {
      const r = await crearLiquidacion({
        codigoRepartidor: detalle.codigoRepartidor, codigoDespacho: detalle.codigoDespacho, fechaLiquidacion: new Date().toISOString().slice(0, 10),
        pedidos: pedidosLiquidables.map(p => p.codigoPedido), gastos: [],
        efectivo: DENOMS.map(d => ({ denominacion: d.denominacion, tipo: d.tipo, cantidad: Number(efectivo[`${d.tipo}-${d.denominacion}`] || 0) })).filter(e => e.cantidad > 0),
        depositos
      })
      setMsg(r.mensaje || '')
      if (r.exito && r.datos) { setRes(r.datos); localStorage.removeItem(draftKey(detalle.codigoDespacho)); setEfectivo({}); setDepositos([]); setSecciones(draftVacio().secciones); await cargarDespachos(); }
    } catch (e: any) { setMsg(e?.response?.data?.mensaje || e?.message || 'No se pudo liquidar.') }
    finally { setCargando(false) }
  }

  const renderSeccionBtn = (k: keyof Draft['secciones'], label: string, total?: number) => (
    <label key={k} className={`btn btn-sm ${secciones[k] ? 'btn-primary' : 'btn-outline-secondary'} mb-0`}>
      <input type="checkbox" className="me-1" checked={secciones[k]} onChange={() => toggleSeccion(k)} />{label}{total !== undefined && secciones[k] ? ` ${q(total)}` : ''}
    </label>
  )
  const denomKey = (tipo: string, denom: number) => `${tipo}-${denom}`
  const toggleDenom = (tipo: string, denom: number) => {
    const k = denomKey(tipo, denom)
    const activa = Number(efectivo[k] || 0) > 0
    if (activa) { setDenomEdit(p => ({ ...p, [k]: !p[k] })); return }
    setDenomEdit(p => ({ ...p, [k]: true }))
  }
  const renderSelectorDenoms = (items: typeof DENOMS) => {
    const editando = items.filter(d => denomEdit[denomKey(d.tipo, d.denominacion)])
    return <div className="mt-2">
      <div className="d-flex flex-wrap gap-2">
        {items.map(d => {
          const k = denomKey(d.tipo, d.denominacion); const cant = Number(efectivo[k] || 0); const activa = cant > 0; const abierta = !!denomEdit[k]
          return <label key={k} className={`btn btn-sm ${abierta ? 'btn-success' : activa ? 'btn-outline-success' : 'btn-outline-secondary'} mb-0`}>
            <input type="checkbox" className="me-1" checked={abierta || activa} onChange={() => toggleDenom(d.tipo, d.denominacion)} />{d.label}{activa ? ` (${cant})` : ''}
          </label>
        })}
      </div>
      {!!editando.length && <div className="table-responsive mt-2"><table className="table table-sm align-middle mb-0"><thead><tr><th>Denominaci?n</th><th style={{ width: 110 }}>Cantidad</th><th className="text-end">Subtotal</th><th></th></tr></thead><tbody>
        {editando.map(d => { const k = denomKey(d.tipo, d.denominacion); const cant = Number(efectivo[k] || 0); return <tr key={k}><td>{d.label}</td><td><input className="form-control form-control-sm" type="number" min={0} value={cant === 0 ? '' : cant} placeholder="0" onChange={e => setCant(d.tipo, d.denominacion, e.target.value === '' ? 0 : Number(e.target.value))} /></td><td className="text-end">{q(d.denominacion * cant)}</td><td className="text-end"><button className="btn btn-sm btn-outline-secondary" onClick={() => setDenomEdit(p => ({ ...p, [k]: false }))}>Cerrar</button></td></tr> })}
      </tbody></table></div>}
    </div>
  }

  const PasoHeader = () => (
    <div className="d-flex flex-wrap gap-2 mb-3">
      {[{ n: 1 as const, label: '1. Seleccionar nota de carga' }, { n: 2 as const, label: '2. Verificar devoluciones' }, { n: 3 as const, label: '3. Ingresar cuadre' }].map(s => {
        const activo = paso === s.n
        const habilitado = s.n === 1 || (s.n === 2 && !!detalle) || (s.n === 3 && !!detalle)
        return <button key={s.n} className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-outline-secondary'}`} disabled={!habilitado || cargando} onClick={() => { setMsg(''); setPaso(s.n) }}>{s.label}</button>
      })}
      {detalle && <div className="ms-auto small text-muted align-self-center">Nota {detalle.codigoDespacho} - {detalle.nombreRepartidor}</div>}
    </div>
  )

  return <div className="container-fluid">
    <div className="d-flex justify-content-between align-items-center mb-2">
      <h3 className="mb-0">Liquidacion</h3>
      <button className="btn btn-outline-primary btn-sm" onClick={() => nav('/dashboard/liquidacion/historial')}>Liquidaciones</button>
    </div>
    {msg && <div className="alert alert-info py-2">{msg}</div>}
    <PasoHeader />

    {paso === 1 && <div className="card"><div className="card-body">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <h5 className="mb-0">Seleccionar nota de carga</h5>
        </div>
        <button className="btn btn-sm btn-outline-secondary" onClick={() => void cargarDespachos()} disabled={cargando}>Refrescar</button>
      </div>
      <div className="row g-2">
        {despachos.map(d => <div className="col-12 col-md-6 col-xl-4" key={d.codigoDespacho}>
          <button type="button" className={`card w-100 text-start h-100 ${codigoDespacho===d.codigoDespacho?'border-primary':''}`} onClick={() => void cargarDetalle(d.codigoDespacho)} disabled={cargando} style={{ cursor: 'pointer' }}>
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-start gap-2">
                <div className="fw-semibold">Nota #{d.codigoDespacho}</div>
                <span className="badge text-bg-warning">{d.totalPedidos} pedidos</span>
              </div>
              <div className="mt-1">Repartidor: <strong>{d.nombreRepartidor}</strong></div>
              <div className="small text-muted mt-2">Total nota: {q(d.totalNotaCarga)}</div>
              <div className="small text-muted">Entregado: {q(d.totalEntregado)}</div>
              <div className="small text-muted">Rechazado: {q(d.totalRechazado)}</div>
              <div className="small text-primary mt-2">Continuar</div>
            </div>
          </button>
        </div>)}
      </div>
      {!despachos.length && !cargando && <div className="text-muted">No hay notas de carga pendientes.</div>}
      {cargando && <div className="text-muted mt-2">Cargando...</div>}
    </div></div>}

    {paso === 2 && detalle && <div className="card"><div className="card-body">
      <div className="d-flex justify-content-between align-items-start gap-2 mb-3 flex-wrap">
        <div>
          <h5 className="mb-0">Verificar devoluciones</h5>
          <div className="text-muted small">Nota {detalle.codigoDespacho} Repartidor {detalle.nombreRepartidor} Total nota: {q(totalNotaCarga)}</div>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-secondary" onClick={() => setPaso(1)}>Cambiar nota</button>
          <button className="btn btn-primary" onClick={() => { setMsg(''); setPaso(3) }} disabled={hayDevoluciones && !devolucionVerificada}>Continuar</button>
        </div>
      </div>

      <div className="row g-2 mb-3 small">
        <div className="col-6 col-md-3"><div className="border rounded p-2"><div className="text-muted">Pedidos</div><strong>{detalle.pedidos.length}</strong></div></div>
        <div className="col-6 col-md-3"><div className="border rounded p-2"><div className="text-muted">Entregado</div><strong>{q(totalEntregado)}</strong></div></div>
        <div className="col-6 col-md-3"><div className="border rounded p-2"><div className="text-muted">Rechazado/Dev.</div><strong className={totalRechazado > 0 ? 'text-danger' : ''}>{q(totalRechazado)}</strong></div></div>
        <div className="col-6 col-md-3"><div className="border rounded p-2"><div className="text-muted">Productos Devueltos</div><strong>{(detalle.novedades || []).length}</strong></div></div>
      </div>



      <h6 className="mb-2">Pedidos de la nota</h6>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <span className="text-muted small">{detalle.pedidos.length} pedidos en esta nota de carga</span>
        <button className="btn btn-primary" onClick={() => generarPDFDespacho(detalle, totalNotaCarga, totalEntregado, totalRechazado, totalLiquidar)}>
          📄 Vista previa PDF de la nota
        </button>
      </div>

      {hayDevoluciones && <div className="form-check mb-3">
        <input className="form-check-input" type="checkbox" id="chkVerifDev" checked={devolucionVerificada} onChange={e => setDevolucionVerificada(e.target.checked)} />
        <label className="form-check-label" htmlFor="chkVerifDev">Devolucion Completa</label>
      </div>}

      <div className="d-flex justify-content-between gap-2">
        <button className="btn btn-outline-secondary" onClick={() => setPaso(1)}>Cambiar nota</button>
        <button className="btn btn-primary" onClick={() => { setMsg(''); setPaso(3) }} disabled={hayDevoluciones && !devolucionVerificada}>Continuar a cuadre</button>
      </div>
    </div></div>}

    {paso === 3 && detalle && <div>
      <div className="d-flex justify-content-between align-items-start gap-2 mb-3 flex-wrap">
        <div className="d-flex gap-2">
          <button className="btn btn-outline-secondary" onClick={() => setPaso(2)}>Volver a verificacion</button>
        </div>
      </div>

      <div className="card mb-3"><div className="card-body">
        <h6 className="mb-2">Cuadre de recibido</h6>
        <div className="d-flex flex-wrap gap-2 mb-2">
          {renderSeccionBtn('billetes', 'Billetes', BILLETES.reduce((a,d)=>a+d.denominacion*Number(efectivo[`${d.tipo}-${d.denominacion}`]||0),0))}
          {renderSeccionBtn('monedas', 'Monedas', MONEDAS.reduce((a,d)=>a+d.denominacion*Number(efectivo[`${d.tipo}-${d.denominacion}`]||0),0))}
          {renderSeccionBtn('depositos', 'Dep?sitos', totalDepositos)}
        </div>

        {secciones.billetes && <div className="border rounded p-2 mb-2"><div className="fw-semibold small">Billetes</div>{renderSelectorDenoms(BILLETES)}</div>}
        {secciones.monedas && <div className="border rounded p-2 mb-2"><div className="fw-semibold small">Monedas</div>{renderSelectorDenoms(MONEDAS)}</div>}

        {secciones.depositos && <div className="border rounded p-2 mb-2">
          <div className="fw-semibold small mb-2">Boleta / deposito</div>
          <div className="row g-2 align-items-end mb-2">
            <div className="col-md-4"><label className="form-label small mb-1">Banco</label><input className="form-control form-control-sm" value={depBanco} onChange={e=>setDepBanco(e.target.value)} /></div>
            <div className="col-md-4"><label className="form-label small mb-1">No. boleta</label><input className="form-control form-control-sm" value={depBoleta} onChange={e=>setDepBoleta(e.target.value)} /></div>
            <div className="col-md-2"><label className="form-label small mb-1">Monto</label><input className="form-control form-control-sm" type="number" value={depMonto||''} onChange={e=>setDepMonto(Number(e.target.value))} /></div>
            <div className="col-md-2"><button className="btn btn-sm btn-outline-primary w-100" onClick={addDeposito} disabled={!detalle}>Agregar</button></div>
          </div>
          {!!depositos.length && <table className="table table-sm mb-0"><thead><tr><th>Banco</th><th>Boleta</th><th className="text-end">Monto</th><th></th></tr></thead><tbody>{depositos.map((d,i)=><tr key={i}><td>{d.banco}</td><td>{d.numeroBoleta}</td><td className="text-end">{q(d.monto)}</td><td className="text-end"><button className="btn btn-sm btn-outline-danger" onClick={()=>setDepositos(ds=>ds.filter((_,idx)=>idx!==i))}>Quitar</button></td></tr>)}</tbody></table>}
        </div>}


      </div></div>

      <div className="card mb-3"><div className="card-body">
        <h6>Resumen de cuadre</h6>
        <div className="row g-2 small">
          <div className="col-6 col-md-3"><div className="text-muted">Total nota</div><strong>{q(totalNotaCarga)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">Entregado</div><strong>{q(totalEntregado)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">Rechazado/Dev.</div><strong>{q(totalRechazado)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">A liquidar</div><strong className="fs-6">{q(totalLiquidar)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">Efectivo</div><strong>{q(totalEfectivo)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">Depositos</div><strong>{q(totalDepositos)}</strong></div>
          <div className="col-6 col-md-3"><div className="text-muted">Recibido</div><strong>{q(totalRecibido)}</strong></div>
        </div>
        <div className={`mt-2 fw-semibold ${Math.abs(diferencia) < 0.01 ? 'text-success' : 'text-danger'}`}>Diferencia: {q(diferencia)} {Math.abs(diferencia) < 0.01 ? '(cuadrado)' : '(debe ser Q 0.00)'}</div>
        <div className="mt-3 d-flex gap-2 flex-wrap">
          <button className="btn btn-outline-secondary" onClick={() => setPaso(2)}>Volver a verificacion</button>
          <button className="btn btn-primary" onClick={()=>void liquidar()} disabled={cargando || !detalle || pedidosLiquidables.length===0}>{cargando?'Procesando...':'Liquidar nota de carga'}</button>
        </div>
      </div></div>

      {res && <div className="alert alert-success">Liquidacion #{res.codigoLiquidacion} creada. Venta: {q(res.totalVenta)} | Rechazado: {q(res.totalRechazado)} | <strong>Total liquidado: {q(res.totalLiquidado)}</strong>
        <div className="mt-2"><button className="btn btn-sm btn-outline-success" onClick={() => { setDetalle(null); setCodigoDespacho(0); setRes(null); setPaso(1); void cargarDespachos() }}>Liquidar otra nota</button></div>
      </div>}
    </div>}

    {pedidoDetalle !== null && detalle && (() => {
      const pedido = detalle.pedidos.find(x => x.codigoPedido === pedidoDetalle)
      const novs = (detalle.novedades || []).filter(n => n.codigoPedido === pedidoDetalle)
      return <div className="modal d-block" tabIndex={-1} style={{ background: 'rgba(0,0,0,.45)', zIndex: 1060 }} onClick={() => setPedidoDetalle(null)}>
        <div className="modal-dialog modal-lg modal-dialog-scrollable" onClick={e => e.stopPropagation()}>
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h5 className="modal-title mb-0">Detalle de rechazo/devolucion - Pedido #{pedidoDetalle}</h5>
                <div className="small text-muted">{pedido?.nombreCliente || ''}</div>
              </div>
              <button type="button" className="btn-close" onClick={() => setPedidoDetalle(null)} />
            </div>
            <div className="modal-body">
              {novs.length ? <div className="table-responsive"><table className="table table-sm align-middle mb-0">
                <thead className="table-light"><tr><th>Producto</th><th>Movimiento</th><th>Cantidad</th><th className="text-end">Monto</th><th>Motivo</th></tr></thead>
                <tbody>{novs.map((n, idx) => {
                  const cant = Number(n.cantidadRechazada || 0) + Number(n.cantidadDevuelta || 0)
                  const uc = Number(n.unidadesCaja || 1)
                  const cantTxt = uc > 1 ? cant + ' und (' + (cant / uc).toLocaleString('es-GT', { maximumFractionDigits: 2 }) + ' cajas)' : cant + ' und'
                  return <tr key={`${n.codigoPedidoRechazo}-${n.codigoPedidoDetalle}-${idx}`}>
                    <td>{n.nombreProducto || `Producto ${n.codigoPedidoDetalle}`}</td>
                    <td>{n.tipoMovimiento === 'DEVOLUCION' ? 'Devolucion' : ((n.motivo || '').toLowerCase().includes('parcial') ? 'Devolucion parcial' : 'Rechazo')}</td>
                    <td>{cantTxt}</td>
                    <td className="text-end">{q(n.totalNovedad)}</td>
                    <td>{n.motivo || '-'}</td>
                  </tr>
                })}</tbody>
                <tfoot><tr className="fw-semibold"><td colSpan={3} className="text-end">Total</td><td className="text-end">{q(novs.reduce((a,n)=>a+Number(n.totalNovedad||0),0))}</td><td></td></tr></tfoot>
              </table></div> : <div className="text-muted">
                <div>Rechazo completo del pedido.</div>
                <div className="mt-2">Monto rechazado/devuelto: <strong>{q(pedido?.totalRechazado || 0)}</strong></div>
              </div>}
            </div>
            <div className="modal-footer"><button className="btn btn-secondary" onClick={() => setPedidoDetalle(null)}>Cerrar</button></div>
          </div>
        </div>
      </div>
    })()}
  </div>
}

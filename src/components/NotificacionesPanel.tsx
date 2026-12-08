import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell } from 'lucide-react'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'
import { consultarNotificaciones, marcarNotificacionLeida, consultarDetalleFaltantes } from '../services/notificacionService'
import { formatoFechaHora } from '../utils/formato'
import type { Notificacion, NotificacionFaltantesDetalle } from '../interfaces/Notificacion'
import './NotificacionesPanel.css'

export default function NotificacionesPanel() {
  const [abierto, setAbierto] = useState(false)
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([])
  const [detalle, setDetalle] = useState<NotificacionFaltantesDetalle | null>(null)
  const [cargandoDetalle, setCargandoDetalle] = useState(false)

  const cargar = async () => {
    try {
      const r = await consultarNotificaciones()
      if (r.exito && r.datos) setNotificaciones(r.datos)
    } catch {
      setNotificaciones([])
    }
  }

  useEffect(() => {
    void cargar()
    const id = window.setInterval(() => { void cargar() }, 15000)
    const onVis = () => { if (document.visibilityState === 'visible') void cargar() }
    const onFocus = () => { void cargar() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const alertas = notificaciones.filter(n => n.tipo === 'FALTANTE_STOCK_CIERRE')
  const sinLeer = alertas.filter(n => !n.leida).length

  const leer = async (n: Notificacion) => {
    setCargandoDetalle(true)
    try {
      const r = await consultarDetalleFaltantes(n.codigoNotificacion)
      if (r.exito && r.datos) {
        setDetalle({ ...r.datos, detalle: r.datos.detalle ?? [] })
      } else {
        setDetalle({ codigoNotificacion: n.codigoNotificacion, titulo: n.titulo, mensaje: n.mensaje, fechaCreacion: n.fechaCreacion, detalle: [] })
      }
    } catch {
      setDetalle({ codigoNotificacion: n.codigoNotificacion, titulo: n.titulo, mensaje: n.mensaje, fechaCreacion: n.fechaCreacion, detalle: [] })
    } finally {
      setCargandoDetalle(false)
    }
    if (!n.leida) {
      try {
        const r = await marcarNotificacionLeida(n.codigoNotificacion)
        if (r.exito) setNotificaciones(prev => prev.map(x => x.codigoNotificacion === n.codigoNotificacion ? { ...x, leida: true } : x))
      } catch { /* ignore */ }
    }
  }

  const exportarPdf = async () => {
    if (!detalle) return
    const doc = new jsPDF()
    doc.setFontSize(14)
    doc.text(detalle.titulo, 14, 16)
    doc.setFontSize(10)
    const mensaje = doc.splitTextToSize(detalle.mensaje || '', 180)
    doc.text(mensaje, 14, 24)
    autoTable(doc, {
      head: [['Producto', 'Solicitado', 'Disponible', 'Faltante', 'Pedidos']],
      body: (detalle.detalle ?? []).map(f => [f.nombreProducto, f.cantidadSolicitada, f.cantidadDisponible, f.cantidadFaltante, f.pedidosAfectados]),
      startY: 24 + (mensaje.length * 5) + 4,
      styles: { fontSize: 9, cellPadding: 2 },
      headStyles: { fillColor: [220, 53, 69] }
    })
    window.open(doc.output('bloburl').toString(), '_blank')
  }

  const exportarExcel = () => {
    if (!detalle) return
    const hoja = XLSX.utils.json_to_sheet(detalle.detalle.map(f => ({
      Producto: f.nombreProducto,
      Solicitado: f.cantidadSolicitada,
      Disponible: f.cantidadDisponible,
      Faltante: f.cantidadFaltante,
      PedidosAfectados: f.pedidosAfectados
    })))
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Faltantes')
    XLSX.writeFile(libro, `faltantes-cierre-${detalle.codigoNotificacion}.xlsx`)
  }

  const modal = (detalle || cargandoDetalle) ? (
    <div className="modal d-block" style={{ background: 'rgba(0,0,0,.5)', zIndex: 100000, position: 'fixed', inset: 0, overflowY: 'auto' }}>
      <div className="modal-dialog modal-lg modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{detalle?.titulo ?? 'Cargando...'}</h5>
            <button type="button" className="btn-close" onClick={() => { setDetalle(null); setCargandoDetalle(false) }} />
          </div>
          <div className="modal-body">
            {cargandoDetalle && <div className="text-muted small mb-2">Cargando detalle...</div>}
            <p className="mb-3">{detalle?.mensaje}</p>
            {detalle?.detalle && detalle.detalle.length > 0 ? (
              <div className="table-responsive">
                    <table className="table table-sm table-bordered align-middle mb-0" style={{ minWidth: 520 }}>
                      <thead className="table-light">
                        <tr>
                          <th>Producto</th>
                          <th className="text-end">Solicitado</th>
                          <th className="text-end">Disponible</th>
                          <th className="text-end">Faltante</th>
                          <th className="text-end">Pedidos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detalle.detalle.map((f, i) => (
                          <tr key={i}>
                            <td>{f.nombreProducto}</td>
                            <td className="text-end">{f.cantidadSolicitada}</td>
                            <td className="text-end">{f.cantidadDisponible}</td>
                            <td className="text-end">{f.cantidadFaltante}</td>
                            <td className="text-end">{f.pedidosAfectados}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
              </div>
            ) : (
              !cargandoDetalle && <div className="text-muted small">Sin detalle de productos para esta notificación.</div>
            )}
          </div>
          <div className="modal-footer">
            <button className="btn btn-outline-danger btn-sm" disabled={!detalle} onClick={() => void exportarPdf()}>Exportar PDF</button>
            <button className="btn btn-outline-success btn-sm" disabled={!detalle} onClick={exportarExcel}>Exportar Excel</button>
            <button className="btn btn-secondary btn-sm" onClick={() => { setDetalle(null); setCargandoDetalle(false) }}>Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  ) : null

  return (
    <>
      <button className="btn btn-light btn-sm position-relative" onClick={() => { setAbierto(v => !v); void cargar() }} title="Notificaciones">
        <Bell size={16} />
        {sinLeer > 0 && (
          <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">{sinLeer}</span>
        )}
      </button>

      {abierto && createPortal(
        <>
          <div className="notif-overlay" onClick={() => setAbierto(false)} />
          <div className="notif-panel">
            <div className="notif-panel-header">Alertas de productos agotados</div>
            <div className="notif-panel-body">
              {alertas.length === 0 && <div className="notif-empty">Sin notificaciones.</div>}
              {alertas.map(n => (
                <div key={n.codigoNotificacion} className={`notif-item ${n.leida ? 'notif-item-leida' : ''}`}>
                  <div className="notif-item-titulo">{n.titulo}</div>
                  <div className="notif-item-fecha">{formatoFechaHora(n.fechaCreacion)}</div>
                  <button className={`btn btn-sm ${n.leida ? 'btn-outline-secondary' : 'btn-primary'} w-100`} onClick={() => { setAbierto(false); void leer(n) }}>
                    {n.leida ? 'Ver alerta' : 'Leer alerta'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>,
        document.body
      )}

      {modal && createPortal(modal, document.body)}
    </>
  )
}

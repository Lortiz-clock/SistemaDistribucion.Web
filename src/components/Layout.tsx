import { useState, useEffect } from 'react'
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  ShieldUser, Package, Truck, ShoppingCart, ClipboardList,
  ShieldCheck, LayoutDashboard, Layers, ClipboardCheck, PlayingCardsFan,
  ChevronDown, PackageOpen, BriefcaseBusiness, UserCog, Timeline,
  FileText, BarChart3, Combine, ChartSpline, Navigation, XCircle, Wallet, BadgePercent, Bell
} from 'lucide-react'
import './Layout.css'
import './tema-oscuro.css'
import './menu-acordeon.css'
import { obtenerNombreUsuario } from '../services/authService'
import { consultarNotificaciones, marcarNotificacionLeida, consultarDetalleFaltantes } from '../services/notificacionService'
import { formatoFecha } from '../utils/formato'
import type { Modulo } from '../interfaces/UsuarioLogin'
import type { Notificacion, NotificacionFaltantesDetalle } from '../interfaces/Notificacion'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as XLSX from 'xlsx'

const iconosDisponibles: Record<string, any> = {
  ShieldUser, Package, Truck, ShoppingCart, ClipboardList, PlayingCardsFan,
  ShieldCheck, Layers, ClipboardCheck, PackageOpen, BriefcaseBusiness, UserCog, Timeline, 
  FileText, BarChart3, Combine, ChartSpline, Navigation, XCircle, Wallet, BadgePercent
}

// ═══ Definición de grupos: módulos que se muestran juntos ═══
// IMPORTANTE: cada "contiene" debe ser IGUAL a la rutaFront que viene de la base de datos.
const definicionGrupos = [
  {
    nombre: 'Ordenes de Compra',
    icono: ShoppingCart,
    prefijos: ['/dashboard/ordenes', '/dashboard/recepcion', '/dashboard/proveedores'],
    items: [
      { contiene: '/dashboard/ordenes/nueva', nombre: 'Nueva Orden' },
      { contiene: '/dashboard/ordenes/listar', nombre: 'Ordenes de Compra' },
      { contiene: '/dashboard/proveedores', nombre: 'Proveedores' },
      { contiene: '/dashboard/recepcion', nombre: 'Recepcion' }
    ]
  },
  {
    nombre: 'Reportes',
    icono: BarChart3,
    prefijos: ['/dashboard/reportes'],
    items: [
      { contiene: '/dashboard/reportes/inventario', nombre: 'Reporte Inventario' },
      { contiene: '/dashboard/reportes/compras', nombre: 'Reporte Compras' },
      { contiene: '/dashboard/reportes/vendedores', nombre: 'Reporte Vendedores' }
    ]
  },
  {
    nombre: 'Ventas',
    icono: Package,
    prefijos: ['/dashboard/pedidos', '/dashboard/preparacion', '/dashboard/despacho', '/dashboard/facturacion', '/dashboard/motivos-no-visita', '/dashboard/planificador', '/dashboard/clientes'],
    items: [
      { contiene: '/dashboard/pedidos', nombre: 'Pedidos' },
      { contiene: '/dashboard/preparacion', nombre: 'Preparacion Pedidos' },
      { contiene: '/dashboard/despacho', nombre: 'Despacho Pedidos' },
      { contiene: '/dashboard/facturacion', nombre: 'Facturacion FEL' },
      { contiene: '/dashboard/motivos-no-visita', nombre: 'Motivos de No Visita' },
      { contiene: '/dashboard/planificador', nombre: 'Planificador de Rutas' },
      { contiene: '/dashboard/clientes', nombre: 'Clientes' }
    ]
  },
  {
    nombre: 'Catalogo e Inventario',
    icono: Layers,
    prefijos: ['/dashboard/productos', '/dashboard/inventario', '/dashboard/marca', '/dashboard/categorias'],
    items: [
      { contiene: '/dashboard/productos', nombre: 'Productos' },
      { contiene: '/dashboard/inventario', nombre: 'Inventario' },
      { contiene: '/dashboard/marca', nombre: 'Marca' },
      { contiene: '/dashboard/categorias', nombre: 'Categorias' }
    ]
  },
  {
    nombre: 'Administracion',
    icono: ShieldUser,
    prefijos: ['/dashboard/usuarios', '/dashboard/roles', '/dashboard/modulos', '/dashboard/empleados', '/dashboard/puestos', '/dashboard/repartidores', '/dashboard/notificacion-destinatarios'],
    items: [
      { contiene: '/dashboard/usuarios', nombre: 'Usuarios' },
      { contiene: '/dashboard/roles', nombre: 'Roles' },
      { contiene: '/dashboard/modulos', nombre: 'Modulos' },
      { contiene: '/dashboard/empleados', nombre: 'Empleados' },
      { contiene: '/dashboard/puestos', nombre: 'Puestos' },
       { contiene: '/dashboard/repartidores', nombre: 'Repartidores' },
       { contiene: '/dashboard/notificacion-destinatarios', nombre: 'Destinatarios Notificaciones' }
    ]
  }
]

interface GrupoMenu {
  nombre: string
  icono: any
  items: Modulo[]
  esLinkDirecto: boolean
  ruta?: string
}

function agruparModulos(modulos: Modulo[]): GrupoMenu[] {
  const grupos: GrupoMenu[] = []
  const yaAgrupados: string[] = []

  for (const def of definicionGrupos) {
    // Los módulos del usuario que pertenecen a este grupo (en el orden del grupo)
    const items = def.items
      .map((i) => modulos.find((m) => m.rutaFront === i.contiene))
      .filter((m): m is Modulo => !!m)

    if (items.length >= 2) {
      // ═══ 2 o más módulos del grupo → ACORDEÓN ═══
      grupos.push({ nombre: def.nombre, icono: def.icono, items, esLinkDirecto: false })
      items.forEach((i) => yaAgrupados.push(i.rutaFront))
    } else if (items.length === 1) {
      // ═══ Solo 1 módulo del grupo → LINK DIRECTO (sin acordeón) ═══
      grupos.push({
        nombre: items[0].nombre,
        icono: iconosDisponibles[items[0].icono] || def.icono,
        items: [items[0]],
        esLinkDirecto: true,
        ruta: items[0].rutaFront
      })
      yaAgrupados.push(items[0].rutaFront)
    }
  }

  // Los demás módulos: links directos, en su orden original
  modulos
    .filter((m) => !yaAgrupados.includes(m.rutaFront))
    .forEach((m) => {
      grupos.push({
        nombre: m.nombre,
        icono: iconosDisponibles[m.icono] || LayoutDashboard,
        items: [m],
        esLinkDirecto: true,
        ruta: m.rutaFront
      })
    })

  return grupos
}

function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const nombre = obtenerNombreUsuario()

  const [modulosPermitidos, setModulosPermitidos] = useState<Modulo[]>([])
  const [grupoAbierto, setGrupoAbierto] = useState<string | null>(null)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([])
  const [panelNotificaciones, setPanelNotificaciones] = useState(false)
  const [detalleNotificacion, setDetalleNotificacion] = useState<NotificacionFaltantesDetalle | null>(null)

  const cargarNotificaciones = async () => {
    try {
      const respuesta = await consultarNotificaciones()
      if (respuesta.exito && respuesta.datos) setNotificaciones(respuesta.datos)
    } catch {
      setNotificaciones([])
    }
  }

  const marcarLeida = async (codigoNotificacion: number) => {
    try {
      const respuesta = await marcarNotificacionLeida(codigoNotificacion)
      if (respuesta.exito) setNotificaciones(prev => prev.map(n => n.codigoNotificacion === codigoNotificacion ? { ...n, leida: true } : n))
    } catch {
      setPanelNotificaciones(false)
    }
  }

  const abrirDetalle = async (codigoNotificacion: number) => {
    try {
      const respuesta = await consultarDetalleFaltantes(codigoNotificacion)
      if (respuesta.exito && respuesta.datos) setDetalleNotificacion(respuesta.datos)
    } catch {
      setDetalleNotificacion(null)
    }
  }

  const exportarNotificacionExcel = (n: Notificacion) => {
    const hoja = XLSX.utils.json_to_sheet([{
      Codigo: n.codigoNotificacion,
      Titulo: n.titulo,
      Mensaje: n.mensaje,
      Leida: n.leida ? 'Si' : 'No',
      Fecha: formatoFecha(n.fechaCreacion)
    }])
    hoja['!cols'] = [{ wch: 10 }, { wch: 24 }, { wch: 70 }, { wch: 10 }, { wch: 22 }]
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Notificacion')
    XLSX.writeFile(libro, `notificacion-${n.codigoNotificacion}.xlsx`)
  }

  const descargarPdfFaltantes = async (codigoNotificacion: number) => {
    try {
      const respuesta = await consultarDetalleFaltantes(codigoNotificacion)
      if (!respuesta.exito || !respuesta.datos) return
      const detalle = respuesta.datos
      const doc = new jsPDF()
      doc.text(detalle.titulo, 14, 16)
      doc.text(detalle.mensaje, 14, 24)
      autoTable(doc, {
        head: [['Producto', 'Solicitado', 'Disponible', 'Faltante', 'Pedidos']],
        body: detalle.detalle.map(f => [f.nombreProducto, f.cantidadSolicitada, f.cantidadDisponible, f.cantidadFaltante, f.pedidosAfectados]),
        startY: 32
      })
      doc.save(`faltantes-cierre-${codigoNotificacion}.pdf`)
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const temporizador = window.setTimeout(() => void cargarNotificaciones(), 0)
    return () => window.clearTimeout(temporizador)
  }, [])

  useEffect(() => {
    const guardados = localStorage.getItem('modulos')
    if (guardados) {
      setModulosPermitidos(JSON.parse(guardados))
    } else {
      navigate('/')
    }
  }, [navigate])

  // Abre automáticamente el grupo de la ruta actual
  useEffect(() => {
    const ruta = location.pathname
    const grupo = definicionGrupos.find((g) =>
      g.prefijos.some((p) => ruta.startsWith(p))
    )
    if (grupo) setGrupoAbierto(grupo.nombre)
  }, [location.pathname])

  // Cierra el menú móvil al navegar
  useEffect(() => {
    setMenuAbierto(false)
  }, [location.pathname])


  // Auto-etiqueta tablas para vista móvil (usa th -> data-label en td)
  useEffect(() => {
    const aplicarEtiquetasMoviles = () => {
      const tablas = document.querySelectorAll('.layout-content table.table:not(.no-mobile-card)')
      tablas.forEach((tabla) => {
        const headers = Array.from(tabla.querySelectorAll(':scope > thead > th')).map((th) =>
          (th.textContent || '').replace(/\s+/g, ' ').trim()
        )
        tabla.querySelectorAll(':scope > tbody > tr').forEach((tr) => {
          const celdas = Array.from(tr.children).filter(
            (n): n is HTMLTableCellElement => n instanceof HTMLTableCellElement
          )
          if (celdas.length === 1 && celdas[0].hasAttribute('colspan')) {
            celdas[0].classList.add('sin-registros')
            return
          }
          celdas.forEach((td, i) => {
            if (!td.getAttribute('data-label') && headers[i]) td.setAttribute('data-label', headers[i])
            const label = (td.getAttribute('data-label') || '').toLowerCase()
            if (label === 'acciones' || label === 'accion' || label === 'acción' || label === 'opciones') td.classList.add('col-acciones')
          })
        })
        tabla.querySelectorAll(':scope > tfoot > tr').forEach((tr) => {
          const celdas = Array.from(tr.children).filter(
            (n): n is HTMLTableCellElement => n instanceof HTMLTableCellElement
          )
          celdas.forEach((td, i) => {
            if (!td.getAttribute('data-label') && headers[i]) td.setAttribute('data-label', headers[i])
          })
        })
      })
    }

    aplicarEtiquetasMoviles()
    const main = document.querySelector('.layout-content')
    if (!main) return
    const observer = new MutationObserver(() => aplicarEtiquetasMoviles())
    observer.observe(main, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [location.pathname])

  const cerrarSesion = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('nombreUsuario')
    localStorage.removeItem('nombreRol')
    localStorage.removeItem('codigoRol')
    localStorage.removeItem('modulos')
    window.location.href = '/'
  }

  const grupos = agruparModulos(modulosPermitidos)

  return (
    <div className="layout-wrapper">
      {Array.from({ length: 12 }).map((_, i) => (
        <span key={i} className="snow" style={{ left: `${Math.random() * 100}%`, animationDuration: `${5 + Math.random() * 5}s`, fontSize: `${10 + Math.random() * 10}px` }}>❄</span>
      ))}
      <aside className={`layout-sidebar ${menuAbierto ? 'abierto' : ''}`}>
        <h4 className="layout-sidebar-title">Distribución</h4>
        <nav className="nav flex-column">

          {grupos.map((grupo, i) => {
            if (grupo.esLinkDirecto) {
              return (
                <NavLink
                  to={grupo.ruta!}
                  key={grupo.nombre}
                  style={{ '--li': i } as React.CSSProperties}
                  className={({ isActive }) => `nav-link layout-nav-link ${isActive ? 'active' : ''}`}
                >
                  <grupo.icono size={18} style={{ marginRight: '10px' }} />
                  {grupo.nombre}
                </NavLink>
              )
            }

            // ─── Grupo acordeón ───
            const abierto = grupoAbierto === grupo.nombre
            const activo = grupo.items.some((it) => location.pathname.startsWith(it.rutaFront))

            return (
              <div
                key={grupo.nombre}
                className={`nav-item layout-grupo ${abierto ? 'abierto' : ''} ${activo ? 'grupo-activo' : ''}`}
                style={{ '--li': i } as React.CSSProperties}
              >
                <button
                  type="button"
                  className="nav-link layout-nav-link layout-grupo-btn d-flex justify-content-between align-items-center w-100 text-start"
                  aria-expanded={abierto}
                  onClick={() => setGrupoAbierto(abierto ? null : grupo.nombre)}
                >
                  <span className="layout-grupo-titulo">
                    <grupo.icono size={18} />
                    <span>{grupo.nombre}</span>
                  </span>
                   <span className="layout-grupo-extra">
                     <ChevronDown size={16} className="layout-chevron" />
                   </span>
                </button>

                {/* Siempre renderizado para poder animar la apertura */}
                <div className="layout-submenu-wrap">
                  <div className="layout-submenu">
                    {grupo.items.map((item) => (
                      <NavLink
                        to={item.rutaFront}
                        key={item.rutaFront}
                        className={({ isActive }) =>
                          `nav-link layout-submenu-link ${isActive ? 'active' : ''}`}
                      >
                        {item.nombre}
                      </NavLink>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </nav>
      </aside>

      <div
        className={`layout-overlay ${menuAbierto ? 'visible' : ''}`}
        onClick={() => setMenuAbierto(false)}
      />

      <div className="layout-main">
        <header className="layout-header">
          <div className="d-flex align-items-center" style={{ minWidth: 0 }}>
            <button className="layout-menu-toggle" onClick={() => setMenuAbierto(true)}>
              ☰
            </button>
             <span className="text-white me-3 text-truncate">Hola bienvenido, {nombre}</span>
          </div>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            <div style={{ position: 'relative' }}>
              <button
                className="btn btn-light btn-sm position-relative"
                onClick={() => setPanelNotificaciones(v => !v)}
                title="Notificaciones"
              >
                <Bell size={16} />
                {notificaciones.some(n => !n.leida) && (
                  <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">
                    {notificaciones.filter(n => !n.leida).length}
                  </span>
                )}
              </button>
              {panelNotificaciones && (
                <div className="list-group shadow panel-notificaciones" style={{ position: 'fixed', right: 8, top: 80, width: 380, maxHeight: 220, overflowY: 'scroll', zIndex: 2000 }}>
                  {notificaciones.filter(n => n.tipo === 'FALTANTE_STOCK_CIERRE').map(n => (
                    <div key={n.codigoNotificacion} className="list-group-item bg-white notificacion-card">
                      <div className={`small fw-semibold mb-2 ${n.leida ? 'text-muted' : ''}`}>{n.titulo}</div>
                      <button
                        className={`btn btn-sm ${n.leida ? 'btn-outline-secondary disabled' : 'btn-primary'} w-100`}
                        disabled={n.leida}
                        onClick={() => { void abrirDetalle(n.codigoNotificacion); void marcarLeida(n.codigoNotificacion) }}
                      >
                        {n.leida ? 'Leída' : 'Leer alerta'}
                      </button>
                    </div>
                  ))}
                  {!notificaciones.some(n => n.tipo === 'FALTANTE_STOCK_CIERRE') && <div className="list-group-item text-muted small">Sin notificaciones.</div>}
                </div>
              )}
            </div>
            <button className="btn btn-danger btn-sm" onClick={cerrarSesion}>
              Cerrar Sesión
            </button>
          </div>
        </header>

        {detalleNotificacion && (
          <div className="modal d-block" style={{ background: 'rgba(0,0,0,.5)', zIndex: 3000 }}>
            <div className="modal-dialog modal-lg">
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">{detalleNotificacion.titulo}</h5>
                  <button type="button" className="btn-close" onClick={() => setDetalleNotificacion(null)} />
                </div>
                <div className="modal-body">
                  <p>{detalleNotificacion.mensaje}</p>
                  <div className="table-responsive">
                    <table className="table table-sm">
                      <thead><tr><th>Producto</th><th>Solicitado</th><th>Disponible</th><th>Faltante</th><th>Pedidos</th></tr></thead>
                      <tbody>
                        {detalleNotificacion.detalle.map((f, i) => (
                          <tr key={i}><td>{f.nombreProducto}</td><td>{f.cantidadSolicitada}</td><td>{f.cantidadDisponible}</td><td>{f.cantidadFaltante}</td><td>{f.pedidosAfectados}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="modal-footer">
                  <button className="btn btn-outline-primary" onClick={() => void descargarPdfFaltantes(detalleNotificacion.codigoNotificacion)}>Exportar PDF</button>
                  <button className="btn btn-outline-secondary" onClick={() => exportarNotificacionExcel({ codigoNotificacion: detalleNotificacion.codigoNotificacion, codigoUsuario: 0, tipo: 'FALTANTE_STOCK_CIERRE', titulo: detalleNotificacion.titulo, mensaje: detalleNotificacion.mensaje, codigoReferencia: null, leida: true, fechaCreacion: detalleNotificacion.fechaCreacion })}>Exportar Excel</button>
                  <button className="btn btn-secondary" onClick={() => setDetalleNotificacion(null)}>Cerrar</button>
                </div>
              </div>
            </div>
          </div>
        )}

        <main className="layout-content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default Layout

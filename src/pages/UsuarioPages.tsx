import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { consultarUsuario } from '../services/usuarioService'
import type { UsuarioConsulta } from '../interfaces/UsuarioConsulta'
import './UsuarioPage.css'

export default function UsuarioPage() {
  const [usuarios, setUsuarios] = useState<UsuarioConsulta[]>([])
  const [mensaje, setMensaje] = useState('')
  const [busqueda, setBusqueda] = useState('')

  const filtrados = usuarios.filter((item) => {
    const q = busqueda.toLowerCase().trim()
    if (!q) return true
    return (
      String(item.codigoUsuario).includes(q) ||
      (item.nombreUsuario || '').toLowerCase().includes(q) ||
      (item.nombreCompleto || '').toLowerCase().includes(q) ||
      (item.nombre || '').toLowerCase().includes(q)
    )
  })

  const cargar = async () => {
    try {
      const respuesta = await consultarUsuario()
      if (respuesta.exito && respuesta.datos) {
        setUsuarios(respuesta.datos)
        setMensaje('')
      } else {
        setUsuarios([])
        setMensaje(respuesta.mensaje)
      }
    } catch {
      setUsuarios([])
      setMensaje('No fue posible comunicarse con la API.')
    }
  }

  useEffect(() => { void cargar() }, [])

  return (
    <div className="usuario-page pagina-lista">
      <div className="usuario-container pagina-lista-interna">
        <div className="usuario-header">
          <h1 className="usuario-title">Consulta de Usuarios</h1>
          <p className="usuario-subtitle">Consulta los usuarios registrados en el sistema.</p>
        </div>

        <div className="usuario-card tarjeta-lista">
          <div className="usuario-card-header">
            <h2 className="usuario-card-title">Usuarios registrados</h2>
            <div className="d-flex align-items-center gap-3">
              <span className="usuario-total">Total: {filtrados.length}</span>
              <Link to="/dashboard/usuarios/agregar" className="btn btn-primary btn-sm">+ Agregar Usuario</Link>
            </div>
          </div>

          {mensaje && <div className="alert alert-info usuario-mensaje" role="alert">{mensaje}</div>}

          <div className="mb-3">
            <input
              type="text"
              className="form-control"
              placeholder="Buscar por usuario, nombre completo o rol..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          <div className="usuario-table-container tabla-scroll">
            <table className="table table-bordered usuario-table">
              <thead>
                <tr>
                  <th className="col-codigo">Código</th>
                  <th className="col-usuario">Usuario</th>
                  <th className="col-nombre">Nombre Completo</th>
                  <th className="col-rol">Rol</th>
                  <th className="col-estado">Estado</th>
                  <th className="col-acciones">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.length > 0 ? filtrados.map((item) => (
                  <tr key={item.codigoUsuario}>
                    <td className="col-codigo">{item.codigoUsuario}</td>
                    <td className="col-usuario">{item.nombreUsuario}</td>
                    <td className="col-nombre">{item.nombreCompleto}</td>
                    <td className="col-rol">{item.nombre}</td>
                    <td className="col-estado">
                      <span className={item.estado ? 'estado-activo' : 'estado-inactivo'}>
                        {item.estado ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="col-acciones">
                      <Link to={`/dashboard/usuarios/editar/${item.codigoUsuario}`} className="btn btn-sm btn-outline-primary">Editar</Link>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={6} className="sin-registros">No existen usuarios registrados.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { agregarUsuario } from '../services/usuarioService'
import { consultarEmpleados } from '../services/empleadoServices'
import { consultarRoles } from '../services/rolService'
import type { UsuarioAgregar } from '../interfaces/UsuarioAgregar'
import type { EmpleadoConsulta } from '../interfaces/EmpleadoConsulta'
import type { RolConsulta } from '../interfaces/Rol'
import './AgregarUsuarioPage.css'

export default function AgregarUsuarioPage() {
  const navigate = useNavigate()
  const [empleados, setEmpleados] = useState<EmpleadoConsulta[]>([])
  const [roles, setRoles] = useState<RolConsulta[]>([])
  const [busquedaEmpleado, setBusquedaEmpleado] = useState('')
  const [usuario, setUsuario] = useState<UsuarioAgregar>({
    codigoEmpleado: 0,
    codigoRol: 0,
    nombreUsuario: '',
    passwordHash: '',
    estado: true
  })
  const [mensaje, setMensaje] = useState('')
  const [exito, setExito] = useState<boolean | null>(null)

  useEffect(() => {
    const cargar = async () => {
      try {
        const [re, rr] = await Promise.all([consultarEmpleados(), consultarRoles()])
        if (re.exito && re.datos) setEmpleados(re.datos.filter(e => e.estado))
        if (rr.exito && rr.datos) setRoles(rr.datos.filter(r => r.estado))
      } catch {
        setMensaje('No fue posible cargar empleados o roles.')
        setExito(false)
      }
    }
    void cargar()
  }, [])

  const nombreEmpleado = (e: EmpleadoConsulta) =>
    [e.primerNombre, e.segundoNombre, e.primerApellido, e.segundoApellido].filter(Boolean).join(' ')

  const empleadosFiltrados = useMemo(() => {
    const q = busquedaEmpleado.trim().toLowerCase()
    if (!q) return empleados
    return empleados.filter(e => nombreEmpleado(e).toLowerCase().includes(q))
  }, [empleados, busquedaEmpleado])

  const seleccionarEmpleado = (valor: string) => {
    setBusquedaEmpleado(valor)
    const q = valor.trim().toLowerCase()
    const encontrado = empleados.find(e => nombreEmpleado(e).toLowerCase() === q)
    setUsuario(prev => ({ ...prev, codigoEmpleado: encontrado?.codigoEmpleado ?? 0 }))
  }

  const manejarCambio = (evento: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = evento.target
    setUsuario({
      ...usuario,
      [name]:
        name === 'codigoRol'
          ? Number(value)
          : name === 'estado'
            ? value === 'true'
            : value
    })
  }

  const guardarUsuario = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!usuario.codigoEmpleado || !usuario.codigoRol) {
      setMensaje('Selecciona un empleado de la lista y un rol.')
      setExito(false)
      return
    }
    try {
      const respuesta = await agregarUsuario(usuario)
      setMensaje(respuesta.mensaje)
      setExito(respuesta.exito)
      if (respuesta.exito) {
        setTimeout(() => navigate('/dashboard/usuarios'), 1000)
      }
    } catch {
      setMensaje('No fue posible comunicarse con la API.')
      setExito(false)
    }
  }

  return (
    <div className="agregar-usuario-page">
      <div className="agregar-usuario-container">
        <div className="agregar-usuario-header">
          <h1 className="agregar-usuario-title">Agregar Usuario</h1>
          <p className="agregar-usuario-subtitle">Registra un nuevo usuario en el sistema.</p>
        </div>

        <div className="agregar-usuario-card">
          <div className="agregar-usuario-card-header">
            <h2>Información del Usuario</h2>
          </div>

          {mensaje && <div className={exito ? 'alert alert-success' : 'alert alert-danger'}>{mensaje}</div>}

          <form onSubmit={guardarUsuario}>
            <div className="row">
              <div className="col-md-6 mb-3">
                <label className="form-label">Empleado</label>
                <input
                  className="form-control"
                  list="lista-empleados"
                  placeholder="Escribe para buscar empleado..."
                  value={busquedaEmpleado}
                  onChange={e => seleccionarEmpleado(e.target.value)}
                  required
                />
                <datalist id="lista-empleados">
                  {empleadosFiltrados.map(e => (
                    <option key={e.codigoEmpleado} value={nombreEmpleado(e)} />
                  ))}
                </datalist>
                <small className="text-muted">{usuario.codigoEmpleado ? `Empleado seleccionado: ${busquedaEmpleado}` : 'Selecciona un empleado de la lista.'}</small>
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">Rol</label>
                <select className="form-select" name="codigoRol" value={usuario.codigoRol} onChange={manejarCambio} required>
                  <option value={0}>Seleccione un rol</option>
                  {roles.map(r => (
                    <option key={r.codigoRol} value={r.codigoRol}>{r.nombre}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mb-3">
              <label className="form-label">Nombre de Usuario</label>
              <input type="text" className="form-control" name="nombreUsuario" value={usuario.nombreUsuario} onChange={manejarCambio} required />
            </div>

            <div className="row">
              <div className="col-md-6 mb-3">
                <label className="form-label">Contraseña</label>
                <input type="password" className="form-control" name="passwordHash" value={usuario.passwordHash} onChange={manejarCambio} required />
              </div>

              <div className="col-md-6 mb-3">
                <label className="form-label">Estado</label>
                <select className="form-select" name="estado" value={String(usuario.estado)} onChange={manejarCambio}>
                  <option value="true">Activo</option>
                  <option value="false">Inactivo</option>
                </select>
              </div>
            </div>

            <div className="agregar-usuario-actions d-flex gap-2 justify-content-end">
              <Link to="/dashboard/usuarios" className="btn btn-secondary">Cancelar</Link>
              <button type="submit" className="btn btn-primary">Guardar Usuario</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

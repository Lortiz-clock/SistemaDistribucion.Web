import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { buscarUsuario, editarUsuario } from '../services/usuarioService'
import { consultarEmpleados } from '../services/empleadoServices'
import { consultarRoles } from '../services/rolService'
import type { UsuarioEditar } from '../interfaces/UsuarioEditar'
import type { EmpleadoConsulta } from '../interfaces/EmpleadoConsulta'
import type { RolConsulta } from '../interfaces/Rol'
import './AgregarUsuarioPage.css'

export default function EditarUsuarioPage() {
  const { codigoUsuario } = useParams()
  const navigate = useNavigate()
  const [empleados, setEmpleados] = useState<EmpleadoConsulta[]>([])
  const [roles, setRoles] = useState<RolConsulta[]>([])
  const [busquedaEmpleado, setBusquedaEmpleado] = useState('')
  const [usuario, setUsuario] = useState<UsuarioEditar | null>(null)
  const [mensaje, setMensaje] = useState('')
  const [exito, setExito] = useState<boolean | null>(null)
  const [cargando, setCargando] = useState(true)

  const nombreEmpleado = (e: EmpleadoConsulta) =>
    [e.primerNombre, e.segundoNombre, e.primerApellido, e.segundoApellido].filter(Boolean).join(' ')

  useEffect(() => {
    const cargar = async () => {
      try {
        const [re, rr, ru] = await Promise.all([consultarEmpleados(), consultarRoles(), buscarUsuario(Number(codigoUsuario))])
        if (re.exito && re.datos) setEmpleados(re.datos)
        if (rr.exito && rr.datos) setRoles(rr.datos)
        if (ru.exito && ru.datos) {
          setUsuario({
            codigoUsuario: ru.datos.codigoUsuario,
            codigoEmpleado: ru.datos.codigoEmpleado,
            codigoRol: ru.datos.codigoRol,
            nombreUsuario: ru.datos.nombreUsuario,
            passwordHash: '',
            estado: ru.datos.estado
          })
          const emp = (re.datos || []).find(e => e.codigoEmpleado === ru.datos!.codigoEmpleado)
          if (emp) setBusquedaEmpleado(nombreEmpleado(emp))
        } else {
          setMensaje(ru.mensaje)
          setExito(false)
        }
      } catch {
        setMensaje('No fue posible comunicarse con la API.')
        setExito(false)
      } finally {
        setCargando(false)
      }
    }
    void cargar()
  }, [codigoUsuario])

  const empleadosFiltrados = useMemo(() => {
    const q = busquedaEmpleado.trim().toLowerCase()
    if (!q) return empleados
    return empleados.filter(e => nombreEmpleado(e).toLowerCase().includes(q))
  }, [empleados, busquedaEmpleado])

  const seleccionarEmpleado = (valor: string) => {
    if (!usuario) return
    setBusquedaEmpleado(valor)
    const q = valor.trim().toLowerCase()
    const encontrado = empleados.find(e => nombreEmpleado(e).toLowerCase() === q)
    setUsuario(prev => prev ? ({ ...prev, codigoEmpleado: encontrado?.codigoEmpleado ?? 0 }) : prev)
  }

  const manejarCambio = (evento: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (!usuario) return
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
    if (!usuario) return
    if (!usuario.codigoEmpleado || !usuario.codigoRol) {
      setMensaje('Selecciona un empleado de la lista y un rol.')
      setExito(false)
      return
    }
    try {
      const respuesta = await editarUsuario({
        ...usuario,
        passwordHash: usuario.passwordHash?.trim() === '' ? null : usuario.passwordHash
      })
      setMensaje(respuesta.mensaje)
      setExito(respuesta.exito)
      if (respuesta.exito) setTimeout(() => navigate('/dashboard/usuarios'), 1000)
    } catch {
      setMensaje('No fue posible comunicarse con la API.')
      setExito(false)
    }
  }

  if (cargando) return <div className="container-fluid p-4"><p>Cargando datos del usuario...</p></div>

  return (
    <div className="agregar-usuario-page">
      <div className="agregar-usuario-container">
        <div className="agregar-usuario-header">
          <h1 className="agregar-usuario-title">Editar Usuario</h1>
          <p className="agregar-usuario-subtitle">Modifica los datos del usuario seleccionado.</p>
        </div>

        <div className="agregar-usuario-card">
          <div className="agregar-usuario-card-header">
            <h2>Información del Usuario</h2>
          </div>

          {mensaje && <div className={exito ? 'alert alert-success' : 'alert alert-danger'}>{mensaje}</div>}

          {usuario && (
            <form onSubmit={guardarUsuario}>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label">Empleado</label>
                  <input
                    className="form-control"
                    list="lista-empleados-editar"
                    placeholder="Escribe para buscar empleado..."
                    value={busquedaEmpleado}
                    onChange={e => seleccionarEmpleado(e.target.value)}
                    required
                  />
                  <datalist id="lista-empleados-editar">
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
                  <label className="form-label">Nueva Contraseña (dejar vacío para no cambiarla)</label>
                  <input type="password" className="form-control" name="passwordHash" value={usuario.passwordHash ?? ''} onChange={manejarCambio} placeholder="********" />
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
                <button type="submit" className="btn btn-primary">Guardar Cambios</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

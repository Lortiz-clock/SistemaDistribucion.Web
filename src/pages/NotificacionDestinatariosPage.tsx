import { useEffect, useState } from 'react'
import { consultarUsuariosActivos, consultarDestinatarios, asignarDestinatario, quitarDestinatario } from '../services/notificacionDestinatarioService'

export default function NotificacionDestinatariosPage() {
  const [usuarios, setUsuarios] = useState<{ codigoUsuario: number; nombreUsuario: string; nombreCompleto: string; nombreRol: string }[]>([])
  const [destinatarios, setDestinatarios] = useState<number[]>([])

  const cargar = async () => {
    const u = await consultarUsuariosActivos()
    if (u.exito && u.datos) setUsuarios(u.datos)
    const d = await consultarDestinatarios()
    if (d.exito && d.datos) setDestinatarios(d.datos)
  }

  useEffect(() => { void cargar() }, [])

  const toggle = async (codigoUsuario: number, activo: boolean) => {
    if (activo) await asignarDestinatario(codigoUsuario)
    else await quitarDestinatario(codigoUsuario)
    await cargar()
  }

  return (
    <div className="container py-3">
      <h4>Destinatarios de notificaciones de faltantes</h4>
      <table className="table table-sm">
        <thead><tr><th>Usuario</th><th>Rol</th><th>Notificar</th></tr></thead>
        <tbody>
          {usuarios.map(u => (
            <tr key={u.codigoUsuario}>
              <td>{u.nombreCompleto} ({u.nombreUsuario})</td>
              <td>{u.nombreRol}</td>
              <td>
                <input type="checkbox" checked={destinatarios.includes(u.codigoUsuario)} onChange={e => void toggle(u.codigoUsuario, e.target.checked)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

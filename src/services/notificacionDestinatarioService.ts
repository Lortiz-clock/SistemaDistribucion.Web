import api from './api'
import type { RespuestaApi } from '../interfaces/RespuestaApi'

export const consultarUsuariosActivos = async () =>
  (await api.get<RespuestaApi<{ codigoUsuario: number; nombreUsuario: string; nombreCompleto: string; nombreRol: string }[]>>('/api/NotificacionDestinatarios/Usuarios')).data

export const consultarDestinatarios = async () =>
  (await api.get<RespuestaApi<number[]>>('/api/NotificacionDestinatarios')).data

export const asignarDestinatario = async (codigoUsuario: number) =>
  (await api.post<RespuestaApi<boolean>>('/api/NotificacionDestinatarios', { codigoUsuario })).data

export const quitarDestinatario = async (codigoUsuario: number) =>
  (await api.delete<RespuestaApi<boolean>>(`/api/NotificacionDestinatarios/${codigoUsuario}`)).data
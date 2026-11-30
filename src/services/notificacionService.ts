import api from './api'
import type { RespuestaApi } from '../interfaces/RespuestaApi'
import type { Notificacion, NotificacionFaltantesDetalle } from '../interfaces/Notificacion'

export const consultarNotificaciones = async () =>
  (await api.get<RespuestaApi<Notificacion[]>>('/api/Notificaciones')).data

export const marcarNotificacionLeida = async (codigoNotificacion: number) =>
  (await api.post<RespuestaApi<boolean>>(`/api/Notificaciones/${codigoNotificacion}/MarcarLeida`)).data

export const consultarDetalleFaltantes = async (codigoNotificacion: number) =>
  (await api.get<RespuestaApi<NotificacionFaltantesDetalle>>(`/api/Notificaciones/${codigoNotificacion}/DetalleFaltantes`)).data

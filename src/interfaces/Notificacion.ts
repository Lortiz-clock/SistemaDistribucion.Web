export interface Notificacion {
  codigoNotificacion: number
  codigoUsuario: number
  tipo: string
  titulo: string
  mensaje: string
  codigoReferencia?: number | null
  leida: boolean
  fechaCreacion: string
}

export interface FaltanteCierreDetalle {
  codigoProducto?: number | null
  nombreProducto: string
  cantidadSolicitada: number
  cantidadDisponible: number
  cantidadFaltante: number
  pedidosAfectados: number
}

export interface NotificacionFaltantesDetalle {
  codigoNotificacion: number
  titulo: string
  mensaje: string
  fechaCreacion: string
  detalle: FaltanteCierreDetalle[]
}

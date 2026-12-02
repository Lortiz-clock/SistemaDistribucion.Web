export interface PedidoConsulta {
  codigoPedido: number
  codigoCliente: number
  nombreCliente: string
  nit?: string | null
  direccion?: string | null
  codigoEmpleado: number
  nombreVendedor?: string
  fechaPedido: string
  fechaVenta: string
  fechaEntregaProgramada?: string | null
  codigoEstadoPedido: number
  nombreEstado: string
  codigoCierre: number | null
  codigoMotivo: number | null
  observaciones: string | null
  totalVenta: number
  utilidad: number
  codigoRepartidor?: number | null
  codigoUsuarioPrepara?: number | null
  codigoUsuarioCarga?: number | null
  codigoUsuarioEntrega?: number | null
  codigoUsuarioLiquida?: number | null
}

export interface PedidoDetalle {
  codigoPedidoDetalle: number
  codigoProducto: number
  nombreProducto: string
  unidadesCaja?: number
  codigoProductoBodega: number | null
  cantidad: number
  cantidadEntregada: number | null
  precioVenta: number
  utilidadUnitaria: number
  esFaltante: boolean
  cantidadRechazada: number
  cantidadDevuelta: number
  esContable: boolean
  cantidadContable?: number
  cantidadNoContable?: number
}

export interface PedidoHistorial {
  codigoHistorial: number
  codigoEstadoAnterior: number | null
  codigoEstadoNuevo: number
  fechaCambio: string
  codigoUsuario: number
  codigoMotivo: number | null
}
export interface PedidoOperacion {
  codigoPedido: number; codigoCliente: number; nombreCliente: string; direccion: string; referencia: string;
  latitud?: number | null; longitud?: number | null; fechaPedido: string; fechaEntregaProgramada?: string | null;
  codigoEstadoPedido: number; nombreEstado: string; codigoEmpleado: number; nombreVendedor: string; codigoRepartidor?: number | null; nombreRepartidor?: string; codigoDespacho?: number | null; estadoDespacho?: string;
  totalVenta: number; totalUnidades: number; observaciones: string;
}
export interface ConfirmarCargaDespachoResultado {
  codigoDespacho: number;
  pedidosCargados: number;
  pedidosSinStock: number;
  lineasExcluidas: number;
  lineasNoDespachadas: LineaNoDespachada[];
}
export interface LineaNoDespachada {
  codigoPedido: number;
  codigoProducto: number;
  nombre: string;
  cantidadRequerida: number;
  stockFisicoDisponible: number;
  motivo: string;
}
export interface ComisionEntrega { codigoComisionEntrega: number; porcentajeMinimo: number; porcentajeMaximo?: number | null; montoPago: number; estado: boolean; }
export interface ReporteVendedor { codigoEmpleado: number; nombreEmpleado: string; ventaTotal: number; utilidadTotal: number; pedidosEntregados: number; totalPedidos: number; porcentajeEntrega: number; comision: number; }
export interface DashboardVendedorItem { codigoEmpleado: number; nombreEmpleado: string; ventaTotal: number; ventaDia: number; utilidadReferencia: number; utilidadReal: number; utilidadDia: number; utilidadPerdida: number; montoRechazadoDevuelto: number; totalPedidos: number; pedidosRechazados: number; pedidosLiquidados: number; pedidosEntregados: number; clientesNoVisitados: number; }
export interface FacturaFEL { codigoFacturaFEL: number; codigoPedido?: number | null; fechaEmision: string; serie?: string | null; numero?: string | null; uuid?: string | null; total: number; estado: string; observaciones?: string | null; totalEnvio: number; totalContable: number; }
export interface FacturaFELDetalleLinea { codigoProducto: number; nombreProducto: string; cantidad: number; precioUnitario: number; totalLinea: number; }
export interface FacturaFELImpresion { codigoFacturaFEL: number; codigoPedido?: number | null; fechaPedido?: string | null; fechaEmision: string; serie?: string | null; numero?: string | null; estado: string; codigoCliente?: number | null; nombreCliente: string; direccionCliente: string; nombreVendedor: string; total: number; detalle: FacturaFELDetalleLinea[]; }
export interface LiquidacionResultado { codigoLiquidacion: number; totalNotaCarga: number; totalVenta: number; totalRechazado: number; totalGastos: number; totalLiquidado: number; }
export interface LiquidacionHistorial { codigoLiquidacion: number; fechaLiquidacion: string; codigoUsuario: number; usuarioLiquida: string; codigoRepartidor?: number | null; nombreRepartidor: string; codigoDespacho?: number | null; totalNotaCarga: number; totalVenta: number; totalRechazado: number; totalGastos: number; totalLiquidado: number; estado: string; fechaCreacion: string; despachos: string; totalPedidos: number; totalEfectivo: number; totalDepositos: number }


export interface DespachoPendienteLiquidacion { codigoDespacho: number; codigoRepartidor: number; nombreRepartidor: string; fechaDespacho: string; estado: string; totalPedidos: number; pedidosEntregados: number; pedidosRechazados: number; pedidosOtros: number; totalEntregado: number; totalRechazado: number; totalNotaCarga: number }
export interface LiquidacionDespachoPedido { codigoPedido: number; nombreCliente: string; codigoEstadoPedido: number; nombreEstado: string; totalEntregado: number; totalRechazado: number; totalPedido: number; yaLiquidado: boolean }
export interface LiquidacionNovedad { codigoPedido: number; nombreCliente: string; codigoPedidoRechazo: number; codigoPedidoDetalle: number; nombreProducto: string; unidadesCaja?: number; cantidadRechazada: number; cantidadDevuelta: number; totalNovedad: number; tipoMovimiento: string; motivo?: string | null; fechaRegistro: string }
export interface LiquidacionDespachoDetalle { codigoDespacho: number; codigoRepartidor: number; nombreRepartidor: string; fechaDespacho: string; estadoDespacho: string; totalNotaCarga: number; pedidos: LiquidacionDespachoPedido[]; novedades: LiquidacionNovedad[] }

export interface EfectivoLiquidacionItem { denominacion: number; tipo: 'BILLETE' | 'MONEDA'; cantidad: number; subtotal: number }
export interface DepositoLiquidacionItem { banco: string; numeroBoleta: string; monto: number }
export interface GastoLiquidacionItem { codigoMotivoGasto?: number | null; descripcion: string; monto: number }
export interface LiquidacionPedidoDetalle { codigoPedido: number; nombreCliente: string; codigoEstadoPedido: number; nombreEstado: string; totalEntregado: number; totalRechazado: number }
export interface LiquidacionDetalle { codigoLiquidacion: number; fechaLiquidacion: string; codigoUsuario: number; usuarioLiquida: string; codigoRepartidor?: number | null; nombreRepartidor: string; codigoDespacho?: number | null; totalNotaCarga: number; totalVenta: number; totalRechazado: number; totalGastos: number; totalLiquidado: number; estado: string; fechaCreacion: string; pedidos: LiquidacionPedidoDetalle[]; gastos: GastoLiquidacionItem[]; efectivo: EfectivoLiquidacionItem[]; depositos: DepositoLiquidacionItem[] }

import type { BackendPedido, Bodega, Cliente, Order, OrderItem } from "@/app/page"
import type { Ubicacion } from "@/types/ubicacion"

const num = (valor: unknown) => Number.parseFloat(String(valor ?? 0)) || 0
const redondear = (valor: number) => Math.round(valor * 100) / 100

/** Fecha de hoy en Colombia. toISOString() da la de Londres: desde las 7 p. m. ya es la de mañana. */
export const fechaDeHoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date())

/**
 * El pedido conserva el mismo id antes y después de guardarse. Los creados en el POS llevan
 * como consecutivo la hora en milisegundos con la que nacieron; los demás usan el id del ERP.
 */
export const idDePedido = (pedido: { id: number; consecutivo: string }) =>
	`order-${/^\d{13,}$/.test(pedido.consecutivo) ? pedido.consecutivo : pedido.id}`

export const aCliente = (cliente: any): Cliente | null => cliente ? {
	...cliente,
	telefono: cliente.telefono ?? cliente.telefono_1 ?? null,
} : null

export const aBodega = (bodega: any): Bodega | null => bodega ? {
	...bodega,
	text: bodega.text ?? `${bodega.codigo} - ${bodega.nombre}`,
} : null

export const aUbicacion = (ubicacion: any): Ubicacion | null => ubicacion ? {
	id: ubicacion.id,
	nombre: ubicacion.nombre,
	codigo: ubicacion.codigo,
	text: ubicacion.text ?? `${ubicacion.nombre} - ${ubicacion.codigo}`,
	pedido: ubicacion.pedido ? { id: ubicacion.pedido.id, id_venta: ubicacion.pedido.id_venta } : null,
} : null

/** Cómo se llama el pedido en pantalla: su mesa o ubicación, o Mostrador. */
export const nombreDePedido = (order: Pick<Order, "ubicacion">) => order.ubicacion?.nombre || "Mostrador"

/** Hace cuánto se abrió: así se ve qué mesa lleva más tiempo esperando. */
export function haceCuanto(fecha: string, ahora = Date.now()) {
	const minutos = Math.max(0, Math.round((ahora - new Date(fecha).getTime()) / 60000))
	if (minutos < 1) return "ahora"
	if (minutos < 60) return `${minutos} min`
	const horas = Math.floor(minutos / 60)
	if (horas < 24) return `${horas} h${minutos % 60 ? ` ${minutos % 60} min` : ""}`
	return new Date(fecha).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })
}

export const formatoPeso = (valor: number) =>
	new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor)

const ivaPorTasa =(productos: OrderItem[]) => productos.reduce((tasas, item) => {
	if (item.iva_porcentaje) tasas[item.iva_porcentaje] = (tasas[item.iva_porcentaje] || 0) + item.iva_valor
	return tasas
}, {} as { [tasa: number]: number })

/** Pedido del ERP como lo usa el POS. */
export function aPedido(pedido: BackendPedido): Order {
	const productos = (pedido.detalles || []).map((detalle: any, index: number): OrderItem => ({
		consecutivo: index + 1,
		id_producto: detalle.id_producto,
		nombre: detalle.descripcion,
		cantidad: num(detalle.cantidad),
		costo: num(detalle.costo),
		subtotal: num(detalle.subtotal),
		descuento_porcentaje: num(detalle.descuento_porcentaje),
		descuento_valor: num(detalle.descuento_valor),
		iva_porcentaje: num(detalle.iva_porcentaje),
		iva_valor: num(detalle.iva_valor),
		retencion_porcentaje: 0,
		retencion_valor: 0,
		total: num(detalle.total),
		concepto: detalle.observacion || "",
		id_cuenta_venta_iva: detalle.id_cuenta_venta_iva,
		id_cuenta_venta_descuento: detalle.id_cuenta_venta_descuento,
		id_cuenta_venta_retencion: detalle.id_cuenta_venta_retencion,
	}))

	return {
		id: idDePedido(pedido),
		id_backend: pedido.id,
		id_ubicacion: pedido.id_ubicacion,
		id_bodega: pedido.id_bodega,
		id_venta: pedido.id_venta,
		id_cliente: pedido.id_cliente,
		cliente: aCliente(pedido.cliente),
		bodega: aBodega(pedido.bodega),
		ubicacion: aUbicacion(pedido.ubicacion),
		ubicacion_nombre: pedido.ubicacion?.nombre || "Mostrador",
		productos,
		fecha: pedido.created_at,
		estado: pedido.estado === 1 && !pedido.id_venta ? "pendiente" : "completado",
		iva_desglose: ivaPorTasa(productos),
		...totalesDelErp(pedido),
	}
}

/** Los totales que valen son los del ERP: son los que tendrá la factura. */
export const totalesDelErp = (pedido: Pick<BackendPedido, "subtotal" | "total_iva" | "total_rete_fuente" | "porcentaje_rete_fuente" | "total_factura">) => ({
	subtotal: num(pedido.subtotal),
	iva: num(pedido.total_iva),
	retencion: num(pedido.total_rete_fuente),
	porcentaje_retencion: num(pedido.porcentaje_rete_fuente),
	total: num(pedido.total_factura),
})

/** Línea con sus valores según cantidad, precio y descuento. */
export function calcularLinea(item: OrderItem, ivaIncluido: boolean): OrderItem {
	const bruto = item.cantidad * item.costo
	const descuento = redondear(bruto * item.descuento_porcentaje / 100)
	const neto = bruto - descuento
	const iva = redondear(neto * item.iva_porcentaje / (ivaIncluido ? 100 + item.iva_porcentaje : 100))

	return {
		...item,
		descuento_valor: descuento,
		iva_valor: iva,
		subtotal: redondear(ivaIncluido ? bruto - iva : bruto),
		total: redondear(ivaIncluido ? neto : neto + iva),
	}
}

/** Totales para mostrar mientras responde el ERP. */
export function calcularTotales(order: Order, ivaIncluido: boolean): Order {
	const iva = redondear(order.productos.reduce((suma, p) => suma + p.iva_valor, 0))
	const neto = redondear(order.productos.reduce((suma, p) => suma + p.cantidad * p.costo - p.descuento_valor, 0))
	const subtotal = redondear(ivaIncluido ? neto - iva : neto)
	const retencion = redondear(subtotal * (order.retencion > 0 ? order.porcentaje_retencion || 0 : 0) / 100)

	return {
		...order,
		subtotal,
		iva,
		retencion,
		total: redondear(subtotal + iva - retencion),
		iva_desglose: ivaPorTasa(order.productos),
	}
}

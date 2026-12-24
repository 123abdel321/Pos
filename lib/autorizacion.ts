import apiClient from "@/app/api/apiClient"

/**
 * Clave de supervisor: si el cajero no tiene permiso, alguien que sí lo tiene autoriza con su contraseña.
 * El ERP devuelve un pase de un solo uso, atado a este cajero, al producto y al valor, que vence en 15 minutos.
 * El ERP lo revisa al guardar: aquí solo se pide y se adjunta.
 */
export type AccionAutorizable = "precio" | "descuento" | "eliminar"

export interface SolicitudAutorizacion {
    accion: AccionAutorizable
    /** Lo que verá el supervisor: "Precio de Coca-Cola: de $3.000 a $2.500". */
    detalle: string
    id_pedido?: number | null
    id_producto?: number
    /** Precio nuevo, o porcentaje de descuento máximo. */
    valor?: number
}

export interface Supervisor {
    id: number
    nombre: string
}

export const TITULO_ACCION: Record<AccionAutorizable, string> = {
    precio: "Cambiar el precio",
    descuento: "Dar un descuento",
    eliminar: "Eliminar el pedido",
}

const EVENTO = "pos:pedir-autorizacion"

interface Pedido {
    solicitudes: SolicitudAutorizacion[]
    responder: (pases: string[] | null) => void
}

/**
 * Abre el modal de autorización (AutorizacionHost) y espera.
 * Devuelve un pase por solicitud, en el mismo orden, o null si se canceló.
 */
export function pedirAutorizacion(solicitudes: SolicitudAutorizacion[]): Promise<string[] | null> {
    if (!solicitudes.length) return Promise.resolve([])
    return new Promise(responder => {
        window.dispatchEvent(new CustomEvent<Pedido>(EVENTO, { detail: { solicitudes, responder } }))
    })
}

export function escucharPedidosDeAutorizacion(alPedir: (pedido: Pedido) => void) {
    const manejar = (e: Event) => alPedir((e as CustomEvent<Pedido>).detail)
    window.addEventListener(EVENTO, manejar)
    return () => window.removeEventListener(EVENTO, manejar)
}

export async function supervisoresPara(accion: AccionAutorizable): Promise<Supervisor[]> {
    const { data } = await apiClient.get("/pos/autorizaciones/supervisores", { params: { accion }, sinAviso: true } as object)
    return data.data ?? []
}

export async function autorizar(solicitud: SolicitudAutorizacion, idSupervisor: number, clave: string, motivo: string) {
    const { data } = await apiClient.post("/pos/autorizaciones", {
        accion: solicitud.accion,
        id_pedido: solicitud.id_pedido ?? null,
        id_producto: solicitud.id_producto ?? null,
        valor: solicitud.valor ?? null,
        id_supervisor: idSupervisor,
        clave,
        motivo: motivo.trim() || null,
    }, { sinAviso: true } as object)
    return data.data as { autorizacion: string; supervisor: string }
}

/** El descuento se autoriza redondeado hacia arriba: el ERP lo recalcula con 2 decimales. */
export function porcentajeAutorizable(porcentaje: number) {
    return Math.ceil(porcentaje * 100 - 1e-6) / 100
}

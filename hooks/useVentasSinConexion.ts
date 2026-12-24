import { useCallback, useEffect, useRef, useState } from "react"
import apiClient from "@/app/api/apiClient"
import type { Order } from "@/app/page"
import { avisar, textoDeError } from "@/lib/avisar"
import { fechaDeHoy } from "@/lib/pedidos"

/**
 * Ventas cobradas sin conexión (opción A): el cliente se lleva un recibo provisional y la venta queda en este equipo.
 * Al volver el internet se guarda el pedido (si no alcanzó a llegar al ERP) y se factura con el siguiente número.
 * No se puede facturar dos veces: el ERP rechaza un pedido ya facturado, y eso aquí cuenta como hecho.
 */
export interface VentaSinConexion {
    /** El id del pedido en el POS: también es la clave del pedido en el ERP (consecutivo). */
    id: string
    order: Order
    /** Lo que mandó el modal de pago. */
    pago: any
    cobrada: string
    /** null mientras no se sabe el id del pedido en el ERP. */
    id_pedido: number | null
    /** El pedido ya quedó en el ERP tal como se cobró (con lo último que se le agregó sin conexión). */
    pedido_listo?: boolean
    /** Por qué el ERP no la aceptó. Sin conexión no hay motivo: solo se espera. */
    motivo?: string
}

const REVISAR_MS = 15000

export function useVentasSinConexion(clave: string | null) {
    const [ventas, setVentas] = useState<VentaSinConexion[]>([])
    const ventasRef = useRef<VentaSinConexion[]>([])
    const enCurso = useRef(false)
    const llave = clave ? `pos-ventas-sin-conexion-${clave}` : null

    const poner = useCallback((lista: VentaSinConexion[]) => {
        ventasRef.current = lista
        setVentas(lista)
        if (!llave) return
        if (lista.length) localStorage.setItem(llave, JSON.stringify(lista))
        else localStorage.removeItem(llave)
    }, [llave])

    useEffect(() => {
        if (!llave) return
        try {
            poner(JSON.parse(localStorage.getItem(llave) || "[]"))
        } catch {
            poner([])
        }
    }, [llave, poner])

    const cambiar = (id: string, cambio: Partial<VentaSinConexion> | null) => {
        poner(cambio === null
            ? ventasRef.current.filter(v => v.id !== id)
            : ventasRef.current.map(v => v.id === id ? { ...v, ...cambio } : v))
    }

    const agregar = useCallback((venta: Omit<VentaSinConexion, "cobrada">) => {
        poner([...ventasRef.current.filter(v => v.id !== venta.id), { ...venta, cobrada: new Date().toISOString() }])
    }, [poner])

    /** Factura las que están en espera, de a una. Se detiene si se vuelve a caer la conexión. */
    const facturar = useCallback(async (forzar = false) => {
        if (enCurso.current || !ventasRef.current.length) return
        enCurso.current = true
        try {
            for (const venta of [...ventasRef.current]) {
                // Las rechazadas esperan a que alguien las revise y toque «Reintentar»
                if (venta.motivo && !forzar) continue
                const resultado = await facturarUna(venta)
                if (resultado === "lista") cambiar(venta.id, null)
                else if ("sinConexion" in resultado) {
                    // Lo que alcanzó a quedar (el pedido) no se repite la próxima vez
                    if (resultado.id_pedido) cambiar(venta.id, { id_pedido: resultado.id_pedido, pedido_listo: true })
                    break
                } else cambiar(venta.id, resultado)
            }
        } finally {
            enCurso.current = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [poner])

    useEffect(() => {
        const alVolver = () => facturar()
        window.addEventListener("online", alVolver)
        const reloj = setInterval(alVolver, REVISAR_MS)
        return () => { window.removeEventListener("online", alVolver); clearInterval(reloj) }
    }, [facturar])

    return { ventas, agregar, facturar }
}

type Resultado = "lista" | { sinConexion: true; id_pedido: number | null } | Partial<VentaSinConexion>

async function facturarUna(venta: VentaSinConexion): Promise<Resultado> {
    const sinAvisos = { sinAviso: true, sinAvisoDeConexion: true } as object
    const { order, pago } = venta
    let idPedido = venta.id_pedido
    let pedidoListo = !!venta.pedido_listo

    try {
        if (!venta.pedido_listo) {
            // El mismo consecutivo con que lo crea la cola: si ya había llegado, el ERP devuelve ese
            const { data } = await apiClient.post("/pos/pedido", {
                productos: order.productos,
                id_ubicacion: order.id_ubicacion,
                id_bodega: order.id_bodega,
                id_cliente: order.id_cliente,
                consecutivo: order.id.replace("order-", ""),
                fecha_manual: fechaDeHoy(),
                id_vendedor: null,
                id_pedido: idPedido ?? order.id_backend,
                observacion: `Pedido desde POS - ${order.ubicacion_nombre} (sin conexión)`,
            }, sinAvisos)
            idPedido = data.data.id as number
            pedidoListo = true
        }

        const { data } = await apiClient.post("/pos/venta", {
            ...pago,
            id_pedido: idPedido,
            id_cliente: order.id_cliente,
            id_bodega: order.id_bodega,
            // La factura sale con la fecha en que se emite
            fecha_manual: fechaDeHoy(),
        }, sinAvisos)

        avisar(`Se facturó la venta de ${order.ubicacion_nombre} que se cobró sin conexión${data.data?.documento_referencia ? `: ${data.data.documento_referencia}` : ""}.`, "success", 8000)
        if (data.aviso_fe) avisar(`La factura electrónica no salió: ${data.aviso_fe}. Envíala desde el informe de ventas del ERP.`, "warning", 20000)
        return "lista"
    } catch (error: any) {
        if (!error.response) return { sinConexion: true, id_pedido: pedidoListo ? idPedido : null }

        const respuesta = error.response.data ?? {}
        const motivo = textoDeError(respuesta.message) || "El ERP no la aceptó"

        // Ya estaba facturada (la respuesta anterior se perdió): no se repite
        if (/ya ha sido facturado|ya fue cobrado|ya fue facturado/i.test(motivo)) return "lista"
        if (respuesta.sin_caja) return { id_pedido: idPedido, pedido_listo: pedidoListo, motivo: "Abre la caja para que se pueda facturar." }
        return { id_pedido: idPedido, pedido_listo: pedidoListo, motivo }
    }
}

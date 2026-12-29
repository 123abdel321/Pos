/**
 * Pantalla para el cliente: una segunda ventana (/cliente) en el monitor que mira al cliente.
 * La caja le habla por BroadcastChannel, dentro del mismo equipo y navegador: no pasa por el servidor
 * y sigue funcionando sin internet.
 */
export interface LineaCliente {
    nombre: string
    cantidad: number
    total: number
}

export type MensajeCliente =
    | { tipo: "empresa"; nombre: string; logo: string | null }
    | { tipo: "pedido"; nombre: string; productos: LineaCliente[]; subtotal: number; iva: number; descuento: number; total: number }
    | { tipo: "cobro"; total: number; recibido: number; cambio: number; factura?: string | null; propina?: number; productos?: LineaCliente[] }
    /** Sin pedido a la vista. «ya»: la caja tocó «Nueva venta», se quita el «Gracias» sin esperar. */
    | { tipo: "libre"; ya?: boolean }
    /** La pantalla recién abierta pide lo que se está mostrando. */
    | { tipo: "hola" }

const CANAL = "pos-pantalla-cliente"

let canal: BroadcastChannel | null = null

function abrir() {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null
    canal ??= new BroadcastChannel(CANAL)
    return canal
}

export function enviarAlCliente(mensaje: MensajeCliente) {
    abrir()?.postMessage(mensaje)
}

export function escucharCliente(alRecibir: (mensaje: MensajeCliente) => void) {
    const propio = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CANAL)
    if (!propio) return () => {}
    propio.onmessage = e => alRecibir(e.data as MensajeCliente)
    return () => propio.close()
}

/** Abre la pantalla en una ventana aparte, para arrastrarla al otro monitor y ponerla en pantalla completa. */
export function abrirPantallaCliente() {
    window.open("/cliente", "pantalla-cliente", "popup,width=1024,height=768")
}

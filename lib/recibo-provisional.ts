import type { Empresa, Order } from "@/app/page"

const escapar = (texto: string) => texto.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!))
const pesos = (valor: number) => `$${Math.round(valor).toLocaleString("es-CO")}`

/** Nombre de cada medio de pago, de la última lista que dio el ERP (la guarda el modal de pago). */
function nombresDeMedios(): Record<number, string> {
    try {
        const guardadas = JSON.parse(localStorage.getItem("pos-cobro-listas") || "null")
        return Object.fromEntries((guardadas?.pagos ?? []).map((p: any) => [p.id, p.nombre]))
    } catch {
        return {}
    }
}

/**
 * Recibo de una venta cobrada sin conexión (80 mm, desde un marco oculto).
 * Dice claramente que no es la factura: esa sale cuando vuelve el internet.
 */
export function imprimirReciboProvisional(order: Order, pago: { pagos: { id: number; valor: number }[]; propina?: number }, empresa: Empresa | null) {
    const medios = nombresDeMedios()
    const propina = pago.propina || 0
    const total = order.total + propina
    const recibido = pago.pagos.reduce((suma, p) => suma + p.valor, 0)
    const fecha = new Date().toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

    const lineas = order.productos.map(p => `
        <tr><td>${p.cantidad.toLocaleString("es-CO", { maximumFractionDigits: 3 })} × ${escapar(p.nombre.replace(/^[^\s-]+\s+-\s+/, ""))}</td><td>${pesos(p.total)}</td></tr>`).join("")
    const pagos = pago.pagos.map(p => `<tr><td>${escapar(medios[p.id] ?? "Pago")}</td><td>${pesos(p.valor)}</td></tr>`).join("")

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Recibo provisional</title><style>
        @page { size: 80mm auto; margin: 3mm; }
        body { margin: 0; width: 74mm; font-family: Arial, Helvetica, sans-serif; font-size: 12px; color: #000; }
        .centro { text-align: center; }
        .aviso { margin: 6px 0; padding: 4px; border: 2px solid #000; text-align: center; font-weight: 800; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; }
        td { padding: 2px 0; vertical-align: top; }
        td + td { text-align: right; white-space: nowrap; padding-left: 6px; }
        .total td { font-weight: 800; font-size: 15px; border-top: 1px dashed #000; padding-top: 4px; }
        .linea { border-top: 1px dashed #000; margin: 6px 0; }
        .nota { font-size: 11px; text-align: center; margin-top: 8px; }
    </style></head><body>
        <div class="centro"><b>${escapar(empresa?.razon_social ?? "")}</b></div>
        ${empresa?.nit ? `<div class="centro">NIT ${escapar(empresa.nit)}${empresa.dv ? `-${escapar(empresa.dv)}` : ""}</div>` : ""}
        <div class="aviso">RECIBO PROVISIONAL<br>NO ES FACTURA</div>
        <table>
            <tr><td>${escapar(fecha)}</td><td>${escapar(order.ubicacion?.nombre || order.ubicacion_nombre)}</td></tr>
        </table>
        <div class="linea"></div>
        <table>${lineas}
            ${propina ? `<tr><td>Propina</td><td>${pesos(propina)}</td></tr>` : ""}
            <tr class="total"><td>TOTAL</td><td>${pesos(total)}</td></tr>
        </table>
        <div class="linea"></div>
        <table>${pagos}
            ${recibido > total ? `<tr><td><b>Cambio</b></td><td><b>${pesos(recibido - total)}</b></td></tr>` : ""}
        </table>
        <p class="nota">La venta se cobró sin conexión a internet. La factura electrónica se emite apenas vuelva la conexión; pídala en caja o le llegará al correo registrado.</p>
        <p class="nota">Ref. ${escapar(order.id.replace("order-", ""))}</p>
    </body></html>`

    const marco = document.createElement("iframe")
    marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden"
    document.body.appendChild(marco)
    const documento = marco.contentDocument!
    documento.open()
    documento.write(html)
    documento.close()
    setTimeout(() => {
        marco.contentWindow?.focus()
        marco.contentWindow?.print()
        setTimeout(() => marco.remove(), 60000)
    }, 150)
}

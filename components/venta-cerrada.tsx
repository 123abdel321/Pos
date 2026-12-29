"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, CheckCircle2, Loader2, Plus, Printer } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { imprimeSiempre, imprimirSinPestana, ponerImprimeSiempre, urlDelErp } from "@/lib/imprimir"
import { formatoPeso } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

export interface DatosVentaCerrada {
    factura: string | null
    cliente: string | null
    lugar: string
    productos: { consecutivo: number; nombre: string; cantidad: number; total: number; concepto?: string }[]
    subtotal: number
    iva: number
    descuento: number
    propina: number
    total: number
    recibido: number
    cambio: number
    url_impresion: string | null
    /** La misma factura sin lanzar la impresión, para mostrarla tal cual sale del ERP */
    url_vista: string | null
    formato_impresion: "tiquete" | "pdf"
    aviso_fe: string | null
}

const sinCodigo = (nombre: string) => nombre.replace(/^[^\s-]+\s+-\s+/, "")
const cantidad = (valor: number) => valor.toLocaleString("es-CO", { maximumFractionDigits: 3 })

/**
 * Lo que queda en pantalla al cerrar una venta: el cambio en grande, la factura para que el cliente la vea
 * y un botón enorme para seguir. No abre pestañas ni imprime, salvo que el cliente la pida
 * (o que la caja esté en «imprimir siempre»). Pensada para pantalla táctil.
 */
export function VentaCerrada({ datos, onNuevaVenta }: { datos: DatosVentaCerrada; onNuevaVenta: () => void }) {
    const [siempre, setSiempre] = useState(imprimeSiempre)
    const [impresa, setImpresa] = useState(false)

    const imprimir = () => {
        if (!datos.url_impresion) return
        imprimirSinPestana(datos.url_impresion, datos.formato_impresion)
        setImpresa(true)
    }

    // En «imprimir siempre», sale sola al abrir
    useEffect(() => {
        if (imprimeSiempre()) imprimir()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const alternarSiempre = () => {
        ponerImprimeSiempre(!siempre)
        setSiempre(!siempre)
    }

    // Enter o Espacio: nueva venta. P: imprimir
    useEffect(() => {
        const tecla = (e: KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onNuevaVenta() }
            else if (e.key.toLowerCase() === "p") { e.preventDefault(); imprimir() }
        }
        window.addEventListener("keydown", tecla, true)
        return () => window.removeEventListener("keydown", tecla, true)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [onNuevaVenta])

    const hayCambio = datos.cambio > 0

    return (
        <Dialog open onOpenChange={abierto => !abierto && onNuevaVenta()}>
            <DialogContent
                onOpenAutoFocus={e => e.preventDefault()}
                className="flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 sm:rounded-none lg:flex-row"
            >
                {/* Resultado: lo que el cajero necesita de un vistazo */}
                <section className="flex shrink-0 flex-col items-center justify-center gap-6 overflow-y-auto bg-success-soft px-6 py-8 text-center lg:w-[460px] lg:border-l xl:w-[520px]">
                    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-success text-success-foreground shadow-lg">
                        <CheckCircle2 className="h-11 w-11" />
                    </span>
                    <div>
                        <DialogTitle className="text-[30px] font-bold tracking-[-0.02em] text-success sm:text-[36px]">Venta cerrada</DialogTitle>
                        <DialogDescription className="mt-1 text-[15px] text-muted-foreground">
                            {datos.factura ? `Factura ${datos.factura}` : "Factura creada"} · {datos.lugar}
                        </DialogDescription>
                    </div>

                    <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-md">
                        <p className="text-[15px] font-semibold text-muted-foreground">{hayCambio ? "Cambio para el cliente" : "Pago completo"}</p>
                        <p className={cn("cifra text-[64px] font-bold leading-none tracking-[-0.03em] sm:text-[76px]", hayCambio ? "text-success" : "text-foreground")}>
                            {formatoPeso(hayCambio ? datos.cambio : datos.total)}
                        </p>
                        {hayCambio && (
                            <p className="cifra mt-3 text-[15px] text-muted-foreground">
                                Recibido {formatoPeso(datos.recibido)} · Total {formatoPeso(datos.total)}
                            </p>
                        )}
                    </div>

                    {datos.aviso_fe && (
                        <p className="flex max-w-md items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-left text-[13.5px] font-medium text-warning">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            La venta quedó guardada, pero la factura electrónica no salió: {datos.aviso_fe}. Envíala desde el informe de ventas del ERP.
                        </p>
                    )}

                    <div className="flex w-full max-w-md flex-col gap-3">
                        <button
                            autoFocus
                            onClick={onNuevaVenta}
                            className="tecla flex h-20 w-full items-center justify-center gap-3 rounded-2xl bg-primary text-[22px] font-bold text-primary-foreground shadow-lg transition-transform active:scale-[0.98]"
                        >
                            <Plus className="h-7 w-7" /> Nueva venta
                        </button>
                        <div className="flex gap-3">
                            <button
                                onClick={imprimir}
                                disabled={!datos.url_impresion}
                                className="tecla flex h-16 flex-1 items-center justify-center gap-2.5 rounded-2xl border-2 bg-card text-[17px] font-bold transition-transform active:scale-[0.98] disabled:opacity-50"
                            >
                                <Printer className="h-6 w-6" /> {impresa ? "Imprimir otra vez" : "Imprimir factura"}
                            </button>
                        </div>
                        <button
                            onClick={alternarSiempre}
                            role="switch"
                            aria-checked={siempre}
                            className="flex min-h-12 items-center justify-center gap-3 rounded-xl px-3 text-[14px] font-medium text-muted-foreground"
                        >
                            <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", siempre ? "bg-primary" : "bg-muted-foreground/30")}>
                                <span className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all", siempre ? "left-6" : "left-1")} />
                            </span>
                            Imprimir siempre en esta caja
                        </button>
                    </div>
                </section>

                {/* La factura real, tal como la genera el ERP; si no llega, un resumen */}
                {datos.url_vista ? (
                    <FacturaReal ruta={datos.url_vista} formato={datos.formato_impresion} />
                ) : (
                    <aside className="flex min-h-0 flex-1 flex-col border-t bg-card lg:order-first lg:border-t-0">
                        <div className="border-b px-6 py-4">
                            <p className="text-[13px] font-semibold text-muted-foreground">Factura</p>
                            <p className="text-[22px] font-bold tracking-[-0.01em]">{datos.factura ?? "—"}</p>
                            <p className="truncate text-[14px] text-muted-foreground">{datos.cliente || "Consumidor final"}</p>
                        </div>
                        <ul className="min-h-0 flex-1 divide-y divide-dashed overflow-y-auto px-6">
                            {datos.productos.map(p => (
                                <li key={p.consecutivo} className="flex items-start gap-3 py-3 text-[15px]">
                                    <span className="cifra w-10 shrink-0 font-bold text-muted-foreground">{cantidad(p.cantidad)}×</span>
                                    <span className="min-w-0 flex-1 leading-snug">
                                        {sinCodigo(p.nombre)}
                                        {p.concepto && <span className="block text-[12.5px] text-muted-foreground">{p.concepto}</span>}
                                    </span>
                                    <span className="cifra shrink-0 font-semibold">{formatoPeso(p.total)}</span>
                                </li>
                            ))}
                        </ul>
                        <dl className="cifra space-y-1.5 border-t bg-surface-2 px-6 py-4 text-[15px]">
                            <Fila texto="Subtotal" valor={formatoPeso(datos.subtotal)} />
                            {datos.descuento > 0 && <Fila texto="Descuento" valor={`−${formatoPeso(datos.descuento)}`} />}
                            {datos.iva > 0 && <Fila texto="IVA" valor={formatoPeso(datos.iva)} />}
                            {datos.propina > 0 && <Fila texto="Propina" valor={formatoPeso(datos.propina)} />}
                            <div className="flex items-baseline justify-between border-t border-dashed pt-2">
                                <dt className="text-[16px] font-semibold">Total</dt>
                                <dd className="text-[26px] font-bold tracking-[-0.02em]">{formatoPeso(datos.total)}</dd>
                            </div>
                        </dl>
                    </aside>
                )}
            </DialogContent>
        </Dialog>
    )
}

/** La factura del ERP en un marco, como una hoja sobre la mesa. Tiquete angosto; PDF a todo lo ancho. */
function FacturaReal({ ruta, formato }: { ruta: string; formato: "tiquete" | "pdf" }) {
    const [cargada, setCargada] = useState(false)

    return (
        <div className="relative flex min-h-[50dvh] flex-1 justify-center overflow-hidden border-t bg-surface-2 p-4 sm:p-6 lg:order-first lg:min-h-0 lg:border-t-0">
            {!cargada && (
                <span className="absolute inset-0 flex items-center justify-center gap-2 text-[15px] font-medium text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" /> Cargando la factura…
                </span>
            )}
            <iframe
                src={urlDelErp(ruta)}
                title="Factura"
                onLoad={() => setCargada(true)}
                className={cn(
                    "h-full w-full rounded-lg bg-white shadow-lg ring-1 ring-border transition-opacity",
                    formato === "tiquete" && "max-w-[420px]",
                    cargada ? "opacity-100" : "opacity-0",
                )}
            />
        </div>
    )
}

function Fila({ texto, valor }: { texto: string; valor: string }) {
    return (
        <div className="flex justify-between text-muted-foreground">
            <dt>{texto}</dt>
            <dd className="font-semibold text-foreground">{valor}</dd>
        </div>
    )
}

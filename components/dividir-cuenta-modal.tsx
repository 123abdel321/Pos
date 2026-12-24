"use client"

import { useMemo, useState } from "react"
import { ArrowRight, Loader2, Minus, Plus, Split } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { Order } from "@/app/page"
import { formatoPeso, nombreDePedido } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

export interface LineaADividir {
    id_producto: number
    observacion: string
    cantidad: number
}

interface Grupo {
    clave: string
    id_producto: number
    nombre: string
    observacion: string
    cantidad: number
    /** Lo que vale una unidad, con IVA y descuento: para mostrar cuánto queda en cada cuenta. */
    unitario: number
}

/**
 * Dividir la cuenta: se eligen productos y cantidades, y pasan a una cuenta nueva en la misma mesa.
 * Cada cuenta se cobra y se factura por separado. Para más de dos, se divide otra vez.
 */
export function DividirCuentaModal({ order, onDividir, onClose }: {
    order: Order
    /** true si quedó dividida. */
    onDividir: (lineas: LineaADividir[]) => Promise<boolean>
    onClose: () => void
}) {
    // La misma clave que el ERP: producto y nota
    const grupos = useMemo<Grupo[]>(() => {
        const mapa = new Map<string, Grupo>()
        for (const p of order.productos) {
            const observacion = (p.concepto ?? "").trim()
            const clave = `${p.id_producto}|${observacion}`
            const actual = mapa.get(clave)
            if (actual) {
                actual.unitario = (actual.unitario * actual.cantidad + p.total) / (actual.cantidad + p.cantidad)
                actual.cantidad += p.cantidad
            } else {
                mapa.set(clave, { clave, id_producto: p.id_producto, nombre: p.nombre, observacion, cantidad: p.cantidad, unitario: p.cantidad ? p.total / p.cantidad : 0 })
            }
        }
        return Array.from(mapa.values())
    }, [order.productos])

    const [aPasar, setAPasar] = useState<Record<string, number>>({})
    const [enviando, setEnviando] = useState(false)

    const poner = (grupo: Grupo, cantidad: number) =>
        setAPasar(actual => ({ ...actual, [grupo.clave]: Math.min(grupo.cantidad, Math.max(0, Math.round(cantidad * 1000) / 1000)) }))

    const totalNueva = grupos.reduce((suma, g) => suma + (aPasar[g.clave] ?? 0) * g.unitario, 0)
    const totalQueda = Math.max(0, order.total - totalNueva)
    const algo = grupos.some(g => (aPasar[g.clave] ?? 0) > 0)
    const todo = grupos.every(g => (aPasar[g.clave] ?? 0) >= g.cantidad - 0.0001)

    const dividir = async () => {
        if (!algo || todo || enviando) return
        setEnviando(true)
        const lineas = grupos
            .filter(g => (aPasar[g.clave] ?? 0) > 0)
            .map(g => ({ id_producto: g.id_producto, observacion: g.observacion, cantidad: aPasar[g.clave] }))
        const listo = await onDividir(lineas)
        setEnviando(false)
        if (listo) onClose()
    }

    return (
        <Dialog open onOpenChange={abierto => !abierto && !enviando && onClose()}>
            <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
                <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Split className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0">
                        <DialogTitle className="text-[17px]">Dividir la cuenta de {nombreDePedido(order)}</DialogTitle>
                        <DialogDescription className="text-[13px]">Elige lo que va a la cuenta nueva. Cada cuenta se cobra y se factura por separado.</DialogDescription>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 border-b bg-surface-2 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                        <span>Producto</span>
                        <span className="w-[168px] text-center">A la cuenta nueva</span>
                    </div>
                    {grupos.map(g => {
                        const cantidad = aPasar[g.clave] ?? 0
                        const entero = Number.isInteger(g.cantidad)
                        return (
                            <div key={g.clave} className={cn("grid grid-cols-[1fr_auto] items-center gap-x-4 border-b px-5 py-2.5", cantidad > 0 && "bg-primary-soft/40")}>
                                <button
                                    type="button"
                                    className="min-w-0 text-left"
                                    onClick={() => poner(g, cantidad >= g.cantidad ? 0 : g.cantidad)}
                                    title={cantidad >= g.cantidad ? "Dejar todo en esta cuenta" : "Pasar todo a la cuenta nueva"}
                                >
                                    <span className="block truncate text-[14px] font-medium">{g.nombre}</span>
                                    <span className="block truncate text-[12px] text-muted-foreground">
                                        <span className="cifra">{g.cantidad.toLocaleString("es-CO")} × {formatoPeso(g.unitario)}</span>
                                        {g.observacion && <span className="font-medium text-warning"> · {g.observacion}</span>}
                                    </span>
                                </button>
                                <div className="flex w-[168px] items-center justify-center gap-1.5">
                                    <Button type="button" variant="outline" size="icon" className="h-9 w-9" disabled={!cantidad} onClick={() => poner(g, cantidad - 1)} title="Uno menos">
                                        <Minus className="h-3.5 w-3.5" />
                                    </Button>
                                    <span className={cn("cifra w-16 text-center text-[15px] font-bold", !cantidad && "text-muted-foreground")}>
                                        {cantidad.toLocaleString("es-CO")}<span className="text-[11px] font-medium text-muted-foreground"> / {g.cantidad.toLocaleString("es-CO")}</span>
                                    </span>
                                    <Button type="button" variant="outline" size="icon" className="h-9 w-9" disabled={cantidad >= g.cantidad} onClick={() => poner(g, entero ? cantidad + 1 : g.cantidad)} title={entero ? "Uno más" : "Todo"}>
                                        <Plus className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            </div>
                        )
                    })}
                </div>

                <div className="border-t bg-surface-2 px-5 py-4">
                    <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                        <div className="rounded-xl border bg-card px-3 py-2">
                            <p className="text-[11.5px] font-semibold text-muted-foreground">Queda en esta cuenta</p>
                            <p className="cifra text-[18px] font-bold">{formatoPeso(totalQueda)}</p>
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                        <div className={cn("rounded-xl border px-3 py-2", algo ? "border-primary-line bg-primary-soft" : "bg-card")}>
                            <p className="text-[11.5px] font-semibold text-muted-foreground">Cuenta nueva</p>
                            <p className={cn("cifra text-[18px] font-bold", algo && "text-primary")}>{formatoPeso(totalNueva)}</p>
                        </div>
                    </div>
                    {todo && algo && (
                        <p className="mb-2 text-[12.5px] font-medium text-warning">Deja al menos un producto en esta cuenta. Para pasar todo, usa «Pasar a otra mesa».</p>
                    )}
                    <div className="flex gap-2">
                        <Button variant="outline" size="lg" onClick={onClose} disabled={enviando}>Cancelar</Button>
                        <Button size="lg" className="flex-1" onClick={dividir} disabled={!algo || todo || enviando}>
                            {enviando ? <Loader2 className="animate-spin" /> : <Split />}
                            {enviando ? "Dividiendo…" : "Separar la cuenta nueva"}
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}

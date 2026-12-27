"use client"

import { useState } from "react"
import { Check, SlidersHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { Eleccion, GrupoModificador } from "@/lib/modificadores"
import { formatoPeso } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

/**
 * Al agregar un producto con modificadores: término, qué quitarle, qué adicionarle.
 * Lo elegido sin precio va a la observación; lo que tiene producto se agrega como adición.
 */
export function ModificadoresModal({ producto, cantidad, grupos, onConfirmar, onClose }: {
    producto: string
    cantidad: number
    grupos: GrupoModificador[]
    onConfirmar: (eleccion: Eleccion) => void
    onClose: () => void
}) {
    // Índices de opciones elegidas por grupo
    const [elegidas, setElegidas] = useState<number[][]>(() => grupos.map(() => []))
    const [nota, setNota] = useState("")

    const faltan = grupos.filter((g, i) => g.obligatorio && !elegidas[i].length)
    const extra = grupos.reduce((suma, g, i) =>
        suma + elegidas[i].reduce((s, j) => s + (Number(g.opciones[j]?.producto?.precio) || 0), 0), 0)

    const alternar = (i: number, j: number) => {
        setElegidas(actual => actual.map((lista, k) => {
            if (k !== i) return lista
            if (lista.includes(j)) return lista.filter(x => x !== j)
            return grupos[i].multiple ? [...lista, j] : [j]
        }))
    }

    const confirmar = () => {
        if (faltan.length) return
        const textos: string[] = []
        const adiciones: Eleccion["adiciones"] = []
        grupos.forEach((g, i) => elegidas[i].forEach(j => {
            const opcion = g.opciones[j]
            if (!opcion) return
            if (opcion.producto) adiciones.push(opcion.producto)
            else textos.push(opcion.nombre)
        }))
        if (nota.trim()) textos.push(nota.trim())
        onConfirmar({ observacion: textos.join(", "), adiciones })
    }

    return (
        <Dialog open onOpenChange={abierto => !abierto && onClose()}>
            <DialogContent
                className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0"
                onKeyDown={e => { if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); confirmar() } }}
            >
                <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><SlidersHorizontal className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0">
                        <DialogTitle className="truncate text-[17px]">{cantidad !== 1 ? `${cantidad.toLocaleString("es-CO")} × ` : ""}{producto}</DialogTitle>
                        <DialogDescription className="text-[13px]">Elige cómo lo quiere. La cocina lo ve en la comanda.</DialogDescription>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
                    {grupos.map((g, i) => (
                        <section key={g.id ?? i}>
                            <h3 className="mb-2 flex items-baseline gap-2 text-[14px] font-semibold">
                                {g.nombre}
                                <span className={cn("text-[12px] font-medium", g.obligatorio && !elegidas[i].length ? "text-warning" : "text-muted-foreground")}>
                                    {g.obligatorio ? (g.multiple ? "Elige al menos una" : "Elige una") : (g.multiple ? "Opcional, varias" : "Opcional")}
                                </span>
                            </h3>
                            <div className="flex flex-wrap gap-2">
                                {g.opciones.map((o, j) => {
                                    const activa = elegidas[i].includes(j)
                                    const precio = Number(o.producto?.precio) || 0
                                    return (
                                        <button
                                            key={j}
                                            type="button"
                                            onClick={() => alternar(i, j)}
                                            aria-pressed={activa}
                                            className={cn(
                                                "tecla flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 text-[14px] font-semibold transition-colors",
                                                activa ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary"
                                            )}
                                        >
                                            {activa && <Check className="h-4 w-4" />}
                                            {o.nombre}
                                            {o.producto && (
                                                <span className={cn("cifra text-[12.5px] font-bold", activa ? "text-primary-foreground/85" : "text-primary")}>
                                                    {precio > 0 ? `+${formatoPeso(precio)}` : "+$0"}
                                                </span>
                                            )}
                                        </button>
                                    )
                                })}
                            </div>
                        </section>
                    ))}

                    <section>
                        <label htmlFor="mod-nota" className="mb-2 block text-[14px] font-semibold">Otra indicación <span className="text-[12px] font-medium text-muted-foreground">Opcional</span></label>
                        <Input id="mod-nota" value={nota} onChange={e => setNota(e.target.value)} maxLength={120} placeholder="Ej.: salsa aparte" className="h-11 text-[16px]" />
                    </section>
                </div>

                <div className="flex flex-col gap-2 border-t bg-surface-2 px-5 py-3 sm:flex-row sm:items-center">
                    <p className="flex-1 text-[12.5px]">
                        {faltan.length
                            ? <span className="font-medium text-warning">Falta elegir: {faltan.map(g => g.nombre).join(", ")}.</span>
                            : extra > 0
                                ? <span className="text-muted-foreground">Adiciones: <b className="cifra text-foreground">+{formatoPeso(extra * cantidad)}</b></span>
                                : null}
                    </p>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={onClose}>Cancelar</Button>
                        <Button onClick={confirmar} disabled={faltan.length > 0}><Check /> Agregar</Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}

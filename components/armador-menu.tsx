"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, Ban, Check, Minus, NotebookPen, Plus } from "lucide-react"
import { Input } from "@/components/ui/input"
import { agotada, MAX_OBSERVACION, type Eleccion, type GrupoModificador } from "@/lib/modificadores"
import { formatoPeso } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

const sinCodigo = (nombre: string) => nombre.replace(/^[^\s-]+\s+-\s+/, "")

/** Lo que viene marcado al abrir: las opciones por defecto que sí hay hoy (en «elige una», solo la primera). */
function porDefecto(grupos: GrupoModificador[]) {
    return grupos.map(g => {
        const marcadas = g.opciones.flatMap((o, j) => o.defecto && !agotada(o) ? [j] : [])
        return g.multiple ? marcadas : marcadas.slice(0, 1)
    })
}

/**
 * Armar un menú (o cualquier producto con modificadores) en la misma pantalla de productos, con botones grandes:
 * se toca una opción por grupo y pasa solo al siguiente. Teclado: 1-9 elige en el grupo marcado, + y − la cantidad,
 * Enter agrega, Esc vuelve. Quien administra puede marcar lo que no hay hoy desde aquí mismo.
 */
export function ArmadorMenu({ producto, precio, grupos, cantidadInicial, puedeMarcar, onAgregar, onCancelar, onMarcarHoy }: {
    producto: string
    precio: number
    grupos: GrupoModificador[]
    cantidadInicial: number
    puedeMarcar: boolean
    onAgregar: (eleccion: Eleccion, cantidad: number) => void
    onCancelar: () => void
    onMarcarHoy: (grupo: GrupoModificador, opcion: string, hay: boolean) => Promise<void>
}) {
    const [elegidas, setElegidas] = useState<number[][]>(() => porDefecto(grupos))
    const [cantidad, setCantidad] = useState(cantidadInicial > 0 ? cantidadInicial : 1)
    const [nota, setNota] = useState("")
    const [verNota, setVerNota] = useState(false)
    const [marcando, setMarcando] = useState(false)
    const [cambiando, setCambiando] = useState<string | null>(null)
    const secciones = useRef<(HTMLElement | null)[]>([])

    // Si marcan algo como «no hay» mientras se arma, deja de estar elegido
    const validas = useMemo(
        () => grupos.map((g, i) => (elegidas[i] ?? []).filter(j => g.opciones[j] && !agotada(g.opciones[j]))),
        [grupos, elegidas],
    )
    const falta = (i: number) => grupos[i].obligatorio && !validas[i].length
    const [activo, setActivo] = useState(() => Math.max(0, grupos.findIndex((_, i) => falta(i))))

    const faltan = grupos.filter((_, i) => falta(i))
    const textos = grupos.flatMap((g, i) => validas[i].map(j => g.opciones[j].nombre))
    if (nota.trim()) textos.push(nota.trim())
    const observacion = textos.join(", ")
    const muyLarga = observacion.length > MAX_OBSERVACION
    const extra = grupos.reduce((suma, g, i) => suma + validas[i].reduce((s, j) => s + (Number(g.opciones[j].producto?.precio) || 0), 0), 0)
    const listo = !faltan.length && !muyLarga

    const irA = (i: number) => {
        setActivo(i)
        secciones.current[i]?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }

    const elegir = async (i: number, j: number) => {
        const g = grupos[i]
        const opcion = g.opciones[j]
        if (!opcion) return

        if (marcando) {
            if (!g.id || cambiando) return
            setCambiando(`${i}-${j}`)
            try { await onMarcarHoy(g, opcion.nombre, agotada(opcion)) } finally { setCambiando(null) }
            return
        }
        if (agotada(opcion)) return

        const yaEstaba = validas[i].includes(j)
        const nueva = yaEstaba ? validas[i].filter(x => x !== j) : g.multiple ? [...validas[i], j] : [j]
        setElegidas(actual => grupos.map((_, k) => k === i ? nueva : (actual[k] ?? [])))

        // «Elige una»: al elegir pasa solo al siguiente grupo que falte (o al que sigue)
        if (!g.multiple && !yaEstaba) {
            const despues = grupos.findIndex((_, k) => k > i && falta(k))
            const siguiente = despues >= 0 ? despues : i + 1 < grupos.length ? i + 1 : -1
            if (siguiente >= 0) irA(siguiente)
        } else {
            setActivo(i)
        }
    }

    const agregar = () => {
        if (!listo) {
            const primero = grupos.findIndex((_, i) => falta(i))
            if (primero >= 0) irA(primero)
            return
        }
        const adiciones: Eleccion["adiciones"] = []
        grupos.forEach((g, i) => validas[i].forEach(j => {
            const p = g.opciones[j].producto
            if (p) adiciones.push(p)
        }))
        onAgregar({ observacion, adiciones }, cantidad)
    }

    // Teclado (antes que los atajos de la caja): 1-9, + / −, Enter, Esc. Escribiendo la nota, solo Esc y Enter
    const teclas = useRef({ elegir, agregar, onCancelar, activo })
    teclas.current = { elegir, agregar, onCancelar, activo }
    useEffect(() => {
        const alPresionar = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.altKey || e.metaKey) return
            if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
            const escribiendo = !!(e.target as Element | null)?.closest?.("input, textarea, select")
            const t = teclas.current
            let hecho = true

            if (e.key === "Escape") t.onCancelar()
            else if (e.key === "Enter") t.agregar()
            else if (escribiendo) hecho = false
            else if (/^[1-9]$/.test(e.key)) {
                const g = grupos[t.activo]
                const j = g ? Number(e.key) - 1 : -1
                if (g && j < g.opciones.length) t.elegir(t.activo, j)
            }
            else if (e.key === "+") setCantidad(c => Math.min(99, c + 1))
            else if (e.key === "-") setCantidad(c => Math.max(1, c - 1))
            else hecho = false

            if (hecho) { e.preventDefault(); e.stopPropagation() }
        }
        window.addEventListener("keydown", alPresionar, true)
        return () => window.removeEventListener("keydown", alPresionar, true)
    }, [grupos])

    return (
        <div className="flex h-full min-h-0 flex-col bg-background">
            {/* Encabezado */}
            <header className="flex shrink-0 items-center gap-3 border-b bg-card px-3 py-3 sm:px-5">
                <button
                    onClick={onCancelar}
                    className="tecla flex h-12 items-center gap-2 rounded-xl border bg-card px-3.5 text-[14px] font-semibold transition-transform active:scale-[0.97]"
                    title="Volver a los productos (Esc)"
                >
                    <ArrowLeft className="h-5 w-5" /> <span className="hidden sm:inline">Productos</span>
                </button>
                <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[19px] font-bold tracking-[-0.01em]">{sinCodigo(producto)}</h2>
                    <p className="cifra text-[13.5px] text-muted-foreground">{formatoPeso(precio)}</p>
                </div>
                {puedeMarcar && (
                    <button
                        onClick={() => setMarcando(m => !m)}
                        aria-pressed={marcando}
                        className={cn(
                            "flex h-12 items-center gap-2 rounded-xl border px-3.5 text-[13.5px] font-semibold transition-colors",
                            marcando ? "border-warning-line bg-warning-soft text-warning" : "bg-card text-secondary-foreground hover:border-primary",
                        )}
                    >
                        <Ban className="h-[18px] w-[18px]" />
                        {marcando ? "Listo" : <span className="hidden sm:inline">Marcar lo que no hay</span>}
                    </button>
                )}
            </header>

            {marcando && (
                <p className="shrink-0 border-b border-warning-line bg-warning-soft px-5 py-2.5 text-[13.5px] font-medium text-warning">
                    Toca lo que se acabó hoy: se ve tachado en todas las cajas hasta mañana. Tócalo otra vez si vuelve a haber.
                </p>
            )}

            {/* Grupos */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5">
                {grupos.map((g, i) => {
                    const completo = !!validas[i].length
                    const esActivo = i === activo && !marcando
                    return (
                        <section
                            key={g.id ?? i}
                            ref={el => { secciones.current[i] = el }}
                            onClick={() => setActivo(i)}
                            className={cn(
                                "scroll-m-4 rounded-2xl border bg-card p-3 transition-shadow sm:p-4",
                                esActivo && "border-primary ring-2 ring-primary/25",
                            )}
                        >
                            <h3 className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                <span className={cn(
                                    "cifra flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                                    completo ? "bg-success text-success-foreground" : esActivo ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                                )}>
                                    {completo ? <Check className="h-4 w-4" /> : i + 1}
                                </span>
                                <span className="text-[16px] font-bold uppercase tracking-[0.01em]">{g.nombre}</span>
                                <span className={cn("text-[12.5px] font-medium", falta(i) ? "text-warning" : "text-muted-foreground")}>
                                    {g.obligatorio ? (g.multiple ? "Elige al menos una" : "Elige una") : (g.multiple ? "Opcional, varias" : "Opcional")}
                                </span>
                            </h3>
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
                                {g.opciones.map((o, j) => {
                                    const activa = validas[i].includes(j)
                                    const noHay = agotada(o)
                                    const valor = Number(o.producto?.precio) || 0
                                    return (
                                        <button
                                            key={j}
                                            type="button"
                                            onClick={e => { e.stopPropagation(); elegir(i, j) }}
                                            aria-pressed={activa}
                                            disabled={(noHay && !marcando) || cambiando === `${i}-${j}`}
                                            className={cn(
                                                "tecla relative flex min-h-[68px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-2.5 text-left transition-[transform,colors] active:scale-[0.97]",
                                                activa ? "border-primary bg-primary text-primary-foreground shadow-md"
                                                    : noHay ? "border-dashed bg-muted/50 text-muted-foreground"
                                                        : "border-border bg-card hover:border-primary",
                                                marcando && !noHay && "hover:border-warning",
                                            )}
                                        >
                                            {esActivo && j < 9 && !noHay && (
                                                <kbd className={cn("tecla absolute right-2 top-2 hidden text-[11px] lg:inline-flex", activa ? "text-primary-foreground/80" : "text-muted-foreground")}>{j + 1}</kbd>
                                            )}
                                            <span className={cn("flex items-center gap-1.5 pr-6 text-[16px] font-semibold leading-tight", noHay && "line-through")}>
                                                {activa && <Check className="h-[18px] w-[18px] shrink-0" />}
                                                {o.nombre}
                                            </span>
                                            {noHay ? (
                                                <span className="mt-0.5 text-[12px] font-bold uppercase text-warning">{marcando ? "Tocar si volvió a haber" : "No hay hoy"}</span>
                                            ) : o.producto ? (
                                                <span className={cn("cifra mt-0.5 text-[13px] font-bold", activa ? "text-primary-foreground/85" : "text-primary")}>
                                                    {valor > 0 ? `+${formatoPeso(valor)}` : "+$0"}
                                                </span>
                                            ) : o.defecto && !activa ? (
                                                <span className="mt-0.5 text-[12px] text-muted-foreground">El de siempre</span>
                                            ) : null}
                                        </button>
                                    )
                                })}
                            </div>
                        </section>
                    )
                })}

                {verNota ? (
                    <section className="rounded-2xl border bg-card p-3 sm:p-4">
                        <label htmlFor="armador-nota" className="mb-2 block text-[14px] font-semibold">Otra indicación</label>
                        <Input id="armador-nota" autoFocus value={nota} onChange={e => setNota(e.target.value)} maxLength={120} placeholder="Ej.: sin sal, salsa aparte" className="h-12 text-[16px]" />
                    </section>
                ) : (
                    <button onClick={() => setVerNota(true)} className="flex h-12 items-center gap-2 rounded-xl px-3 text-[14px] font-semibold text-primary hover:bg-primary-soft">
                        <NotebookPen className="h-[18px] w-[18px]" /> Agregar otra indicación
                    </button>
                )}
            </div>

            {/* Resumen y agregar */}
            <footer className="flex shrink-0 flex-col gap-3 border-t bg-card px-3 py-3 sm:flex-row sm:items-center sm:px-5">
                <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
                    {faltan.length ? (
                        <span className="font-semibold text-warning">Falta: {faltan.map(g => g.nombre).join(", ")}</span>
                    ) : muyLarga ? (
                        <span className="font-semibold text-warning">Es mucho texto para la factura ({observacion.length} de {MAX_OBSERVACION}): acorta la indicación.</span>
                    ) : (
                        <span className="line-clamp-2 text-muted-foreground">{observacion || "Sin cambios"}</span>
                    )}
                </p>
                <div className="flex items-center gap-2.5">
                    <div className="flex h-14 items-center rounded-2xl border bg-surface-2">
                        <button onClick={() => setCantidad(c => Math.max(1, c - 1))} disabled={cantidad <= 1} className="flex h-14 w-12 items-center justify-center rounded-l-2xl disabled:opacity-40" title="Menos (−)">
                            <Minus className="h-5 w-5" />
                        </button>
                        <span className="cifra w-9 text-center text-[19px] font-bold">{cantidad}</span>
                        <button onClick={() => setCantidad(c => Math.min(99, c + 1))} className="flex h-14 w-12 items-center justify-center rounded-r-2xl" title="Más (+)">
                            <Plus className="h-5 w-5" />
                        </button>
                    </div>
                    <button
                        onClick={agregar}
                        className={cn(
                            "tecla flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl px-6 text-[17px] font-bold shadow-md transition-[transform,colors] active:scale-[0.98] sm:flex-none sm:min-w-[240px]",
                            listo ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground",
                        )}
                    >
                        <Check className="h-5 w-5" /> Agregar <span className="cifra">{formatoPeso((precio + extra) * cantidad)}</span>
                    </button>
                </div>
            </footer>
        </div>
    )
}

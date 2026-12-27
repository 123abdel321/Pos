"use client"

import { useMemo, useState } from "react"
import { Check, Loader2, Plus, Search, Star, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { guardarEstaciones, TIEMPOS_POR_DEFECTO, type ConfigEstaciones, type Estacion, type Tiempos } from "@/lib/comanda"
import { normalizar } from "@/lib/catalogo"
import { cn } from "@/lib/utils"

/**
 * Estaciones de la empresa (Bar, Cocina…) y qué familias prepara cada una.
 * Al enviar a cocina, el ERP parte el envío en una comanda por estación.
 * Una familia va a una sola estación: marcarla en una la quita de la otra.
 * La estación principal recibe lo de las familias sin estación, para que nada se quede sin pantalla.
 */
export function EditorEstaciones({ config, onGuardado, onClose }: {
    config: ConfigEstaciones
    onGuardado: (config: ConfigEstaciones) => void
    onClose: () => void
}) {
    const [estaciones, setEstaciones] = useState<Estacion[]>(() => conPrincipal(
        config.estaciones.length
            ? config.estaciones.map(e => ({ nombre: e.nombre, familias: e.familias.map(Number), principal: !!e.principal }))
            : [{ nombre: "Cocina", familias: [], principal: true }, { nombre: "Bar", familias: [] }]
    ))
    const [elegida, setElegida] = useState(0)
    const [tiempos, setTiempos] = useState<Tiempos>(config.tiempos ?? TIEMPOS_POR_DEFECTO)
    const tiemposMal = !(tiempos.aviso >= 1 && tiempos.aviso <= 120 && tiempos.demora > tiempos.aviso && tiempos.demora <= 240)
    const [busqueda, setBusqueda] = useState("")
    const [guardando, setGuardando] = useState(false)

    const actual = estaciones[elegida]
    const principal = estaciones.find(e => e.principal)
    const estacionDe = useMemo(() => {
        const mapa = new Map<number, number>()
        estaciones.forEach((e, i) => e.familias.forEach(id => { if (!mapa.has(id)) mapa.set(id, i) }))
        return mapa
    }, [estaciones])

    const familias = useMemo(() => {
        const q = normalizar(busqueda)
        return q ? config.familias.filter(f => normalizar(`${f.codigo} ${f.nombre}`).includes(q)) : config.familias
    }, [busqueda, config.familias])

    const sinEstacion = config.familias.filter(f => !estacionDe.has(f.id)).length
    const nombresRepetidos = new Set(estaciones.map(e => e.nombre.trim().toLowerCase())).size !== estaciones.length
    const faltaNombre = estaciones.some(e => !e.nombre.trim())

    const cambiar = (i: number, cambio: Partial<Estacion>) =>
        setEstaciones(lista => lista.map((e, j) => j === i ? { ...e, ...cambio } : e))

    const alternarFamilia = (id: number) => {
        setEstaciones(lista => lista.map((e, i) => {
            if (i === elegida) return { ...e, familias: e.familias.includes(id) ? e.familias.filter(f => f !== id) : [...e.familias, id] }
            // La familia pasa a esta estación: sale de las demás
            return e.familias.includes(id) ? { ...e, familias: e.familias.filter(f => f !== id) } : e
        }))
    }

    const marcarPrincipal = (i: number) =>
        setEstaciones(lista => lista.map((e, j) => ({ ...e, principal: j === i })))

    const agregar = () => {
        setEstaciones(lista => conPrincipal([...lista, { nombre: "", familias: [] }]))
        setElegida(estaciones.length)
    }

    const quitar = (i: number) => {
        setEstaciones(lista => conPrincipal(lista.filter((_, j) => j !== i)))
        setElegida(e => Math.max(0, e >= i ? e - 1 : e))
    }

    const guardar = async () => {
        if (guardando || faltaNombre || nombresRepetidos || tiemposMal) return
        setGuardando(true)
        try {
            // Un ERP sin actualizar no conoce los tiempos: no se mandan
            onGuardado(await guardarEstaciones(estaciones, config.tiempos ? tiempos : undefined))
        } catch {
            // apiClient ya mostró el motivo
        } finally {
            setGuardando(false)
        }
    }

    return (
        <Dialog open onOpenChange={abierto => !abierto && !guardando && onClose()}>
            <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
                <DialogHeader className="space-y-1 border-b px-5 py-4 text-left">
                    <DialogTitle className="text-[17px]">Estaciones y tiempos de la comanda</DialogTitle>
                    <DialogDescription className="text-[13px]">
                        Al enviar a cocina, cada producto va a la estación de su familia. Cada pantalla elige qué estaciones atiende y si imprime.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden sm:grid-cols-[220px_1fr]">
                    {/* Estaciones */}
                    <div className="flex min-h-0 flex-col border-b bg-surface-2 sm:border-b-0 sm:border-r">
                        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                            {estaciones.map((e, i) => (
                                <button
                                    key={i}
                                    onClick={() => setElegida(i)}
                                    aria-pressed={i === elegida}
                                    className={cn(
                                        "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold transition-colors",
                                        i === elegida ? "bg-card text-foreground shadow-xs ring-1 ring-border" : "text-secondary-foreground hover:bg-card/70"
                                    )}
                                >
                                    <span className="flex min-w-0 items-center gap-1.5">
                                        <span className="truncate">{e.nombre.trim() || "Sin nombre"}</span>
                                        {e.principal && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" aria-label="Principal" />}
                                    </span>
                                    <span className="cifra shrink-0 rounded-full bg-muted px-2 text-[11px] font-bold leading-5 text-muted-foreground">{e.familias.length}</span>
                                </button>
                            ))}
                        </div>
                        <div className="border-t p-2">
                            <Button variant="ghost" size="sm" className="w-full justify-start" onClick={agregar} disabled={estaciones.length >= 12}>
                                <Plus /> Agregar estación
                            </Button>
                        </div>
                    </div>

                    {/* Familias de la estación elegida */}
                    {actual ? (
                        <div className="flex min-h-0 flex-col">
                            <div className="flex items-center gap-2 border-b p-3">
                                <Input
                                    value={actual.nombre}
                                    onChange={e => cambiar(elegida, { nombre: e.target.value })}
                                    maxLength={60}
                                    placeholder="Nombre: Bar, Cocina, Parrilla…"
                                    className="h-10 font-semibold"
                                    aria-label="Nombre de la estación"
                                />
                                <Button variant="peligro" size="icon" className="h-10 w-10 shrink-0" title="Quitar esta estación" onClick={() => quitar(elegida)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                            <div className="flex items-center gap-3 border-b px-3 py-2">
                                <p className="min-w-0 flex-1 text-[12.5px] text-muted-foreground">
                                    {actual.principal
                                        ? "Principal: recibe también los productos de familias sin estación."
                                        : "Solo recibe las familias marcadas."}
                                </p>
                                {!actual.principal && (
                                    <Button variant="outline" size="sm" className="shrink-0" onClick={() => marcarPrincipal(elegida)}>
                                        <Star /> Hacer principal
                                    </Button>
                                )}
                            </div>
                            <div className="relative border-b px-3 py-2">
                                <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar familia" className="h-9 pl-9" />
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                                {familias.length === 0 ? (
                                    <p className="py-8 text-center text-[13px] text-muted-foreground">No hay familias{busqueda && ` con «${busqueda}»`}.</p>
                                ) : familias.map(f => {
                                    const deEsta = actual.familias.includes(f.id)
                                    const otra = !deEsta && estacionDe.has(f.id) ? estaciones[estacionDe.get(f.id)!] : null
                                    return (
                                        <button
                                            key={f.id}
                                            onClick={() => alternarFamilia(f.id)}
                                            aria-pressed={deEsta}
                                            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                                        >
                                            <span className={cn(
                                                "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border",
                                                deEsta ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card"
                                            )}>
                                                {deEsta && <Check className="h-3.5 w-3.5" />}
                                            </span>
                                            <span className="min-w-0 flex-1 truncate text-[13.5px]">
                                                <span className="font-mono text-[12px] text-muted-foreground">{f.codigo}</span> {f.nombre}
                                            </span>
                                            {otra && <span className="shrink-0 rounded-full bg-muted px-2 text-[11px] font-semibold leading-5 text-muted-foreground">{otra.nombre.trim() || "Sin nombre"}</span>}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center justify-center p-8 text-center text-[13px] text-muted-foreground">
                            Sin estaciones, todo lo que se envía a cocina va junto en una sola comanda, como antes.
                        </div>
                    )}
                </div>

                {config.tiempos && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-5 py-3 text-[13px]">
                        <span className="font-semibold">Semáforo de tiempo</span>
                        <label className="flex items-center gap-1.5 text-muted-foreground">
                            <span className="h-2.5 w-2.5 rounded-full bg-warning" /> Amarillo a los
                            <Input type="number" inputMode="numeric" min={1} max={120} value={tiempos.aviso || ""} onChange={e => setTiempos(t => ({ ...t, aviso: Number(e.target.value) }))} className="cifra h-9 w-16 text-center" aria-label="Minutos para amarillo" />
                            min
                        </label>
                        <label className="flex items-center gap-1.5 text-muted-foreground">
                            <span className="h-2.5 w-2.5 rounded-full bg-destructive" /> Rojo a los
                            <Input type="number" inputMode="numeric" min={2} max={240} value={tiempos.demora || ""} onChange={e => setTiempos(t => ({ ...t, demora: Number(e.target.value) }))} className="cifra h-9 w-16 text-center" aria-label="Minutos para rojo" />
                            min
                        </label>
                        {tiemposMal && <span className="font-medium text-destructive">El rojo debe ser mayor que el amarillo.</span>}
                    </div>
                )}

                <div className="flex flex-col gap-2 border-t bg-surface-2 px-5 py-3 sm:flex-row sm:items-center">
                    <p className="flex-1 text-[12.5px] text-muted-foreground">
                        {faltaNombre ? <span className="font-medium text-destructive">Cada estación necesita un nombre.</span>
                            : nombresRepetidos ? <span className="font-medium text-destructive">Hay dos estaciones con el mismo nombre.</span>
                                : estaciones.length && sinEstacion ? `${sinEstacion} ${sinEstacion === 1 ? "familia queda" : "familias quedan"} sin estación: sus productos van a «${principal?.nombre.trim() || "la principal"}», la principal.`
                                    : ""}
                    </p>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={onClose} disabled={guardando}>Cancelar</Button>
                        <Button onClick={guardar} disabled={guardando || faltaNombre || nombresRepetidos || tiemposMal}>
                            {guardando ? <Loader2 className="animate-spin" /> : <Check />} Guardar
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}

/** Siempre hay una principal si hay estaciones: la marcada, o la primera. */
function conPrincipal(lista: Estacion[]): Estacion[] {
    const i = Math.max(0, lista.findIndex(e => e.principal))
    return lista.map((e, j) => ({ ...e, principal: j === i }))
}

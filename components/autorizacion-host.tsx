"use client"

import { useEffect, useRef, useState } from "react"
import { KeyRound, ShieldCheck, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { textoDeError } from "@/lib/avisar"
import {
    autorizar,
    escucharPedidosDeAutorizacion,
    supervisoresPara,
    TITULO_ACCION,
    type SolicitudAutorizacion,
    type Supervisor,
} from "@/lib/autorizacion"

const ULTIMO_SUPERVISOR = "pos-ultimo-supervisor"

interface Pedido {
    solicitudes: SolicitudAutorizacion[]
    responder: (pases: string[] | null) => void
}

/**
 * Modal de la clave de supervisor. Se monta una vez en la caja y lo abre pedirAutorizacion().
 * Con una sola contraseña autoriza todo lo que se pidió junto (por ejemplo precio y descuento de la misma línea).
 */
export function AutorizacionHost() {
    const [pedido, setPedido] = useState<Pedido | null>(null)

    useEffect(() => escucharPedidosDeAutorizacion(nuevo => {
        // Si ya había uno abierto, ese se cancela
        setPedido(actual => {
            actual?.responder(null)
            return nuevo
        })
    }), [])

    if (!pedido) return null

    return (
        <ModalAutorizacion
            key={pedido.solicitudes.map(s => s.detalle).join("|")}
            solicitudes={pedido.solicitudes}
            onFin={pases => {
                pedido.responder(pases)
                setPedido(null)
            }}
        />
    )
}

function ModalAutorizacion({ solicitudes, onFin }: { solicitudes: SolicitudAutorizacion[]; onFin: (pases: string[] | null) => void }) {
    const [supervisores, setSupervisores] = useState<Supervisor[] | null>(null)
    const [elegido, setElegido] = useState<number | null>(null)
    const [clave, setClave] = useState("")
    const [motivo, setMotivo] = useState("")
    const [error, setError] = useState("")
    const [enviando, setEnviando] = useState(false)
    const campoClave = useRef<HTMLInputElement>(null)

    // Quienes pueden autorizar TODO lo pedido
    useEffect(() => {
        const acciones = Array.from(new Set(solicitudes.map(s => s.accion)))
        Promise.all(acciones.map(supervisoresPara))
            .then(listas => {
                const comunes = listas.reduce((a, b) => a.filter(s => b.some(x => x.id === s.id)))
                setSupervisores(comunes)
                const ultimo = Number(localStorage.getItem(ULTIMO_SUPERVISOR))
                setElegido(comunes.find(s => s.id === ultimo)?.id ?? (comunes.length === 1 ? comunes[0].id : null))
            })
            .catch(e => {
                setSupervisores([])
                setError(textoDeError(e?.response?.data?.message) || "No se pudo consultar quién puede autorizar.")
            })
    }, [solicitudes])

    useEffect(() => {
        if (elegido) campoClave.current?.focus()
    }, [elegido])

    useEffect(() => {
        const alTeclado = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !enviando) { e.preventDefault(); e.stopPropagation(); onFin(null) }
        }
        window.addEventListener("keydown", alTeclado, true)
        return () => window.removeEventListener("keydown", alTeclado, true)
    }, [enviando, onFin])

    const enviar = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!elegido || !clave || enviando) return
        setEnviando(true)
        setError("")
        try {
            const pases: string[] = []
            for (const solicitud of solicitudes) {
                pases.push((await autorizar(solicitud, elegido, clave, motivo)).autorizacion)
            }
            localStorage.setItem(ULTIMO_SUPERVISOR, String(elegido))
            onFin(pases)
        } catch (e: any) {
            const codigo = e?.response?.status
            setError(codigo === 429
                ? "Demasiados intentos. Espera un minuto."
                : textoDeError(e?.response?.data?.message) || "No se pudo autorizar. Revisa la conexión.")
            setClave("")
            campoClave.current?.focus()
        } finally {
            setEnviando(false)
        }
    }

    const titulo = solicitudes.length === 1 ? TITULO_ACCION[solicitudes[0].accion] : "Cambios que necesitan autorización"

    return (
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0c1322]/55 p-4 backdrop-blur-[2px] animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="autorizacion-titulo"
        >
            <form
                onSubmit={enviar}
                className="w-full max-w-md rounded-2xl border bg-card text-card-foreground shadow-xl animate-in zoom-in-95 slide-in-from-bottom-2 duration-200"
            >
                <div className="flex gap-4 px-6 pb-4 pt-6">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary ring-8 ring-primary-soft/50">
                        <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Autorización del supervisor</p>
                        <h2 id="autorizacion-titulo" className="mt-0.5 text-[17px] font-semibold leading-snug tracking-[-0.01em]">{titulo}</h2>
                    </div>
                    <button
                        type="button"
                        onClick={() => onFin(null)}
                        disabled={enviando}
                        className="-mr-2 -mt-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        title="Cancelar (Esc)"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="space-y-4 px-6">
                    <ul className="space-y-1.5 rounded-lg border bg-surface-2 px-3 py-2.5">
                        {solicitudes.map(s => (
                            <li key={s.detalle} className="text-[13.5px] leading-snug">
                                {solicitudes.length > 1 && <span className="font-semibold">{TITULO_ACCION[s.accion]}: </span>}
                                <span className="text-secondary-foreground">{s.detalle}</span>
                            </li>
                        ))}
                    </ul>

                    <div>
                        <p className="text-[13px] font-medium text-secondary-foreground">¿Quién autoriza?</p>
                        {supervisores === null ? (
                            <div className="mt-1.5 flex gap-2">
                                {[0, 1].map(i => <div key={i} className="h-9 w-28 animate-pulse rounded-lg bg-muted" />)}
                            </div>
                        ) : supervisores.length ? (
                            <div className="mt-1.5 flex flex-wrap gap-2">
                                {supervisores.map(s => (
                                    <button
                                        key={s.id}
                                        type="button"
                                        onClick={() => setElegido(s.id)}
                                        aria-pressed={elegido === s.id}
                                        className={cn(
                                            "h-9 rounded-lg border px-3 text-[13px] font-semibold transition-colors",
                                            elegido === s.id
                                                ? "border-primary bg-primary-soft text-primary"
                                                : "bg-card text-secondary-foreground hover:bg-surface-2"
                                        )}
                                    >
                                        {s.nombre}
                                    </button>
                                ))}
                            </div>
                        ) : !error && (
                            <p className="mt-1.5 text-[13px] text-muted-foreground">
                                Nadie más en la empresa puede autorizar esto. Dale el permiso a alguien en Portafolio ERP.
                            </p>
                        )}
                    </div>

                    {!!supervisores?.length && (
                        <>
                            <div>
                                <label htmlFor="clave-supervisor" className="text-[13px] font-medium text-secondary-foreground">Contraseña del supervisor</label>
                                <div className="relative mt-1.5">
                                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        ref={campoClave}
                                        id="clave-supervisor"
                                        type="password"
                                        autoComplete="off"
                                        value={clave}
                                        onChange={e => setClave(e.target.value)}
                                        disabled={!elegido || enviando}
                                        placeholder={elegido ? "La misma de Portafolio ERP" : "Primero elige quién autoriza"}
                                        className="h-11 pl-10"
                                    />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="motivo-autorizacion" className="text-[13px] font-medium text-secondary-foreground">
                                    Motivo <span className="font-normal text-muted-foreground">(opcional)</span>
                                </label>
                                <Input
                                    id="motivo-autorizacion"
                                    value={motivo}
                                    onChange={e => setMotivo(e.target.value)}
                                    maxLength={255}
                                    disabled={enviando}
                                    placeholder="Ej.: producto con defecto, cliente frecuente…"
                                    className="mt-1.5 h-10"
                                />
                            </div>
                        </>
                    )}

                    {error && (
                        <p className="rounded-lg border border-destructive-line bg-destructive-soft px-3 py-2 text-[13px] font-medium text-destructive" role="alert">
                            {error}
                        </p>
                    )}
                </div>

                <div className="flex flex-col-reverse gap-2 px-6 pb-6 pt-5 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => onFin(null)} disabled={enviando} className="h-10 sm:min-w-28">
                        Cancelar
                    </Button>
                    <Button type="submit" disabled={!elegido || !clave || enviando} className="h-10 sm:min-w-28">
                        {enviando
                            ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Autorizando…</>
                            : <><ShieldCheck /> Autorizar</>}
                    </Button>
                </div>
            </form>
        </div>
    )
}

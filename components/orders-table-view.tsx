"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, ClipboardList, ExternalLink, FileText, Loader2, MapPin, Printer, Search, Store, Trash2, Undo2, User, X } from "lucide-react"
import apiClient from "@/app/api/apiClient"
import type { BackendPedido, Order, Permisos } from "@/app/page"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { imprimir } from "@/lib/imprimir"
import { aPedido, fechaDeHoy, formatoPeso, nombreDePedido } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

interface OrdersTableViewProps {
    orders: Order[]
    onSelectOrder: (order: Order) => void
    onDeleteOrder: (order: Order) => void
    onDevolver: (idVenta: number) => void
    onClose: () => void
    permisos: Permisos
}

type Estado = "todos" | "abiertos" | "facturados" | "anulados"
type Periodo = "hoy" | "ayer" | "7" | "30" | "todo"

interface Resumen { cantidad: number; total: number }

/** Lo que devuelve /pos/pedidos, con la factura cuando se pide el resumen. */
type PedidoErp = BackendPedido & { venta?: { id: number; documento_referencia: string | null }[] | null }

interface Fila {
    order: Order
    estado: Exclude<Estado, "todos">
    factura: string | null
    /** Hecho en esta caja y todavía sin llegar al ERP. */
    local: boolean
}

const POR_PAGINA = 20

const ESTADOS: { id: Estado; texto: string }[] = [
    { id: "todos", texto: "Todos" },
    { id: "abiertos", texto: "Abiertos" },
    { id: "facturados", texto: "Facturados" },
    { id: "anulados", texto: "Anulados" },
]

const PERIODOS: { id: Periodo; texto: string }[] = [
    { id: "hoy", texto: "Hoy" },
    { id: "ayer", texto: "Ayer" },
    { id: "7", texto: "7 días" },
    { id: "30", texto: "30 días" },
    { id: "todo", texto: "Todo" },
]

const ESTILO_ESTADO: Record<Fila["estado"], { texto: string; clase: string }> = {
    abiertos: { texto: "Abierto", clase: "bg-warning-soft text-warning border-warning-line" },
    facturados: { texto: "Facturado", clase: "bg-success-soft text-success border-success-line" },
    anulados: { texto: "Anulado", clase: "bg-muted text-muted-foreground border-border" },
}

/** Fecha en Colombia de hace n días, como la espera el ERP. */
const haceDias = (dias: number) => {
    const fecha = new Date(`${fechaDeHoy()}T12:00:00`)
    fecha.setDate(fecha.getDate() - dias)
    return fecha.toISOString().slice(0, 10)
}

const rango = (periodo: Periodo): { desde?: string; hasta?: string } => {
    if (periodo === "hoy") return { desde: fechaDeHoy(), hasta: fechaDeHoy() }
    if (periodo === "ayer") return { desde: haceDias(1), hasta: haceDias(1) }
    if (periodo === "7") return { desde: haceDias(6) }
    if (periodo === "30") return { desde: haceDias(29) }
    return {}
}

const estadoDe = (pedido: PedidoErp): Fila["estado"] =>
    pedido.id_venta || pedido.estado === 2 ? "facturados" : pedido.estado === 0 ? "anulados" : "abiertos"

const hora = (fecha: string) => new Date(fecha).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })
const dia = (fecha: string) => {
    const valor = new Date(fecha)
    const hoy = fechaDeHoy()
    const delDia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(valor)
    if (delDia === hoy) return "Hoy"
    if (delDia === haceDias(1)) return "Ayer"
    return valor.toLocaleDateString("es-CO", { day: "2-digit", month: "short" })
}

/**
 * Pedidos y ventas: buscar cualquiera (número, factura, cliente o mesa), verlo y actuar sobre él.
 * La búsqueda y los filtros los hace el ERP, así que encuentra también lo que no está en pantalla.
 */
export function OrdersTableView({ orders, onSelectOrder, onDeleteOrder, onDevolver, onClose, permisos }: OrdersTableViewProps) {
    const [buscar, setBuscar] = useState("")
    const [buscando, setBuscando] = useState("")
    const [estado, setEstado] = useState<Estado>("todos")
    const [periodo, setPeriodo] = useState<Periodo>("hoy")

    const [pedidos, setPedidos] = useState<PedidoErp[]>([])
    const [total, setTotal] = useState(0)
    const [resumen, setResumen] = useState<Record<Exclude<Estado, "todos">, Resumen> | null>(null)
    const [cargando, setCargando] = useState(true)
    const [masCargando, setMasCargando] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [elegidoId, setElegidoId] = useState<string | null>(null)
    // En pantallas chicas el detalle reemplaza a la lista
    const [verDetalle, setVerDetalle] = useState(false)

    // Escribir no consulta en cada letra
    useEffect(() => {
        const espera = setTimeout(() => setBuscando(buscar.trim()), 300)
        return () => clearTimeout(espera)
    }, [buscar])

    const consulta = useRef(0)
    const cargar = useCallback(async (desde: number) => {
        const esta = ++consulta.current
        desde ? setMasCargando(true) : setCargando(true)
        setError(null)
        try {
            const { data } = await apiClient.get("/pos/pedidos", {
                params: {
                    start: desde,
                    resumen: 1,
                    estado: estado === "todos" ? undefined : estado,
                    buscar: buscando || undefined,
                    ...rango(periodo),
                },
            })
            if (esta !== consulta.current) return
            setPedidos(actuales => desde ? [...actuales, ...data.data] : data.data)
            setTotal(data.iTotalRecords)
            if (data.resumen) setResumen(data.resumen)
        } catch {
            if (esta === consulta.current) setError("No se pudieron cargar los pedidos. Revisa la conexión.")
        } finally {
            if (esta === consulta.current) {
                setCargando(false)
                setMasCargando(false)
            }
        }
    }, [estado, buscando, periodo])

    useEffect(() => { cargar(0) }, [cargar])

    const filas: Fila[] = useMemo(() => {
        const delErp = pedidos.map((p): Fila => {
            const order = aPedido(p)
            // Lo de esta caja es lo más nuevo para los abiertos (puede tener cambios sin enviar)
            const local = orders.find(o => o.id_backend === p.id && o.estado === "pendiente")
            return {
                order: local && estadoDe(p) === "abiertos" ? local : order,
                estado: estadoDe(p),
                factura: p.venta?.[0]?.documento_referencia || null,
                local: false,
            }
        })
        // Los que esta caja aún no envía no están en el ERP: van arriba si el filtro los incluye
        const sinEnviar = !buscando && (estado === "todos" || estado === "abiertos") && periodo !== "ayer"
            ? orders.filter(o => !o.id_backend && o.estado === "pendiente").map((order): Fila => ({ order, estado: "abiertos", factura: null, local: true }))
            : []
        return [...sinEnviar, ...delErp]
    }, [pedidos, orders, buscando, estado, periodo])

    const elegida = filas.find(f => f.order.id === elegidoId) ?? null

    // Al cambiar los filtros, queda elegido el primero
    useEffect(() => {
        if (!filas.some(f => f.order.id === elegidoId)) setElegidoId(filas[0]?.order.id ?? null)
    }, [filas, elegidoId])

    // --- Acciones ---
    const abrir = (fila: Fila) => {
        onSelectOrder(fila.order)
        onClose()
    }
    const imprimirFila = (fila: Fila) => {
        if (fila.order.id_venta) imprimir("venta", fila.order.id_venta)
        else if (fila.order.id_backend) imprimir("pedido", fila.order.id_backend)
    }
    const eliminar = (fila: Fila) => {
        onClose()
        onDeleteOrder(fila.order)
    }
    const sePuedeEliminar = (fila: Fila) =>
        !!fila.order.id_backend && fila.estado === "abiertos" && (permisos.eliminar || !fila.order.productos.length)

    /** Lo que hace Enter o el doble clic: abrir el abierto, imprimir el facturado. */
    const principal = (fila: Fila) => {
        if (fila.estado === "abiertos") abrir(fila)
        else if (fila.estado === "facturados") imprimirFila(fila)
    }

    // Flechas para moverse por la lista y Enter para la acción principal
    const lista = useRef<HTMLDivElement>(null)
    const alTeclear = (e: React.KeyboardEvent) => {
        if (!filas.length || !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return
        if (e.key === "Enter") {
            if (elegida) { e.preventDefault(); principal(elegida) }
            return
        }
        e.preventDefault()
        const i = Math.max(0, filas.findIndex(f => f.order.id === elegidoId))
        const siguiente = filas[Math.min(filas.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))]
        setElegidoId(siguiente.order.id)
        requestAnimationFrame(() => lista.current?.querySelector(`[data-id="${siguiente.order.id}"]`)?.scrollIntoView({ block: "nearest" }))
    }

    const cuenta = (id: Estado) => id === "todos"
        ? resumen && (resumen.abiertos.cantidad + resumen.facturados.cantidad + resumen.anulados.cantidad)
        : resumen?.[id].cantidad

    return (
        <Dialog open onOpenChange={onClose}>
            <DialogContent
                onKeyDown={alTeclear}
                className="flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 overflow-hidden p-0 sm:h-[88vh] sm:w-[96vw] sm:max-w-[1180px] sm:rounded-2xl"
            >
                {/* Encabezado */}
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><ClipboardList className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1">
                        <DialogTitle className="text-[16px] font-semibold leading-tight">Pedidos y ventas</DialogTitle>
                        <DialogDescription className="text-xs">Busca por número, factura, cliente o mesa. ↑ ↓ para moverte, Enter para abrir.</DialogDescription>
                    </div>
                    <div className="relative order-last w-full sm:order-none sm:w-80">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            autoFocus
                            value={buscar}
                            onChange={e => setBuscar(e.target.value)}
                            placeholder="Buscar #125, FE-3421, Juan, Mesa 4…"
                            className="h-10 rounded-xl pl-9 pr-9 text-[14px]"
                        />
                        {buscar && (
                            <button onClick={() => setBuscar("")} className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground" title="Limpiar">
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                    <button onClick={onClose} title="Cerrar (Esc)" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Filtros y resumen */}
                <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-surface-2 px-4 py-2.5 sm:px-5">
                    <div role="tablist" className="flex rounded-lg border bg-card p-0.5 shadow-xs">
                        {ESTADOS.map(e => (
                            <button
                                key={e.id}
                                role="tab"
                                aria-selected={estado === e.id}
                                onClick={() => setEstado(e.id)}
                                className={cn(
                                    "flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold transition-colors",
                                    estado === e.id ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                                )}
                            >
                                {e.texto}
                                {cuenta(e.id) != null && (
                                    <span className={cn("cifra text-[11px]", estado === e.id ? "text-white/75" : "text-muted-foreground")}>{cuenta(e.id)}</span>
                                )}
                            </button>
                        ))}
                    </div>

                    <div className="sin-barra flex gap-1 overflow-x-auto">
                        {PERIODOS.map(p => (
                            <button
                                key={p.id}
                                onClick={() => setPeriodo(p.id)}
                                aria-pressed={periodo === p.id}
                                className={cn(
                                    "h-8 shrink-0 rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
                                    periodo === p.id ? "border-primary bg-primary-soft text-primary" : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground"
                                )}
                            >
                                {p.texto}
                            </button>
                        ))}
                    </div>

                    {resumen && (
                        <div className="cifra ml-auto hidden items-center gap-5 text-[12.5px] md:flex">
                            <span className="text-muted-foreground">Por cobrar <b className="font-semibold text-warning">{formatoPeso(resumen.abiertos.total)}</b></span>
                            <span className="text-muted-foreground">Facturado <b className="font-semibold text-success">{formatoPeso(resumen.facturados.total)}</b></span>
                        </div>
                    )}
                </div>

                {/* Lista y detalle */}
                <div className="flex min-h-0 flex-1">
                    <div ref={lista} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", verDetalle && "hidden lg:block")}>
                        {error ? (
                            <div className="flex flex-col items-center px-6 py-16 text-center">
                                <p className="text-sm font-semibold text-destructive">{error}</p>
                                <button onClick={() => cargar(0)} className="mt-3 text-sm font-semibold text-primary hover:underline">Intentar de nuevo</button>
                            </div>
                        ) : cargando ? (
                            <div className="space-y-1 p-3">
                                {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}
                            </div>
                        ) : filas.length === 0 ? (
                            <div className="flex flex-col items-center px-6 py-16 text-center">
                                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted"><Search className="h-6 w-6 text-muted-foreground" /></span>
                                <p className="text-sm font-semibold">No hay pedidos {buscando ? `con «${buscando}»` : "en este periodo"}</p>
                                <p className="mt-1 text-xs text-muted-foreground">Prueba con otro estado o con «Todo» en las fechas.</p>
                            </div>
                        ) : (
                            <>
                                <div className="sticky top-0 z-10 hidden grid-cols-[88px_1fr_110px_120px] gap-3 border-b bg-card px-5 py-2 text-[11.5px] font-semibold text-muted-foreground sm:grid">
                                    <span>Pedido</span><span>Ubicación y cliente</span><span>Estado</span><span className="text-right">Total</span>
                                </div>
                                <ul>
                                    {filas.map(fila => {
                                        const activa = fila.order.id === elegidoId
                                        const estilo = ESTILO_ESTADO[fila.estado]
                                        return (
                                            <li key={fila.order.id} data-id={fila.order.id}>
                                                <button
                                                    onClick={() => { setElegidoId(fila.order.id); setVerDetalle(true) }}
                                                    onDoubleClick={() => principal(fila)}
                                                    className={cn(
                                                        "relative grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 border-b px-5 py-2.5 text-left transition-colors sm:grid-cols-[88px_1fr_110px_120px]",
                                                        activa ? "bg-primary-soft" : "hover:bg-surface-2"
                                                    )}
                                                >
                                                    {activa && <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" />}
                                                    <span className="hidden sm:block">
                                                        <span className="block text-[13px] font-bold">{fila.order.id_backend ? `#${fila.order.id_backend}` : "Nuevo"}</span>
                                                        <span className="cifra block text-[11px] text-muted-foreground">{dia(fila.order.fecha)} · {hora(fila.order.fecha)}</span>
                                                    </span>
                                                    <span className="min-w-0">
                                                        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                                                            {fila.order.ubicacion ? <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                                                            <span className="truncate">{nombreDePedido(fila.order)}</span>
                                                            <span className="text-[11.5px] font-medium text-muted-foreground sm:hidden">{fila.order.id_backend ? `#${fila.order.id_backend}` : ""}</span>
                                                        </span>
                                                        <span className="block truncate text-[12px] text-muted-foreground">
                                                            {fila.order.cliente?.nombre_completo || "Consumidor final"}
                                                            {fila.factura && <> · <span className="font-mono font-semibold text-foreground/80">{fila.factura}</span></>}
                                                        </span>
                                                    </span>
                                                    <span className={cn("hidden w-fit rounded-full border px-2 py-0.5 text-[11.5px] font-semibold sm:inline-block", estilo.clase)}>
                                                        {fila.local ? "Sin enviar" : estilo.texto}
                                                    </span>
                                                    <span className="text-right">
                                                        <span className={cn("cifra block text-[14px] font-bold", fila.estado === "anulados" && "text-muted-foreground line-through")}>{formatoPeso(fila.order.total)}</span>
                                                        <span className={cn("text-[11px] font-semibold sm:hidden", estilo.clase.split(" ")[1])}>{estilo.texto}</span>
                                                    </span>
                                                </button>
                                            </li>
                                        )
                                    })}
                                </ul>
                                {pedidos.length < total && (
                                    <div className="flex justify-center p-4">
                                        <button
                                            onClick={() => cargar(pedidos.length)}
                                            disabled={masCargando}
                                            className="flex h-9 items-center gap-2 rounded-lg border bg-card px-4 text-[13px] font-semibold shadow-xs hover:bg-surface-2 disabled:opacity-60"
                                        >
                                            {masCargando && <Loader2 className="h-4 w-4 animate-spin" />}
                                            Ver más ({(total - pedidos.length).toLocaleString("es-CO")})
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* Detalle */}
                    <aside className={cn("min-h-0 w-full flex-col border-l bg-card lg:flex lg:w-[380px]", verDetalle ? "flex" : "hidden")}>
                        {elegida ? (
                            <Detalle
                                fila={elegida}
                                permisos={permisos}
                                sePuedeEliminar={sePuedeEliminar(elegida)}
                                onVolver={() => setVerDetalle(false)}
                                onAbrir={() => abrir(elegida)}
                                onImprimir={() => imprimirFila(elegida)}
                                onDevolver={() => elegida.order.id_venta && onDevolver(elegida.order.id_venta)}
                                onEliminar={() => eliminar(elegida)}
                            />
                        ) : (
                            <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">Elige un pedido para ver el detalle.</div>
                        )}
                    </aside>
                </div>
            </DialogContent>
        </Dialog>
    )
}

function Detalle({ fila, permisos, sePuedeEliminar, onVolver, onAbrir, onImprimir, onDevolver, onEliminar }: {
    fila: Fila
    permisos: Permisos
    sePuedeEliminar: boolean
    onVolver: () => void
    onAbrir: () => void
    onImprimir: () => void
    onDevolver: () => void
    onEliminar: () => void
}) {
    const { order } = fila
    const estilo = ESTILO_ESTADO[fila.estado]
    const unidades = order.productos.reduce((suma, p) => suma + p.cantidad, 0)

    return (
        <>
            <div className="border-b px-5 py-4">
                <button onClick={onVolver} className="mb-3 flex items-center gap-1 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground lg:hidden">
                    <ArrowLeft className="h-4 w-4" /> Volver a la lista
                </button>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h3 className="truncate text-[18px] font-bold leading-tight">{nombreDePedido(order)}</h3>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                            {order.id_backend ? `Pedido #${order.id_backend}` : "Sin enviar al ERP"} · {dia(order.fecha)} {hora(order.fecha)}
                        </p>
                    </div>
                    <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold", estilo.clase)}>{fila.local ? "Sin enviar" : estilo.texto}</span>
                </div>
                <div className="mt-3 space-y-1.5 text-[12.5px]">
                    <p className="flex items-center gap-2"><User className="h-3.5 w-3.5 text-muted-foreground" /><span className="truncate">{order.cliente?.nombre_completo || "Consumidor final"}</span></p>
                    {fila.factura && <p className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 text-muted-foreground" /><span className="font-mono font-semibold">{fila.factura}</span></p>}
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5">
                <p className="pb-1 pt-3 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {order.productos.length} {order.productos.length === 1 ? "producto" : "productos"} · {unidades.toLocaleString("es-CO")} und
                </p>
                {order.productos.length === 0 ? (
                    <p className="py-6 text-center text-[13px] text-muted-foreground">Pedido vacío.</p>
                ) : (
                    <ul className="divide-y divide-dashed">
                        {order.productos.map(item => (
                            <li key={item.consecutivo} className="flex items-start gap-3 py-2 text-[13px]">
                                <span className="cifra w-8 shrink-0 font-semibold text-muted-foreground">{item.cantidad.toLocaleString("es-CO")}×</span>
                                <span className="min-w-0 flex-1 leading-snug">
                                    {item.nombre.replace(/^[^\s-]+\s+-\s+/, "")}
                                    {item.concepto && <span className="block text-[11.5px] italic text-muted-foreground">“{item.concepto}”</span>}
                                </span>
                                <span className="cifra shrink-0 font-semibold">{formatoPeso(item.total)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="border-t bg-surface-2 px-5 py-4">
                <dl className="cifra space-y-1 text-[13px]">
                    <div className="flex justify-between text-muted-foreground"><dt>Subtotal</dt><dd className="text-foreground">{formatoPeso(order.subtotal)}</dd></div>
                    {order.iva > 0 && <div className="flex justify-between text-muted-foreground"><dt>IVA</dt><dd className="text-foreground">{formatoPeso(order.iva)}</dd></div>}
                    {order.retencion > 0 && <div className="flex justify-between text-muted-foreground"><dt>Retención</dt><dd className="text-foreground">−{formatoPeso(order.retencion)}</dd></div>}
                </dl>
                <div className="mt-2 flex items-end justify-between border-t border-dashed pt-2">
                    <span className="text-[13px] font-semibold text-muted-foreground">Total</span>
                    <span className={cn("cifra text-[24px] font-bold leading-none", fila.estado === "anulados" && "text-muted-foreground line-through")}>{formatoPeso(order.total)}</span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                    {fila.estado === "abiertos" && (
                        <button onClick={onAbrir} className="col-span-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-primary text-[14px] font-bold text-primary-foreground shadow-xs hover:bg-primary/90">
                            <ExternalLink className="h-4 w-4" /> Abrir en la caja
                            <kbd className="tecla border-white/40 text-white">Enter</kbd>
                        </button>
                    )}
                    {(order.id_backend || order.id_venta) && fila.estado !== "anulados" && (
                        <Accion onClick={onImprimir} ancho={fila.estado === "facturados" && !(permisos.devolver && order.id_venta)}>
                            <Printer className="h-4 w-4" /> {order.id_venta ? "Imprimir factura" : "Imprimir pedido"}
                        </Accion>
                    )}
                    {fila.estado === "facturados" && permisos.devolver && order.id_venta && (
                        <Accion onClick={onDevolver}><Undo2 className="h-4 w-4" /> Devolución</Accion>
                    )}
                    {fila.estado === "abiertos" && order.id_backend && (
                        <Accion onClick={onEliminar} peligro disabled={!sePuedeEliminar} titulo={sePuedeEliminar ? "Anular el pedido" : "No tienes permiso para eliminar pedidos con productos"}>
                            <Trash2 className="h-4 w-4" /> Eliminar
                        </Accion>
                    )}
                </div>
                {fila.estado === "anulados" && <p className="mt-3 text-center text-[12px] text-muted-foreground">Este pedido se anuló y no se cobró.</p>}
            </div>
        </>
    )
}

function Accion({ onClick, peligro, disabled, ancho, titulo, children }: {
    onClick: () => void
    peligro?: boolean
    disabled?: boolean
    ancho?: boolean
    titulo?: string
    children: React.ReactNode
}) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            title={titulo}
            className={cn(
                "flex h-10 items-center justify-center gap-2 rounded-xl border bg-card text-[13px] font-semibold shadow-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                peligro ? "text-destructive hover:border-destructive-line hover:bg-destructive-soft" : "hover:bg-surface-2",
                ancho && "col-span-2"
            )}
        >
            {children}
        </button>
    )
}

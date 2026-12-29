"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { X, CreditCard, Smartphone, Building2, ArrowLeft, Loader2, Zap, Banknote, CheckCircle2, AlertTriangle, Delete, Plus, FileText, HandCoins, WifiOff } from "lucide-react"
import type { Order } from "@/app/page"
import apiClient from "@/app/api/apiClient"
import { fechaDeHoy, nombreDePedido } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

// --- Tipos ---
interface PaymentMethod {
    id: number
    nombre: string
    text: string
}

interface Resolution {
    id: number
    nombre: string
    prefijo: string
    consecutivo: number
    text: string
}

interface PaymentEntry {
    id: number
    valor: number
    metodo: PaymentMethod
}

interface PaymentModalProps {
    order: Order
    onPayment: (paymentData: any) => void
    onClose: () => void
    porcentajePropina: number | null
    /** Sin conexión con el ERP: se cobra igual, se entrega un recibo provisional y se factura al volver. */
    sinConexion?: boolean
}

/** Medios de pago y resoluciones de la última vez que respondió el ERP: para cobrar sin conexión. */
const LISTAS_GUARDADAS = "pos-cobro-listas"

// --- Utilidades ---
const formatCOP = (value: number): string =>
    new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value)

const miles = (value: number): string => value.toLocaleString("es-CO")

// En el ERP suele llamarse "CAJA EFECTIVO"
const esEfectivo = (metodo?: PaymentMethod | null) => /efectivo/i.test(metodo?.nombre ?? "")

const iconoDe = (nombre: string) => {
    const n = nombre.toLowerCase()
    if (n.includes("efectivo")) return Banknote
    if (n.includes("nequi") || n.includes("transferencia")) return Smartphone
    if (n.includes("daviplata")) return Zap
    if (n.includes("bancolombia") || n.includes("banco")) return Building2
    return CreditCard
}

/** Cómo se llama en pantalla: «CAJA EFECTIVO» → «Efectivo». */
const nombreCorto = (metodo: PaymentMethod) => {
    if (esEfectivo(metodo)) return "Efectivo"
    const texto = (metodo.text || metodo.nombre).replace(/^\d+\s*-\s*/, "").trim()
    return texto.charAt(0).toUpperCase() + texto.slice(1).toLowerCase()
}

/**
 * Con qué suele pagar la gente lo que falta: el siguiente múltiplo de 1.000, 5.000, 10.000…
 * Para 37.300 sugiere 38.000, 40.000 y 50.000; para 18.000: 20.000, 50.000 y 100.000.
 */
function sugerenciasDeEfectivo(falta: number): number[] {
    if (falta <= 0) return []
    const opciones = new Set<number>()
    for (const paso of [1000, 5000, 10000, 20000, 50000, 100000]) {
        const valor = Math.ceil(falta / paso) * paso
        if (valor > falta) opciones.add(valor)
    }
    return Array.from(opciones).sort((a, b) => a - b).slice(0, 3)
}

/** Para contar lo que entrega el cliente: cada toque suma ese billete. */
const BILLETES = [100000, 50000, 20000, 10000, 5000, 2000]

// --- Componente ---
export function PaymentModal({ order, onPayment, onClose, porcentajePropina, sinConexion = false }: PaymentModalProps) {
    const [desdeEquipo, setDesdeEquipo] = useState(false)
    const offline = sinConexion || desdeEquipo
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([])
    const [resolutions, setResolutions] = useState<Resolution[]>([])
    const [payments, setPayments] = useState<PaymentEntry[]>([])
    const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null)
    const [selectedResolution, setSelectedResolution] = useState<string>("")
    const [loading, setLoading] = useState(true)
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    /** Lo que se está marcando, solo cifras. Vacío = se toma lo que falta. */
    const [monto, setMonto] = useState("")
    // Lo primero que se teclea reemplaza el valor sugerido
    const tecleado = useRef(false)

    // La propina es voluntaria: por defecto sin propina, y el cliente decide si la paga
    const sugerida = porcentajePropina && porcentajePropina > 0 ? Math.round(order.total * porcentajePropina / 100) : 0
    const [conPropina, setConPropina] = useState(false)
    const [valorPropina, setValorPropina] = useState<number>(sugerida)
    useEffect(() => { setValorPropina(sugerida) }, [sugerida])
    const propinaAmount = conPropina ? valorPropina : 0

    const totalConPropina = order.total + propinaAmount
    const totalPaid = useMemo(() => payments.reduce((sum, p) => sum + p.valor, 0), [payments])
    const remaining = Math.round((totalConPropina - totalPaid) * 100) / 100
    const change = Math.max(0, -remaining)
    const pagado = remaining <= 0 && payments.length > 0
    const avance = totalConPropina > 0 ? Math.min(100, (totalPaid / totalConPropina) * 100) : 0
    const valorMarcado = Number(monto) || 0
    // Lo que entra al tocar «Agregar»: lo marcado o, sin nada, lo que falta
    const valorAAgregar = valorMarcado || Math.max(0, remaining)

    // Medios de pago y resoluciones
    useEffect(() => {
        const cargar = async () => {
            try {
                setLoading(true)
                let pagosLista: any[]
                let resolucionesLista: any[]
                try {
                    if (sinConexion) throw new Error("sin conexión")
                    const sinAviso = { sinAvisoDeConexion: true } as object
                    const [pagos, resoluciones] = await Promise.all([
                        apiClient.get('/forma-pago/combo-forma-pago?type=ventas', sinAviso),
                        apiClient.get('/resoluciones/combo-resoluciones', sinAviso),
                    ])
                    pagosLista = pagos.data.data
                    resolucionesLista = resoluciones.data.data
                    localStorage.setItem(LISTAS_GUARDADAS, JSON.stringify({ pagos: pagosLista, resoluciones: resolucionesLista }))
                } catch (errorDeRed: any) {
                    // El ERP respondió con un error de verdad: no se cobra con datos viejos
                    if (errorDeRed?.response) throw errorDeRed
                    const guardadas = JSON.parse(localStorage.getItem(LISTAS_GUARDADAS) || "null")
                    if (!guardadas) throw errorDeRed
                    pagosLista = guardadas.pagos
                    resolucionesLista = guardadas.resoluciones
                    setDesdeEquipo(true)
                }

                const metodos: PaymentMethod[] = pagosLista.map((item: any) => ({ id: item.id, nombre: item.nombre, text: item.text }))
                // El efectivo primero: es lo más común en el mostrador
                metodos.sort((a, b) => Number(esEfectivo(b)) - Number(esEfectivo(a)))
                setPaymentMethods(metodos)
                setSelectedMethod(metodos[0] || null)

                // Las de notas débito (2) y crédito (3) no son para vender
                const lista: Resolution[] = resolucionesLista
                    .filter((item: any) => ![2, 3].includes(Number(item.tipo_resolucion)))
                    .map((item: any) => ({ id: item.id, nombre: item.nombre, prefijo: item.prefijo, consecutivo: item.consecutivo, text: item.text }))
                setResolutions(lista)
                if (lista.length > 0) setSelectedResolution(lista[0].id.toString())
            } catch (err) {
                console.error(err)
                setError("No se pudieron cargar los medios de pago. Sin conexión solo se puede cobrar en un equipo que ya haya cobrado antes con internet.")
            } finally {
                setLoading(false)
            }
        }
        cargar()
    }, [])

    // Al cambiar de medio o de saldo: con tarjeta o transferencia se sugiere lo que falta
    useEffect(() => {
        tecleado.current = false
        setMonto(selectedMethod && !esEfectivo(selectedMethod) && remaining > 0 ? String(Math.round(remaining)) : "")
    }, [selectedMethod, remaining])

    const addPayment = useCallback((amount: number) => {
        if (amount <= 0 || !selectedMethod) return
        setPayments(prev => [...prev, { id: Date.now() + Math.random(), valor: amount, metodo: selectedMethod }])
        setMonto("")
        tecleado.current = false
    }, [selectedMethod])

    const removePayment = (id: number) => setPayments(prev => prev.filter(p => p.id !== id))

    const teclear = (tecla: string) => {
        const seguir = tecleado.current
        tecleado.current = true
        setMonto(actual => {
            const base = seguir ? actual : ""
            const nuevo = tecla === "borrar" ? (seguir ? actual.slice(0, -1) : "") : (base + tecla).replace(/^0+/, "")
            return nuevo.slice(0, 12)
        })
    }

    const sumarBillete = (valor: number) => {
        const seguir = tecleado.current
        tecleado.current = true
        setMonto(actual => String((seguir ? Number(actual) || 0 : 0) + valor))
    }

    const resolucion = resolutions.find(r => r.id.toString() === selectedResolution)
    // Sin conexión el número lo pone el ERP al facturar
    const numeroFactura = offline ? "Al facturar" : resolucion ? `${resolucion.prefijo}${resolucion.consecutivo}` : ""

    const handleCompletePayment = async () => {
        if (remaining > 0 || payments.length === 0 || submitting) return
        if (!resolucion) {
            setError("Elige una resolución de facturación")
            return
        }
        setSubmitting(true)
        try {
            await onPayment({
                pagos: payments.map(p => ({ id: p.metodo.id, valor: p.valor })),
                productos: order.productos,
                id_ubicacion: order.id_ubicacion,
                id_bodega: order.id_bodega,
                id_cliente: order.id_cliente,
                fecha_manual: fechaDeHoy(),
                id_resolucion: selectedResolution,
                id_vendedor: null,
                id_pedido: order.id_backend,
                consecutivo: resolucion.consecutivo,
                observacion: `Venta ${order.ubicacion_nombre}`,
                propina: propinaAmount,
            })
        } catch (err) {
            console.error(err)
            setError("No se pudo crear la venta. Intenta de nuevo.")
        } finally {
            setSubmitting(false)
        }
    }

    // Teclado: los números van al valor, Retroceso borra, Enter agrega (o completa si ya está pago), F2 exacto, F4 completa
    const alPresionar = useRef<(e: KeyboardEvent) => void>(() => {})
    alPresionar.current = (e) => {
        if (e.ctrlKey || e.altKey || e.metaKey || submitting || document.querySelector('[role="listbox"]')) return
        const escribiendo = !!document.activeElement?.closest("input, textarea")
        const tomar = (accion: () => void) => {
            e.preventDefault()
            e.stopPropagation()
            if (!e.repeat) accion()
        }

        if (e.key === "F2") tomar(() => remaining > 0 && addPayment(remaining))
        else if (e.key === "F4") tomar(() => pagado && handleCompletePayment())
        else if (escribiendo) return
        else if (/^\d$/.test(e.key)) tomar(() => teclear(e.key))
        else if (e.key === "Backspace") tomar(() => teclear("borrar"))
        else if (e.key === "Enter" && !document.activeElement?.closest("button")) {
            tomar(() => {
                if (valorMarcado > 0 || remaining > 0) addPayment(valorAAgregar)
                else if (pagado) handleCompletePayment()
            })
        }
    }
    useEffect(() => {
        const escuchar = (e: KeyboardEvent) => alPresionar.current(e)
        window.addEventListener("keydown", escuchar, true)
        return () => window.removeEventListener("keydown", escuchar, true)
    }, [])

    const efectivo = esEfectivo(selectedMethod)
    const unidades = order.productos.reduce((suma, p) => suma + p.cantidad, 0)
    const cliente = order.cliente?.nombre_completo
    const iniciales = (cliente || "CF").split(/\s+/).filter(Boolean).slice(0, 2).map((p: string) => p[0]).join("").toUpperCase()

    return (
        <Dialog open onOpenChange={() => !submitting && onClose()}>
            <DialogContent
                onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
                className="flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-background p-0 sm:rounded-none"
            >
                {/* Barra superior */}
                <div className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-3 sm:px-5">
                    <button onClick={onClose} disabled={submitting} title="Volver al pedido (Esc)" className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-[14px] font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50">
                        <ArrowLeft className="h-4 w-4" />
                        <span className="hidden sm:inline">Volver al pedido</span>
                    </button>
                    <div className="h-6 w-px bg-border" />
                    <div className="min-w-0 flex-1">
                        <DialogTitle className="text-[15px] font-semibold leading-tight">Cerrar venta</DialogTitle>
                        <DialogDescription className="truncate text-xs">
                            {[nombreDePedido(order), order.id_backend && `Pedido #${order.id_backend}`, `${unidades} ${unidades === 1 ? "unidad" : "unidades"}`].filter(Boolean).join(" · ")}
                        </DialogDescription>
                    </div>
                    <div className="text-right">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Total</p>
                        <p className="cifra text-[20px] font-bold leading-none tracking-[-0.02em]">{formatCOP(totalConPropina)}</p>
                    </div>
                    <button onClick={onClose} disabled={submitting} title="Cerrar (Esc)" className="ml-1 flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
                    {/* ===== Recibo ===== */}
                    <aside className="order-2 flex shrink-0 flex-col border-t bg-card lg:order-1 lg:w-[360px] lg:border-r lg:border-t-0 xl:w-[400px]">
                        <div className="flex items-center gap-3 border-b px-5 py-3.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7ea6ff] to-[#1d4ed8] text-[11px] font-bold text-white">{iniciales}</span>
                            <div className="min-w-0">
                                <p className="truncate text-[13px] font-semibold leading-tight">{cliente || "Consumidor final"}</p>
                                <p className="truncate text-[11.5px] text-muted-foreground">{order.cliente?.numero_documento ? `Doc. ${order.cliente.numero_documento}` : "Cliente de la factura"}</p>
                            </div>
                        </div>

                        <ul className="min-h-0 flex-1 divide-y divide-dashed overflow-y-auto px-5 lg:max-h-none">
                            {order.productos.map(item => (
                                <li key={item.consecutivo} className="flex items-start gap-3 py-2.5 text-[13px]">
                                    <span className="cifra w-8 shrink-0 font-semibold text-muted-foreground">{miles(item.cantidad)}×</span>
                                    <span className="min-w-0 flex-1 leading-snug">{item.nombre.replace(/^[^\s-]+\s+-\s+/, "")}</span>
                                    <span className="cifra shrink-0 font-semibold">{formatCOP(item.total)}</span>
                                </li>
                            ))}
                        </ul>

                        <div className="border-t bg-surface-2 px-5 py-4">
                            <dl className="cifra space-y-1.5 text-[13px]">
                                <Fila etiqueta="Subtotal" valor={formatCOP(order.subtotal)} />
                                {order.iva > 0 && <Fila etiqueta="IVA" valor={formatCOP(order.iva)} />}
                                {order.retencion > 0 && <Fila etiqueta="Retención" valor={`−${formatCOP(order.retencion)}`} />}
                                {propinaAmount > 0 && <Fila etiqueta="Propina" valor={formatCOP(propinaAmount)} />}
                            </dl>

                            {sugerida > 0 && (
                                <div className="mt-3">
                                    <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground">
                                        <HandCoins className="h-3.5 w-3.5" /> Propina voluntaria: ¿el cliente la paga?
                                    </p>
                                    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Propina">
                                        <OpcionPropina activa={!conPropina} onClick={() => setConPropina(false)} titulo="Sin propina" valor={formatCOP(order.total)} />
                                        <OpcionPropina activa={conPropina} onClick={() => setConPropina(true)} titulo={`Con propina ${porcentajePropina}%`} valor={formatCOP(order.total + valorPropina)} />
                                    </div>
                                    {conPropina && (
                                        <label className="mt-2 flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
                                            Valor de la propina
                                            <span className="relative">
                                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">$</span>
                                                <input
                                                    inputMode="numeric"
                                                    value={valorPropina ? miles(valorPropina) : ""}
                                                    onChange={e => setValorPropina(Number(e.target.value.replace(/\D/g, "")) || 0)}
                                                    placeholder="0"
                                                    className="cifra h-11 w-[140px] rounded-lg border bg-card pl-5 pr-3 text-right text-[16px] font-semibold text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/20"
                                                />
                                            </span>
                                        </label>
                                    )}
                                </div>
                            )}
                            <div className="mt-3 flex items-end justify-between border-t border-dashed pt-3">
                                <span className="text-[13px] font-semibold text-muted-foreground">Total a cobrar</span>
                                <span className="cifra text-[26px] font-bold leading-none tracking-[-0.02em]">{formatCOP(totalConPropina)}</span>
                            </div>

                            <div className="mt-4 flex items-center gap-2">
                                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                                <Select value={selectedResolution} onValueChange={setSelectedResolution} disabled={loading}>
                                    <SelectTrigger className="h-11 flex-1 bg-card text-[14px]">
                                        <SelectValue placeholder={loading ? "Cargando resoluciones…" : "Elegir resolución"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {resolutions.map(r => <SelectItem key={r.id} value={r.id.toString()}>{r.text}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                {numeroFactura && <span className="shrink-0 rounded-md border bg-card px-2 py-1.5 font-mono text-[12px] font-bold" title="Número de la factura">{numeroFactura}</span>}
                            </div>
                        </div>
                    </aside>

                    {/* ===== Cobro ===== */}
                    <section className="order-1 flex min-w-0 flex-1 flex-col lg:order-2">
                        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
                            <div className="mx-auto max-w-[880px] space-y-5">
                                {/* Saldo */}
                                <div className={cn(
                                    "rounded-2xl border px-6 py-5 transition-colors",
                                    pagado ? "border-success-line bg-success-soft" : "bg-card shadow-xs"
                                )}>
                                    <div className="flex flex-wrap items-end justify-between gap-4">
                                        <div>
                                            <p className={cn("text-[13px] font-semibold", pagado ? "text-success" : "text-muted-foreground")}>
                                                {pagado ? (change > 0 ? "Cambio para el cliente" : "Pago completo") : totalPaid > 0 ? "Falta por cobrar" : "Por cobrar"}
                                            </p>
                                            <p className={cn("cifra mt-1 text-[44px] font-bold leading-none tracking-[-0.03em] sm:text-[52px]", pagado && "text-success")}>
                                                {formatCOP(pagado ? change : Math.max(0, remaining))}
                                            </p>
                                        </div>
                                        <div className="cifra text-right text-[13px] text-muted-foreground">
                                            <p>Recibido <b className="font-semibold text-foreground">{formatCOP(totalPaid)}</b></p>
                                            <p>de {formatCOP(totalConPropina)}</p>
                                        </div>
                                    </div>
                                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                                        <div className={cn("h-full rounded-full transition-all duration-300", pagado ? "bg-success" : "bg-primary")} style={{ width: `${avance}%` }} />
                                    </div>

                                    {payments.length > 0 && (
                                        <ul className="mt-4 flex flex-wrap gap-2">
                                            {payments.map(p => {
                                                const Icono = iconoDe(p.metodo.nombre)
                                                return (
                                                    <li key={p.id} className="flex items-center gap-2 rounded-full border bg-card py-1 pl-3 pr-1 text-[14px] shadow-xs">
                                                        <Icono className="h-4 w-4 text-muted-foreground" />
                                                        <span className="font-medium">{nombreCorto(p.metodo)}</span>
                                                        <span className="cifra font-bold">{formatCOP(p.valor)}</span>
                                                        <button onClick={() => removePayment(p.id)} title="Quitar este pago" className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive-soft hover:text-destructive">
                                                            <X className="h-4 w-4" />
                                                        </button>
                                                    </li>
                                                )
                                            })}
                                        </ul>
                                    )}
                                </div>

                                {/* Medios de pago */}
                                <div>
                                    <p className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">Medio de pago</p>
                                    <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                                        {loading ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />)
                                            : paymentMethods.map(metodo => {
                                                const activo = selectedMethod?.id === metodo.id
                                                const Icono = iconoDe(metodo.nombre)
                                                return (
                                                    <button
                                                        key={metodo.id}
                                                        role="radio"
                                                        aria-checked={activo}
                                                        onClick={() => setSelectedMethod(metodo)}
                                                        title={metodo.text}
                                                        className={cn(
                                                            "flex h-14 items-center gap-3 rounded-xl border px-3 text-left transition-all",
                                                            activo ? "border-primary bg-primary-soft text-primary ring-[3px] ring-primary/15" : "bg-card hover:border-primary-line hover:bg-surface-2"
                                                        )}
                                                    >
                                                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", activo ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                                                            <Icono className="h-4 w-4" />
                                                        </span>
                                                        <span className="min-w-0 truncate text-[14px] font-semibold">{nombreCorto(metodo)}</span>
                                                    </button>
                                                )
                                            })}
                                    </div>
                                </div>

                                {/* Valor */}
                                {selectedMethod && !pagado && (
                                    <div className="grid gap-4 rounded-2xl border bg-card p-4 shadow-xs sm:p-5 xl:grid-cols-[1fr_280px]">
                                        <div className="flex min-w-0 flex-col">
                                            <p className="text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                {efectivo ? "Recibe en efectivo" : `Valor en ${nombreCorto(selectedMethod)}`}
                                            </p>
                                            <div className="mt-1 flex items-baseline gap-1 border-b-2 border-primary pb-2">
                                                <span className="text-[28px] font-semibold text-muted-foreground">$</span>
                                                <span className={cn("cifra min-w-0 flex-1 truncate text-[40px] font-bold leading-tight tracking-[-0.02em]", !valorMarcado && "text-muted-foreground/50")}>
                                                    {miles(valorMarcado || Math.max(0, Math.round(remaining)))}
                                                </span>
                                                {!!monto && (
                                                    <button onClick={() => { setMonto(""); tecleado.current = false }} title="Borrar el valor" className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground">
                                                        <X className="h-4 w-4" />
                                                    </button>
                                                )}
                                            </div>
                                            {efectivo && valorMarcado > remaining && remaining > 0 && (
                                                <p className="cifra mt-2 text-[13px] font-semibold text-success">Cambio: {formatCOP(valorMarcado - remaining)}</p>
                                            )}

                                            {efectivo && remaining > 0 && (
                                                <>
                                                    <div className="mt-4 flex flex-wrap gap-2">
                                                        <Sugerencia principal onClick={() => addPayment(remaining)} titulo="F2">Exacto {formatCOP(remaining)}</Sugerencia>
                                                        {sugerenciasDeEfectivo(remaining).map(valor => (
                                                            <Sugerencia key={valor} onClick={() => addPayment(valor)}>{formatCOP(valor)}</Sugerencia>
                                                        ))}
                                                    </div>
                                                    <p className="mb-1.5 mt-4 text-[11.5px] font-medium text-muted-foreground">Contar billetes</p>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {BILLETES.map(valor => (
                                                            <button key={valor} onClick={() => sumarBillete(valor)} className="cifra flex h-12 min-w-[72px] items-center justify-center gap-1 rounded-xl border border-dashed bg-surface-2 px-3 text-[15px] font-semibold active:scale-95 text-secondary-foreground transition-colors hover:border-primary hover:text-primary">
                                                                <Plus className="h-3 w-3" />{miles(valor)}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </>
                                            )}

                                            <button
                                                onClick={() => addPayment(valorAAgregar)}
                                                disabled={valorAAgregar <= 0}
                                                className="mt-5 flex h-16 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-[17px] font-bold active:scale-[0.98] text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-50"
                                            >
                                                <Plus className="h-4 w-4" />
                                                Agregar {formatCOP(valorAAgregar)} {efectivo ? "en efectivo" : `en ${nombreCorto(selectedMethod)}`}
                                                <kbd className="tecla ml-1 border-white/40 text-white">Enter</kbd>
                                            </button>
                                        </div>

                                        <Teclado onTecla={teclear} />
                                    </div>
                                )}

                                {offline && !error && (
                                    <div className="flex items-start gap-2 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-[13px] font-medium text-warning" role="status">
                                        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
                                        Sin conexión: se entrega un recibo provisional y la factura sale sola cuando vuelva el internet.
                                    </div>
                                )}

                                {error && (
                                    <div className="flex items-start gap-2 rounded-xl border border-destructive-line bg-destructive-soft px-4 py-3 text-[13px] font-medium text-destructive" role="alert">
                                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                        {error}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Completar */}
                        <div className="shrink-0 border-t bg-card px-4 py-3 sm:px-6 lg:px-8">
                            <div className="mx-auto flex max-w-[880px] items-center gap-3">
                                <p className="hidden min-w-0 flex-1 text-[12.5px] text-muted-foreground md:block">
                                    {pagado
                                        ? <>Revisa el cambio y pulsa <kbd className="tecla">F4</kbd> para crear la factura.</>
                                        : <>Teclea el valor, <kbd className="tecla">Enter</kbd> lo agrega. <kbd className="tecla">F2</kbd> cobra exacto.</>}
                                </p>
                                <button
                                    onClick={handleCompletePayment}
                                    disabled={!pagado || submitting}
                                    title="F4"
                                    className={cn(
                                        "flex h-16 w-full items-center justify-between gap-4 rounded-2xl px-6 text-[18px] font-bold shadow-md transition-all active:scale-[0.98] md:w-[400px]",
                                        pagado ? "bg-success text-success-foreground hover:bg-success/90" : "cursor-not-allowed bg-muted text-muted-foreground shadow-none"
                                    )}
                                >
                                    {submitting ? (
                                        <span className="flex w-full items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />Creando la factura…</span>
                                    ) : (
                                        <>
                                            <span className="flex items-center gap-2.5">
                                                <CheckCircle2 className="h-5 w-5" />
                                                {pagado ? "Completar venta" : `Faltan ${formatCOP(Math.max(0, remaining))}`}
                                            </span>
                                            {pagado && <kbd className="tecla border-white/40 text-white">F4</kbd>}
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </section>
                </div>
            </DialogContent>
        </Dialog>
    )
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
    return (
        <div className="flex justify-between text-muted-foreground">
            <dt>{etiqueta}</dt>
            <dd className="font-medium text-foreground">{valor}</dd>
        </div>
    )
}

function Sugerencia({ principal, onClick, titulo, children }: { principal?: boolean; onClick: () => void; titulo?: string; children: React.ReactNode }) {
    return (
        <button
            onClick={onClick}
            title={titulo}
            className={cn(
                "cifra flex h-11 items-center rounded-xl border px-4 text-[14px] font-bold shadow-xs transition-colors",
                principal ? "border-success bg-success text-success-foreground hover:bg-success/90" : "bg-card hover:border-primary-line hover:bg-primary-soft hover:text-primary"
            )}
        >
            {children}
        </button>
    )
}

/** Para pantallas táctiles: el valor se marca sin abrir el teclado del sistema. */
function Teclado({ onTecla }: { onTecla: (tecla: string) => void }) {
    const teclas = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "borrar"]
    return (
        <div className="grid grid-cols-3 gap-2 self-start">
            {teclas.map(tecla => (
                <button
                    key={tecla}
                    type="button"
                    onClick={() => onTecla(tecla)}
                    title={tecla === "borrar" ? "Borrar (Retroceso)" : undefined}
                    className="cifra flex h-16 items-center justify-center rounded-xl border bg-surface-2 text-[24px] font-semibold transition-colors hover:bg-accent active:scale-95 active:bg-primary-soft"
                >
                    {tecla === "borrar" ? <Delete className="h-5 w-5 text-muted-foreground" /> : tecla}
                </button>
            ))}
        </div>
    )
}

function OpcionPropina({ activa, onClick, titulo, valor }: { activa: boolean; onClick: () => void; titulo: string; valor: string }) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={onClick}
            className={cn(
                "min-h-16 rounded-xl border px-3.5 py-2.5 text-left transition-colors active:scale-[0.98]",
                activa ? "border-primary bg-primary-soft ring-1 ring-primary" : "border-border bg-card hover:border-primary"
            )}
        >
            <span className={cn("block text-[12px] font-semibold", activa ? "text-primary" : "text-muted-foreground")}>{titulo}</span>
            <span className="cifra block text-[18px] font-bold text-foreground">{valor}</span>
        </button>
    )
}

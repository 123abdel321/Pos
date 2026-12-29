"use client"

import { useEffect, useRef, useState } from "react"
import { Maximize2, ShoppingBag } from "lucide-react"
import { escucharCliente, enviarAlCliente, type MensajeCliente } from "@/lib/pantalla-cliente"
import { cn } from "@/lib/utils"

const pesos = (valor: number) => `$${Math.round(valor).toLocaleString("es-CO")}`
const cantidad = (valor: number) => valor.toLocaleString("es-CO", { maximumFractionDigits: 3 })

/** Cuánto se queda el «Gracias» si la caja no empieza otro pedido con productos. */
const GRACIAS_MS = 30000

type Pedido = Extract<MensajeCliente, { tipo: "pedido" }>
type Cobro = Extract<MensajeCliente, { tipo: "cobro" }>

/**
 * Lo que ve el cliente en el segundo monitor: los productos a medida que se agregan, el total
 * y, al pagar, el cambio. La caja la abre desde su menú y le habla sin pasar por el servidor.
 */
export default function PantallaCliente() {
    const [empresa, setEmpresa] = useState<{ nombre: string; logo: string | null } | null>(null)
    const [pedido, setPedido] = useState<Pedido | null>(null)
    const [cobro, setCobro] = useState<Cobro | null>(null)
    const [conectada, setConectada] = useState(false)
    const hastaCuando = useRef(0)
    const lista = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const dejar = escucharCliente(mensaje => {
            if (mensaje.tipo === "hola") return
            setConectada(true)
            if (mensaje.tipo === "empresa") setEmpresa({ nombre: mensaje.nombre, logo: mensaje.logo })
            if (mensaje.tipo === "cobro") {
                hastaCuando.current = Date.now() + GRACIAS_MS
                setCobro(mensaje)
                setPedido(null)
            }
            if (mensaje.tipo === "pedido") {
                // Tras cobrar, el «Gracias» se queda hasta que llegue un pedido con productos
                if (Date.now() < hastaCuando.current && !mensaje.productos.length) return
                setCobro(null)
                setPedido(mensaje.productos.length ? mensaje : null)
            }
            if (mensaje.tipo === "libre" && (mensaje.ya || Date.now() >= hastaCuando.current)) {
                hastaCuando.current = 0
                setCobro(null)
                setPedido(null)
            }
        })
        // Recién abierta: pide a la caja lo que está mostrando
        enviarAlCliente({ tipo: "hola" })
        const reloj = setInterval(() => {
            if (hastaCuando.current && Date.now() >= hastaCuando.current) {
                hastaCuando.current = 0
                setCobro(null)
            }
        }, 1000)
        return () => { dejar(); clearInterval(reloj) }
    }, [])

    // El último producto agregado siempre a la vista
    useEffect(() => {
        lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" })
    }, [pedido?.productos.length])

    const pantallaCompleta = () => document.documentElement.requestFullscreen?.().catch(() => {})

    const marca = (
        <div className="flex items-center gap-4">
            {empresa?.logo
                ? <img src={empresa.logo} alt="" className="h-14 w-14 rounded-xl bg-white object-contain p-1.5 shadow-sm" />
                : <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ShoppingBag className="h-7 w-7" /></span>}
            <p className="text-[22px] font-semibold tracking-[-0.01em]">{empresa?.nombre ?? "Bienvenido"}</p>
        </div>
    )

    return (
        <div className="relative flex h-screen flex-col overflow-hidden bg-background text-foreground">
            <button
                onClick={pantallaCompleta}
                title="Pantalla completa"
                className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground opacity-30 transition-opacity hover:bg-accent hover:opacity-100"
            >
                <Maximize2 className="h-4 w-4" />
            </button>

            {cobro ? (
                <div className={cn("grid min-h-0 flex-1 animate-in fade-in duration-300", cobro.productos?.length && "grid-cols-[1fr_minmax(340px,38%)]")}>
                    <div className="flex flex-col items-center justify-center gap-6 bg-success-soft p-10 text-center">
                        {marca}
                        <p className="text-[56px] font-bold leading-none tracking-[-0.03em] text-success">¡Gracias por su compra!</p>
                        <div className="mt-4 grid grid-cols-3 gap-6 text-left">
                            <Dato titulo="Total" valor={pesos(cobro.total)} />
                            <Dato titulo="Recibido" valor={pesos(cobro.recibido)} />
                            <Dato titulo="Su cambio" valor={pesos(Math.max(0, cobro.cambio))} fuerte />
                        </div>
                    </div>
                    {/* La factura, para que el cliente la revise */}
                    {!!cobro.productos?.length && (
                        <aside className="flex min-h-0 flex-col border-l bg-card">
                            <div className="border-b px-8 py-5">
                                <p className="text-[15px] font-semibold text-muted-foreground">Factura</p>
                                <p className="text-[30px] font-bold tracking-[-0.02em]">{cobro.factura ?? "—"}</p>
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto px-8 py-2">
                                {cobro.productos.map((p, i) => (
                                    <div key={`${p.nombre}-${i}`} className="flex items-baseline justify-between gap-4 border-b border-dashed py-3">
                                        <span className="min-w-0 text-[19px] leading-tight">
                                            <span className="cifra mr-2 font-bold text-muted-foreground">{cantidad(p.cantidad)} ×</span>{p.nombre}
                                        </span>
                                        <span className="cifra shrink-0 text-[19px] font-semibold">{pesos(p.total)}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="space-y-2 border-t bg-surface-2 px-8 py-5">
                                {!!cobro.propina && <Fila texto="Propina" valor={cobro.propina} />}
                                <div className="flex items-baseline justify-between">
                                    <span className="text-[20px] font-semibold">Total</span>
                                    <span className="cifra text-[36px] font-bold">{pesos(cobro.total)}</span>
                                </div>
                            </div>
                        </aside>
                    )}
                </div>
            ) : pedido ? (
                <div className="grid min-h-0 flex-1 grid-cols-[1fr_minmax(340px,38%)]">
                    <div className="flex min-h-0 flex-col">
                        <header className="border-b px-8 py-5">{marca}</header>
                        <div ref={lista} className="min-h-0 flex-1 overflow-y-auto px-8 py-4">
                            {pedido.productos.map((p, i) => (
                                <div
                                    key={`${p.nombre}-${i}`}
                                    className={cn(
                                        "flex items-baseline justify-between gap-6 border-b border-dashed py-3.5",
                                        i === pedido.productos.length - 1 && "animate-in fade-in slide-in-from-bottom-1 duration-300"
                                    )}
                                >
                                    <span className="min-w-0 text-[22px] leading-tight">
                                        <span className="cifra mr-3 font-bold text-muted-foreground">{cantidad(p.cantidad)} ×</span>
                                        {p.nombre}
                                    </span>
                                    <span className="cifra shrink-0 text-[22px] font-semibold">{pesos(p.total)}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                    <aside className="flex flex-col justify-end gap-3 border-l bg-surface-2 p-8">
                        {pedido.descuento > 0 && <Fila texto="Descuento" valor={-pedido.descuento} />}
                        {pedido.iva > 0 && <Fila texto="IVA" valor={pedido.iva} />}
                        <div className="mt-2 rounded-2xl bg-primary p-6 text-primary-foreground shadow-lg">
                            <p className="text-[16px] font-semibold opacity-80">Total a pagar</p>
                            <p className="cifra text-[64px] font-bold leading-none tracking-[-0.03em]">{pesos(pedido.total)}</p>
                            <p className="mt-2 text-[15px] opacity-80">{pedido.productos.reduce((s, p) => s + p.cantidad, 0).toLocaleString("es-CO", { maximumFractionDigits: 3 })} unidades</p>
                        </div>
                    </aside>
                </div>
            ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-5 p-10 text-center">
                    {marca}
                    <p className="text-[40px] font-semibold tracking-[-0.02em] text-muted-foreground">Bienvenido</p>
                    {!conectada && (
                        <p className="max-w-md text-[14px] text-muted-foreground">
                            Esperando a la caja. Ábrela en este mismo equipo y navegador; esta ventana se actualiza sola.
                        </p>
                    )}
                </div>
            )}
        </div>
    )
}

function Dato({ titulo, valor, fuerte }: { titulo: string; valor: string; fuerte?: boolean }) {
    return (
        <div className={cn("rounded-2xl border bg-card px-6 py-4", fuerte && "border-success bg-success text-success-foreground")}>
            <p className={cn("text-[15px] font-semibold", fuerte ? "opacity-90" : "text-muted-foreground")}>{titulo}</p>
            <p className="cifra text-[40px] font-bold leading-tight">{valor}</p>
        </div>
    )
}

function Fila({ texto, valor }: { texto: string; valor: number }) {
    return (
        <div className="flex items-baseline justify-between text-[20px]">
            <span className="text-muted-foreground">{texto}</span>
            <span className="cifra font-semibold">{valor < 0 ? `-${pesos(-valor)}` : pesos(valor)}</span>
        </div>
    )
}

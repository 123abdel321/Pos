"use client"

import { memo, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
	PanelLeftClose,
	PanelLeftOpen,
	Receipt,
	User,
	Clock,
	Plus,
	MapPin,
	Store,
} from "lucide-react"
import type { Order } from "@/app/page"
import { cn } from "@/lib/utils"
import { nombreDePedido } from "@/lib/pedidos"

interface OrdersManagerPanelProps {
	orders: Order[]
	currentOrder: Order | null
	onSelectOrder: (order: Order) => void
	onNewOrder: () => void
	loadingOrderId?: string | null
	disableCollapse?: boolean
}

const formatPrice = (price: number) =>
	new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(price)

/** Hace cuánto se abrió: así se ve qué mesa lleva más tiempo esperando. */
const haceCuanto = (fecha: string) => {
	const minutos = Math.max(0, Math.round((Date.now() - new Date(fecha).getTime()) / 60000))
	if (minutos < 1) return "ahora"
	if (minutos < 60) return `${minutos} min`
	const horas = Math.floor(minutos / 60)
	if (horas < 24) return `${horas} h ${minutos % 60 ? `${minutos % 60} min` : ""}`.trim()
	return new Date(fecha).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })
}

function PanelDePedidosAbiertos({
	orders,
	currentOrder,
	onSelectOrder,
	onNewOrder,
	loadingOrderId,
	disableCollapse = false,
}: OrdersManagerPanelProps) {
	const [isExpanded, setIsExpanded] = useState(!disableCollapse);

	useEffect(() => {
		if (disableCollapse) setIsExpanded(true);
	}, [disableCollapse]);

	// Vuelve a pintar el "hace cuánto" cada minuto
	const [, setTic] = useState(0)
	useEffect(() => {
		const intervalo = setInterval(() => setTic(t => t + 1), 60000)
		return () => clearInterval(intervalo)
	}, [])

	const activeOrders = orders.filter(o => o.estado === 'pendiente')
	const totalAbierto = activeOrders.reduce((suma, o) => suma + o.total, 0)

	const nombre = (order: Order) =>
		nombreDePedido(order)

	// --- Colapsado: solo fichas ---
	if (!isExpanded) {
		return (
			<aside className="flex h-full w-[68px] shrink-0 flex-col items-center gap-2 border-r bg-card py-3">
				<Button variant="ghost" size="icon-sm" onClick={() => setIsExpanded(true)} title="Mostrar pedidos abiertos">
					<PanelLeftOpen />
				</Button>
				<Button size="icon" onClick={onNewOrder} title="Pedido nuevo (F8)" className="rounded-xl">
					<Plus />
				</Button>
				<div className="h-px w-8 bg-border" />
				<div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 overflow-y-auto px-1">
					{activeOrders.map(order => {
						const actual = currentOrder?.id === order.id
						const cargando = loadingOrderId === order.id
						return (
							<button
								key={order.id}
								onClick={() => !cargando && onSelectOrder(order)}
								title={`${nombre(order)} · ${formatPrice(order.total)}`}
								className={cn(
									"relative flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border text-[10px] font-bold transition-colors",
									actual ? "border-primary bg-primary text-primary-foreground shadow-md" : "border-border bg-surface-2 text-foreground hover:border-primary-line hover:bg-primary-soft"
								)}
							>
								{cargando ? (
									<span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
								) : (
									<>
										{order.ubicacion ? <MapPin className="h-3.5 w-3.5 opacity-70" /> : <Receipt className="h-3.5 w-3.5 opacity-70" />}
										<span className="mt-0.5 max-w-[44px] truncate">{order.id_backend ? `#${order.id_backend}` : "Nuevo"}</span>
									</>
								)}
							</button>
						)
					})}
				</div>
			</aside>
		)
	}

	return (
		<aside
			className={cn(
				"flex h-full shrink-0 flex-col bg-card",
				disableCollapse ? "w-full" : "w-[280px] border-r"
			)}
		>
			{/* Encabezado */}
			<div className="flex items-center gap-2 px-4 pb-3 pt-4">
				<div className="min-w-0 flex-1">
					<h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
						Pedidos abiertos
						<span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-soft px-1.5 text-[11px] font-bold text-primary">
							{activeOrders.length}
						</span>
					</h2>
					<p className="cifra mt-0.5 text-xs text-muted-foreground">
						{activeOrders.length ? <>Por cobrar <b className="font-semibold text-foreground">{formatPrice(totalAbierto)}</b></> : "Nada por cobrar"}
					</p>
				</div>
				{!disableCollapse && (
					<Button variant="ghost" size="icon-sm" onClick={() => setIsExpanded(false)} title="Ocultar pedidos abiertos">
						<PanelLeftClose />
					</Button>
				)}
			</div>

			<div className="px-3 pb-3">
				<Button onClick={onNewOrder} className="w-full justify-between">
					<span className="flex items-center gap-2"><Plus /> Pedido nuevo</span>
					<kbd className="tecla border-white/40 text-white">F8</kbd>
				</Button>
			</div>

			<div className="h-px bg-border" />

			{/* Lista */}
			<div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
				{activeOrders.length === 0 ? (
					<div className="flex flex-col items-center px-4 py-10 text-center">
						<div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
							<Store className="h-6 w-6 text-muted-foreground" />
						</div>
						<p className="text-sm font-semibold">Sin pedidos abiertos</p>
						<p className="mt-1 text-xs text-muted-foreground">Los pedidos que dejes sin cobrar quedan aquí, también los de otras cajas.</p>
					</div>
				) : (
					activeOrders.map(order => {
						const actual = currentOrder?.id === order.id
						const cargando = loadingOrderId === order.id
						const unidades = order.productos.reduce((suma, p) => suma + p.cantidad, 0)

						return (
							<button
								key={order.id}
								onClick={() => !cargando && onSelectOrder(order)}
								disabled={cargando}
								className={cn(
									"group relative block w-full overflow-hidden rounded-xl border p-3 text-left transition-all",
									actual
										? "border-primary bg-primary-soft shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_14%,transparent)]"
										: "border-border bg-card hover:border-primary-line hover:shadow-md",
									cargando && "cursor-wait opacity-60"
								)}
							>
								{actual && <span className="absolute inset-y-0 left-0 w-1 bg-primary" />}

								<div className="flex items-start justify-between gap-2">
									<div className="flex min-w-0 items-center gap-2.5">
										<span className={cn(
											"flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
											actual ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-primary"
										)}>
											{cargando
												? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
												: order.ubicacion ? <MapPin className="h-4 w-4" /> : <Receipt className="h-4 w-4" />}
										</span>
										<div className="min-w-0">
											<p className="truncate text-[13.5px] font-semibold leading-tight">{nombre(order)}</p>
											<p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
												{order.id_backend
													? <span className="font-semibold text-foreground/80">#{order.id_backend}</span>
													: <span className="rounded bg-warning-soft px-1 font-semibold text-warning">Sin enviar</span>}
												<span>·</span>
												<Clock className="h-3 w-3" />
												{haceCuanto(order.fecha)}
											</p>
										</div>
									</div>
									<div className="shrink-0 text-right">
										<p className="cifra text-[14px] font-bold leading-tight">{formatPrice(order.total)}</p>
										<p className="mt-0.5 text-[11px] text-muted-foreground">{unidades} {unidades === 1 ? "unidad" : "unidades"}</p>
									</div>
								</div>

								{order.cliente && (
									<div className="mt-2.5 flex items-center gap-1.5 border-t border-dashed pt-2 text-[11.5px] text-muted-foreground">
										<User className="h-3 w-3 shrink-0" />
										<span className="truncate" title={`${order.cliente.numero_documento ?? ""} - ${order.cliente.nombre_completo}`}>
											{order.cliente.nombre_completo}
										</span>
									</div>
								)}
							</button>
						)
					})
				)}
			</div>
		</aside>
	)
}

/** Solo se vuelve a dibujar cuando cambian sus datos, no con cada cambio de la pantalla. */
export const OrdersManagerPanel = memo(PanelDePedidosAbiertos)

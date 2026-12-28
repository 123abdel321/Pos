"use client"

import { memo, useEffect, useRef } from "react"
import { BellRing, LayoutGrid, MapPin, Plus, ShoppingBasket, Store } from "lucide-react"
import type { Order } from "@/app/page"
import { useMinuto } from "@/hooks/useUbicaciones"
import { formatoPeso, haceCuanto, nombreDePedido } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

export type VistaPrincipal = "productos" | "ubicaciones"

interface Props {
	pedidos: Order[]
	idActual: string | null
	/** El pedido que se está abriendo (se consulta al ERP). */
	cargandoId?: string | null
	pendienteDeEnvio: (id: string) => boolean
	onElegir: (order: Order) => void
	onNuevo: () => void
	/** Productos o mapa de ubicaciones. Sin ubicaciones en el ERP no se muestra el cambio. */
	vista: VistaPrincipal
	onVista: (vista: VistaPrincipal) => void
	ubicaciones: { total: number; ocupadas: number }
	/** Pedidos (id del ERP) con algo listo en cocina para entregar. */
	listos?: Set<number>
}

/**
 * Los pedidos abiertos como pestañas, igual que en un navegador: se cambia de uno a otro
 * sin perder lo que se estaba haciendo. Alt+1…9 salta a cada uno y F8 abre uno nuevo.
 */
function Pestanas({ pedidos, idActual, cargandoId, pendienteDeEnvio, onElegir, onNuevo, vista, onVista, ubicaciones, listos }: Props) {
	const ahora = useMinuto()
	const fila = useRef<HTMLDivElement>(null)

	// El activo siempre a la vista, también cuando llega por Alt+número o desde el mapa
	useEffect(() => {
		const activa = fila.current?.querySelector<HTMLElement>('[aria-selected="true"]')
		activa?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" })
	}, [idActual, pedidos.length])

	return (
		<div className="flex h-[52px] shrink-0 items-end gap-2 border-b bg-surface-2 pl-2 pr-3 sm:pl-3">
			<div ref={fila} role="tablist" aria-label="Pedidos abiertos" className="sin-barra flex min-w-0 flex-1 items-end gap-1 overflow-x-auto pt-2">
				{pedidos.map((order, i) => {
					const activa = order.id === idActual
					const cargando = order.id === cargandoId
					const unidades = order.productos.reduce((suma, p) => suma + p.cantidad, 0)
					const sinEnviar = !order.id_backend || pendienteDeEnvio(order.id)
					const listo = !!order.id_backend && !!listos?.has(order.id_backend)
					const Icono = listo ? BellRing : order.ubicacion ? MapPin : Store

					return (
						<button
							key={order.id}
							role="tab"
							aria-selected={activa}
							aria-busy={cargando}
							onClick={() => !cargando && onElegir(order)}
							title={`${nombreDePedido(order)}${order.id_backend ? ` · pedido #${order.id_backend}` : ""} · ${unidades} und · abierto hace ${haceCuanto(order.fecha, ahora)}${i < 9 ? ` (Alt+${i + 1})` : ""}`}
							className={cn(
								"group relative flex h-[42px] min-w-[150px] max-w-[220px] shrink-0 items-center gap-2.5 rounded-t-xl border border-b-0 px-3 text-left transition-colors",
								activa
									? "z-10 -mb-px h-[43px] border-border bg-card shadow-[0_-2px_8px_-4px_rgb(16_24_40/0.12)]"
									: "border-transparent text-muted-foreground hover:bg-card/70 hover:text-foreground",
								cargando && "cursor-wait bg-card/70 text-foreground"
							)}
						>
							{activa && <span className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-primary" />}
							<span className={cn(
								"relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
								listo ? "bg-success text-success-foreground" : activa ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-primary"
							)}>
								{cargando
									? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
									: <Icono className="h-3.5 w-3.5" />}
								{sinEnviar && !cargando && (
									<span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-warning" title="Con cambios por enviar al ERP" />
								)}
							</span>
							<span className="min-w-0 flex-1">
								<span className={cn("block truncate text-[13px] font-semibold leading-tight", activa && "text-foreground")}>
									{nombreDePedido(order)}
									{order.id_backend && <span className="cifra ml-1 font-medium text-muted-foreground">#{order.id_backend}</span>}
								</span>
								<span className="cifra block truncate text-[11px] leading-tight text-muted-foreground">
									{cargando ? "Abriendo…" : listo ? <span className="font-semibold text-success">Listo para entregar</span> : <>{unidades ? `${formatoPeso(order.total)} · ` : "Vacío · "}{haceCuanto(order.fecha, ahora)}</>}
								</span>
							</span>
							{i < 9 && (
								<kbd className="tecla hidden shrink-0 text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 xl:inline-flex">{i + 1}</kbd>
							)}
						</button>
					)
				})}

				<button
					onClick={onNuevo}
					title="Pedido nuevo (F8)"
					className="mb-1.5 ml-0.5 flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:bg-card hover:text-primary"
				>
					<Plus className="h-4 w-4" />
					<span className={pedidos.length ? "hidden sm:inline" : ""}>Nuevo</span>
				</button>
			</div>

			{ubicaciones.total > 0 && (
				<div role="radiogroup" aria-label="Qué mostrar" className="mb-1.5 flex shrink-0 rounded-lg border bg-card p-0.5 shadow-xs">
					<BotonVista activo={vista === "productos"} onClick={() => onVista("productos")} titulo="Productos (F2)">
						<ShoppingBasket className="h-4 w-4" />
						<span className="hidden md:inline">Productos</span>
					</BotonVista>
					<BotonVista activo={vista === "ubicaciones"} onClick={() => onVista("ubicaciones")} titulo="Mesas y ubicaciones (F6)">
						<LayoutGrid className="h-4 w-4" />
						<span className="hidden md:inline">Ubicaciones</span>
						<span className={cn(
							"cifra rounded-full px-1.5 text-[10.5px] font-bold leading-[18px]",
							vista === "ubicaciones" ? "bg-white/20" : ubicaciones.ocupadas ? "bg-warning-soft text-warning" : "bg-muted text-muted-foreground"
						)}>
							{ubicaciones.ocupadas}/{ubicaciones.total}
						</span>
					</BotonVista>
				</div>
			)}
		</div>
	)
}

function BotonVista({ activo, onClick, titulo, children }: { activo: boolean; onClick: () => void; titulo: string; children: React.ReactNode }) {
	return (
		<button
			role="radio"
			aria-checked={activo}
			onClick={onClick}
			title={titulo}
			className={cn(
				"flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-semibold transition-colors",
				activo ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
			)}
		>
			{children}
		</button>
	)
}

export const PestanasPedidos = memo(Pestanas)

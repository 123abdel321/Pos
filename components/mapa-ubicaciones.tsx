"use client"

import { memo, useMemo, useState } from "react"
import { ArrowRightLeft, Clock, MapPin, Search, ShoppingBag, Store, X, BellRing } from "lucide-react"
import type { Order } from "@/app/page"
import type { Ubicacion } from "@/types/ubicacion"
import { Input } from "@/components/ui/input"
import { useMinuto } from "@/hooks/useUbicaciones"
import { normalizar } from "@/lib/catalogo"
import { formatoPeso, haceCuanto, nombreDePedido } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

interface Props {
	ubicaciones: Ubicacion[]
	cargando: boolean
	pedidos: Order[]
	pedidoActual: Order | null
	/** Mover el pedido actual: tocar una libre lo pasa allá en vez de abrir uno nuevo. */
	moviendo: boolean
	onElegir: (ubicacion: Ubicacion) => void
	/** Pedido nuevo sin ubicación: para llevar o en el mostrador. */
	onMostrador: () => void
	/** Moviendo: quitarle la mesa al pedido actual, que queda en el mostrador. */
	onSinUbicacion: () => void
	onCancelarMover: () => void
	/** Pedidos (id del ERP) con algo listo en cocina para entregar. */
	listos?: Set<number>
}

const SIN_TIPO = "Ubicaciones"

/**
 * Las mesas, la barra y demás ubicaciones del ERP, agrupadas por su tipo.
 * Libre en verde, con pedido en ámbar (con total y tiempo), la del pedido actual en azul.
 */
function Mapa({ ubicaciones, cargando, pedidos, pedidoActual, moviendo, onElegir, onMostrador, onSinUbicacion, onCancelarMover, listos }: Props) {
	const ahora = useMinuto()
	const [busqueda, setBusqueda] = useState("")
	const [tipo, setTipo] = useState<string | null>(null)

	const pedidoEn = useMemo(() => {
		const mapa = new Map<number, Order>()
		for (const order of pedidos) if (order.id_ubicacion && order.estado === "pendiente") mapa.set(order.id_ubicacion, order)
		return mapa
	}, [pedidos])

	const tipos = useMemo(() => Array.from(new Set(ubicaciones.map(u => u.tipo?.nombre || SIN_TIPO))), [ubicaciones])

	const grupos = useMemo(() => {
		const texto = normalizar(busqueda)
		const visibles = ubicaciones.filter(u =>
			(!tipo || (u.tipo?.nombre || SIN_TIPO) === tipo) &&
			(!texto || normalizar(`${u.nombre} ${u.codigo ?? ""}`).includes(texto)))

		const porTipo = new Map<string, Ubicacion[]>()
		for (const u of visibles) {
			const nombre = u.tipo?.nombre || SIN_TIPO
			porTipo.set(nombre, [...(porTipo.get(nombre) ?? []), u])
		}
		return Array.from(porTipo)
	}, [ubicaciones, busqueda, tipo])

	const ocupadas = ubicaciones.filter(u => pedidoEn.has(u.id)).length

	return (
		<div className="min-h-full">
			<div className="sticky top-0 z-20 border-b bg-background/90 px-4 pb-3 pt-4 backdrop-blur-md sm:px-5">
				{moviendo && pedidoActual && (
					<div className="mb-3 flex items-center gap-3 rounded-xl border border-primary-line bg-primary-soft px-3 py-2.5 text-[13px]">
						<ArrowRightLeft className="h-4 w-4 shrink-0 text-primary" />
						<p className="min-w-0 flex-1">
							Elige a dónde pasar <b className="font-semibold">{nombreDePedido(pedidoActual)}</b>
							{pedidoActual.id_backend ? ` #${pedidoActual.id_backend}` : ""}. Solo se puede a una libre.
						</p>
						{pedidoActual.ubicacion && (
							<button onClick={onSinUbicacion} className="flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-card">
								<Store className="h-3.5 w-3.5" /> Pasar a mostrador
							</button>
						)}
						<button onClick={onCancelarMover} className="flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-primary hover:bg-card">
							<X className="h-3.5 w-3.5" /> Cancelar
						</button>
					</div>
				)}

				<div className="flex flex-wrap items-center gap-2">
					<div className="relative min-w-[180px] flex-1 sm:max-w-xs">
						<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
						<Input
							value={busqueda}
							onChange={e => setBusqueda(e.target.value)}
							onKeyDown={e => { if (e.key === "Escape") setBusqueda("") }}
							placeholder="Buscar mesa o ubicación…"
							className="h-10 rounded-xl pl-9 text-[14px]"
						/>
					</div>

					{tipos.length > 1 && (
						<div className="sin-barra flex gap-1.5 overflow-x-auto">
							<Chip activo={tipo === null} onClick={() => setTipo(null)}>Todas</Chip>
							{tipos.map(t => (
								<Chip key={t} activo={tipo === t} onClick={() => setTipo(actual => actual === t ? null : t)}>{t}</Chip>
							))}
						</div>
					)}

					<div className="ml-auto flex items-center gap-3 text-[12px] text-muted-foreground">
						<span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" />{ubicaciones.length - ocupadas} libres</span>
						<span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warning" />{ocupadas} con pedido</span>
					</div>
				</div>
			</div>

			<div className="space-y-6 px-4 py-4 sm:px-5">
				{!moviendo && !busqueda && !tipo && (
					<button
						onClick={onMostrador}
						className="flex w-full items-center gap-3 rounded-xl border border-dashed bg-card p-3 text-left transition-colors hover:border-primary-line hover:bg-primary-soft sm:w-auto sm:pr-6"
					>
						<span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Store className="h-5 w-5" /></span>
						<span>
							<span className="block text-[14px] font-semibold">Mostrador o para llevar</span>
							<span className="block text-[12px] text-muted-foreground">Pedido nuevo sin mesa (F8)</span>
						</span>
					</button>
				)}

				{cargando && ubicaciones.length === 0 ? (
					<div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
						{Array.from({ length: 12 }).map((_, i) => <div key={i} className="h-[104px] animate-pulse rounded-xl bg-muted" />)}
					</div>
				) : grupos.length === 0 ? (
					<p className="py-12 text-center text-sm text-muted-foreground">
						{busqueda ? `No hay ubicaciones con «${busqueda}».` : "No hay ubicaciones creadas en el ERP."}
					</p>
				) : grupos.map(([nombre, lista]) => (
					<section key={nombre}>
						{(grupos.length > 1 || tipos.length > 1) && (
							<h3 className="mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
								{nombre}
								<span className="cifra font-medium normal-case tracking-normal">
									{lista.filter(u => pedidoEn.has(u.id)).length}/{lista.length}
								</span>
							</h3>
						)}
						<div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
							{lista.map(u => (
								<Mesa
									key={u.id}
									ubicacion={u}
									pedido={pedidoEn.get(u.id) ?? null}
									actual={!!pedidoActual && pedidoActual.id_ubicacion === u.id}
									moviendo={moviendo}
									listo={!!pedidoEn.get(u.id)?.id_backend && !!listos?.has(pedidoEn.get(u.id)!.id_backend!)}
									ahora={ahora}
									onElegir={onElegir}
								/>
							))}
						</div>
					</section>
				))}
			</div>
		</div>
	)
}

function Mesa({ ubicacion, pedido, actual, moviendo, listo, ahora, onElegir }: {
	ubicacion: Ubicacion
	pedido: Order | null
	actual: boolean
	moviendo: boolean
	listo: boolean
	ahora: number
	onElegir: (ubicacion: Ubicacion) => void
}) {
	const unidades = pedido?.productos.reduce((suma, p) => suma + p.cantidad, 0) ?? 0
	// Moviendo, las ocupadas no reciben: solo se puede pasar a una libre
	const bloqueada = moviendo && !!pedido && !actual

	return (
		<button
			onClick={() => onElegir(ubicacion)}
			disabled={bloqueada}
			title={pedido
				? `${ubicacion.nombre}: pedido${pedido.id_backend ? ` #${pedido.id_backend}` : ""} de ${formatoPeso(pedido.total)}, abierto hace ${haceCuanto(pedido.fecha, ahora)}`
				: `${ubicacion.nombre}: libre`}
			className={cn(
				"relative flex h-[104px] flex-col justify-between overflow-hidden rounded-xl border p-3 text-left shadow-xs transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45",
				actual
					? "border-primary bg-primary text-primary-foreground shadow-md"
					: pedido
						? "border-warning-line bg-warning-soft hover:border-warning"
						: "border-success-line bg-card hover:border-success hover:bg-success-soft"
			)}
		>
			<span className="flex items-start justify-between gap-2">
				<span className="min-w-0">
					<span className="block truncate text-[15px] font-bold leading-tight">{ubicacion.nombre}</span>
					{ubicacion.codigo && ubicacion.codigo !== ubicacion.nombre && (
						<span className={cn("block truncate font-mono text-[10.5px]", actual ? "text-white/70" : "text-muted-foreground")}>{ubicacion.codigo}</span>
					)}
				</span>
				{listo ? (
					<span className="flex shrink-0 items-center gap-1 rounded-full bg-success px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.04em] text-success-foreground shadow-xs" title="La cocina lo tiene listo para entregar">
						<BellRing className="h-3 w-3 animate-pulse" /> Listo
					</span>
				) : (
					<span className={cn(
						"mt-1 h-2.5 w-2.5 shrink-0 rounded-full",
						actual ? "bg-white" : pedido ? "bg-warning" : "bg-success"
					)} />
				)}
			</span>

			{pedido ? (
				<span className="space-y-0.5">
					<span className="cifra block text-[16px] font-bold leading-none">{formatoPeso(pedido.total)}</span>
					<span className={cn("flex items-center gap-2 text-[11px] font-medium", actual ? "text-white/80" : "text-muted-foreground")}>
						<span className="flex items-center gap-0.5"><Clock className="h-3 w-3" />{haceCuanto(pedido.fecha, ahora)}</span>
						<span className="flex items-center gap-0.5"><ShoppingBag className="h-3 w-3" />{unidades}</span>
					</span>
				</span>
			) : (
				<span className={cn("flex items-center gap-1 text-[12px] font-semibold", actual ? "text-white/80" : "text-success")}>
					<MapPin className="h-3.5 w-3.5" />
					{moviendo ? "Pasar aquí" : "Libre"}
				</span>
			)}
		</button>
	)
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			onClick={onClick}
			aria-pressed={activo}
			className={cn(
				"flex h-8 shrink-0 items-center rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
				activo ? "border-primary bg-primary text-primary-foreground shadow-xs" : "border-border bg-card text-secondary-foreground hover:border-primary hover:text-foreground"
			)}
		>
			{children}
		</button>
	)
}

export const MapaUbicaciones = memo(Mapa)

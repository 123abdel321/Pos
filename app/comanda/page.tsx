"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlarmClock, ArrowLeft, Bell, BellOff, ChefHat, Clock, Printer, RotateCcw, Settings2, Undo2 } from "lucide-react"
import { EditorEstaciones } from "@/components/editor-estaciones"
import apiClient from "@/app/api/apiClient"
import ProtectedRoute from "@/components/sistem/ProtectedRoute"
import { useRealtimeOrders } from "@/hooks/useRealtimeOrders"
import { useUbicaciones } from "@/hooks/useUbicaciones"
import {
	cambiarEstado,
	cantidadLegible,
	comandasVigentes,
	guardarPreferencias,
	imprimirComanda,
	leCorresponde,
	leerEstaciones,
	leerPreferencias,
	sinCodigo,
	sonarComanda,
	TIEMPOS_POR_DEFECTO,
	type Comanda,
	type ConfigEstaciones,
	type EstadoComanda,
	type Preferencias,
} from "@/lib/comanda"
import { avisar } from "@/lib/avisar"
import { esAdicion } from "@/lib/modificadores"
import { cn } from "@/lib/utils"

const COLUMNAS: { estado: EstadoComanda; titulo: string; accion: string }[] = [
	{ estado: 0, titulo: "Nuevas", accion: "Empezar" },
	{ estado: 1, titulo: "Preparando", accion: "Lista" },
	{ estado: 2, titulo: "Listas para entregar", accion: "Entregada" },
]

/**
 * Pantalla de comanda para la cocina, la barra o donde se prepare.
 * Cada equipo elige qué estaciones y ubicaciones atiende, y si imprime el tiquete de cada comanda nueva:
 * así el equipo del bar, con su impresora, recibe solo las bebidas.
 */
function PantallaComanda() {
	const [empresa, setEmpresa] = useState<{ id: number } | null>(null)
	const [comandas, setComandas] = useState<Comanda[]>([])
	const [cargando, setCargando] = useState(true)
	const [preferencias, setPreferencias] = useState<Preferencias>(() => leerPreferencias())
	const [ahora, setAhora] = useState(() => Date.now())
	const { ubicaciones } = useUbicaciones(true)
	// null = el ERP todavía no tiene estaciones (sin actualizar): todo va junto, como antes
	const [config, setConfig] = useState<ConfigEstaciones | null>(null)
	const [editando, setEditando] = useState(false)

	useEffect(() => {
		leerEstaciones().then(setConfig).catch(() => setConfig(null))
	}, [])

	useEffect(() => {
		apiClient.get("/pos/validate")
			.then(({ data }) => setEmpresa({ id: data.data.empresa.id }))
			.catch(() => {})
	}, [])

	const cargar = useCallback(async () => {
		try {
			setComandas(await comandasVigentes())
		} catch {
			// Se reintenta en la próxima revisión
		} finally {
			setCargando(false)
		}
	}, [])

	useEffect(() => {
		cargar()
		// Por si se perdió un aviso: cada minuto se pone al día
		const revisar = setInterval(cargar, 60000)
		const reloj = setInterval(() => setAhora(Date.now()), 15000)
		return () => { clearInterval(revisar); clearInterval(reloj) }
	}, [cargar])

	const cambiarPreferencias = (cambio: Partial<Preferencias>) => {
		setPreferencias(actual => {
			const nuevas = { ...actual, ...cambio }
			guardarPreferencias(nuevas)
			return nuevas
		})
	}

	const canal = useRealtimeOrders({
		idEmpresa: empresa?.id ?? null,
		onEvent: () => {},
		onReconectado: cargar,
		onComanda: data => {
			if (!data.comanda) {
				cargar()
				return
			}
			const comanda: Comanda = data.comanda
			setComandas(actuales => actuales.some(c => c.id === comanda.id)
				? actuales.map(c => c.id === comanda.id ? comanda : c)
				: [...actuales, comanda])

			if (data.tipo === "comanda_creada" && leCorresponde(comanda, preferencias.tipos, preferencias.estaciones)) {
				if (preferencias.sonido) sonarComanda()
				if (preferencias.imprimir) imprimirComanda(comanda)
			}
		},
	})

	const mover = async (comanda: Comanda, estado: EstadoComanda) => {
		// Se ve de una vez; si el ERP no lo acepta, vuelve a como estaba
		setComandas(actuales => actuales.map(c => c.id === comanda.id ? { ...c, estado, actualizada: new Date().toISOString() } : c))
		try {
			await cambiarEstado(comanda.id, estado)
		} catch {
			avisar("No se pudo cambiar la comanda. Revisa la conexión.", "error")
			cargar()
		}
	}

	// Tipos de ubicación para elegir qué atiende esta pantalla. 0 = Mostrador (sin ubicación)
	const tipos = useMemo(() => {
		const vistos = new Map<number, string>([[0, "Mostrador"]])
		for (const u of ubicaciones) if (u.tipo) vistos.set(u.tipo.id, u.tipo.nombre)
		return Array.from(vistos, ([id, nombre]) => ({ id, nombre }))
	}, [ubicaciones])

	// Estaciones para elegir: las configuradas y "" (lo de familias sin estación). Las que ya no existen no filtran
	const estaciones = useMemo(() => config?.estaciones.length ? [...config.estaciones.map(e => e.nombre), ""] : [], [config])
	const estacionesElegidas = preferencias.estaciones.filter(e => estaciones.includes(e))
	const alternarEstacion = (nombre: string) => {
		cambiarPreferencias({ estaciones: estacionesElegidas.includes(nombre) ? estacionesElegidas.filter(e => e !== nombre) : [...estacionesElegidas, nombre] })
	}

	const mias = comandas.filter(c => leCorresponde(c, preferencias.tipos, estacionesElegidas))

	// Semáforo: los minutos los define la empresa. Al ponerse roja una comanda suena una vez
	const tiempos = config?.tiempos ?? TIEMPOS_POR_DEFECTO
	const minutosDe = (c: Comanda) => Math.max(0, Math.floor((ahora - new Date(c.creada).getTime()) / 60000))
	const atrasadas = mias.filter(c => c.estado < 2 && minutosDe(c) >= tiempos.demora)
	const [avisadas] = useState(() => new Set<number>())
	const idsAtrasadas = atrasadas.map(c => c.id).join(",")
	useEffect(() => {
		const nuevas = atrasadas.filter(c => !avisadas.has(c.id))
		nuevas.forEach(c => avisadas.add(c.id))
		if (nuevas.length && preferencias.sonido) sonarComanda()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [idsAtrasadas])
	const entregadas = mias.filter(c => c.estado === 3).sort((a, b) => b.actualizada.localeCompare(a.actualizada)).slice(0, 8)

	const alternarTipo = (id: number) => {
		const actuales = preferencias.tipos
		cambiarPreferencias({ tipos: actuales.includes(id) ? actuales.filter(t => t !== id) : [...actuales, id] })
	}

	return (
		<div className="flex h-screen flex-col overflow-hidden bg-background">
			<header className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-card px-4 py-3 sm:px-5">
				<a href="/" title="Volver al punto de venta" className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
					<ArrowLeft className="h-5 w-5" />
				</a>
				<div className="flex items-center gap-2.5">
					<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><ChefHat className="h-5 w-5" /></span>
					<div>
						<h1 className="text-[16px] font-semibold leading-tight">Comanda</h1>
						<p className="text-xs text-muted-foreground">
							{estaciones.length ? (estacionesElegidas.length ? `Prepara: ${estacionesElegidas.map(e => e || "Sin estación").join(", ")}` : "Prepara: todo") + " · " : ""}
							{preferencias.tipos.length ? `Pedidos de: ${tipos.filter(t => preferencias.tipos.includes(t.id)).map(t => t.nombre).join(", ")}` : "Pedidos de: todas las ubicaciones"}
						</p>
					</div>
				</div>

				{estaciones.length > 0 && (
					<div className="sin-barra flex items-center gap-1.5 overflow-x-auto border-r pr-3" title="Qué prepara esta pantalla, según la familia de cada producto. Ninguna marcada = todo">
						<span className="shrink-0 text-[12px] font-semibold text-muted-foreground">Prepara</span>
						{estaciones.map(nombre => (
							<Chip key={nombre || "-"} activo={estacionesElegidas.includes(nombre)} onClick={() => alternarEstacion(nombre)}>
								{nombre || "Sin estación"}
							</Chip>
						))}
					</div>
				)}

				{tipos.length > 1 && (
					<div className="sin-barra flex items-center gap-1.5 overflow-x-auto" title="De dónde son los pedidos que ve esta pantalla: dónde está el cliente, no dónde se prepara. Ninguna marcada = todas">
						<span className="shrink-0 text-[12px] font-semibold text-muted-foreground">Pedidos de</span>
						{tipos.map(t => (
							<Chip key={t.id} activo={preferencias.tipos.includes(t.id)} onClick={() => alternarTipo(t.id)}>{t.nombre}</Chip>
						))}
					</div>
				)}

				<div className="ml-auto flex items-center gap-2">
					{atrasadas.length > 0 && (
						<span className="cifra flex h-9 items-center gap-1.5 rounded-lg bg-destructive px-2.5 text-[12.5px] font-bold text-white" title={`Llevan ${tiempos.demora} minutos o más sin estar listas`}>
							<AlarmClock className="h-4 w-4" />
							{atrasadas.length} {atrasadas.length === 1 ? "atrasada" : "atrasadas"}
						</span>
					)}
					{config?.puede_configurar && (
						<Interruptor activo={false} onClick={() => setEditando(true)} titulo="Configurar las estaciones (Bar, Cocina…) y el semáforo de tiempo">
							<Settings2 className="h-4 w-4" />
							<span className="hidden md:inline">Estaciones</span>
						</Interruptor>
					)}
					<span className={cn("hidden items-center gap-1.5 text-[12px] font-semibold sm:flex", canal === "privado" ? "text-success" : "text-warning")}>
						<span className="h-2 w-2 rounded-full bg-current" />
						{canal === "privado" ? "En vivo" : "Sin tiempo real"}
					</span>
					<Interruptor
						activo={preferencias.sonido}
						onClick={() => { cambiarPreferencias({ sonido: !preferencias.sonido }); if (!preferencias.sonido) sonarComanda() }}
						titulo="Sonar al llegar una comanda"
					>
						{preferencias.sonido ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
						<span className="hidden md:inline">Sonido</span>
					</Interruptor>
					<Interruptor
						activo={preferencias.imprimir}
						onClick={() => cambiarPreferencias({ imprimir: !preferencias.imprimir })}
						titulo="Imprimir el tiquete de cada comanda nueva en este equipo"
					>
						<Printer className="h-4 w-4" />
						<span className="hidden md:inline">Imprimir cada comanda</span>
					</Interruptor>
				</div>
			</header>

			{config && config.estaciones.length === 0 && (
				<div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-primary-line bg-primary-soft px-5 py-2.5 text-[13px]">
					<p className="min-w-0 flex-1 text-foreground">
						<b>Todavía no hay estaciones:</b> todo llega junto a todas las pantallas.
						{config.puede_configurar
							? " Crea Cocina, Bar… y elige qué familias prepara cada una, para que la cerveza vaya al bar y la bandeja a la cocina."
							: " Pídele a un administrador que las configure desde esta pantalla."}
					</p>
					{config.puede_configurar && (
						<button onClick={() => setEditando(true)} className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-bold text-primary-foreground hover:bg-primary/90">
							<Settings2 className="h-4 w-4" /> Configurar estaciones
						</button>
					)}
				</div>
			)}

			{canal !== "privado" && empresa && (
				<p className="shrink-0 border-b border-warning-line bg-warning-soft px-5 py-2 text-[12.5px] font-medium text-warning">
					Sin tiempo real: las comandas nuevas aparecen cada minuto. Si sigue así, revisa la conexión o que el ERP esté actualizado.
				</p>
			)}

			<main className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-3 md:overflow-hidden sm:p-5">
				{COLUMNAS.map(columna => {
					const lista = mias.filter(c => c.estado === columna.estado).sort((a, b) => a.creada.localeCompare(b.creada))
					return (
						<section key={columna.estado} className="flex min-h-0 flex-col rounded-2xl border bg-surface-2">
							<h2 className="flex shrink-0 items-center justify-between px-4 py-3 text-[14px] font-semibold">
								{columna.titulo}
								<span className={cn(
									"cifra flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[12px] font-bold",
									lista.length ? (columna.estado === 0 ? "bg-primary text-primary-foreground" : "bg-card") : "bg-muted text-muted-foreground"
								)}>{lista.length}</span>
							</h2>
							<div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
								{cargando && !comandas.length ? (
									Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />)
								) : lista.length === 0 ? (
									<p className="px-2 py-10 text-center text-[13px] text-muted-foreground">
										{columna.estado === 0 ? "Sin comandas nuevas. Llegan solas cuando el POS las envía." : "Nada por aquí."}
									</p>
								) : lista.map(comanda => (
									<Tarjeta
										key={comanda.id}
										comanda={comanda}
										verEstacion={estacionesElegidas.length !== 1}
										ahora={ahora}
										tiempos={tiempos}
										accion={columna.accion}
										onAvanzar={() => mover(comanda, (comanda.estado + 1) as EstadoComanda)}
										onVolver={comanda.estado > 0 ? () => mover(comanda, (comanda.estado - 1) as EstadoComanda) : undefined}
									/>
								))}

								{columna.estado === 2 && entregadas.length > 0 && (
									<div className="pt-2">
										<p className="mb-1.5 px-1 text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">Entregadas hace poco</p>
										{entregadas.map(c => (
											<div key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-muted-foreground">
												<span className="min-w-0 flex-1 truncate">{c.ubicacion}{c.numero > 1 ? ` · adición ${c.numero - 1}` : ""}</span>
												<button onClick={() => mover(c, 2)} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold hover:bg-card hover:text-foreground" title="Devolver a listas">
													<RotateCcw className="h-3.5 w-3.5" /> Deshacer
												</button>
											</div>
										))}
									</div>
								)}
							</div>
						</section>
					)
				})}
			</main>

			{editando && config && (
				<EditorEstaciones
					config={config}
					onGuardado={nueva => { setConfig(nueva); setEditando(false) }}
					onClose={() => setEditando(false)}
				/>
			)}
		</div>
	)
}

function Tarjeta({ comanda, verEstacion, ahora, tiempos, accion, onAvanzar, onVolver }: {
	comanda: Comanda
	tiempos: { aviso: number; demora: number }
	/** La pantalla atiende varias estaciones: cada tarjeta dice de cuál es. */
	verEstacion: boolean
	ahora: number
	accion: string
	onAvanzar: () => void
	onVolver?: () => void
}) {
	const minutos = Math.max(0, Math.floor((ahora - new Date(comanda.creada).getTime()) / 60000))
	const demora = comanda.estado < 2 && minutos >= tiempos.demora ? "alta" : comanda.estado < 2 && minutos >= tiempos.aviso ? "media" : null
	const hora = new Date(comanda.creada).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })

	return (
		<article className={cn(
			"overflow-hidden rounded-xl border bg-card shadow-xs",
			demora === "alta" ? "border-destructive" : demora === "media" ? "border-warning" : comanda.estado === 2 ? "border-success-line" : ""
		)}>
			<header className={cn(
				"flex items-start justify-between gap-2 px-3.5 py-2.5",
				demora === "alta" ? "bg-destructive-soft" : demora === "media" ? "bg-warning-soft" : comanda.estado === 2 ? "bg-success-soft" : "bg-surface-2"
			)}>
				<div className="min-w-0">
					<h3 className="truncate text-[18px] font-bold leading-tight">{comanda.ubicacion}</h3>
					<p className="truncate text-[11.5px] text-muted-foreground">
						Pedido #{comanda.id_pedido} · {hora}{comanda.cliente && comanda.ubicacion === "Mostrador" ? ` · ${comanda.cliente}` : ""}
					</p>
				</div>
				<div className="flex shrink-0 flex-col items-end gap-1">
					<span className={cn(
						"cifra flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-bold",
						demora === "alta" ? "bg-destructive text-white" : demora === "media" ? "bg-warning text-warning-foreground" : "bg-card text-muted-foreground"
					)}>
						<Clock className="h-3 w-3" />{minutos} min
					</span>
					{verEstacion && comanda.estacion && (
						<span className="rounded bg-foreground px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-background">{comanda.estacion}</span>
					)}
					{comanda.numero > 1 && (
						<span className="rounded bg-primary px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-primary-foreground">Adición {comanda.numero - 1}</span>
					)}
				</div>
			</header>

			<ul className="divide-y px-3.5">
				{comanda.detalles.map(d => (
					<li key={d.id} className={cn("py-2", d.cantidad < 0 && "text-destructive")}>
						<p className="text-[15px] leading-snug">
							<b className="cifra mr-1.5 font-bold">{d.cantidad < 0 ? "QUITAR " : ""}{cantidadLegible(d.cantidad)} ×</b>
							<span className={cn("font-medium", d.cantidad < 0 && "line-through")}>{sinCodigo(d.descripcion)}</span>
						</p>
						{d.observacion && (esAdicion(d.observacion)
							// Lo cobrado aparte (cambio a salmón): ya viene escrito en el plato, aquí solo se aclara de cuál es
							? <p className="mt-0.5 text-[12.5px] font-medium text-muted-foreground">{d.observacion}</p>
							: <p className="mt-0.5 rounded-md bg-warning-soft px-2 py-0.5 text-[13px] font-semibold text-warning">→ {d.observacion}</p>
						)}
					</li>
				))}
			</ul>

			<footer className="flex items-center gap-1.5 border-t bg-surface-2 p-2">
				{onVolver && (
					<button onClick={onVolver} title="Volver al estado anterior" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground">
						<Undo2 className="h-4 w-4" />
					</button>
				)}
				<button onClick={() => imprimirComanda(comanda)} title="Imprimir el tiquete" className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground">
					<Printer className="h-4 w-4" />
				</button>
				<button
					onClick={onAvanzar}
					className={cn(
						"ml-auto flex h-10 flex-1 items-center justify-center rounded-lg px-4 text-[14px] font-bold shadow-xs transition-colors active:scale-[0.98]",
						comanda.estado === 2 ? "bg-success text-success-foreground hover:bg-success/90" : "bg-primary text-primary-foreground hover:bg-primary/90"
					)}
				>
					{accion}
				</button>
			</footer>
		</article>
	)
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
	return (
		<button
			onClick={onClick}
			aria-pressed={activo}
			className={cn(
				"flex h-8 shrink-0 items-center rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
				activo ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-secondary-foreground hover:border-primary"
			)}
		>
			{children}
		</button>
	)
}

function Interruptor({ activo, onClick, titulo, children }: { activo: boolean; onClick: () => void; titulo: string; children: React.ReactNode }) {
	return (
		<button
			onClick={onClick}
			aria-pressed={activo}
			title={titulo}
			className={cn(
				"flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold transition-colors",
				activo ? "border-primary-line bg-primary-soft text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground"
			)}
		>
			{children}
		</button>
	)
}

export default function ComandaPage() {
	return (
		<ProtectedRoute>
			<PantallaComanda />
		</ProtectedRoute>
	)
}

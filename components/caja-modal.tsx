"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, ArrowDownToLine, CreditCard, ArrowLeft, ArrowUpFromLine, ChevronDown, History, Loader2, Lock, Minus, Plus, Printer, Vault } from "lucide-react"
import apiClient from "@/app/api/apiClient"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { EstadoCaja, MedioContado, TurnoCaja } from "@/hooks/useCaja"
import { avisar } from "@/lib/avisar"
import { imprimir } from "@/lib/imprimir"
import { cn } from "@/lib/utils"

const BILLETES = [100000, 50000, 20000, 10000, 5000, 2000, 1000]

const pesos = (valor: number) => `${valor < 0 ? "-" : ""}$${Math.abs(Math.round(valor)).toLocaleString("es-CO")}`

const fecha = (texto: string) => new Date(texto.replace(" ", "T")).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

type Vista = "inicio" | "movimiento" | "cerrar" | "resultado" | "historial"

interface CajaModalProps {
	caja: EstadoCaja
	idBodega: number | null
	/** Pedidos sin cobrar en este momento, para avisar antes de cerrar. */
	pendientes: { cantidad: number; total: number }
	/** Se llegó aquí al intentar cobrar. */
	paraCobrar: boolean
	onTurno: (turno: TurnoCaja | null) => void
	onAbierta: () => void
	onClose: () => void
}

export function CajaModal({ caja, idBodega, pendientes, paraCobrar, onTurno, onAbierta, onClose }: CajaModalProps) {
	const [vista, setVista] = useState<Vista>("inicio")
	const [tipo, setTipo] = useState<"entrada" | "salida">("salida")
	// La caja que se está cerrando o viendo: puede ser la de otro cajero
	const [elegida, setElegida] = useState<TurnoCaja | null>(null)
	const [enviando, setEnviando] = useState(false)

	const enviar = async (ruta: string, datos: object): Promise<TurnoCaja | null> => {
		if (enviando) return null
		setEnviando(true)
		try {
			const { data } = await apiClient.post(`/pos/caja/${ruta}`, datos)
			avisar(data.message, "success", 3000)
			return data.data
		} catch {
			return null // apiClient ya mostró el motivo
		} finally {
			setEnviando(false)
		}
	}

	const abrir = async (base: number) => {
		const turno = await enviar("abrir", { base, id_bodega: idBodega })
		if (!turno) return
		onTurno(turno)
		if (paraCobrar) onAbierta()
	}

	const mover = async (datos: object) => {
		const turno = await enviar("movimiento", { ...datos, id_turno: caja.turno!.id, tipo })
		if (!turno) return
		onTurno(turno)
		setVista("inicio")
	}

	const cerrar = async (datos: object) => {
		const turno = await enviar("cerrar", { ...datos, id_turno: elegida!.id })
		if (!turno) return
		if (turno.id === caja.turno?.id) onTurno(null)
		setElegida(turno)
		setVista("resultado")
	}

	const titulo = {
		inicio: caja.turno ? "Mi caja" : "Abrir caja",
		movimiento: tipo === "salida" ? "Retirar efectivo" : "Ingresar efectivo",
		cerrar: elegida && elegida.id !== caja.turno?.id ? `Cerrar la caja de ${elegida.usuario}` : "Contar y cerrar",
		resultado: "Caja cerrada",
		historial: "Cajas anteriores",
	}[vista]

	return (
		<Dialog open onOpenChange={abierto => !abierto && !enviando && onClose()}>
			<DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0" onOpenAutoFocus={e => e.preventDefault()}>
				<DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
					{vista === "inicio" || vista === "resultado"
						? <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Vault className="h-[18px] w-[18px]" /></span>
						: (
							<Button variant="ghost" size="icon" className="-ml-2 h-8 w-8" title="Volver" disabled={enviando} onClick={() => setVista("inicio")}>
								<ArrowLeft className="h-4 w-4" />
							</Button>
						)}
					<DialogTitle className="text-[17px]">{titulo}</DialogTitle>
					<DialogDescription className="sr-only">Apertura, retiros y cierre de la caja</DialogDescription>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto p-4">
					{vista === "inicio" && !caja.turno && <Abrir paraCobrar={paraCobrar} enviando={enviando} onAbrir={abrir} />}

					{vista === "inicio" && caja.turno && (
						<div className="space-y-4">
							<Avisos avisos={caja.turno.avisos} />
							<p className="text-sm text-muted-foreground">
								Abierta desde el {fecha(caja.turno.abierto_at)}
								{caja.turno.bodega && ` · ${caja.turno.bodega}`}
							</p>

							<div className="grid grid-cols-3 gap-2">
								<Accion icono={ArrowUpFromLine} texto="Retirar" onClick={() => { setTipo("salida"); setVista("movimiento") }} />
								<Accion icono={ArrowDownToLine} texto="Ingresar" onClick={() => { setTipo("entrada"); setVista("movimiento") }} />
								<Accion icono={Lock} texto="Cerrar caja" principal onClick={() => { setElegida(caja.turno); setVista("cerrar") }} />
							</div>

							<Resumen turno={caja.turno} />
						</div>
					)}

					{vista === "movimiento" && <Movimiento tipo={tipo} enviando={enviando} onGuardar={mover} />}

					{vista === "cerrar" && elegida && (
						<Cerrar
							turno={elegida}
							pendientes={elegida.id === caja.turno?.id ? pendientes : { cantidad: 0, total: 0 }}
							enviando={enviando}
							onCerrar={cerrar}
						/>
					)}

					{vista === "resultado" && elegida && (
						<div className="space-y-4">
							<Diferencia turno={elegida} />
							<CuadreMedios medios={elegida.otros_medios} />
							<Avisos avisos={elegida.avisos} />
							<Resumen turno={elegida} />
							<div className="flex gap-2">
								<Button variant="outline" className="flex-1" onClick={() => imprimir("caja", elegida.id)}>
									<Printer className="mr-2 h-4 w-4" /> Imprimir cierre
								</Button>
								<Button className="flex-1" onClick={onClose}>Listo</Button>
							</div>
						</div>
					)}

					{vista === "historial" && <Historial administra={caja.administra} onCerrar={turno => { setElegida(turno); setVista("cerrar") }} />}
				</div>

				{vista === "inicio" && (
					<div className="border-t px-4 py-2">
						<Button variant="ghost" size="sm" className="w-full text-muted-foreground" onClick={() => setVista("historial")}>
							<History className="mr-2 h-4 w-4" /> {caja.administra ? "Ver las cajas de todos" : "Ver mis cajas anteriores"}
						</Button>
					</div>
				)}
			</DialogContent>
		</Dialog>
	)
}

function Accion({ icono: Icono, texto, principal, onClick }: { icono: typeof Lock; texto: string; principal?: boolean; onClick: () => void }) {
	return (
		<Button variant={principal ? "default" : "outline"} className="h-auto flex-col gap-1 py-3" onClick={onClick}>
			<Icono className="h-5 w-5" />
			<span className="text-xs">{texto}</span>
		</Button>
	)
}

function Avisos({ avisos }: { avisos: string[] }) {
	return avisos.map(aviso => (
		<div key={aviso} className="flex gap-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm">
			<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
			<span>{aviso}</span>
		</div>
	))
}

function CampoPesos({ id, valor, onCambio, className, ...props }: { id: string; valor: number | null; onCambio: (valor: number | null) => void } & Omit<React.ComponentProps<typeof Input>, "onChange" | "value">) {
	return (
		<div className="relative">
			<span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
			<Input
				id={id}
				inputMode="numeric"
				autoComplete="off"
				placeholder="0"
				value={valor === null ? "" : valor.toLocaleString("es-CO")}
				onChange={e => {
					const numeros = e.target.value.replace(/\D/g, "").slice(0, 11)
					onCambio(numeros ? Number(numeros) : null)
				}}
				className={cn("pl-7", className)}
				{...props}
			/>
		</div>
	)
}

function Abrir({ paraCobrar, enviando, onAbrir }: { paraCobrar: boolean; enviando: boolean; onAbrir: (base: number) => void }) {
	const [base, setBase] = useState<number | null>(null)

	return (
		<form className="space-y-4" onSubmit={e => { e.preventDefault(); if (base !== null) onAbrir(base) }}>
			{paraCobrar && <Avisos avisos={["Abre la caja para cobrar. Al abrirla sigues con el pago."]} />}
			<div>
				<Label htmlFor="caja-base">¿Con cuánto efectivo empiezas?</Label>
				<CampoPesos id="caja-base" valor={base} onCambio={setBase} autoFocus className="mt-2 h-12 text-xl font-semibold" />
				<p className="mt-2 text-xs text-muted-foreground">Cuenta los billetes y monedas que hay ahora para dar cambio. Si no hay nada, escribe 0.</p>
			</div>
			<Button type="submit" className="w-full" disabled={base === null || enviando}>
				{enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Abrir caja
			</Button>
		</form>
	)
}

function Movimiento({ tipo, enviando, onGuardar }: { tipo: "entrada" | "salida"; enviando: boolean; onGuardar: (datos: object) => void }) {
	const [valor, setValor] = useState<number | null>(null)
	const [concepto, setConcepto] = useState("")
	// Si se pierde la respuesta y se guarda otra vez, el ERP reconoce que es el mismo
	const clave = useRef(`${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
	const sugeridos = tipo === "salida" ? ["Entrega al administrador", "Pago a proveedor", "Domicilio", "Consignación"] : ["Más base para cambio", "Devolución de un gasto"]

	return (
		<form className="space-y-4" onSubmit={e => { e.preventDefault(); if (valor && concepto.trim()) onGuardar({ valor, concepto: concepto.trim(), clave: clave.current }) }}>
			<div>
				<Label htmlFor="caja-valor">Valor</Label>
				<CampoPesos id="caja-valor" valor={valor} onCambio={setValor} autoFocus className="mt-2 h-12 text-xl font-semibold" />
			</div>
			<div>
				<Label htmlFor="caja-concepto">{tipo === "salida" ? "¿Para qué se saca?" : "¿De dónde viene?"}</Label>
				<Input id="caja-concepto" value={concepto} maxLength={200} onChange={e => setConcepto(e.target.value)} className="mt-2" />
				<div className="mt-2 flex flex-wrap gap-1">
					{sugeridos.map(texto => (
						<Button key={texto} type="button" variant="secondary" size="sm" className="h-7 text-xs" onClick={() => setConcepto(texto)}>{texto}</Button>
					))}
				</div>
			</div>
			<Button type="submit" className="w-full" disabled={!valor || !concepto.trim() || enviando}>
				{enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {tipo === "salida" ? "Retirar" : "Ingresar"} {valor ? pesos(valor) : ""}
			</Button>
		</form>
	)
}

function Cerrar({ turno, pendientes, enviando, onCerrar }: { turno: TurnoCaja; pendientes: { cantidad: number; total: number }; enviando: boolean; onCerrar: (datos: object) => void }) {
	const [cantidades, setCantidades] = useState<Record<number, number>>({})
	const [monedas, setMonedas] = useState<number | null>(null)
	// Quien ya contó puede escribir solo el total
	const [escrito, setEscrito] = useState<number | null>(null)
	const [observacion, setObservacion] = useState("")
	// Total del datáfono, de las transferencias, etc. Vacío = no se contó
	const [otros, setOtros] = useState<Record<number, number | null>>({})
	const medios = turno.medios_a_contar ?? []

	const contados = BILLETES.filter(valor => cantidades[valor])
	const hayConteo = contados.length > 0 || monedas !== null
	const total = hayConteo ? contados.reduce((suma, valor) => suma + valor * cantidades[valor], monedas ?? 0) : escrito

	const poner = (valor: number, cantidad: number) => {
		setEscrito(null)
		setCantidades(actual => ({ ...actual, [valor]: Math.min(99999, Math.max(0, cantidad)) }))
	}

	const guardar = () => {
		if (total === null) return
		const billetes: Record<string, number> = Object.fromEntries(contados.map(valor => [valor, cantidades[valor]]))
		if (monedas) billetes.monedas = monedas
		const otrosContados = Object.fromEntries(medios.filter(m => otros[m.id] != null).map(m => [m.id, otros[m.id]]))
		onCerrar({
			contado: total,
			billetes: hayConteo ? billetes : null,
			otros: Object.keys(otrosContados).length ? otrosContados : null,
			observacion: observacion.trim() || null,
		})
	}

	const avisos = [...turno.avisos]
	if (pendientes.cantidad) {
		avisos.unshift(`${pendientes.cantidad === 1 ? "Queda 1 pedido" : `Quedan ${pendientes.cantidad} pedidos`} sin cobrar por ${pesos(pendientes.total)}. Si cierras ahora, ese dinero entra en la próxima caja.`)
	}

	return (
		<div className="space-y-4">
			<Avisos avisos={avisos} />
			<p className="text-sm text-muted-foreground">Cuenta todo el efectivo de la caja, con la base incluida.{!turno.resumen && " Al cerrar ves si cuadró."}</p>

			<div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
				{BILLETES.map(valor => (
					<div key={valor} className="flex items-center gap-1">
						<Label htmlFor={`billete-${valor}`} className="flex-1 text-sm tabular-nums">{pesos(valor)}</Label>
						<Button type="button" variant="outline" size="icon" className="h-9 w-9" title={`Quitar uno de ${pesos(valor)}`} disabled={!cantidades[valor]} onClick={() => poner(valor, (cantidades[valor] || 0) - 1)}>
							<Minus className="h-3 w-3" />
						</Button>
						<Input
							id={`billete-${valor}`}
							inputMode="numeric"
							autoComplete="off"
							placeholder="0"
							value={cantidades[valor] || ""}
							onChange={e => poner(valor, Number(e.target.value.replace(/\D/g, "")))}
							onFocus={e => e.target.select()}
							className="h-9 w-14 px-1 text-center tabular-nums"
						/>
						<Button type="button" variant="outline" size="icon" className="h-9 w-9" title={`Agregar uno de ${pesos(valor)}`} onClick={() => poner(valor, (cantidades[valor] || 0) + 1)}>
							<Plus className="h-3 w-3" />
						</Button>
					</div>
				))}
				<div className="flex items-center gap-1">
					<Label htmlFor="caja-monedas" className="flex-1 text-sm">Monedas</Label>
					<div className="w-[8.5rem]">
						<CampoPesos id="caja-monedas" valor={monedas} onCambio={valor => { setEscrito(null); setMonedas(valor) }} className="h-9 text-right" />
					</div>
				</div>
			</div>

			<div className="flex items-center gap-3 rounded-lg bg-muted/50 p-3">
				<Label htmlFor="caja-total" className="flex-1 font-semibold">
					Total contado
					{!hayConteo && <span className="block text-xs font-normal text-muted-foreground">O escribe el total directo</span>}
				</Label>
				<div className="w-44">
					<CampoPesos id="caja-total" valor={total} onCambio={setEscrito} readOnly={hayConteo} className="h-11 text-right text-lg font-bold" />
				</div>
			</div>

			{medios.length > 0 && (
				<div className="space-y-2">
					<div>
						<h4 className="text-sm font-semibold">Otros medios de pago</h4>
						<p className="text-xs text-muted-foreground">Escribe el total del cierre del datáfono o lo que llegó por transferencia. Si no lo tienes, déjalo vacío.</p>
					</div>
					{medios.map(medio => (
						<div key={medio.id} className="flex items-center gap-3">
							<Label htmlFor={`medio-${medio.id}`} className="flex min-w-0 flex-1 items-center gap-2 text-sm">
								<CreditCard className="h-4 w-4 shrink-0 text-muted-foreground" />
								<span className="truncate">{medio.nombre}</span>
								<span className="shrink-0 text-xs text-muted-foreground">({medio.ventas} {medio.ventas === 1 ? "venta" : "ventas"})</span>
							</Label>
							<div className="w-44">
								<CampoPesos id={`medio-${medio.id}`} valor={otros[medio.id] ?? null} onCambio={valor => setOtros(actual => ({ ...actual, [medio.id]: valor }))} className="h-10 text-right" />
							</div>
						</div>
					))}
				</div>
			)}

			<Textarea placeholder="Observación (opcional)" value={observacion} maxLength={500} rows={2} onChange={e => setObservacion(e.target.value)} />

			<Button className="w-full" disabled={total === null || enviando} onClick={guardar}>
				{enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
				Cerrar caja{total !== null && ` con ${pesos(total)} en efectivo`}
			</Button>
			<p className="text-center text-xs text-muted-foreground">Una caja cerrada no se puede volver a abrir ni cambiar.</p>
		</div>
	)
}

function Diferencia({ turno }: { turno: TurnoCaja }) {
	const diferencia = turno.diferencia ?? 0
	const cuadro = Math.abs(diferencia) < 1
	const conOtros = !!turno.otros_medios?.length

	return (
		<div className={cn("rounded-lg border p-4 text-center", cuadro ? "border-success-line bg-success-soft" : diferencia < 0 ? "border-destructive-line bg-destructive-soft" : "border-warning-line bg-warning-soft")}>
			{conOtros && <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Efectivo</p>}
			<p className="text-2xl font-bold tabular-nums">{cuadro ? (conOtros ? "El efectivo cuadró" : "La caja cuadró") : `${diferencia < 0 ? "Faltan" : "Sobran"} ${pesos(Math.abs(diferencia))}`}</p>
			<p className="mt-1 text-sm text-muted-foreground">Debería haber {pesos(turno.resumen?.esperado ?? 0)} y contaste {pesos(turno.contado ?? 0)}</p>
		</div>
	)
}

/** Esperado contra contado de cada medio distinto al efectivo. */
function CuadreMedios({ medios }: { medios?: MedioContado[] | null }) {
	if (!medios?.length) return null

	return (
		<div className="overflow-hidden rounded-lg border">
			<div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 border-b bg-surface-2 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
				<span>Medio</span>
				<span className="w-20 text-right">Esperado</span>
				<span className="w-20 text-right">Contado</span>
				<span className="w-24 text-right">Diferencia</span>
			</div>
			{medios.map(medio => {
				const diferencia = medio.diferencia === null ? null : Math.round(medio.diferencia)
				return (
					<div key={medio.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-3 border-b px-3 py-2 text-sm last:border-b-0">
						<span className="truncate font-medium">{medio.nombre}</span>
						<span className="w-20 text-right tabular-nums">{pesos(medio.esperado)}</span>
						<span className="w-20 text-right tabular-nums">{medio.contado === null ? "—" : pesos(medio.contado)}</span>
						<span className={cn("w-24 text-right text-[13px] font-semibold tabular-nums",
							diferencia === null ? "font-normal text-muted-foreground" : !diferencia ? "text-success" : diferencia < 0 ? "text-destructive" : "text-warning")}>
							{diferencia === null ? "Sin contar" : !diferencia ? "Cuadró" : `${diferencia < 0 ? "Faltan" : "Sobran"} ${pesos(Math.abs(diferencia))}`}
						</span>
					</div>
				)
			})}
		</div>
	)
}

function Fila({ texto, valor, fuerte, suave }: { texto: string; valor: number; fuerte?: boolean; suave?: boolean }) {
	return (
		<div className={cn("flex justify-between gap-3 py-1 text-sm", fuerte && "border-t font-semibold", suave && "text-muted-foreground")}>
			<span>{texto}</span>
			<span className="shrink-0 tabular-nums">{pesos(valor)}</span>
		</div>
	)
}

/** Sin lo esperado (cajero con la caja abierta) solo muestra la base y lo que él mismo registró. */
function Resumen({ turno }: { turno: TurnoCaja }) {
	const { resumen, movimientos } = turno

	return (
		<div className="space-y-4">
			<div>
				<Fila texto="Base" valor={turno.base} />
				{resumen && (
					<>
						<Fila texto="Ventas en efectivo" valor={resumen.efectivo} />
						{resumen.devoluciones_efectivo > 0 && <Fila texto="Devoluciones en efectivo" valor={-resumen.devoluciones_efectivo} />}
						{resumen.entradas > 0 && <Fila texto="Entradas" valor={resumen.entradas} />}
						{resumen.salidas > 0 && <Fila texto="Retiros" valor={-resumen.salidas} />}
						<Fila texto="Debería haber en efectivo" valor={resumen.esperado} fuerte />
					</>
				)}
			</div>

			{resumen && (resumen.ventas > 0 || resumen.devoluciones > 0) && (
				<div>
					<h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{resumen.ventas === 1 ? "1 venta" : `${resumen.ventas} ventas`}</h4>
					{resumen.formas.map(forma => <Fila key={forma.nombre} texto={`${forma.nombre} (${forma.ventas})`} valor={forma.valor} />)}
					<Fila texto="Total vendido" valor={resumen.total_ventas} fuerte />
					{resumen.propinas > 0 && <Fila texto="Incluye propinas" valor={resumen.propinas} suave />}
					{resumen.devoluciones > 0 && <Fila texto={`Devoluciones (${resumen.devoluciones})`} valor={-resumen.total_devoluciones} suave />}
				</div>
			)}

			{movimientos.length > 0 && (
				<div>
					<h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Entradas y retiros</h4>
					{movimientos.map(m => (
						<Fila key={m.id} texto={`${fecha(m.fecha)} · ${m.concepto}`} valor={m.tipo === "salida" ? -m.valor : m.valor} />
					))}
				</div>
			)}

			{turno.observacion && <p className="text-sm text-muted-foreground">Observación: {turno.observacion}</p>}
		</div>
	)
}

function Historial({ administra, onCerrar }: { administra: boolean; onCerrar: (turno: TurnoCaja) => void }) {
	const [turnos, setTurnos] = useState<TurnoCaja[] | null>(null)
	const [fallo, setFallo] = useState(false)
	const [abierto, setAbierto] = useState<number | null>(null)

	const cargar = useCallback(async () => {
		setFallo(false)
		try {
			const { data } = await apiClient.get("/pos/caja/turnos")
			setTurnos(data.data)
		} catch {
			setFallo(true)
		}
	}, [])

	useEffect(() => { cargar() }, [cargar])

	if (fallo) {
		return (
			<div className="py-8 text-center text-sm text-muted-foreground">
				No se pudieron cargar las cajas.
				<Button variant="link" onClick={cargar}>Reintentar</Button>
			</div>
		)
	}
	if (!turnos) return <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-primary" />
	if (!turnos.length) return <p className="py-8 text-center text-sm text-muted-foreground">Todavía no hay cajas.</p>

	return (
		<div className="divide-y">
			{turnos.map(turno => {
				const diferencia = Math.round(turno.diferencia ?? 0)

				return (
					<div key={turno.id}>
						<button type="button" className="flex w-full items-center gap-2 py-2 text-left" aria-expanded={abierto === turno.id} onClick={() => setAbierto(abierto === turno.id ? null : turno.id)}>
							<span className="min-w-0 flex-1">
								<span className="block truncate text-sm font-medium">{administra ? turno.usuario : `Caja #${turno.id}`}</span>
								<span className="block text-xs text-muted-foreground">{fecha(turno.abierto_at)}{turno.cerrado_at && ` a ${fecha(turno.cerrado_at)}`}</span>
							</span>
							{turno.avisos.length > 0 && <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />}
							<span className={cn("shrink-0 text-sm font-semibold tabular-nums",
								turno.abierta ? "text-primary" : !diferencia ? "text-success" : diferencia < 0 ? "text-destructive" : "text-warning")}>
								{turno.abierta ? "Abierta" : !diferencia ? "Cuadró" : `${diferencia < 0 ? "Faltan" : "Sobran"} ${pesos(Math.abs(diferencia))}`}
							</span>
							<ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abierto === turno.id && "rotate-180")} />
						</button>

						{abierto === turno.id && (
							<div className="space-y-3 pb-4">
								<Avisos avisos={turno.avisos} />
								<Resumen turno={turno} />
								{turno.contado !== null && <Fila texto="Efectivo contado" valor={turno.contado} fuerte />}
								<CuadreMedios medios={turno.otros_medios} />
								{turno.cerrado_por && <p className="text-xs text-muted-foreground">La cerró {turno.cerrado_por}</p>}
								{turno.abierta
									? <Button size="sm" className="w-full" onClick={() => onCerrar(turno)}><Lock className="mr-2 h-4 w-4" /> Contar y cerrar</Button>
									: <Button size="sm" variant="outline" className="w-full" onClick={() => imprimir("caja", turno.id)}><Printer className="mr-2 h-4 w-4" /> Imprimir cierre</Button>}
							</div>
						)}
					</div>
				)
			})}
		</div>
	)
}

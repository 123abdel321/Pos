"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, ArrowLeft, ChevronRight, Loader2, Minus, Plus, Undo2 } from "lucide-react"
import apiClient from "@/app/api/apiClient"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { avisar } from "@/lib/avisar"
import { abrirImpresion } from "@/lib/imprimir"

interface FacturaResumen {
	id: number
	numero: string
	fecha: string
	cliente: string | null
	total: number
}

interface Linea {
	id: number
	descripcion: string
	cantidad: number
	devuelto: number
	total: number
	total_disponible: number
}

interface Factura extends FacturaResumen {
	retencion: number
	pagos: { id: number; nombre: string; valor: number }[]
	ids_efectivo: number[]
	lineas: Linea[]
	resoluciones: { id: number; nombre: string }[]
	id_resolucion: number | null
	avisos: string[]
}

interface DevolucionModalProps {
	/** Si se abre desde un pedido ya facturado, va directo a esa factura. */
	idVenta: number | null
	onDevuelta: () => void
	onSinCaja: () => void
	onClose: () => void
}

const pesos = (valor: number) => `$${Math.round(valor).toLocaleString("es-CO")}`
const redondear = (valor: number) => Math.round(valor * 100000) / 100000
const quedan = (linea: Linea) => linea.total_disponible >= 1 ? redondear(linea.cantidad - linea.devuelto) : 0

export function DevolucionModal({ idVenta, onDevuelta, onSinCaja, onClose }: DevolucionModalProps) {
	const [elegida, setElegida] = useState(idVenta)
	const [enviando, setEnviando] = useState(false)

	return (
		<Dialog open onOpenChange={abierto => !abierto && !enviando && onClose()}>
			<DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl p-0">
				<DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
					{elegida && !idVenta
						? (
							<Button variant="ghost" size="icon" className="-ml-2 h-8 w-8" title="Volver" disabled={enviando} onClick={() => setElegida(null)}>
								<ArrowLeft className="h-4 w-4" />
							</Button>
						)
						: <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Undo2 className="h-[18px] w-[18px]" /></span>}
					<DialogTitle className="text-[17px]">Devolución</DialogTitle>
					<DialogDescription className="sr-only">Devuelve productos de una factura con una nota crédito</DialogDescription>
				</DialogHeader>

				{elegida
					? <Productos key={elegida} id={elegida} enviando={enviando} setEnviando={setEnviando} onDevuelta={onDevuelta} onSinCaja={onSinCaja} />
					: <Buscar onElegir={setElegida} />}
			</DialogContent>
		</Dialog>
	)
}

function Buscar({ onElegir }: { onElegir: (id: number) => void }) {
	const [numero, setNumero] = useState("")
	const [facturas, setFacturas] = useState<FacturaResumen[] | null>(null)

	useEffect(() => {
		let vigente = true
		const espera = setTimeout(async () => {
			try {
				const { data } = await apiClient.get("/pos/devolucion", { params: { numero: numero.trim() } })
				if (vigente) setFacturas(data.data)
			} catch {
				if (vigente) setFacturas([])
			}
		}, numero ? 300 : 0)

		return () => { vigente = false; clearTimeout(espera) }
	}, [numero])

	return (
		<div className="flex-1 overflow-y-auto p-4">
			<form onSubmit={e => { e.preventDefault(); if (facturas?.length === 1) onElegir(facturas[0].id) }}>
				<Label htmlFor="devolucion-numero">Número de la factura</Label>
				<Input id="devolucion-numero" value={numero} onChange={e => setNumero(e.target.value)} autoComplete="off" autoFocus placeholder="El que está en el tiquete" className="mt-2 h-11" />
			</form>

			<p className="mb-1 mt-4 text-xs font-semibold uppercase text-muted-foreground">{numero.trim() ? "Resultados" : "Últimas facturas"}</p>
			{!facturas && <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-primary" />}
			{facturas?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No hay facturas con ese número.</p>}
			<div className="divide-y">
				{facturas?.map(factura => (
					<button key={factura.id} type="button" onClick={() => onElegir(factura.id)} className="flex w-full items-center gap-3 rounded py-2 text-left hover:bg-muted/40">
						<span className="min-w-0 flex-1">
							<span className="block text-sm font-medium">{factura.numero}</span>
							<span className="block truncate text-xs text-muted-foreground">{factura.fecha} · {factura.cliente}</span>
						</span>
						<span className="text-sm font-semibold tabular-nums">{pesos(factura.total)}</span>
						<ChevronRight className="h-4 w-4 text-muted-foreground" />
					</button>
				))}
			</div>
		</div>
	)
}

function Productos({ id, enviando, setEnviando, onDevuelta, onSinCaja }: {
	id: number
	enviando: boolean
	setEnviando: (enviando: boolean) => void
	onDevuelta: () => void
	onSinCaja: () => void
}) {
	const [factura, setFactura] = useState<Factura | null>(null)
	const [formas, setFormas] = useState<{ id: number; nombre: string }[]>([])
	const [fallo, setFallo] = useState(false)
	// Como texto, para poder escribir "0,5"
	const [cantidades, setCantidades] = useState<Record<number, string>>({})
	const [forma, setForma] = useState("")
	const [resolucion, setResolucion] = useState("")
	const [motivo, setMotivo] = useState("")

	const cargar = useCallback(async (): Promise<Factura | null> => {
		try {
			const { data } = await apiClient.get(`/pos/devolucion/${id}`)
			setFactura(data.data)
			setCantidades({})
			return data.data
		} catch {
			return null
		}
	}, [id])

	const iniciar = useCallback(async () => {
		setFallo(false)
		const [cargada, respuesta] = await Promise.all([
			cargar(),
			apiClient.get("/forma-pago/combo-forma-pago?type=ventas").catch(() => null),
		])
		if (!cargada || !respuesta) {
			setFallo(true)
			return
		}

		const lista: { id: number; nombre: string }[] = respuesta.data.data
		setFormas(lista)
		setResolucion(cargada.id_resolucion ? String(cargada.id_resolucion) : "")

		// Por donde pagó; si pagó con varias, en efectivo
		const pagadas = Array.from(new Set(cargada.pagos.map(p => p.id)))
		const sugerida = pagadas.length === 1 ? pagadas[0] : cargada.ids_efectivo[0]
		setForma(lista.some(f => f.id === sugerida) ? String(sugerida) : "")
	}, [cargar])

	useEffect(() => { iniciar() }, [iniciar])

	const cantidad = (linea: Linea) => Math.min(quedan(linea), Number((cantidades[linea.id] ?? "").replace(",", ".")) || 0)

	const total = useMemo(() => {
		if (!factura) return 0
		const productos = factura.lineas.reduce((suma, linea) => {
			const disponible = quedan(linea)
			return disponible ? suma + linea.total_disponible * cantidad(linea) / disponible : suma
		}, 0)
		const vendido = factura.lineas.reduce((suma, linea) => suma + linea.total, 0)
		return productos - (vendido ? factura.retencion * productos / vendido : 0)
	}, [factura, cantidades])

	if (fallo) {
		return (
			<div className="p-8 text-center text-sm text-muted-foreground">
				No se pudo cargar la factura.
				<Button variant="link" onClick={iniciar}>Reintentar</Button>
			</div>
		)
	}
	if (!factura || !formas.length) return <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin text-primary" />

	const poner = (linea: Linea, valor: number) => setCantidades(actual => ({
		...actual,
		[linea.id]: String(redondear(Math.min(quedan(linea), Math.max(0, valor)))).replace(".", ","),
	}))

	const avisos = [...factura.avisos]
	const nombreForma = formas.find(f => String(f.id) === forma)?.nombre
	if (nombreForma && factura.pagos.length && !factura.pagos.some(p => String(p.id) === forma)) {
		avisos.push(`La factura se pagó con ${Array.from(new Set(factura.pagos.map(p => p.nombre))).join(" y ")}, y vas a devolver por ${nombreForma}.`)
	}

	const hayAlgo = factura.lineas.some(quedan)

	const devolver = async () => {
		if (enviando) return
		setEnviando(true)

		try {
			const { data } = await apiClient.post("/pos/devolucion", {
				id_venta: factura.id,
				id_resolucion: Number(resolucion),
				id_forma_pago: Number(forma),
				motivo: motivo.trim() || null,
				lineas: factura.lineas.filter(cantidad).map(linea => ({ id: linea.id, cantidad: cantidad(linea), devuelto: linea.devuelto })),
			}, { sinAvisoDeConexion: true } as object)

			avisar(`Devolución guardada: entrega ${pesos(data.data.total)} por ${nombreForma}`, "success", 12000)
			if (data.data.aviso_fe) {
				avisar(`La devolución quedó guardada, pero la nota crédito electrónica no salió: ${data.data.aviso_fe}. Envíala desde el informe de ventas del ERP.`, "warning", 25000)
			}
			abrirImpresion(data.data.url_impresion)
			onDevuelta()
		} catch (error: any) {
			if (error.response?.data?.sin_caja) {
				onSinCaja()
				return
			}

			// Sin respuesta no se sabe si quedó: se mira en la factura antes de dejar repetir
			if (!error.response) {
				const antes = factura.lineas.reduce((suma, linea) => suma + linea.devuelto, 0)
				const ahora = await cargar()
				if (!ahora) avisar("Sin conexión: no sabemos si la devolución quedó guardada. Cuando vuelva, abre la factura otra vez y mira lo ya devuelto.", "warning", 25000)
				else if (ahora.lineas.reduce((suma, linea) => suma + linea.devuelto, 0) > antes) {
					avisar("Se perdió la conexión, pero la devolución sí quedó guardada. No la repitas.", "warning", 20000)
					onDevuelta()
				} else avisar("Se perdió la conexión y la devolución no quedó guardada. Intenta de nuevo.", "error", 12000)
			} else if (error.response.data?.cambio) {
				await cargar()
			}
		} finally {
			setEnviando(false)
		}
	}

	return (
		<>
			<div className="flex-1 space-y-4 overflow-y-auto p-4">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<p className="font-semibold">Factura {factura.numero}</p>
						<p className="truncate text-xs text-muted-foreground">{factura.fecha} · {factura.cliente}</p>
					</div>
					{hayAlgo && (
						<Button variant="outline" size="sm" onClick={() => factura.lineas.forEach(linea => poner(linea, quedan(linea)))}>Devolver todo</Button>
					)}
				</div>

				{avisos.map(aviso => (
					<div key={aviso} className="flex gap-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-sm">
						<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
						<span>{aviso}</span>
					</div>
				))}

				<div className="divide-y">
					{factura.lineas.map(linea => {
						const disponible = quedan(linea)

						return (
							<div key={linea.id} className="flex items-center gap-3 py-2">
								<div className="min-w-0 flex-1">
									<p className={`text-sm leading-tight ${disponible ? "" : "text-muted-foreground line-through"}`}>{linea.descripcion}</p>
									<p className="text-xs text-muted-foreground">
										{pesos(linea.total / (linea.cantidad || 1))} c/u · {linea.devuelto ? `quedan ${String(disponible).replace(".", ",")} de ${String(linea.cantidad).replace(".", ",")}` : `compró ${String(linea.cantidad).replace(".", ",")}`}
									</p>
								</div>
								{disponible > 0
									? (
										<div className="flex items-center gap-1">
											<Button variant="outline" size="icon" className="h-9 w-9" title="Quitar uno" disabled={!cantidad(linea)} onClick={() => poner(linea, cantidad(linea) - 1)}>
												<Minus className="h-3 w-3" />
											</Button>
											<Input
												aria-label={`Cantidad a devolver de ${linea.descripcion}`}
												inputMode="decimal"
												autoComplete="off"
												placeholder="0"
												value={cantidades[linea.id] ?? ""}
												onChange={e => setCantidades(actual => ({ ...actual, [linea.id]: e.target.value.replace(/[^\d.,]/g, "") }))}
												onBlur={() => cantidades[linea.id] && poner(linea, cantidad(linea))}
												onFocus={e => e.target.select()}
												className="h-9 w-14 px-1 text-center tabular-nums"
											/>
											<Button variant="outline" size="icon" className="h-9 w-9" title="Agregar uno" disabled={cantidad(linea) >= disponible} onClick={() => poner(linea, cantidad(linea) + 1)}>
												<Plus className="h-3 w-3" />
											</Button>
										</div>
									)
									: <span className="text-xs text-muted-foreground">Ya devuelto</span>}
							</div>
						)
					})}
				</div>

				{hayAlgo && (
					<div className="grid gap-3 sm:grid-cols-2">
						<div>
							<Label className="text-xs text-muted-foreground">Devolver por</Label>
							<Select value={forma} onValueChange={setForma}>
								<SelectTrigger className="mt-1" aria-label="Devolver por"><SelectValue placeholder="Elegir" /></SelectTrigger>
								<SelectContent>{formas.map(f => <SelectItem key={f.id} value={String(f.id)}>{f.nombre}</SelectItem>)}</SelectContent>
							</Select>
						</div>
						<div>
							<Label className="text-xs text-muted-foreground">Resolución</Label>
							<Select value={resolucion} onValueChange={setResolucion}>
								<SelectTrigger className="mt-1" aria-label="Resolución"><SelectValue placeholder="Elegir" /></SelectTrigger>
								<SelectContent>{factura.resoluciones.map(r => <SelectItem key={r.id} value={String(r.id)}>{r.nombre}</SelectItem>)}</SelectContent>
							</Select>
						</div>
						<div className="sm:col-span-2">
							<Label htmlFor="devolucion-motivo" className="text-xs text-muted-foreground">Motivo (opcional)</Label>
							<Input id="devolucion-motivo" value={motivo} maxLength={200} onChange={e => setMotivo(e.target.value)} className="mt-1" />
						</div>
					</div>
				)}
			</div>

			<div className="border-t p-4">
				<Button className="w-full" disabled={!total || !forma || !resolucion || enviando} onClick={devolver}>
					{enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Undo2 className="mr-2 h-4 w-4" />}
					{total ? `Devolver ${pesos(total)}` : hayAlgo ? "Elige qué devuelve" : "Esta factura ya se devolvió completa"}
				</Button>
			</div>
		</>
	)
}

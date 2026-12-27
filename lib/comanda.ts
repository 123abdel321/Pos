import apiClient from "@/app/api/apiClient"

export const ESTADOS = ["Nueva", "Preparando", "Lista", "Entregada"] as const
export type EstadoComanda = 0 | 1 | 2 | 3

export interface DetalleComanda {
	id: number
	descripcion: string
	/** Negativa: se quitó del pedido después de enviarlo. */
	cantidad: number
	observacion: string | null
}

export interface Comanda {
	id: number
	id_pedido: number
	/** 1 el primer envío; desde 2 son adiciones. */
	numero: number
	id_ubicacion: number | null
	id_ubicacion_tipo: number | null
	ubicacion: string
	/** Bar, Cocina… null = productos de familias sin estación (o el ERP no tiene estaciones). */
	estacion?: string | null
	cliente: string | null
	estado: EstadoComanda
	creada: string
	actualizada: string
	detalles: DetalleComanda[]
}

/** «2 × 7701 - Hamburguesa» → «Hamburguesa»: la cocina no necesita el código. */
export const sinCodigo = (descripcion: string) => descripcion.replace(/^[^\s-]+\s+-\s+/, "")

export const cantidadLegible = (cantidad: number) => Math.abs(cantidad).toLocaleString("es-CO", { maximumFractionDigits: 3 })

/** Lo enviado se lleva por producto y nota, igual que en el ERP. */
export const claveDeLinea = (idProducto: number, nota: string | null | undefined) => `${idProducto}|${(nota ?? "").trim()}`

/** Cuántas líneas cambiaron desde el último envío: lo que tiene el pedido contra lo que ya está en la comanda. */
export function lineasPorEnviar(productos: { id_producto: number; concepto: string; cantidad: number }[], enviado: Record<string, number>): number {
	const actual: Record<string, number> = {}
	for (const p of productos) {
		const clave = claveDeLinea(p.id_producto, p.concepto)
		actual[clave] = (actual[clave] || 0) + p.cantidad
	}
	let cambios = 0
	for (const clave of Array.from(new Set(Object.keys(actual).concat(Object.keys(enviado))))) {
		if (Math.abs((actual[clave] || 0) - (enviado[clave] || 0)) > 0.00001) cambios++
	}
	return cambios
}

// --- ERP ---

/** Manda a preparar lo nuevo del pedido. La clave evita que un toque repetido cree dos comandas. */
export async function enviarComanda(idPedido: number): Promise<{ comandas: Comanda[]; enviado: Record<string, number> }> {
	const clave = `${idPedido}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
	const { data } = await apiClient.post("/pos/comandas", { id_pedido: idPedido, clave })
	return {
		// Con estaciones, una comanda por estación. Un ERP sin estaciones manda solo una
		comandas: data.data.comandas ?? [data.data],
		enviado: Array.isArray(data.data.enviado) ? {} : data.data.enviado,
	}
}

// --- Estaciones (Bar, Cocina…): las configura quien administra la empresa ---

export interface Estacion {
	id?: number
	nombre: string
	familias: number[]
	/** Recibe lo de las familias sin estación. Una sola por empresa. */
	principal?: boolean
}

export interface ConfigEstaciones {
	estaciones: Estacion[]
	familias: { id: number; codigo: string; nombre: string }[]
	puede_configurar: boolean
	/** Semáforo: amarillo desde «aviso» minutos, rojo desde «demora». Un ERP sin actualizar no lo manda. */
	tiempos?: Tiempos
}

export interface Tiempos { aviso: number; demora: number }

export const TIEMPOS_POR_DEFECTO: Tiempos = { aviso: 10, demora: 20 }

export async function leerEstaciones(): Promise<ConfigEstaciones> {
	const { data } = await apiClient.get("/pos/comandas/estaciones", { sinAviso: true } as object)
	return data.data
}

export async function guardarEstaciones(estaciones: Estacion[], tiempos?: Tiempos): Promise<ConfigEstaciones> {
	const { data } = await apiClient.put("/pos/comandas/estaciones", {
		estaciones: estaciones.map(e => ({ nombre: e.nombre.trim(), familias: e.familias, principal: !!e.principal })),
		...(tiempos ? { tiempos } : {}),
	})
	return data.data
}

/** Para filtrar: la comanda sin estación cuenta como "". */
export const claveEstacion = (comanda: Comanda) => comanda.estacion ?? ""

export async function comandasVigentes(): Promise<Comanda[]> {
	const { data } = await apiClient.get("/pos/comandas", { sinAvisoDeConexion: true } as object)
	return data.data ?? []
}

export async function cambiarEstado(id: number, estado: EstadoComanda): Promise<Comanda> {
	const { data } = await apiClient.put(`/pos/comandas/${id}/estado`, { estado })
	return data.data
}

/** Lo que ya está en la comanda de un pedido. null si el ERP todavía no tiene comandas o no respondió. */
export async function enviadoDelPedido(idPedido: number): Promise<Record<string, number> | null> {
	try {
		const { data } = await apiClient.get(`/pos/comandas/pedido/${idPedido}`, { sinAviso: true, sinAvisoDeConexion: true } as object)
		// PHP manda [] cuando no hay nada
		return Array.isArray(data.data.enviado) ? {} : data.data.enviado
	} catch {
		return null
	}
}

/** Si esta caja usa comanda e imprime al enviar. Se guarda en el equipo. */
export interface ComandaEnCaja {
	usar: boolean | null
	imprimir: boolean
}
const CLAVE_CAJA = "pos-comanda-caja"
export function leerComandaEnCaja(): ComandaEnCaja {
	try {
		return { usar: null, imprimir: false, ...JSON.parse(localStorage.getItem(CLAVE_CAJA) || "{}") }
	} catch {
		return { usar: null, imprimir: false }
	}
}
export const guardarComandaEnCaja = (valor: ComandaEnCaja) => localStorage.setItem(CLAVE_CAJA, JSON.stringify(valor))

// --- Preferencias de este equipo ---

export interface Preferencias {
	/** Imprimir el tiquete apenas llega o se envía una comanda. */
	imprimir: boolean
	/** Tipos de ubicación que atiende esta pantalla. Vacío = todos. 0 = Mostrador (sin ubicación). */
	tipos: number[]
	/** Estaciones que atiende esta pantalla, por nombre. Vacío = todas. "" = lo que no tiene estación. */
	estaciones: string[]
	sonido: boolean
}

const CLAVE = "pos-comanda-preferencias"
const POR_DEFECTO: Preferencias = { imprimir: false, tipos: [], estaciones: [], sonido: true }

export function leerPreferencias(): Preferencias {
	try {
		return { ...POR_DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE) || "{}") }
	} catch {
		return POR_DEFECTO
	}
}

export function guardarPreferencias(preferencias: Preferencias) {
	localStorage.setItem(CLAVE, JSON.stringify(preferencias))
}

/** Si esta pantalla atiende la comanda, según los tipos de ubicación y las estaciones elegidas. */
export const leCorresponde = (comanda: Comanda, tipos: number[], estaciones: string[] = []) =>
	(tipos.length === 0 || tipos.includes(comanda.id_ubicacion ? comanda.id_ubicacion_tipo ?? -1 : 0)) &&
	(estaciones.length === 0 || estaciones.includes(claveEstacion(comanda)))

// --- Tiquete ---

const escapar = (texto: string) => texto.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!))

/**
 * Imprime el tiquete de 80 mm desde un marco oculto: no abre ventanas.
 * Con Chrome abierto con --kiosk-printing sale directo a la impresora, sin preguntar.
 */
/** Varias comandas (una por estación): se espacian para que el navegador no pise un tiquete con otro. */
export function imprimirComandas(comandas: Comanda[]) {
	comandas.forEach((comanda, i) => setTimeout(() => imprimirComanda(comanda), i * 1500))
}

export function imprimirComanda(comanda: Comanda) {
	const hora = new Date(comanda.creada).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })
	const lineas = comanda.detalles.map(d => `
		<div class="linea${d.cantidad < 0 ? " quitar" : ""}">
			<b>${d.cantidad < 0 ? "QUITAR " : ""}${cantidadLegible(d.cantidad)} ×</b> ${escapar(sinCodigo(d.descripcion))}
			${d.observacion ? `<div class="nota">→ ${escapar(d.observacion)}</div>` : ""}
		</div>`).join("")

	const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Comanda</title><style>
		@page { size: 80mm auto; margin: 3mm; }
		* { box-sizing: border-box; }
		body { margin: 0; width: 74mm; font-family: Arial, Helvetica, sans-serif; color: #000; }
		.lugar { font-size: 22px; font-weight: 800; text-align: center; }
		.estacion { margin-bottom: 2px; font-size: 13px; font-weight: 800; letter-spacing: 2px; text-align: center; text-transform: uppercase; }
		.adicion { margin: 4px 0; padding: 2px; border: 2px solid #000; text-align: center; font-size: 15px; font-weight: 800; }
		.datos { display: flex; justify-content: space-between; font-size: 12px; border-bottom: 1px dashed #000; padding: 4px 0; margin-bottom: 6px; }
		.linea { font-size: 16px; padding: 4px 0; border-bottom: 1px dotted #999; }
		.quitar { text-decoration: line-through; }
		.quitar b { text-decoration: none; }
		.nota { font-size: 14px; font-weight: 700; padding-left: 10px; }
		.pie { font-size: 11px; text-align: center; margin-top: 8px; }
	</style></head><body>
		${comanda.estacion ? `<div class="estacion">${escapar(comanda.estacion)}</div>` : ""}
		<div class="lugar">${escapar(comanda.ubicacion)}</div>
		${comanda.numero > 1 ? `<div class="adicion">ADICIÓN ${comanda.numero - 1}</div>` : ""}
		<div class="datos"><span>Pedido #${comanda.id_pedido}</span><span>${hora}</span></div>
		${comanda.cliente ? `<div class="datos"><span>${escapar(comanda.cliente)}</span></div>` : ""}
		${lineas}
		<div class="pie">Comanda ${comanda.id}</div>
	</body></html>`

	const marco = document.createElement("iframe")
	marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden"
	document.body.appendChild(marco)
	const documento = marco.contentDocument!
	documento.open()
	documento.write(html)
	documento.close()

	setTimeout(() => {
		marco.contentWindow?.focus()
		marco.contentWindow?.print()
		setTimeout(() => marco.remove(), 60000)
	}, 150)
}

// --- Sonido ---

let audio: AudioContext | null = null

/** Dos tonos ascendentes: se distingue del pitido del lector. */
export function sonarComanda() {
	try {
		audio ??= new AudioContext()
		;[[660, 0], [880, 0.16]].forEach(([frecuencia, espera]) => {
			const oscilador = audio!.createOscillator()
			const volumen = audio!.createGain()
			const inicio = audio!.currentTime + espera
			oscilador.frequency.value = frecuencia
			volumen.gain.setValueAtTime(0.15, inicio)
			volumen.gain.exponentialRampToValueAtTime(0.001, inicio + 0.3)
			oscilador.connect(volumen).connect(audio!.destination)
			oscilador.start(inicio)
			oscilador.stop(inicio + 0.3)
		})
	} catch {
		// Sin sonido la pantalla igual muestra la comanda
	}
}

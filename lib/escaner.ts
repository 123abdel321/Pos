import apiClient from "@/app/api/apiClient"
import type { Producto } from "@/types/producto"
import { buscarEnCatalogo, normalizar, type Catalogo } from "@/lib/catalogo"
import { codigosDelPlu, leerEtiqueta } from "@/lib/balanza"

export type Lectura =
	| { tipo: "producto"; producto: Producto; cantidad: number }
	| { tipo: "varios"; texto: string }
	| { tipo: "nada"; mensaje: string }

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

async function consultar(params: object): Promise<Producto[]> {
	const { data } = await apiClient.get("/producto/combo-producto", { params })
	const lista = data.data ?? data
	return Array.isArray(lista) ? lista : []
}

/** El mismo código puede venir de 12 dígitos o de 13 con un cero adelante, según el lector. */
function variantes(codigo: string): string[] {
	if (/^0\d{12}$/.test(codigo)) return [codigo, codigo.slice(1)]
	if (/^\d{12}$/.test(codigo)) return [codigo, "0" + codigo]
	return [codigo]
}

/**
 * Lo que se escaneó o se escribió antes de Enter. "3*codigo" son 3 unidades.
 * Primero el código exacto; si no es un código de barras, también vale un nombre que dé un solo producto.
 */
export async function leer(texto: string, bodegaId: number, cargados: Producto[], catalogo: Catalogo | null = null): Promise<Lectura> {
	const partes = texto.match(/^(\d{1,4}(?:[.,]\d{1,3})?)\s*\*\s*(.+)$/)
	const cantidad = partes ? Number(partes[1].replace(",", ".")) : 1
	const codigo = (partes ? partes[2] : texto).trim()

	if (!cantidad) return { tipo: "nada", mensaje: "La cantidad debe ser mayor que cero" }

	// Etiqueta de balanza: el producto va por su PLU y la cantidad sale del peso o del precio impreso
	const etiqueta = !partes ? leerEtiqueta(codigo) : null
	if (etiqueta) return leerDeBalanza(etiqueta, bodegaId, cargados, catalogo)

	const codigos = variantes(codigo)
	const conCodigo = (lista: Producto[]) => lista.find(p => codigos.some(c => igual(p.codigo, c)))

	const cargado = conCodigo(cargados)
	if (cargado) return { tipo: "producto", producto: cargado, cantidad }

	// Con el catálogo en el equipo no se espera al servidor. Si no está, se pregunta igual: pudo crearse hace un momento
	const enCatalogo = catalogo && codigos.map(c => catalogo.porCodigo.get(normalizar(c))).find(Boolean)
	if (enCatalogo) return { tipo: "producto", producto: enCatalogo, cantidad }

	const esDeBarras = /^\d{8,14}$/.test(codigo)

	if (!esDeBarras && catalogo) {
		const parecidos = buscarEnCatalogo(catalogo, codigo)
		if (parecidos.length === 1) return { tipo: "producto", producto: parecidos[0], cantidad }
		if (parecidos.length > 1) return { tipo: "varios", texto: codigo }
	}

	for (const c of codigos) {
		const producto = conCodigo(await consultar({ codigo: c, id_bodega: bodegaId }))
		if (producto) return { tipo: "producto", producto, cantidad }
	}

	if (!esDeBarras && !catalogo) {
		const parecidos = await consultar({ search: codigo, id_bodega: bodegaId })
		if (parecidos.length === 1) return { tipo: "producto", producto: parecidos[0], cantidad }
		if (parecidos.length > 1) return { tipo: "varios", texto: codigo }
	}

	for (const c of codigos) {
		const enOtra = conCodigo(await consultar({ codigo: c }))
		if (enOtra) return { tipo: "nada", mensaje: `${enOtra.nombre} existe, pero no está en esta bodega` }
	}

	return { tipo: "nada", mensaje: `No hay ningún producto activo con el código ${codigo}` }
}

async function leerDeBalanza(
	etiqueta: NonNullable<ReturnType<typeof leerEtiqueta>>,
	bodegaId: number,
	cargados: Producto[],
	catalogo: Catalogo | null,
): Promise<Lectura> {
	const codigos = codigosDelPlu(etiqueta.plu)
	const conCodigo = (lista: Producto[]) => lista.find(p => codigos.some(c => igual(p.codigo, c)))

	let producto = conCodigo(cargados)
		?? (catalogo ? codigos.map(c => catalogo.porCodigo.get(normalizar(c))).find(Boolean) : undefined)
	for (const c of codigos) {
		if (producto) break
		producto = conCodigo(await consultar({ codigo: c, id_bodega: bodegaId }))
	}
	if (!producto) return { tipo: "nada", mensaje: `Etiqueta de balanza: no hay ningún producto con el código ${etiqueta.plu}` }

	if (etiqueta.tipo === "peso") return { tipo: "producto", producto, cantidad: etiqueta.valor }

	// Precio impreso: la cantidad es lo que alcanza con ese precio
	const precio = Number(producto.precio)
	if (!precio) return { tipo: "nada", mensaje: `${producto.nombre} no tiene precio: no se puede sacar el peso de la etiqueta` }
	return { tipo: "producto", producto, cantidad: Math.round(etiqueta.valor / precio * 1000) / 1000 }
}

let audio: AudioContext | null = null

/** Para enterarse sin mirar la pantalla: un pitido corto al agregar, dos graves si no se encontró. */
export function sonar(bien: boolean) {
	try {
		audio ??= new AudioContext()
		const tonos = bien ? [[1200, 0]] : [[280, 0], [280, 0.18]]

		for (const [frecuencia, espera] of tonos) {
			const oscilador = audio.createOscillator()
			const volumen = audio.createGain()
			const inicio = audio.currentTime + espera
			oscilador.frequency.value = frecuencia
			volumen.gain.value = 0.08
			oscilador.connect(volumen).connect(audio.destination)
			oscilador.start(inicio)
			oscilador.stop(inicio + (bien ? 0.07 : 0.13))
		}
	} catch {
		// Sin sonido también se puede vender
	}
}

import apiClient from "@/app/api/apiClient"
import type { Familia, Producto } from "@/types/producto"

/**
 * Catálogo de la bodega guardado en este equipo (IndexedDB).
 *
 * Al entrar se muestra lo guardado de una vez y después se pide al ERP solo lo que cambió.
 * Una vez cada 12 horas se baja completo, para sacar lo que se quitó de la bodega.
 */

export interface FamiliaCatalogo extends Familia {
	cuenta_venta_iva: { id: number; impuesto: { porcentaje: string } | null } | null
	cuenta_venta_retencion: { id: number; impuesto: { porcentaje: string; base: string } | null } | null
	cuenta_venta_descuento: { id: number } | null
}

interface ProductoCatalogo {
	id: number
	codigo: string
	nombre: string
	precio: string
	imagen: string | null
	id_familia: number | null
	existencias: number
}

export interface Guardado {
	version: 1
	/** El `ahora` del ERP en la última actualización: la siguiente pide lo cambiado desde ahí. */
	desde: string
	/** Cuándo se bajó completo, en milisegundos de este equipo. */
	completoEn: number
	productos: ProductoCatalogo[]
	familias: FamiliaCatalogo[]
}

const VERSION = 1
const COMPLETO_CADA = 12 * 60 * 60 * 1000

/** El ERP no tiene /pos/catalogo todavía: el POS sigue buscando en el servidor. */
export class SinCatalogo extends Error {}

// --- Guardado en el equipo ---

const BASE = "pos-catalogo"
const TABLA = "catalogos"

function abrir(): Promise<IDBDatabase> {
	return new Promise((resolver, fallar) => {
		const pedido = indexedDB.open(BASE, 1)
		pedido.onupgradeneeded = () => pedido.result.createObjectStore(TABLA)
		pedido.onsuccess = () => resolver(pedido.result)
		pedido.onerror = () => fallar(pedido.error)
	})
}

async function usar<T>(modo: IDBTransactionMode, accion: (tabla: IDBObjectStore) => IDBRequest): Promise<T> {
	const base = await abrir()
	try {
		return await new Promise<T>((resolver, fallar) => {
			const pedido = accion(base.transaction(TABLA, modo).objectStore(TABLA))
			pedido.onsuccess = () => resolver(pedido.result as T)
			pedido.onerror = () => fallar(pedido.error)
		})
	} finally {
		base.close()
	}
}

export const claveCatalogo = (empresa: number, bodega: number) => `${empresa}-${bodega}`

export async function leerGuardado(clave: string): Promise<Guardado | null> {
	try {
		const guardado = await usar<Guardado | undefined>("readonly", tabla => tabla.get(clave))
		return guardado?.version === VERSION ? guardado : null
	} catch {
		// Navegador en modo privado o sin espacio: se trabaja con lo que llegue del ERP
		return null
	}
}

async function guardar(clave: string, catalogo: Guardado) {
	try {
		await usar("readwrite", tabla => tabla.put(catalogo, clave))
	} catch {
		// Queda en memoria mientras el POS esté abierto
	}
}

// --- Actualización desde el ERP ---

/** Trae del ERP lo nuevo (o todo, si toca) y lo deja guardado. `cambio` dice si hay algo distinto que mostrar. */
export async function actualizarCatalogo(clave: string, idBodega: number, previo: Guardado | null): Promise<{ guardado: Guardado; cambio: boolean }> {
	const completo = !previo || Date.now() - previo.completoEn > COMPLETO_CADA
	const desde = completo ? undefined : previo.desde

	const productos = new Map((completo ? [] : previo.productos).map(p => [p.id, p]))
	let familias = completo ? [] : previo.familias
	let ahora = ""
	let despuesDe = 0
	let recibidos = 0

	do {
		let data
		try {
			({ data } = await apiClient.get("/pos/catalogo", {
				params: { id_bodega: idBodega, desde, despues_de: despuesDe || undefined },
				sinAviso: true,
				sinAvisoDeConexion: true,
			} as object))
		} catch (error: any) {
			if (error.response?.status === 404 || error.response?.status === 405) throw new SinCatalogo()
			throw error
		}

		const parte = data.data
		if (!despuesDe) {
			ahora = parte.ahora
			if (parte.familias && JSON.stringify(parte.familias) !== JSON.stringify(familias)) {
				familias = parte.familias
				recibidos++
			}
			for (const id of parte.quitados ?? []) if (productos.delete(id)) recibidos++
		}
		for (const producto of parte.productos) productos.set(producto.id, producto)
		recibidos += parte.productos.length
		despuesDe = parte.siguiente ?? 0
	} while (despuesDe)

	const nuevo: Guardado = {
		version: VERSION,
		desde: ahora,
		completoEn: completo ? Date.now() : previo!.completoEn,
		productos: Array.from(productos.values()),
		familias,
	}

	await guardar(clave, nuevo)
	return { guardado: nuevo, cambio: completo || recibidos > 0 }
}

// --- Para mostrar y buscar ---

/** Sin tildes ni mayúsculas: «cafe» encuentra «Café». */
export const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()

export interface Catalogo {
	productos: Producto[]
	familias: FamiliaCatalogo[]
	/** Texto normalizado de cada producto, en el mismo orden. */
	indice: string[]
	porCodigo: Map<string, Producto>
}

const SIN_FAMILIA: Familia = { id: 0, codigo: "", nombre: "", text: "" }

/** El producto con la misma forma que devuelve combo-producto: el resto del POS no cambia. */
export function armarCatalogo(guardado: Guardado, idBodega: number): Catalogo {
	const familias = new Map(guardado.familias.map(f => [f.id, f]))

	const productos = guardado.productos
		.map((p): Producto => ({
			id: p.id,
			codigo: p.codigo,
			nombre: p.nombre,
			precio: String(p.precio),
			precio_inicial: String(p.precio),
			text: `${p.codigo} - ${p.nombre}`,
			imagen: p.imagen,
			familia: (p.id_familia && familias.get(p.id_familia)) || SIN_FAMILIA,
			inventarios: [{ id: 0, id_producto: p.id, id_bodega: idBodega, cantidad: String(p.existencias) }],
		}))
		.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))

	return {
		productos,
		familias: guardado.familias,
		indice: productos.map(p => normalizar(`${p.codigo} ${p.nombre}`)),
		porCodigo: new Map(productos.map(p => [normalizar(p.codigo), p])),
	}
}

/**
 * Busca por código o por nombre, con todas las palabras en cualquier orden.
 * Primero el código exacto, luego los que empiezan igual y después el resto.
 */
export function buscarEnCatalogo(catalogo: Catalogo, texto: string, idFamilia: number | null = null): Producto[] {
	const consulta = normalizar(texto)
	const palabras = consulta.split(/\s+/).filter(Boolean)
	const resultado: { producto: Producto; puesto: number }[] = []

	catalogo.productos.forEach((producto, i) => {
		if (idFamilia !== null && producto.familia.id !== idFamilia) return
		if (!palabras.every(palabra => catalogo.indice[i].includes(palabra))) return

		let puesto = 3
		if (consulta) {
			const codigo = normalizar(producto.codigo)
			if (codigo === consulta) puesto = 0
			else if (codigo.startsWith(consulta)) puesto = 1
			else if (normalizar(producto.nombre).startsWith(consulta)) puesto = 2
		}
		resultado.push({ producto, puesto })
	})

	// sort es estable: dentro de cada puesto sigue el orden alfabético
	return resultado.sort((a, b) => a.puesto - b.puesto).map(r => r.producto)
}

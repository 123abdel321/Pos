import apiClient from "@/app/api/apiClient"
import type { Product } from "@/app/page"

/**
 * Modificadores: al agregar un producto de ciertas familias, el POS pregunta el término, qué quitarle o qué
 * adicionarle. Las opciones sin producto van como observación de la línea (la cocina la ve en la comanda);
 * las que tienen un producto del ERP se agregan como otra línea, con su precio e impuestos.
 */

export interface OpcionModificador {
	nombre: string
	id_producto: number | null
	/** El producto de la adición, con la forma del catálogo. null = la opción es solo observación. */
	producto: (Product & { id: number }) | null
	/** Viene marcada al abrir el menú (casi todos piden arroz): solo se toca lo que cambia. */
	defecto?: boolean
	/** «No hay hoy»: la fecha (AAAA-MM-DD) en que se marcó. De un día anterior ya no cuenta. */
	agotado_el?: string | null
}

export interface ProductoDelGrupo { id: number; codigo: string; nombre: string }

export interface GrupoModificador {
	id?: number
	nombre: string
	familias: number[]
	/** Productos puntuales (Menú #1), además de las familias. */
	productos: ProductoDelGrupo[]
	obligatorio: boolean
	multiple: boolean
	opciones: OpcionModificador[]
}

export interface ConfigModificadores {
	grupos: GrupoModificador[]
	familias: { id: number; codigo: string; nombre: string }[]
	puede_configurar: boolean
}

/** Lo elegido en el modal: la observación para la línea y las adiciones a agregar. */
export interface Eleccion {
	observacion: string
	adiciones: (Product & { id: number })[]
}

const CLAVE = "pos-modificadores"

/** Lo último que llegó del ERP, para seguir preguntando sin internet. */
export function modificadoresGuardados(): GrupoModificador[] {
	try {
		const guardado = JSON.parse(localStorage.getItem(CLAVE) || "[]")
		return Array.isArray(guardado) ? guardado : []
	} catch {
		return []
	}
}

export async function leerModificadores(): Promise<ConfigModificadores> {
	const { data } = await apiClient.get("/pos/modificadores", { sinAviso: true } as object)
	try { localStorage.setItem(CLAVE, JSON.stringify(data.data.grupos)) } catch { /* sin espacio: se pide otra vez */ }
	return data.data
}

export async function guardarModificadores(grupos: GrupoModificador[]): Promise<ConfigModificadores> {
	const { data } = await apiClient.put("/pos/modificadores", {
		grupos: grupos.map(g => ({
			nombre: g.nombre.trim(),
			familias: g.familias,
			productos: g.productos.map(p => p.id),
			obligatorio: g.obligatorio,
			multiple: g.multiple,
			opciones: g.opciones.map(o => ({ nombre: o.nombre.trim(), id_producto: o.id_producto, defecto: !!o.defecto })),
		})),
	})
	try { localStorage.setItem(CLAVE, JSON.stringify(data.data.grupos)) } catch { /* sin espacio */ }
	return data.data
}

/** Los grupos que se preguntan para este producto: los suyos y los de su familia, en el orden configurado. */
export const gruposDelProducto = (grupos: GrupoModificador[], producto: { id: number; familia?: { id?: number } | null }) =>
	grupos.filter(g =>
		(g.productos ?? []).some(p => p.id === producto.id)
		|| (!!producto.familia?.id && g.familias.includes(producto.familia.id)))

/** Fecha de hoy en este equipo, como la guarda el ERP (AAAA-MM-DD). */
export const hoy = () => new Date().toLocaleDateString("en-CA")

export const agotada = (opcion: OpcionModificador) => !!opcion.agotado_el && opcion.agotado_el >= hoy()

/** Marca o quita «No hay hoy» en una opción. Devuelve la configuración nueva. */
export async function marcarHoy(idGrupo: number, opcion: string, hay: boolean): Promise<ConfigModificadores> {
	const { data } = await apiClient.put(`/pos/modificadores/${idGrupo}/hoy`, { opcion, hay })
	try { localStorage.setItem(CLAVE, JSON.stringify(data.data.grupos)) } catch { /* sin espacio */ }
	return data.data
}

/** Lo que cabe en la observación de una línea (fac_pedido_detalles y fac_venta_detalles: 200). */
export const MAX_OBSERVACION = 200

const PREFIJO_ADICION = "Adición de "

/**
 * Observación de una adición: a qué producto pertenece. El ERP la reconoce por este comienzo para mandarla
 * a la misma estación del producto, y el POS para moverla con él (cantidad, quitar).
 */
export const paraProducto = (nombre: string) => `${PREFIJO_ADICION}${nombre}`.slice(0, MAX_OBSERVACION)

export const esAdicion = (concepto: string | null | undefined) => !!concepto?.startsWith(PREFIJO_ADICION)

/** Las adiciones de la línea en esa posición: las que la siguen, pegadas. */
export function adicionesDe<T extends { concepto?: string | null }>(lineas: T[], indice: number): number[] {
	if (indice < 0 || esAdicion(lineas[indice]?.concepto)) return []
	const indices: number[] = []
	for (let k = indice + 1; k < lineas.length && esAdicion(lineas[k].concepto); k++) indices.push(k)
	return indices
}

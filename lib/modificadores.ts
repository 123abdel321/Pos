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
}

export interface GrupoModificador {
	id?: number
	nombre: string
	familias: number[]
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
			obligatorio: g.obligatorio,
			multiple: g.multiple,
			opciones: g.opciones.map(o => ({ nombre: o.nombre.trim(), id_producto: o.id_producto })),
		})),
	})
	try { localStorage.setItem(CLAVE, JSON.stringify(data.data.grupos)) } catch { /* sin espacio */ }
	return data.data
}

export const gruposDeFamilia = (grupos: GrupoModificador[], idFamilia: number | undefined) =>
	idFamilia ? grupos.filter(g => g.familias.includes(idFamilia)) : []

/** Observación de una adición: a qué producto pertenece, para que la cocina sepa dónde va. */
export const paraProducto = (nombre: string) => `para ${nombre}`

import { useCallback, useEffect, useState } from "react"
import apiClient from "@/app/api/apiClient"

export interface MovimientoCaja {
	id: number
	tipo: "entrada" | "salida"
	valor: number
	concepto: string
	fecha: string
	usuario: string | null
}

export interface ResumenCaja {
	ventas: number
	total_ventas: number
	propinas: number
	/** id y devuelto no vienen en las cajas cerradas antes del cuadre por medio de pago. */
	formas: { id?: number; nombre: string; valor: number; ventas: number; devuelto?: number; efectivo: boolean }[]
	efectivo: number
	devoluciones: number
	total_devoluciones: number
	devoluciones_efectivo: number
	entradas: number
	salidas: number
	esperado: number
}

export interface MedioContado {
	id: number
	nombre: string
	esperado: number
	contado: number | null
	diferencia: number | null
}

export interface TurnoCaja {
	id: number
	id_usuario: number
	usuario: string
	bodega: string | null
	base: number
	abierta: boolean
	abierto_at: string
	cerrado_at: string | null
	cerrado_por: string | null
	movimientos: MovimientoCaja[]
	/** De una caja abierta solo le llega a quien administra: el cajero cuenta a ciegas. */
	resumen: ResumenCaja | null
	contado: number | null
	diferencia: number | null
	/** Cuadre de los medios distintos al efectivo. contado null = no se contó. */
	otros_medios?: MedioContado[] | null
	/** De una caja abierta: qué medios contar al cerrar, sin valores. */
	medios_a_contar?: { id: number; nombre: string; ventas: number }[]
	observacion: string | null
	avisos: string[]
}

export interface EstadoCaja {
	/** false: la empresa todavía no tiene la caja y se cobra sin ella. */
	activa: boolean
	administra: boolean
	turno: TurnoCaja | null
}

/** La caja abierta del cajero. Es null mientras no se sepa: ahí decide el ERP al cobrar. */
export function useCaja() {
	const [caja, setCaja] = useState<EstadoCaja | null>(null)

	const actualizar = useCallback(async () => {
		try {
			const { data } = await apiClient.get("/pos/caja", { sinAviso: true, sinAvisoDeConexion: true } as object)
			setCaja(data.data)
			return data.data as EstadoCaja
		} catch (error: any) {
			// Un ERP sin actualizar no conoce la ruta
			if (error.response?.status === 404) setCaja({ activa: false, administra: false, turno: null })
			return null
		}
	}, [])

	useEffect(() => { actualizar() }, [actualizar])

	const ponerTurno = useCallback((turno: TurnoCaja | null) => {
		setCaja(actual => actual && { ...actual, turno })
	}, [])

	return { caja, actualizar, ponerTurno }
}

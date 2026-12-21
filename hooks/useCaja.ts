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
	formas: { nombre: string; valor: number; ventas: number; efectivo: boolean }[]
	efectivo: number
	devoluciones: number
	total_devoluciones: number
	devoluciones_efectivo: number
	entradas: number
	salidas: number
	esperado: number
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

import { useEffect, useState } from "react"
import apiClient from "@/app/api/apiClient"
import type { Ubicacion } from "@/types/ubicacion"

const porNombre = new Intl.Collator("es", { numeric: true, sensitivity: "base" })

/**
 * Mesas, barras y demás ubicaciones del ERP, ordenadas como se leen («Mesa 2» antes que «Mesa 10»).
 * Una tienda sin ubicaciones recibe la lista vacía: el POS queda solo con Mostrador.
 */
export function useUbicaciones(activo: boolean) {
	const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([])
	const [cargando, setCargando] = useState(true)

	useEffect(() => {
		if (!activo) return
		let vigente = true

		const cargar = async () => {
			let lista: Ubicacion[] = []
			try {
				const { data } = await apiClient.get("/pos/ubicaciones", { sinAviso: true, sinAvisoDeConexion: true } as object)
				lista = data.data ?? []
			} catch (error: any) {
				// ERP sin actualizar: el combo de antes, que trae hasta 40
				if (error.response?.status !== 404) return
				try {
					const { data } = await apiClient.get("/ubicaciones-combo-general", { sinAviso: true } as object)
					lista = data.data ?? []
				} catch {
					return
				}
			}
			if (!vigente) return
			setUbicaciones([...lista].sort((a, b) =>
				porNombre.compare(a.tipo?.nombre ?? "", b.tipo?.nombre ?? "") || porNombre.compare(a.nombre, b.nombre)))
		}

		cargar().finally(() => { if (vigente) setCargando(false) })
		return () => { vigente = false }
	}, [activo])

	return { ubicaciones, cargando }
}

/** Vuelve a dibujar cada minuto: para los «hace 12 min». */
export function useMinuto() {
	const [ahora, setAhora] = useState(() => Date.now())
	useEffect(() => {
		const intervalo = setInterval(() => setAhora(Date.now()), 60000)
		return () => clearInterval(intervalo)
	}, [])
	return ahora
}

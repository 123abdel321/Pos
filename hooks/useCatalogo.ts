import { useCallback, useEffect, useRef, useState } from "react"
import { actualizarCatalogo, armarCatalogo, claveCatalogo, leerGuardado, SinCatalogo, type Catalogo, type Guardado } from "@/lib/catalogo"

/** Cada cuánto se revisa si cambió algo en el ERP mientras el POS está abierto. */
const REVISAR_CADA = 3 * 60 * 1000
/** Las existencias cambian con cada venta: tras una se espera un poco por si vienen varias. */
const ESPERA_TRAS_CAMBIO = 4000

/** Para pedir que se actualice desde cualquier parte del POS, por ejemplo tras cobrar. */
export const EVENTO_CATALOGO = "pos:catalogo-cambio"
export const avisarCambioDeCatalogo = () => window.dispatchEvent(new Event(EVENTO_CATALOGO))

export type EstadoCatalogo =
	/** Todavía no hay nada que mostrar. */
	| "cargando"
	/** En el equipo: buscar y escanear no esperan al servidor. */
	| "local"
	/** El ERP no tiene catálogo para el POS, o no se pudo bajar la primera vez: se busca en el servidor como antes. */
	| "servidor"

export function useCatalogo(idEmpresa: number | null, idBodega: number | null) {
	const [catalogo, setCatalogo] = useState<Catalogo | null>(null)
	const [estado, setEstado] = useState<EstadoCatalogo>("cargando")
	const [actualizando, setActualizando] = useState(false)

	const guardado = useRef<Guardado | null>(null)
	const enCurso = useRef<Promise<void> | null>(null)
	const vigente = useRef("")

	const actualizar = useCallback(async () => {
		if (!idEmpresa || !idBodega) return
		if (enCurso.current) return enCurso.current

		const clave = claveCatalogo(idEmpresa, idBodega)
		const tarea = (async () => {
			setActualizando(true)
			try {
				const { guardado: nuevo, cambio } = await actualizarCatalogo(clave, idBodega, guardado.current)
				if (vigente.current !== clave) return
				guardado.current = nuevo
				if (cambio) setCatalogo(armarCatalogo(nuevo, idBodega))
				setEstado("local")
			} catch (error) {
				if (vigente.current !== clave) return
				// Con lo guardado se sigue vendiendo; sin nada, se busca en el servidor
				if (error instanceof SinCatalogo || !guardado.current) setEstado("servidor")
			} finally {
				setActualizando(false)
				enCurso.current = null
			}
		})()

		enCurso.current = tarea
		return tarea
	}, [idEmpresa, idBodega])

	// Al cambiar de bodega: lo guardado de una vez, y después lo nuevo
	useEffect(() => {
		if (!idEmpresa || !idBodega) return
		const clave = claveCatalogo(idEmpresa, idBodega)
		vigente.current = clave
		guardado.current = null
		enCurso.current = null
		setCatalogo(null)
		setEstado("cargando")

		leerGuardado(clave).then(previo => {
			if (vigente.current !== clave) return
			if (previo) {
				guardado.current = previo
				setCatalogo(armarCatalogo(previo, idBodega))
				setEstado("local")
			}
			actualizar()
		})
	}, [idEmpresa, idBodega, actualizar])

	// Mientras está abierto: cada tanto, al volver a la pestaña y cuando alguien avisa un cambio
	useEffect(() => {
		let espera: ReturnType<typeof setTimeout> | undefined
		const pronto = () => {
			clearTimeout(espera)
			espera = setTimeout(actualizar, ESPERA_TRAS_CAMBIO)
		}
		const alVolver = () => { if (document.visibilityState === "visible") actualizar() }

		const intervalo = setInterval(actualizar, REVISAR_CADA)
		window.addEventListener(EVENTO_CATALOGO, pronto)
		document.addEventListener("visibilitychange", alVolver)
		return () => {
			clearInterval(intervalo)
			clearTimeout(espera)
			window.removeEventListener(EVENTO_CATALOGO, pronto)
			document.removeEventListener("visibilitychange", alVolver)
		}
	}, [actualizar])

	return { catalogo, estado, actualizando, actualizar }
}

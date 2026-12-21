import { useCallback, useEffect, useRef, useState } from "react"
import apiClient from "@/app/api/apiClient"
import { textoDeError } from "@/lib/avisar"
import { fechaDeHoy } from "@/lib/pedidos"
import type { BackendPedido, Order } from "@/app/page"

const REINTENTO = 8000

interface Opciones {
	/** Empresa: los pedidos sin enviar de una no se mezclan con los de otra. */
	clave: string | null
	/** completo = no hay cambios más nuevos esperando, así que valen los totales del ERP. */
	onGuardado: (id: string, pedido: BackendPedido, completo: boolean) => void
	/** Pedidos que quedaron sin enviar al cerrar o recargar el POS. */
	onRestaurar: (pedidos: Order[]) => void
	onRechazado: () => void
}

/**
 * Guarda los pedidos en el ERP de a un envío por pedido y siempre la última versión.
 * Sin conexión quedan en este equipo y se envían solos cuando vuelve.
 */
export function useColaPedidos({ clave, onGuardado, onRestaurar, onRechazado }: Opciones) {
	const cola = useRef(new Map<string, Order>())
	const enviando = useRef(new Map<string, Promise<void>>())
	const idsErp = useRef(new Map<string, number>())
	const rechazados = useRef(new Map<string, string>())
	const opciones = useRef({ clave, onGuardado, onRestaurar, onRechazado })
	opciones.current = { clave, onGuardado, onRestaurar, onRechazado }

	const [estado, setEstado] = useState<{ sinConexion: boolean; porEnviar: number; rechazados: { id: string; motivo: string }[] }>(
		{ sinConexion: false, porEnviar: 0, rechazados: [] }
	)

	const publicar = useCallback((sinConexion?: boolean) => {
		setEstado(previo => ({
			sinConexion: cola.current.size > 0 && (sinConexion ?? previo.sinConexion),
			porEnviar: cola.current.size,
			rechazados: Array.from(rechazados.current, ([id, motivo]) => ({ id, motivo })),
		}))

		const { clave } = opciones.current
		if (!clave) return
		try {
			if (cola.current.size) localStorage.setItem(`pos-cola-${clave}`, JSON.stringify(Array.from(cola.current.values())))
			else localStorage.removeItem(`pos-cola-${clave}`)
		} catch {
			// Sin espacio en el navegador: siguen en memoria
		}
	}, [])

	const enviar = useCallback((id: string): Promise<void> => {
		const enCurso = enviando.current.get(id)
		if (enCurso) return enCurso

		const tarea = (async () => {
			let order: Order | undefined

			while ((order = cola.current.get(id))) {
				const idErp = idsErp.current.get(id) ?? order.id_backend

				try {
					const { data } = await apiClient.post("/pos/pedido", {
						productos: order.productos,
						id_ubicacion: order.id_ubicacion,
						id_bodega: order.id_bodega,
						id_cliente: order.id_cliente,
						consecutivo: id.replace("order-", ""),
						fecha_manual: fechaDeHoy(),
						id_vendedor: null,
						id_pedido: idErp,
						observacion: `Pedido desde POS - ${order.ubicacion_nombre}`,
					}, { sinAviso: true, sinAvisoDeConexion: true } as object)

					idsErp.current.set(id, data.data.id)

					const completo = cola.current.get(id) === order
					if (completo) cola.current.delete(id)
					opciones.current.onGuardado(id, data.data, completo)
					publicar(false)
				} catch (error: any) {
					const codigo = error.response?.status

					// Se cambió mientras se enviaba: la versión nueva puede servir
					if (codigo === 422 && cola.current.get(id) !== order) continue

					if (codigo === 422) {
						cola.current.delete(id)
						rechazados.current.set(id, textoDeError(error.response.data?.message) || "El ERP no lo aceptó")
						publicar()
						opciones.current.onRechazado()
					} else {
						publicar(true)
					}
					return
				}
			}
		})().finally(() => { enviando.current.delete(id) })

		enviando.current.set(id, tarea)
		return tarea
	}, [publicar])

	const enviarTodos = useCallback(() => {
		cola.current.forEach((_, id) => { enviar(id) })
	}, [enviar])

	const guardar = useCallback((order: Order) => {
		cola.current.set(order.id, order)
		rechazados.current.delete(order.id)
		publicar()
		enviar(order.id)
	}, [enviar, publicar])

	/** Espera a que quede guardado en el ERP. false = no se pudo. */
	const asegurar = useCallback(async (id: string) => {
		await enviar(id)
		return !cola.current.has(id) && !rechazados.current.has(id)
	}, [enviar])

	const quitar = useCallback(async (id: string) => {
		cola.current.delete(id)
		rechazados.current.delete(id)
		await enviando.current.get(id)
		publicar()
		return idsErp.current.get(id) ?? null
	}, [publicar])

	const pendiente = useCallback((id: string) => cola.current.has(id) || rechazados.current.has(id), [])

	const rechazado = useCallback((id: string) => rechazados.current.has(id), [])

	useEffect(() => {
		if (!clave) return
		try {
			const guardados: Order[] = JSON.parse(localStorage.getItem(`pos-cola-${clave}`) || "[]")
			const nuevos = guardados.filter(order => !cola.current.has(order.id))
			if (!nuevos.length) return
			nuevos.forEach(order => cola.current.set(order.id, order))
			opciones.current.onRestaurar(nuevos)
			publicar()
			enviarTodos()
		} catch {
			localStorage.removeItem(`pos-cola-${clave}`)
		}
	}, [clave, enviarTodos, publicar])

	useEffect(() => {
		window.addEventListener("online", enviarTodos)
		const reloj = setInterval(enviarTodos, REINTENTO)
		return () => {
			window.removeEventListener("online", enviarTodos)
			clearInterval(reloj)
		}
	}, [enviarTodos])

	return { guardar, asegurar, quitar, pendiente, rechazado, enviarTodos, estado }
}

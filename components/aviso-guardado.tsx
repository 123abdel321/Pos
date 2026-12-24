"use client"

import { AlertTriangle, CloudOff } from "lucide-react"
import type { Order } from "@/app/page"

interface AvisoGuardadoProps {
	estado: { sinConexion: boolean; porEnviar: number; rechazados: { id: string; motivo: string }[] }
	orders: Order[]
	onReintentar: () => void
	onVerPedido: (order: Order) => void
}

/** Le dice al cajero qué pedidos no están en el servidor y por qué. */
export function AvisoGuardado({ estado, orders, onReintentar, onVerPedido }: AvisoGuardadoProps) {
	const { sinConexion, porEnviar, rechazados } = estado
	if (!sinConexion && !rechazados.length) return null

	const nombre = (order?: Order) => order
		? `${order.ubicacion?.nombre || order.ubicacion_nombre}${order.id_backend ? ` #${order.id_backend}` : ""}`
		: "Un pedido"

	return (
		<div className="text-xs sm:text-[13px]" role="status">
			{sinConexion && (
				<div className="flex items-center gap-2.5 border-b border-warning-line bg-warning-soft px-4 py-2 font-medium text-warning sm:px-5">
					<CloudOff className="h-4 w-4 shrink-0" />
					<span className="flex-1">
						<b>Sin conexión con el servidor.</b>{" "}
						{porEnviar === 1 ? "1 pedido está guardado solo en este equipo y se enviará solo" : `${porEnviar} pedidos están guardados solo en este equipo y se enviarán solos`} cuando vuelva. Mientras tanto no se puede cobrar.
					</span>
					<button onClick={onReintentar} className="shrink-0 rounded-md border border-current/30 px-2 py-0.5 font-semibold transition-colors hover:bg-card">Reintentar</button>
				</div>
			)}
			{rechazados.map(({ id, motivo }) => {
				const order = orders.find(o => o.id === id)
				return (
					<div key={id} className="flex items-center gap-2.5 border-b border-destructive-line bg-destructive-soft px-4 py-2 font-medium text-destructive sm:px-5">
						<AlertTriangle className="h-4 w-4 shrink-0" />
						<span className="flex-1"><b>{nombre(order)} no se guardó:</b> {motivo}</span>
						{order && <button onClick={() => onVerPedido(order)} className="shrink-0 rounded-md border border-current/30 px-2 py-0.5 font-semibold transition-colors hover:bg-card">Ver pedido</button>}
					</div>
				)
			})}
		</div>
	)
}

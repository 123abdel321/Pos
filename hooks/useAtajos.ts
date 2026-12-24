import { useEffect, useRef } from "react"

export const ID_BUSCADOR = "buscar-producto"

const escribe = (elemento: Element | null) =>
	!!elemento?.closest("input, textarea, select, [contenteditable=true]")

const hayAlgoAbierto = () => !!document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')

interface Atajos {
	/** Por tecla: "F4", "F8"... */
	teclas: Record<string, () => void>
	/** "+" y "-" cambian la cantidad del último producto. */
	onCantidad: (cambio: 1 | -1) => void
	/** Alt+1…9: el pedido abierto en esa posición de las pestañas. */
	onPedido?: (numero: number) => void
}

/** Teclado del punto de venta. Con una ventana abierta manda la ventana. */
export function useAtajos(atajos: Atajos) {
	const actuales = useRef(atajos)
	actuales.current = atajos

	useEffect(() => {
		const alPresionar = (e: KeyboardEvent) => {
			// Por e.code: con Alt, algunas distribuciones de teclado no dan el número en e.key
			const numero = /^Digit([1-9])$/.exec(e.code)
			if (e.altKey && !e.ctrlKey && !e.metaKey && numero && actuales.current.onPedido && !hayAlgoAbierto()) {
				e.preventDefault()
				if (!e.repeat) actuales.current.onPedido(Number(numero[1]))
				return
			}

			if (e.ctrlKey || e.altKey || e.metaKey || hayAlgoAbierto()) return

			const accion = actuales.current.teclas[e.key]
			if (accion) {
				e.preventDefault()
				if (!e.repeat) accion()
				return
			}

			const buscador = document.getElementById(ID_BUSCADOR) as HTMLInputElement | null
			const enBuscadorVacio = document.activeElement === buscador && !buscador?.value
			const libre = !escribe(document.activeElement)

			if ((e.key === "+" || e.key === "-") && (libre || enBuscadorVacio)) {
				e.preventDefault()
				actuales.current.onCantidad(e.key === "+" ? 1 : -1)
				return
			}

			// El lector escribe donde esté el foco: si no hay dónde, va al buscador
			if (libre && e.key.length === 1 && e.key !== " ") buscador?.focus()
		}

		window.addEventListener("keydown", alPresionar)
		return () => window.removeEventListener("keydown", alPresionar)
	}, [])
}

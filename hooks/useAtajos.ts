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
}

/** Teclado del punto de venta. Con una ventana abierta manda la ventana. */
export function useAtajos(atajos: Atajos) {
	const actuales = useRef(atajos)
	actuales.current = atajos

	useEffect(() => {
		const alPresionar = (e: KeyboardEvent) => {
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

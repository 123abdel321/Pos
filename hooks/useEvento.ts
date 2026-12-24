import { useCallback, useRef } from "react"

/**
 * Una función que siempre es la misma pero llama a la versión más reciente.
 * Sirve para pasarla a paneles con memo: no se vuelven a dibujar solo porque la pantalla cambió.
 * No se usa durante el dibujo, solo en clics, teclas y avisos.
 */
export function useEvento<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
	const actual = useRef(fn)
	actual.current = fn
	return useCallback((...args: A) => actual.current(...args), [])
}

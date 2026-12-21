type TipoAviso = "error" | "success" | "warning" | "info"

export function avisar(message: string, type: TipoAviso = "info", duration = 5000, html = false) {
	window.dispatchEvent(new CustomEvent("showToast", {
		detail: { message, type, duration, html, autoClose: true },
	}))
}

/** Los mensajes del ERP llegan como texto o como { grupo: [textos] }. */
export function textoDeError(mensaje: unknown): string {
	if (typeof mensaje === "string") return mensaje
	if (Array.isArray(mensaje)) return mensaje.map(textoDeError).filter(Boolean).join(". ")
	if (mensaje && typeof mensaje === "object") return Object.values(mensaje).map(textoDeError).filter(Boolean).join(". ")
	return ""
}

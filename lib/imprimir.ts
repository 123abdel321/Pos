import apiClient from "@/app/api/apiClient"
import { avisar } from "@/lib/avisar"

const ERP_URL = (process.env.NEXT_PUBLIC_ERP_URL || "http://localhost:8000").replace(/\/$/, "")

/** Abre un enlace de impresión del ERP. Si el navegador bloquea la ventana, deja el enlace en un aviso. */
export function abrirImpresion(ruta: string) {
	const url = ERP_URL + ruta

	if (!window.open(url, "_blank")) {
		const href = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
		avisar(`El navegador bloqueó la impresión. <a href="${href}" target="_blank" rel="noopener" style="text-decoration:underline;font-weight:700">Imprimir</a>`, "warning", 30000, true)
	}
}

/** Pide un enlace que vence en minutos, en vez de poner la clave de sesión en la dirección. */
export async function imprimir(tipo: "pedido" | "venta" | "caja", id: number) {
	// La ventana se abre antes de consultar: después el navegador la bloquea
	const ventana = window.open("", "_blank")

	try {
		const { data } = await apiClient.get(`/pos/imprimir/${tipo}/${id}`)
		if (ventana) ventana.location.href = ERP_URL + data.data
		else abrirImpresion(data.data)
	} catch {
		ventana?.close()
	}
}

/**
 * Imprime sin abrir otra pestaña. El tiquete del ERP se imprime solo al cargar (onload="window.print()"),
 * así que basta con cargarlo en un marco oculto; con Chrome en --kiosk-printing ni siquiera pregunta.
 * El PDF (factura en hoja) no se puede imprimir desde un marco de otro dominio: ese sí abre su pestaña.
 */
export function imprimirSinPestana(ruta: string, formato: "tiquete" | "pdf" = "tiquete") {
	if (formato === "pdf") return abrirImpresion(ruta)

	const marco = document.createElement("iframe")
	marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden"
	marco.src = ERP_URL + ruta
	document.body.appendChild(marco)
	setTimeout(() => marco.remove(), 60000)
}

/** Dirección completa de una ruta del ERP, para mostrarla en un marco. */
export const urlDelErp = (ruta: string) => ERP_URL + ruta

const CLAVE_IMPRIMIR = "pos-imprimir-factura"

/** Si esta caja imprime la factura sola al cerrar cada venta. Por defecto no: solo si el cliente la pide. */
export function imprimeSiempre() {
	try { return localStorage.getItem(CLAVE_IMPRIMIR) === "siempre" } catch { return false }
}

export function ponerImprimeSiempre(siempre: boolean) {
	try { localStorage.setItem(CLAVE_IMPRIMIR, siempre ? "siempre" : "pedir") } catch { /* sin almacenamiento */ }
}

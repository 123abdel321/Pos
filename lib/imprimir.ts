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

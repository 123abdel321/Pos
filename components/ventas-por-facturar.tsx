"use client"

import { AlertTriangle, CloudUpload, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { VentaSinConexion } from "@/hooks/useVentasSinConexion"
import { formatoPeso, haceCuanto } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

/**
 * Las ventas cobradas sin conexión que faltan por facturar. Se facturan solas al volver el internet;
 * las que el ERP rechazó (sin caja abierta, sin existencias…) esperan a que alguien las revise.
 */
export function VentasPorFacturar({ ventas, onReintentar }: { ventas: VentaSinConexion[]; onReintentar: () => void }) {
    if (!ventas.length) return null

    const rechazadas = ventas.filter(v => v.motivo).length
    const ahora = Date.now()

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <button
                    className={cn(
                        "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold",
                        rechazadas ? "bg-destructive-soft text-destructive" : "bg-warning-soft text-warning"
                    )}
                    title="Ventas cobradas sin conexión que faltan por facturar"
                >
                    {rechazadas ? <AlertTriangle className="h-4 w-4" /> : <CloudUpload className="h-4 w-4" />}
                    {ventas.length} por facturar
                </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-80 p-0">
                <div className="border-b px-3 py-2.5">
                    <p className="text-[13px] font-semibold">Ventas cobradas sin conexión</p>
                    <p className="text-[12px] text-muted-foreground">Se facturan solas cuando vuelve el internet. No cierres la sesión de este equipo hasta que salgan.</p>
                </div>
                <div className="max-h-72 overflow-y-auto">
                    {ventas.map(v => (
                        <div key={v.id} className="border-b px-3 py-2 last:border-b-0">
                            <div className="flex items-baseline justify-between gap-3 text-[13px]">
                                <span className="truncate font-medium">{v.order.ubicacion?.nombre || v.order.ubicacion_nombre}</span>
                                <span className="cifra shrink-0 font-semibold">{formatoPeso(v.order.total + (v.pago?.propina || 0))}</span>
                            </div>
                            <p className="text-[11.5px] text-muted-foreground">Cobrada hace {haceCuanto(v.cobrada, ahora)}</p>
                            {v.motivo && <p className="mt-1 rounded-md bg-destructive-soft px-2 py-1 text-[12px] font-medium text-destructive">{v.motivo}</p>}
                        </div>
                    ))}
                </div>
                <div className="border-t p-2">
                    <Button variant="outline" size="sm" className="w-full" onClick={onReintentar}>
                        <RefreshCw /> Facturar ahora
                    </Button>
                </div>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

"use client"

import { useState } from "react"
import { Check, Loader2, Scale } from "lucide-react"
import apiClient from "@/app/api/apiClient"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { avisar } from "@/lib/avisar"
import { BALANZA_POR_DEFECTO, digitosDelValor, leerEtiqueta, type ConfigBalanza } from "@/lib/balanza"
import { cn } from "@/lib/utils"

/**
 * Formato de las etiquetas de la balanza, para todas las cajas de la empresa.
 * Se prueba con una etiqueta real antes de guardar.
 */
export function BalanzaModal({ actual, onGuardada, onClose }: {
    actual: ConfigBalanza | null
    onGuardada: (config: ConfigBalanza) => void
    onClose: () => void
}) {
    const [config, setConfig] = useState<ConfigBalanza>({ ...BALANZA_POR_DEFECTO, activa: true, ...actual })
    const [prueba, setPrueba] = useState("")
    const [guardando, setGuardando] = useState(false)

    const cambiar = (cambio: Partial<ConfigBalanza>) => setConfig(c => ({ ...c, ...cambio }))
    const valorDigitos = digitosDelValor(config)
    const lectura = prueba ? leerEtiqueta(prueba.trim(), { ...config, activa: true }) : null
    const ejemplo = `${config.prefijo}${"1".padStart(config.plu, "0")}${"1250".padStart(Math.max(valorDigitos, 0), "0")}`.slice(0, 12)
    const valido = /^2\d?$/.test(config.prefijo) && valorDigitos >= 3

    const guardar = async () => {
        if (!valido || guardando) return
        setGuardando(true)
        try {
            const { data } = await apiClient.put("/pos/balanza", config)
            avisar(data.message, "success", 3000)
            onGuardada(data.data)
        } catch {
            // apiClient ya mostró el motivo
        } finally {
            setGuardando(false)
        }
    }

    return (
        <Dialog open onOpenChange={abierto => !abierto && !guardando && onClose()}>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg gap-0 overflow-hidden rounded-2xl p-0">
                <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Scale className="h-[18px] w-[18px]" /></span>
                    <div>
                        <DialogTitle className="text-[17px]">Etiquetas de balanza</DialogTitle>
                        <DialogDescription className="text-[13px]">Para todas las cajas de la empresa. Cópialo de la configuración de tu balanza.</DialogDescription>
                    </div>
                </DialogHeader>

                <div className="space-y-4 p-5">
                    <label className="flex items-center justify-between gap-3 rounded-lg border bg-surface-2 px-3 py-2.5">
                        <span className="text-[13.5px] font-semibold">Leer etiquetas de balanza al escanear</span>
                        <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={config.activa} onChange={e => cambiar({ activa: e.target.checked })} />
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label htmlFor="balanza-prefijo">Empieza por</Label>
                            <Input id="balanza-prefijo" value={config.prefijo} maxLength={2} inputMode="numeric" onChange={e => cambiar({ prefijo: e.target.value.replace(/\D/g, "") })} className="mt-1.5 cifra" />
                        </div>
                        <div>
                            <Label htmlFor="balanza-plu">Dígitos del código del producto</Label>
                            <select id="balanza-plu" value={config.plu} onChange={e => cambiar({ plu: Number(e.target.value) })} className="mt-1.5 h-9 w-full rounded-md border bg-card px-2 text-sm">
                                {[4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                        </div>
                        <div>
                            <Label htmlFor="balanza-valor">La etiqueta trae</Label>
                            <select
                                id="balanza-valor"
                                value={config.valor}
                                onChange={e => cambiar({ valor: e.target.value as ConfigBalanza["valor"], decimales: e.target.value === "peso" ? 3 : 0 })}
                                className="mt-1.5 h-9 w-full rounded-md border bg-card px-2 text-sm"
                            >
                                <option value="peso">El peso</option>
                                <option value="precio">El precio</option>
                            </select>
                        </div>
                        <div>
                            <Label htmlFor="balanza-decimales">Decimales</Label>
                            <select id="balanza-decimales" value={config.decimales} onChange={e => cambiar({ decimales: Number(e.target.value) })} className="mt-1.5 h-9 w-full rounded-md border bg-card px-2 text-sm">
                                {[0, 1, 2, 3].map(n => <option key={n} value={n}>{n}{config.valor === "peso" && n === 3 ? " (gramos)" : ""}</option>)}
                            </select>
                        </div>
                    </div>

                    <p className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-[12.5px] text-muted-foreground">
                        Formato: <b className="text-foreground">{config.prefijo}</b>
                        <span className="text-primary">{"P".repeat(config.plu)}</span>
                        <span className="text-success">{"V".repeat(Math.max(valorDigitos, 0))}</span>C
                        <span className="ml-2 font-sans">· ej. {ejemplo}…</span>
                    </p>
                    {!valido && <p className="text-[12.5px] font-medium text-destructive">Empieza por 2 o por 20 a 29, y deben quedar al menos 3 dígitos para el valor.</p>}

                    <div>
                        <Label htmlFor="balanza-prueba">Prueba con una etiqueta</Label>
                        <Input id="balanza-prueba" value={prueba} onChange={e => setPrueba(e.target.value.replace(/\s/g, ""))} placeholder="Escanea una etiqueta aquí" className="mt-1.5 cifra" />
                        {prueba && (
                            <p className={cn("mt-1.5 text-[13px] font-medium", lectura ? "text-success" : "text-destructive")}>
                                {lectura
                                    ? `Producto con código ${lectura.plu} · ${lectura.tipo === "peso" ? `${lectura.valor.toLocaleString("es-CO")} kg` : `precio $${lectura.valor.toLocaleString("es-CO")}`}`
                                    : "No es una etiqueta con este formato (o el dígito de control no cuadra)."}
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex justify-end gap-2 border-t bg-surface-2 px-5 py-3">
                    <Button variant="outline" onClick={onClose} disabled={guardando}>Cancelar</Button>
                    <Button onClick={guardar} disabled={!valido || guardando}>
                        {guardando ? <Loader2 className="animate-spin" /> : <Check />} Guardar
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}

"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Check, ShieldCheck, X } from "lucide-react"
import type { OrderItem, Permisos } from "@/app/page"
import { pedirAutorizacion, porcentajeAutorizable, type SolicitudAutorizacion } from "@/lib/autorizacion"

interface ProductEditModalProps {
    ivaIncluido: boolean
    product: OrderItem
    isOpen: boolean
    onClose: () => void
    onSave: (updatedProduct: OrderItem) => void
    permisos: Permisos
}

export function ProductEditModal({ ivaIncluido, permisos, product, isOpen, onClose, onSave }: ProductEditModalProps) {
    const [formData, setFormData] = useState({
        cantidad: product.cantidad,
        costo: product.costo,
        descuento_porcentaje: product.descuento_porcentaje,
        descuento_valor: product.descuento_valor,
        concepto: product.concepto,
    })

    const [calculatedValues, setCalculatedValues] = useState({
        subtotal: 0,
        iva_valor: 0,
        total: 0,
    })

    useEffect(() => {
        if (isOpen) {
            setFormData({
                cantidad: product.cantidad,
                costo: product.costo,
                descuento_porcentaje: product.descuento_porcentaje,
                descuento_valor: product.descuento_valor,
                concepto: product.concepto,
            })
        }
    }, [isOpen, product])

    useEffect(() => {
        const costoProducto = formData.costo;
        const cantidadProducto = formData.cantidad;
        const ivaProducto = product.iva_porcentaje;
        const descuentoProducto = formData.descuento_porcentaje;

        var subTotal = formData.cantidad * formData.costo;
        var totalPorCantidad = 0;
        var totalIva = 0;
        var totalDescuento = 0;
        var totalProducto = 0;

        if (cantidadProducto > 0) {
            totalPorCantidad = cantidadProducto * costoProducto;
        }

        if (descuentoProducto > 0) {
            totalDescuento = totalPorCantidad * (descuentoProducto / 100);
            subTotal -= totalDescuento;
        }

        totalProducto = totalPorCantidad - totalDescuento;

        if (ivaProducto > 0) {
            totalIva = (totalPorCantidad - totalDescuento) * ivaProducto / 100;
            if (ivaIncluido) {
                subTotal = (totalPorCantidad - totalDescuento);
                totalIva = subTotal * (ivaProducto / (ivaProducto + 100));
            }
        }

        if (!ivaIncluido) {
            totalProducto+= totalIva;
        }

        totalProducto = Math.round(totalProducto * 100) / 100;

        setCalculatedValues({
            subtotal: subTotal,
            iva_valor: totalIva,
            total: totalProducto,
        })
    }, [formData, product.iva_porcentaje])

    const handleInputChange = (field: string, value: string | number) => {
        if (field === "concepto") {
            setFormData((prev) => ({
                ...prev,
                [field]: value as string,
            }))
        } else if (field === "descuento_porcentaje") {
            const porcentaje = typeof value === "string" ? Number.parseFloat(value) || 0 : value
            setFormData((prev) => {
                const subtotal = prev.cantidad * prev.costo
                const valorDescuento = (subtotal * porcentaje) / 100
                return {
                    ...prev,
                    descuento_porcentaje: porcentaje,
                    descuento_valor: valorDescuento,
                }
            })
        } else if (field === "descuento_valor") {
            const valor = typeof value === "string" ? Number.parseFloat(value) || 0 : value
            setFormData((prev) => {
                const subtotal = prev.cantidad * prev.costo
                const porcentaje = subtotal > 0 ? (valor / subtotal) * 100 : 0
                return {
                    ...prev,
                    descuento_valor: valor,
                    descuento_porcentaje: porcentaje,
                }
            })
        } else {
            setFormData((prev) => ({
                ...prev,
                [field]: typeof value === "string" ? Number.parseFloat(value) || 0 : value,
            }))
        }
    }

    const pesos = (valor: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 2 }).format(valor)

    // Sin permiso se puede escribir igual: al guardar, un supervisor lo autoriza con su contraseña
    const cambiaPrecio = !permisos.precio && product.costo > 0 && Math.abs(formData.costo - product.costo) > 0.009
    const subeDescuento = !permisos.descuento && formData.descuento_valor > 0 && formData.descuento_porcentaje > product.descuento_porcentaje + 0.009
    const pideAutorizacion = cambiaPrecio || subeDescuento
    const [autorizando, setAutorizando] = useState(false)

    const handleSave = async () => {
        let autorizaciones = product.autorizaciones ?? []
        if (pideAutorizacion) {
            const solicitudes: SolicitudAutorizacion[] = []
            if (cambiaPrecio) solicitudes.push({
                accion: "precio",
                id_producto: product.id_producto,
                valor: formData.costo,
                detalle: `${product.nombre}: de ${pesos(product.costo)} a ${pesos(formData.costo)}`,
            })
            if (subeDescuento) {
                const porcentaje = porcentajeAutorizable(formData.descuento_porcentaje)
                solicitudes.push({
                    accion: "descuento",
                    id_producto: product.id_producto,
                    valor: porcentaje,
                    detalle: `${porcentaje.toLocaleString("es-CO")}% en ${product.nombre} (${pesos(formData.descuento_valor)})`,
                })
            }
            setAutorizando(true)
            const pases = await pedirAutorizacion(solicitudes)
            setAutorizando(false)
            if (!pases) return
            autorizaciones = [...autorizaciones, ...pases]
        }

        const updatedProduct: OrderItem = {
            ...product,
            autorizaciones: autorizaciones.length ? autorizaciones : undefined,
            cantidad: formData.cantidad,
            costo: formData.costo,
            descuento_porcentaje: formData.descuento_porcentaje,
            descuento_valor: formData.descuento_valor,
            concepto: formData.concepto,
            subtotal: ivaIncluido ? calculatedValues.subtotal - calculatedValues.iva_valor : calculatedValues.subtotal,
            iva_valor: calculatedValues.iva_valor,
            total: calculatedValues.total,
        }
        onSave(updatedProduct)
        onClose()
    }

    const formatPrice = (price: number) => {
        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            minimumFractionDigits: 2,
        }).format(price)
    }

    if (!isOpen) return null

    const campo = "mt-1.5 h-10"

    return (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-labelledby="editar-linea-titulo">
            <div className="absolute inset-0 bg-[#0c1322]/45 backdrop-blur-[2px] animate-in fade-in duration-150" onClick={onClose} />

            <div className="relative ml-auto flex h-full w-full max-w-[420px] flex-col border-l bg-card shadow-xl animate-in slide-in-from-right duration-200">
                {/* Encabezado */}
                <div className="flex items-start gap-3 border-b px-5 py-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-sm font-bold text-primary">
                        {product.consecutivo.toString().padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-muted-foreground">Editar línea</p>
                        <h2 id="editar-linea-titulo" className="text-[15px] font-semibold leading-snug">{product.nombre}</h2>
                    </div>
                    <Button variant="ghost" size="icon-sm" onClick={onClose} title="Cerrar">
                        <X />
                    </Button>
                </div>

                {/* Formulario */}
                <div className="flex-1 space-y-4 overflow-auto px-5 py-5">
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <Label htmlFor="cantidad" className="text-[13px] font-medium text-secondary-foreground">Cantidad</Label>
                            <Input
                                id="cantidad"
                                type="number"
                                min="1"
                                value={formData.cantidad}
                                onChange={(e) => handleInputChange("cantidad", e.target.value)}
                                className={`${campo} cifra font-semibold`}
                                autoFocus
                            />
                        </div>
                        <div>
                            <Label htmlFor="precio" className="text-[13px] font-medium text-secondary-foreground">Precio unitario</Label>
                            <Input
                                id="precio"
                                type="number"
                                min="0"
                                step="0.01"
                                value={formData.costo}
                                onChange={(e) => handleInputChange("costo", e.target.value)}
                                className={`${campo} cifra font-semibold`}
                            />
                        </div>
                    </div>
                    {cambiaPrecio && (
                        <p className="-mt-2 flex items-center gap-1.5 text-xs font-medium text-warning"><ShieldCheck className="h-3.5 w-3.5" /> Cambiar el precio necesita autorización del supervisor.</p>
                    )}

                    {product.id_cuenta_venta_descuento ? (
                        <div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <Label htmlFor="descuento-porcentaje" className="text-[13px] font-medium text-secondary-foreground">Descuento %</Label>
                                    <Input
                                        id="descuento-porcentaje"
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.01"
                                        value={formData.descuento_porcentaje}
                                        onChange={(e) => handleInputChange("descuento_porcentaje", e.target.value)}
                                        className={`${campo} cifra`}
                                    />
                                </div>
                                <div>
                                    <Label htmlFor="descuento-valor" className="text-[13px] font-medium text-secondary-foreground">Descuento $</Label>
                                    <Input
                                        id="descuento-valor"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={formData.descuento_valor}
                                        onChange={(e) => handleInputChange("descuento_valor", e.target.value)}
                                        className={`${campo} cifra`}
                                    />
                                </div>
                            </div>
                            {subeDescuento && (
                                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-warning"><ShieldCheck className="h-3.5 w-3.5" /> Este descuento necesita autorización del supervisor.</p>
                            )}
                        </div>
                    ) : null}

                    <div className="flex items-center justify-between rounded-lg border bg-surface-2 px-3 py-2.5">
                        <span className="text-[13px] font-medium text-muted-foreground">IVA {product.iva_porcentaje}%</span>
                        <span className="cifra text-sm font-semibold">{formatPrice(calculatedValues.iva_valor)}</span>
                    </div>

                    <div>
                        <Label htmlFor="observacion" className="text-[13px] font-medium text-secondary-foreground">Observación</Label>
                        <Textarea
                            id="observacion"
                            value={formData.concepto}
                            onChange={(e) => handleInputChange("concepto", e.target.value)}
                            className="mt-1.5 min-h-[88px]"
                            placeholder="Ej.: sin cebolla, para llevar…"
                        />
                    </div>
                </div>

                {/* Pie */}
                <div className="border-t bg-surface-2 px-5 py-4">
                    <div className="mb-3 flex items-end justify-between">
                        <span className="text-[13px] font-semibold text-muted-foreground">Total de la línea</span>
                        <span className="cifra text-2xl font-bold leading-none tracking-[-0.02em]">{formatPrice(calculatedValues.total)}</span>
                    </div>
                    <div className="grid grid-cols-[auto_1fr] gap-2">
                        <Button variant="outline" size="lg" onClick={onClose}>Cancelar</Button>
                        <Button size="lg" onClick={handleSave} disabled={autorizando}>
                            {pideAutorizacion ? <ShieldCheck /> : <Check />}
                            {pideAutorizacion ? "Pedir autorización y guardar" : "Guardar cambios"}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}

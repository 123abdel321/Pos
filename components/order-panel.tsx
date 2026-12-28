"use client"

import { memo, useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { imprimir } from "@/lib/imprimir"
import { nombreDePedido } from "@/lib/pedidos"
import { claveDeLinea, lineasPorEnviar } from "@/lib/comanda"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
    DialogDescription,
} from "@/components/ui/dialog"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Trash2,
    Plus,
    Minus,
    ShoppingCart,
    ShoppingBag,
    CreditCard,
    X,
    Pencil,
    User,
    Search,
    ChevronDown,
    Printer,
    UserPlus,
    MapPin,
    Receipt,
    MoreHorizontal,
    PanelRightClose,
    PanelRightOpen,
    ScanBarcode,
    AlertTriangle,
    ArrowRightLeft,
    ChefHat,
    Check,
    BellRing,
    Split,
} from "lucide-react"
import { ProductEditModal } from "./product-edit-modal"
import type { Order, OrderItem, Cliente, Bodega, Permisos } from "@/app/page"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import apiClient from "@/app/api/apiClient"

interface OrderPanelProps {
    currentOrder: Order | null
    onCompleteOrder: () => void
    onNewOrder: () => void
    onUpdateQuantity: (consecutivo: number, newQuantity: number) => void
    onRemoveProduct: (consecutivo: number) => void
    onCancelOrder: () => void
    onUpdateProduct?: (updatedProduct: OrderItem) => void
    onUpdateCliente?: (cliente: Cliente | null) => void
    onUpdateBodega?: (bodega: Bodega | null) => void
    selectedCliente: Cliente | null
    selectedBodega: Bodega | null
    ivaIncluido: boolean
    disableCollapse?: boolean
    porcentajePropina: number | null
    permisos: Permisos
    /** Abre el mapa para pasar el pedido a otra mesa. Sin ubicaciones en el ERP no llega. */
    onMoverUbicacion?: () => void
    /** Pasar productos a una cuenta nueva en la misma mesa. */
    onDividir?: () => void
    /** Sin esto la caja no usa comanda. enviado: lo que ya está en la comanda (null = no se sabe todavía). */
    /** La eliminación de este pedido está en curso: no se puede pedir otra vez. */
    eliminando?: boolean
    comanda?: {
        enviado: Record<string, number> | null
        enviando: boolean
        onEnviar: () => void
        /** Comandas de este pedido que la cocina marcó como listas. */
        listas: number
        onEntregado: () => void
    }
}

// Interfaz para tipo de documento
interface TipoDocumento {
    id: number
    nombre: string
    abreviatura: string
}

function PanelDelPedido({
    currentOrder,
    onCompleteOrder,
    onNewOrder,
    onUpdateQuantity,
    onRemoveProduct,
    onCancelOrder,
    onUpdateProduct,
    onUpdateCliente,
    onUpdateBodega,
    selectedCliente,
    selectedBodega,
    ivaIncluido,
    disableCollapse = false,
    porcentajePropina,
    permisos,
    onMoverUbicacion,
    onDividir,
    comanda,
    eliminando = false,
}: OrderPanelProps) {
    // Inicializar colapsado en móvil, expandido en escritorio
    const [isExpanded, setIsExpanded] = useState(() => {
        if (disableCollapse) return true;
        if (typeof window !== "undefined") {
            return window.innerWidth >= 768
        }
        return true
    })

    // Ajustar cuando cambie el tamaño de la ventana
    useEffect(() => {
        if (disableCollapse) return;
        const handleResize = () => {
            setIsExpanded(window.innerWidth >= 768)
        }
        window.addEventListener("resize", handleResize)
        return () => window.removeEventListener("resize", handleResize)
    }, [disableCollapse])

    const [searchBodega, setSearchBodega] = useState("")
    const [searchCliente, setSearchCliente] = useState("")
    const [loadingBodegas, setLoadingBodegas] = useState(false)
    const [loadingClientes, setLoadingClientes] = useState(false)
    const [bodegasResultado, setBodegasResultado] = useState<Bodega[]>([])
    const [clientesResultado, setClientesResultado] = useState<Cliente[]>([])
    const [editingProduct, setEditingProduct] = useState<OrderItem | null>(null)

    // Estados para el modal de creación de cliente
    const [showCreateClienteModal, setShowCreateClienteModal] = useState(false)
    const [tiposDocumento, setTiposDocumento] = useState<TipoDocumento[]>([])
    const [loadingTipos, setLoadingTipos] = useState(false)
    const [creatingCliente, setCreatingCliente] = useState(false)
    const [clienteForm, setClienteForm] = useState({
        id_tipo_documento: "",
        numero_documento: "",
        primer_nombre: "",
        otros_nombres: "",
        primer_apellido: "",
        segundo_apellido: "",
        razon_social: "",
        direccion: "",
        email: "",
        telefono_1: "",
    })
    const [formErrors, setFormErrors] = useState<Record<string, string>>({})

    // Cargar tipos de documento al abrir el modal
    useEffect(() => {
        if (showCreateClienteModal && tiposDocumento.length === 0) {
            const fetchTipos = async () => {
                setLoadingTipos(true)
                try {
                    const response = await apiClient.get('/nit/combo-tipo-documento')
                    const data = response.data.data || response.data
                    setTiposDocumento(Array.isArray(data) ? data : [])
                    if (Array.isArray(data) && data.length > 0) {
                        setClienteForm(prev => ({ ...prev, id_tipo_documento: data[0].id.toString() }))
                    }
                } catch (error) {
                    console.error("Error cargando tipos de documento:", error)
                } finally {
                    setLoadingTipos(false)
                }
            }
            fetchTipos()
        }
    }, [showCreateClienteModal, tiposDocumento.length])

    // Búsqueda de clientes
    useEffect(() => {
        if (searchCliente.trim() === "") {
            setClientesResultado([])
            return
        }
        const delayDebounceFn = setTimeout(async () => {
            try {
                setLoadingClientes(true)
                const response = await apiClient.get("/nit/combo-nit", {
                    params: { search: searchCliente },
                })
                const data = response.data.data || response.data
                setClientesResultado(Array.isArray(data) ? data : [])
            } catch (error) {
                console.error("Error searching clientes:", error)
                setClientesResultado([])
            } finally {
                setLoadingClientes(false)
            }
        }, 500)
        return () => clearTimeout(delayDebounceFn)
    }, [searchCliente])

    // Búsqueda de bodegas
    useEffect(() => {
        if (searchBodega.trim() === "") {
            setBodegasResultado([])
            return
        }
        const delayDebounceFn = setTimeout(async () => {
            try {
                setLoadingBodegas(true)
                const response = await apiClient.get("/bodega/combo-bodega", {
                    params: { search: searchBodega },
                })
                const data = response.data.data || response.data
                setBodegasResultado(Array.isArray(data) ? data : [])
            } catch (error) {
                console.error("Error searching bodegas:", error)
                setBodegasResultado([])
            } finally {
                setLoadingBodegas(false)
            }
        }, 500)
        return () => clearTimeout(delayDebounceFn)
    }, [searchBodega])

    const handlePrintOrder = (orderId: number | null) => {
        if (orderId) imprimir("pedido", orderId)
    }

    const handleSelectCliente = (cliente: Cliente) => {
        setSearchCliente("")
        if (onUpdateCliente) {
            onUpdateCliente(cliente)
        }
    }

    const handleRemoveCliente = () => {
        if (onUpdateCliente) {
            onUpdateCliente(null)
        }
    }

    const handleSelectBodega = (bodega: Bodega) => {
        setSearchBodega("")
        if (onUpdateBodega) {
            onUpdateBodega(bodega)
        }
    }

    const handleRemoveBodega = () => {
        if (onUpdateBodega) {
            onUpdateBodega(null)
        }
    }

    const formatPrice = (price: number) => {
        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            minimumFractionDigits: 0,
        }).format(price)
    }

    const handleEditProduct = (product: OrderItem) => {
        setEditingProduct(product)
    }

    const handleSaveProduct = (updatedProduct: OrderItem) => {
        if (onUpdateProduct) {
            onUpdateProduct(updatedProduct)
        }
        setEditingProduct(null)
    }

    const isValidRequirements = (): boolean => {
        return !!selectedBodega && !!selectedCliente
    }

    const handleNewOrder = () => {
        if (isValidRequirements()) {
            onNewOrder()
        }
    }

    const handleCompleteOrder = () => {
        if (isValidRequirements()) {
            onCompleteOrder()
        }
    }

    const isMissingRequirements = !isValidRequirements()
    const canAddProducts = currentOrder?.estado === "pendiente"

    // --- Lógica para crear cliente ---
    const handleCreateCliente = async () => {
        const errors: Record<string, string> = {}
        if (!clienteForm.id_tipo_documento) errors.id_tipo_documento = "Seleccione tipo de documento"
        if (!clienteForm.numero_documento) errors.numero_documento = "Número de documento requerido"
        if (Object.keys(errors).length > 0) {
            setFormErrors(errors)
            return
        }
        setFormErrors({})
        setCreatingCliente(true)

        try {
            const payload = {
                id_tipo_documento: parseInt(clienteForm.id_tipo_documento),
                numero_documento: clienteForm.numero_documento,
                primer_nombre: clienteForm.primer_nombre || null,
                otros_nombres: clienteForm.otros_nombres || null,
                primer_apellido: clienteForm.primer_apellido || null,
                segundo_apellido: clienteForm.segundo_apellido || null,
                razon_social: clienteForm.razon_social || null,
                direccion: clienteForm.direccion || null,
                email: clienteForm.email || null,
                telefono_1: clienteForm.telefono_1 || null,
                proveedor: false,
                sumar_aiu: false,
                porcentaje_aiu: 0,
                porcentaje_reteica: 0,
            }

            const response = await apiClient.post("/nit", payload)
            if (response.data.success) {
                const nuevoCliente = response.data.data
                setShowCreateClienteModal(false)
                setClienteForm({
                    id_tipo_documento: tiposDocumento[0]?.id.toString() || "",
                    numero_documento: "",
                    primer_nombre: "",
                    otros_nombres: "",
                    primer_apellido: "",
                    segundo_apellido: "",
                    razon_social: "",
                    direccion: "",
                    email: "",
                    telefono_1: "",
                })
                if (onUpdateCliente) {
                    onUpdateCliente(nuevoCliente)
                }
                window.dispatchEvent(
                    new CustomEvent("showError", {
                        detail: {
                            message: "Cliente creado exitosamente",
                            type: "success",
                            autoClose: true,
                            duration: 3000,
                        },
                    })
                )
            } else {
                throw new Error(response.data.message || "Error al crear cliente")
            }
        } catch (error: any) {
            let errorMsg = "Error al crear cliente"
            if (error.response?.data?.message) {
                const serverMsg = error.response.data.message
                if (typeof serverMsg === "object") {
                    const msgs = Object.values(serverMsg).flat()
                    errorMsg = msgs.join(", ")
                } else {
                    errorMsg = serverMsg
                }
            } else if (error.message) {
                errorMsg = error.message
            }
            window.dispatchEvent(
                new CustomEvent("showError", {
                    detail: { message: errorMsg, type: "error", autoClose: true, duration: 5000 },
                })
            )
        } finally {
            setCreatingCliente(false)
        }
    }

    const handleInputChange = (field: keyof typeof clienteForm, value: string) => {
        setClienteForm(prev => ({ ...prev, [field]: value }))
        if (formErrors[field]) {
            setFormErrors(prev => {
                const newErrors = { ...prev }
                delete newErrors[field]
                return newErrors
            })
        }
    }

    const unidades = currentOrder?.productos.reduce((suma, p) => suma + p.cantidad, 0) ?? 0
    const nombrePedido = currentOrder
        ? nombreDePedido(currentOrder)
        : "Pedido"
    const inicialesCliente = (selectedCliente?.nombre_completo || "")
        .split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase() || "CF"
    const totalConPropina = currentOrder && porcentajePropina
        ? currentOrder.total + currentOrder.total * (porcentajePropina / 100)
        : null

    const buscadorClientes = (
        <DropdownMenuContent align="start" className="w-[min(340px,calc(100vw-2rem))] p-1.5">
            <div className="relative mb-1.5">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                    autoFocus
                    placeholder="Nombre, documento o teléfono…"
                    value={searchCliente}
                    onChange={e => setSearchCliente(e.target.value)}
                    onKeyDown={e => { if (e.key.length === 1) e.stopPropagation() }}
                    className="h-9 pl-8 text-[13px]"
                />
            </div>
            <div className="max-h-64 overflow-auto">
                {loadingClientes ? (
                    <div className="flex items-center justify-center gap-2 py-5 text-xs text-muted-foreground">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                        Buscando clientes…
                    </div>
                ) : clientesResultado.length > 0 ? (
                    clientesResultado.map(cliente => (
                        <DropdownMenuItem
                            key={cliente.id}
                            onClick={() => handleSelectCliente(cliente)}
                            className="items-start gap-2.5 py-2"
                        >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10.5px] font-bold text-muted-foreground">
                                {cliente.nombre_completo?.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px] font-semibold">{cliente.nombre_completo}</span>
                                <span className="block truncate text-[11.5px] text-muted-foreground">{cliente.text}</span>
                            </span>
                        </DropdownMenuItem>
                    ))
                ) : (
                    <div className="px-2 py-5 text-center text-xs text-muted-foreground">
                        {searchCliente.trim() !== "" ? "No hay clientes con ese dato" : "Escribe para buscar en los terceros del ERP"}
                    </div>
                )}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setShowCreateClienteModal(true)} className="font-semibold text-primary focus:text-primary">
                <UserPlus />
                Crear cliente nuevo
            </DropdownMenuItem>
        </DropdownMenuContent>
    )

    // --- Colapsado: una franja con lo esencial ---
    if (!isExpanded) {
        return (
            <aside className="flex h-full w-[76px] shrink-0 flex-col items-center gap-3 border-l bg-card py-3">
                <Button variant="ghost" size="icon-sm" onClick={() => setIsExpanded(true)} title="Mostrar el pedido">
                    <PanelRightOpen />
                </Button>
                {currentOrder ? (
                    <>
                        <div className="text-center">
                            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground">{currentOrder.id_backend ? `#${currentOrder.id_backend}` : "Nuevo"}</p>
                            <p className="mt-1 flex items-center justify-center gap-1 text-xs font-semibold"><ShoppingBag className="h-3.5 w-3.5" />{unidades}</p>
                        </div>
                        <div className="mt-auto flex flex-col items-center gap-2">
                            <p className="cifra px-1 text-center text-[12px] font-bold leading-tight text-primary">{formatPrice(currentOrder.total)}</p>
                            <Button
                                onClick={handleCompleteOrder}
                                disabled={currentOrder.productos.length === 0 || isMissingRequirements}
                                size="icon"
                                className="h-12 w-12 rounded-xl"
                                title={isMissingRequirements ? "Elige cliente y bodega" : "Cerrar venta (F4)"}
                            >
                                <CreditCard className="!size-5" />
                            </Button>
                        </div>
                    </>
                ) : (
                    <Button
                        variant="soft"
                        size="icon"
                        onClick={handleNewOrder}
                        disabled={isMissingRequirements}
                        title={isMissingRequirements ? "Elige cliente y bodega" : "Pedido nuevo (F8)"}
                        className="mt-2 rounded-xl"
                    >
                        <Plus />
                    </Button>
                )}
            </aside>
        )
    }

    return (
        <>
            <aside className={`flex h-full shrink-0 flex-col bg-card ${disableCollapse ? "w-full" : "w-[400px] border-l xl:w-[420px]"}`}>
                {/* ENCABEZADO */}
                <div className="flex items-center gap-3 px-4 pb-3 pt-4">
                    <button
                        onClick={onMoverUbicacion}
                        disabled={!onMoverUbicacion || !currentOrder || !canAddProducts}
                        title={onMoverUbicacion && currentOrder ? (currentOrder.ubicacion ? "Pasar a otra mesa o ubicación" : "Asignar a una mesa") : undefined}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary transition-colors enabled:hover:bg-primary enabled:hover:text-primary-foreground disabled:cursor-default"
                    >
                        {currentOrder?.ubicacion ? <MapPin className="h-5 w-5" /> : <Receipt className="h-5 w-5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em]">
                            <span className="truncate">{currentOrder ? nombrePedido : "Sin pedido activo"}</span>
                            {currentOrder && (currentOrder.id_backend
                                ? <Badge variant="info" className="px-1.5 py-0 text-[11px]">#{currentOrder.id_backend}</Badge>
                                : <Badge variant="aviso" className="px-1.5 py-0 text-[11px]">Sin enviar</Badge>)}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            {currentOrder
                                ? `${currentOrder.productos.length} ${currentOrder.productos.length === 1 ? "producto" : "productos"} · ${unidades} ${unidades === 1 ? "unidad" : "unidades"}`
                                : "Toca un producto o pulsa F8"}
                        </p>
                    </div>
                    {currentOrder && canAddProducts && (
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon-sm" title="Más acciones">
                                    <MoreHorizontal />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                                <DropdownMenuItem onClick={() => handlePrintOrder(currentOrder.id_backend)} disabled={!currentOrder.id_backend}>
                                    <Printer />
                                    Imprimir pedido
                                </DropdownMenuItem>
                                {onMoverUbicacion && (
                                    <DropdownMenuItem onClick={onMoverUbicacion}>
                                        <ArrowRightLeft />
                                        {currentOrder.ubicacion ? "Pasar a otra mesa o ubicación" : "Asignar a una mesa"}
                                    </DropdownMenuItem>
                                )}
                                {onDividir && (
                                    <DropdownMenuItem
                                        onClick={onDividir}
                                        disabled={!canAddProducts || currentOrder.productos.reduce((suma, p) => suma + p.cantidad, 0) < 2}
                                    >
                                        <Split />
                                        Dividir la cuenta
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={handleNewOrder} disabled={isMissingRequirements}>
                                    <Plus />
                                    Pedido nuevo
                                    <span className="ml-auto text-xs text-muted-foreground">F8</span>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={onCancelOrder} disabled={eliminando} className="text-destructive focus:bg-destructive-soft focus:text-destructive">
                                    <Trash2 />
                                    Eliminar pedido
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                    {!disableCollapse && (
                        <Button variant="ghost" size="icon-sm" onClick={() => setIsExpanded(false)} title="Ocultar el pedido">
                            <PanelRightClose />
                        </Button>
                    )}
                </div>

                {/* CLIENTE */}
                <div className="px-4 pb-3">
                    {selectedCliente ? (
                        <div className="flex items-stretch gap-1 rounded-xl border bg-surface-2 p-1">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-card" title="Cambiar de cliente">
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7ea6ff] to-[#1d4ed8] text-[11px] font-bold text-white">
                                            {inicialesCliente}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-semibold leading-tight">{selectedCliente.nombre_completo}</span>
                                            <span className="block truncate text-[11.5px] text-muted-foreground">
                                                {[selectedCliente.numero_documento && `Doc. ${selectedCliente.numero_documento}`, selectedCliente.telefono, selectedCliente.email].filter(Boolean).join(" · ") || "Cliente"}
                                            </span>
                                        </span>
                                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                                    </button>
                                </DropdownMenuTrigger>
                                {buscadorClientes}
                            </DropdownMenu>
                            <button
                                onClick={handleRemoveCliente}
                                className="flex w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive"
                                title="Quitar cliente"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                    ) : (
                        <div className="flex gap-2">
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button
                                        id="cliente-selector"
                                        className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-dashed border-warning-line bg-warning-soft px-3 text-left text-[13px] font-semibold text-warning transition-colors hover:border-warning"
                                    >
                                        <User className="h-4 w-4 shrink-0" />
                                        <span className="flex-1 truncate">Elegir cliente</span>
                                        <ChevronDown className="h-4 w-4 shrink-0" />
                                    </button>
                                </DropdownMenuTrigger>
                                {buscadorClientes}
                            </DropdownMenu>
                            <Button variant="outline" onClick={() => setShowCreateClienteModal(true)} className="h-11 rounded-xl" title="Crear cliente nuevo">
                                <UserPlus />
                                <span className="hidden sm:inline">Nuevo</span>
                            </Button>
                        </div>
                    )}
                </div>

                <div className="h-px bg-border" />

                {/* LÍNEAS DEL PEDIDO */}
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {!currentOrder ? (
                        <div className="flex h-full flex-col items-center justify-center px-8 py-10 text-center">
                            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted">
                                <ShoppingCart className="h-8 w-8 text-muted-foreground" />
                            </div>
                            <h3 className="text-base font-semibold">No hay pedido activo</h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {isMissingRequirements
                                    ? "Elige un cliente y una bodega para empezar."
                                    : "Escanea o toca un producto, o abre un pedido nuevo."}
                            </p>
                            <Button onClick={handleNewOrder} disabled={isMissingRequirements} className="mt-5">
                                <Plus />
                                Pedido nuevo
                                <kbd className="tecla border-white/40 text-white">F8</kbd>
                            </Button>
                        </div>
                    ) : currentOrder.productos.length === 0 ? (
                        <div className="flex h-full flex-col items-center justify-center px-8 py-10 text-center">
                            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-soft">
                                <ScanBarcode className="h-8 w-8 text-primary" />
                            </div>
                            <h3 className="text-base font-semibold">Pedido vacío</h3>
                            <p className="mt-1 text-sm text-muted-foreground">Escanea un código o toca un producto del catálogo para agregarlo.</p>
                        </div>
                    ) : (
                        <ul className="divide-y">
                            {currentOrder.productos.map(item => {
                                const conDescuento = item.descuento_porcentaje > 0 || item.descuento_valor > 0
                                return (
                                    <li key={item.consecutivo} className="group px-4 py-3 transition-colors hover:bg-surface-2">
                                        <div className="flex items-start gap-3">
                                            <div className="min-w-0 flex-1">
                                                <p className="text-[13px] font-semibold leading-snug">
                                                    {item.nombre}
                                                    {comanda?.enviado && (comanda.enviado[claveDeLinea(item.id_producto, item.concepto)] ?? 0) >= item.cantidad && (
                                                        <span className="ml-1.5 inline-flex translate-y-[-1px] items-center gap-0.5 rounded bg-success-soft px-1 align-middle text-[10.5px] font-semibold text-success" title="Ya está en la comanda">
                                                            <ChefHat className="h-3 w-3" /> En cocina
                                                        </span>
                                                    )}
                                                </p>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-muted-foreground">
                                                    <span className="cifra">{formatPrice(item.costo)} c/u</span>
                                                    {item.iva_porcentaje > 0 && <span>IVA {item.iva_porcentaje}%</span>}
                                                    {conDescuento && (
                                                        <span className="rounded bg-warning-soft px-1.5 font-semibold text-warning">
                                                            −{item.descuento_porcentaje > 0 && `${item.descuento_porcentaje}%`}
                                                            {item.descuento_porcentaje > 0 && item.descuento_valor > 0 && " + "}
                                                            {item.descuento_valor > 0 && formatPrice(item.descuento_valor)}
                                                        </span>
                                                    )}
                                                </div>
                                                {item.concepto && (
                                                    <p className="mt-1 line-clamp-2 text-[11.5px] italic text-muted-foreground">“{item.concepto}”</p>
                                                )}
                                            </div>
                                            <p className="cifra shrink-0 text-[14px] font-bold">{formatPrice(item.total)}</p>
                                        </div>

                                        {canAddProducts && (
                                            <div className="mt-2 flex items-center justify-between">
                                                <div className="flex items-center rounded-lg border bg-card shadow-xs">
                                                    <button
                                                        onClick={() => onUpdateQuantity(item.consecutivo, item.cantidad - 1)}
                                                        className="flex h-8 w-8 items-center justify-center rounded-l-lg text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive"
                                                        title={item.cantidad <= 1 ? "Quitar" : "Uno menos (−)"}
                                                    >
                                                        {item.cantidad <= 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                                                    </button>
                                                    <span className="cifra min-w-9 border-x px-1 text-center text-[13px] font-bold leading-8">
                                                        {item.cantidad}
                                                    </span>
                                                    <button
                                                        onClick={() => onUpdateQuantity(item.consecutivo, item.cantidad + 1)}
                                                        className="flex h-8 w-8 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:bg-success-soft hover:text-success"
                                                        title="Uno más (+)"
                                                    >
                                                        <Plus className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                                <div className="flex items-center gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100">
                                                    <Button variant="ghost" size="sm" onClick={() => handleEditProduct(item)} className="h-8 text-xs">
                                                        <Pencil className="!size-3.5" />
                                                        Editar
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon-sm"
                                                        onClick={() => onRemoveProduct(item.consecutivo)}
                                                        className="hover:bg-destructive-soft hover:text-destructive"
                                                        title="Quitar del pedido"
                                                    >
                                                        <Trash2 className="!size-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </div>

                {/* TOTALES Y COBRO */}
                {currentOrder && (
                    <div className="shrink-0 border-t bg-surface-2 px-4 pb-4 pt-3">
                        {isMissingRequirements && (
                            <div className="mb-3 flex items-center gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs font-semibold text-warning">
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                {!selectedBodega ? "Elige la bodega en la barra de arriba para cobrar." : "Elige el cliente para cobrar."}
                            </div>
                        )}

                        <dl className="cifra space-y-1 text-[13px]">
                            <div className="flex justify-between text-muted-foreground">
                                <dt>Subtotal</dt>
                                <dd className="font-medium text-foreground">{formatPrice(currentOrder.subtotal)}</dd>
                            </div>
                            {currentOrder?.iva_desglose &&
                                Object.entries(currentOrder.iva_desglose)
                                    .filter(([tasa]) => parseFloat(tasa) > 0)
                                    .map(([tasa, valor]) => (
                                        <div key={tasa} className="flex justify-between text-muted-foreground">
                                            <dt>IVA {tasa}%</dt>
                                            <dd>{formatPrice(valor)}</dd>
                                        </div>
                                    ))}
                            {currentOrder.retencion > 0 && (
                                <div className="flex justify-between text-muted-foreground">
                                    <dt>Retención {currentOrder.porcentaje_retencion}%</dt>
                                    <dd>−{formatPrice(currentOrder.retencion)}</dd>
                                </div>
                            )}
                            {totalConPropina !== null && (
                                <div className="flex justify-between text-muted-foreground">
                                    <dt>Con propina {porcentajePropina}%</dt>
                                    <dd>{formatPrice(totalConPropina)}</dd>
                                </div>
                            )}
                        </dl>

                        <div className="mt-2.5 flex items-end justify-between border-t border-dashed pt-2.5">
                            <span className="text-[13px] font-semibold text-muted-foreground">Total</span>
                            <span className="cifra text-[28px] font-bold leading-none tracking-[-0.02em]">{formatPrice(currentOrder.total)}</span>
                        </div>

                        {comanda && comanda.listas > 0 && (
                            <div className="mt-3 flex items-center gap-3 rounded-xl border border-success-line bg-success-soft px-3 py-2.5" role="status">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success text-success-foreground">
                                    <BellRing className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1 text-[13px] leading-tight">
                                    <span className="block font-semibold text-success">Listo en cocina</span>
                                    <span className="block text-muted-foreground">{comanda.listas === 1 ? "Hay algo" : `Hay ${comanda.listas} envíos`} para entregar</span>
                                </span>
                                <Button size="sm" variant="success" onClick={comanda.onEntregado}>
                                    <Check /> Entregado
                                </Button>
                            </div>
                        )}

                        {canAddProducts && (
                            <>
                                {comanda && currentOrder.productos.length > 0 && (() => {
                                    const faltan = comanda.enviado ? lineasPorEnviar(currentOrder.productos, comanda.enviado) : null
                                    const todo = faltan === 0
                                    return (
                                        <Button
                                            variant={todo ? "outline" : "soft"}
                                            size="lg"
                                            onClick={comanda.onEnviar}
                                            disabled={todo || comanda.enviando}
                                            className="mt-3 w-full justify-between"
                                            title={todo ? "Todo lo del pedido ya está en la comanda" : "Enviar a preparar lo nuevo (F7)"}
                                        >
                                            <span className="flex items-center gap-2">
                                                {comanda.enviando
                                                    ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                                    : todo ? <Check /> : <ChefHat />}
                                                {comanda.enviando ? "Enviando…" : todo ? "Todo en cocina" : "Enviar a cocina"}
                                            </span>
                                            <span className="flex items-center gap-2">
                                                {!!faltan && <span className="cifra rounded-full bg-primary px-2 text-[11.5px] font-bold leading-5 text-primary-foreground">{faltan} {faltan === 1 ? "cambio" : "cambios"}</span>}
                                                {!todo && <kbd className="tecla">F7</kbd>}
                                            </span>
                                        </Button>
                                    )
                                })()}
                                <Button
                                    size="xl"
                                    onClick={handleCompleteOrder}
                                    disabled={currentOrder.productos.length === 0 || isMissingRequirements}
                                    className={`${comanda && currentOrder.productos.length > 0 ? "mt-2" : "mt-3"} w-full justify-between shadow-md`}
                                    title={
                                        isMissingRequirements
                                            ? "Elige cliente y bodega para continuar"
                                            : currentOrder.productos.length === 0
                                                ? "Agrega productos para cerrar la venta"
                                                : "Cerrar venta (F4)"
                                    }
                                >
                                    <span className="flex items-center gap-2.5">
                                        <CreditCard className="!size-5" />
                                        Cerrar venta
                                    </span>
                                    <span className="flex items-center gap-3">
                                        <span className="cifra">{formatPrice(currentOrder.total)}</span>
                                        <kbd className="tecla border-white/40 text-white">F4</kbd>
                                    </span>
                                </Button>
                                <div className="mt-2 grid grid-cols-[auto_1fr_1fr] gap-2">
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={() => handlePrintOrder(currentOrder.id_backend)}
                                        disabled={!currentOrder.id_backend}
                                        title="Imprimir pedido"
                                    >
                                        <Printer />
                                    </Button>
                                    <Button
                                        variant="outline"
                                        onClick={handleNewOrder}
                                        disabled={isMissingRequirements}
                                        title={isMissingRequirements ? "Elige cliente y bodega primero" : "Pedido nuevo (F8)"}
                                    >
                                        <Plus />
                                        Nuevo
                                    </Button>
                                    <Button variant="peligro" onClick={onCancelOrder} disabled={eliminando}>
                                        {eliminando
                                            ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                            : <Trash2 />}
                                        {eliminando ? "Eliminando…" : "Eliminar"}
                                    </Button>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </aside>

            {/* CREAR CLIENTE */}
            <Dialog open={showCreateClienteModal} onOpenChange={setShowCreateClienteModal}>
                <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
                    <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-6 py-4 text-left">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
                            <UserPlus className="h-5 w-5" />
                        </div>
                        <div>
                            <DialogTitle>Cliente nuevo</DialogTitle>
                            <DialogDescription className="mt-0.5 text-[13px]">Queda guardado en los terceros del ERP.</DialogDescription>
                        </div>
                    </DialogHeader>

                    <div className="max-h-[calc(85vh-150px)] space-y-4 overflow-y-auto px-6 py-5">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Campo etiqueta="Tipo de documento" requerido error={formErrors.id_tipo_documento}>
                                <Select
                                    value={clienteForm.id_tipo_documento}
                                    onValueChange={(val) => handleInputChange("id_tipo_documento", val)}
                                    disabled={loadingTipos}
                                >
                                    <SelectTrigger className="h-10">
                                        <SelectValue placeholder={loadingTipos ? "Cargando…" : "Elegir"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {tiposDocumento.map((tipo) => (
                                            <SelectItem key={tipo.id} value={tipo.id.toString()}>
                                                {tipo.nombre}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </Campo>
                            <Campo etiqueta="Número de documento" requerido error={formErrors.numero_documento}>
                                <Input
                                    value={clienteForm.numero_documento}
                                    onChange={(e) => handleInputChange("numero_documento", e.target.value)}
                                    className="h-10"
                                    placeholder="NIT, cédula…"
                                    autoFocus
                                />
                            </Campo>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Campo etiqueta="Primer nombre">
                                <Input value={clienteForm.primer_nombre} onChange={(e) => handleInputChange("primer_nombre", e.target.value)} className="h-10" />
                            </Campo>
                            <Campo etiqueta="Otros nombres">
                                <Input value={clienteForm.otros_nombres} onChange={(e) => handleInputChange("otros_nombres", e.target.value)} className="h-10" />
                            </Campo>
                            <Campo etiqueta="Primer apellido">
                                <Input value={clienteForm.primer_apellido} onChange={(e) => handleInputChange("primer_apellido", e.target.value)} className="h-10" />
                            </Campo>
                            <Campo etiqueta="Segundo apellido">
                                <Input value={clienteForm.segundo_apellido} onChange={(e) => handleInputChange("segundo_apellido", e.target.value)} className="h-10" />
                            </Campo>
                        </div>

                        <Campo etiqueta="Razón social" ayuda="Solo para empresas.">
                            <Input value={clienteForm.razon_social} onChange={(e) => handleInputChange("razon_social", e.target.value)} className="h-10" />
                        </Campo>

                        <Campo etiqueta="Dirección">
                            <Input value={clienteForm.direccion} onChange={(e) => handleInputChange("direccion", e.target.value)} className="h-10" />
                        </Campo>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Campo etiqueta="Correo" ayuda="Aquí llega la factura electrónica.">
                                <Input
                                    type="email"
                                    value={clienteForm.email}
                                    onChange={(e) => handleInputChange("email", e.target.value)}
                                    className="h-10"
                                    placeholder="cliente@correo.com"
                                />
                            </Campo>
                            <Campo etiqueta="Teléfono">
                                <Input value={clienteForm.telefono_1} onChange={(e) => handleInputChange("telefono_1", e.target.value)} className="h-10" inputMode="tel" />
                            </Campo>
                        </div>
                    </div>

                    <DialogFooter className="gap-2 border-t bg-surface-2 px-6 py-4 sm:space-x-0">
                        <Button variant="outline" onClick={() => setShowCreateClienteModal(false)} disabled={creatingCliente}>
                            Cancelar
                        </Button>
                        <Button onClick={handleCreateCliente} disabled={creatingCliente}>
                            {creatingCliente ? (
                                <>
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                                    Creando…
                                </>
                            ) : (
                                <>
                                    <UserPlus />
                                    Crear cliente
                                </>
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {editingProduct && (
                <ProductEditModal
                    product={editingProduct}
                    isOpen={!!editingProduct}
                    onClose={() => setEditingProduct(null)}
                    onSave={handleSaveProduct}
                    ivaIncluido={ivaIncluido}
                    permisos={permisos}
                />
            )}
        </>
    )
}

function Campo({ etiqueta, requerido, error, ayuda, children }: {
    etiqueta: string
    requerido?: boolean
    error?: string
    ayuda?: string
    children: React.ReactNode
}) {
    return (
        <div className="space-y-1.5">
            <Label className="text-[13px] font-medium text-secondary-foreground">
                {etiqueta} {requerido && <span className="text-destructive">*</span>}
            </Label>
            {children}
            {error ? (
                <p className="text-xs font-medium text-destructive">{error}</p>
            ) : ayuda ? (
                <p className="text-xs text-muted-foreground">{ayuda}</p>
            ) : null}
        </div>
    )
}

/** Solo se vuelve a dibujar cuando cambian sus datos, no con cada cambio de la pantalla. */
export const OrderPanel = memo(PanelDelPedido)

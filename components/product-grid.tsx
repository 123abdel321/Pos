// components/product-grid.tsx

"use client"

import { useState, useEffect, useRef } from "react"
import { ID_BUSCADOR } from "@/hooks/useAtajos"
import { avisar } from "@/lib/avisar"
import { leer, sonar } from "@/lib/escaner"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Search, Package, Barcode, Warehouse, User } from "lucide-react"
import { Producto, Familia } from '@/types/producto'
import apiClient from "@/app/api/apiClient"

interface ProductGridProps {
    onProductSelect: (product: Producto, quantity?: number) => void
    bodegaId: number | null
    selectedCliente: any | null  // Ajusta el tipo según tu definición
}

export function ProductGrid({ onProductSelect, bodegaId, selectedCliente }: ProductGridProps) {
    const [productos, setProductos] = useState<Producto[]>([])
    const [familias, setFamilias] = useState<Familia[]>([])
    const [filteredProducts, setFilteredProducts] = useState<Producto[]>([])
    const [selectedCategory, setSelectedCategory] = useState("todos")
    const [searchTerm, setSearchTerm] = useState("")
    const [loading, setLoading] = useState(true)
    const [searching, setSearching] = useState(false)
    const searchInputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (searchInputRef.current) searchInputRef.current.focus()
    }, [])

    useEffect(() => {
        apiClient.get('/familia/combo-familia')
            .then(({ data }) => setFamilias(Array.isArray(data.data) ? data.data : []))
            .catch(() => setFamilias([]))
    }, [])

    // Lo que ya está en pantalla: al escanear, el buscador se llena y se vacía sin tener que cargar de nuevo
    const cargado = useRef<string | null>(null)

    useEffect(() => {
        if (!bodegaId) return
        const texto = searchTerm.trim()
        const consulta = `${bodegaId}|${texto}`
        if (cargado.current === consulta) return

        let vigente = true
        const espera = setTimeout(async () => {
            setSearching(true)
            try {
                const params = { id_bodega: bodegaId, ...(texto ? { search: texto } : {}) }
                const { data } = await apiClient.get('/producto/combo-producto', { params })
                if (!vigente) return
                const lista = data.data || data
                setProductos(Array.isArray(lista) ? lista : [])
                cargado.current = consulta
            } catch (error) {
                console.error('Error cargando productos:', error)
            } finally {
                if (vigente) {
                    setSearching(false)
                    setLoading(false)
                }
            }
        }, cargado.current === null ? 0 : 400)

        return () => {
            vigente = false
            clearTimeout(espera)
            setSearching(false)
        }
    }, [searchTerm, bodegaId])

    // Las lecturas van en fila: el lector puede mandar la siguiente antes de que responda la anterior
    const fila = useRef(Promise.resolve())
    const [leyendo, setLeyendo] = useState(0)
    const [ultimo, setUltimo] = useState<{ texto: string; bien: boolean } | null>(null)
    const alLeer = useRef<(texto: string) => Promise<void>>(async () => {})

    alLeer.current = async (texto) => {
        if (!sePuedeAgregar()) return
        const lectura = await leer(texto, bodegaId!, productos)

        if (lectura.tipo === "producto") {
            onProductSelect(lectura.producto, lectura.cantidad)
            sonar(true)
            setUltimo({ texto: `${String(lectura.cantidad).replace(".", ",")} × ${lectura.producto.nombre}`, bien: true })
        } else if (lectura.tipo === "varios") {
            setUltimo(null)
            setSearchTerm(actual => actual || lectura.texto)
        } else {
            sonar(false)
            setUltimo({ texto: lectura.mensaje, bien: false })
            avisar(lectura.mensaje, "error", 6000)
        }
    }

    const encolar = (texto: string) => {
        setSearchTerm("")
        setLeyendo(n => n + 1)
        fila.current = fila.current
            .then(() => alLeer.current(texto))
            .catch(() => sonar(false)) // apiClient ya mostró el motivo
            .finally(() => setLeyendo(n => n - 1))
    }

    // Filtro por categoría
    useEffect(() => {
        let filtered = productos
        if (selectedCategory !== "todos") {
            filtered = filtered.filter(product =>
                product.familia.nombre.toLowerCase().includes(selectedCategory.toLowerCase())
            )
        }
        setFilteredProducts(filtered)
    }, [productos, selectedCategory])

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            // Del campo y no del estado: el lector escribe más rápido de lo que React actualiza
            const texto = e.currentTarget.value.trim()
            if (texto) encolar(texto)
        }
        if (e.key === 'Escape') {
            setSearchTerm("")
            searchInputRef.current?.focus()
        }
    }

    const sePuedeAgregar = (): boolean => {
        if (!bodegaId) {
            window.dispatchEvent(new CustomEvent('showError', {
                detail: { message: 'Selecciona una bodega primero', type: 'warning', html: true, autoClose: true, duration: 5000 }
            }));
            return false;
        }
        if (!selectedCliente) {
            window.dispatchEvent(new CustomEvent('showError', {
                detail: { message: 'Selecciona un cliente primero', type: 'warning', html: true, autoClose: true, duration: 5000 }
            }));
            return false;
        }
        return true;
    }

    const handleProductSelect = (product: Producto) => {
        if (!sePuedeAgregar()) return;
        onProductSelect(product);

        // Solo enfocar si NO es dispositivo táctil (evita teclado emergente en móvil/tablet)
        const isTouch = window.matchMedia('(pointer: coarse)').matches;
        if (!isTouch) {
            setTimeout(() => searchInputRef.current?.focus(), 100);
        }
    }

    const categories = [
        { id: "todos", name: "TODOS" },
        ...familias.map(familia => ({
            id: familia.nombre.toLowerCase(),
            name: familia.nombre.toUpperCase()
        }))
    ]

    const formatPrice = (price: string) => {
        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            minimumFractionDigits: 0,
        }).format(Number.parseFloat(price))
    }

    const getStockStatus = (quantity: number) => {
        if (quantity <= 0) return { color: "destructive", text: "Sin stock" }
        if (quantity <= 5) return { color: "warning", text: "Poco stock" }
        return { color: "success", text: "En stock" }
    }

    const getImageUrl = (imagenPath: string | null) => {
        if (!imagenPath) return null
        if (imagenPath.startsWith('http')) return imagenPath
        return 'https://porfaolioerpbucket.nyc3.digitaloceanspaces.com/' + imagenPath.replace(/^\//, '')
    }

    const getTotalStock = (inventarios: any[]) => {
        return inventarios.reduce((total, inv) => total + Number.parseFloat(inv.cantidad), 0)
    }

    // Si no hay bodega, mostrar mensaje (no se pueden cargar productos)
    if (!bodegaId) {
        return (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center">
                <Warehouse className="h-16 w-16 text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium mb-2">Selecciona una bodega</h3>
                <p className="text-muted-foreground text-sm">Usa el selector en la barra superior.</p>
            </div>
        )
    }

    return (
        <div className="p-3 sm:p-4">
            {/* Barra de búsqueda */}
            <div className="relative mb-4">
                <div className="flex items-center gap-2">
                    <Barcode className="h-5 w-5 text-primary" />
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                            ref={searchInputRef}
                            id={ID_BUSCADOR}
                            autoComplete="off"
                            title="F2 para volver aquí. Escribe 3* antes del código para agregar 3"
                            placeholder="Escanear código de barras o buscar producto..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            onKeyDown={handleKeyDown}
                            autoFocus
                            className="pl-10 pr-10 text-base sm:text-lg py-2 h-10 sm:h-12 bg-input border border-border shadow-sm focus:ring-2 focus:ring-primary/40 focus:border-primary"
                        />
                        {(searching || leyendo > 0 || (searchTerm === "" && loading)) && (
                            <div className="absolute right-3 top-1/2 -translate-y-1/2">
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Categorías */}
            <div className="flex flex-wrap gap-1 mb-4 max-h-16 overflow-y-auto">
                <span
                    onClick={() => setSelectedCategory("todos")}
                    className={`inline-flex items-center px-2 py-1 rounded-full text-xs cursor-pointer transition-colors ${
                        selectedCategory === "todos"
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:bg-muted/80"
                    }`}
                >
                    TODOS
                </span>
                {categories.slice(1, 15).map((category) => (
                    <span
                        key={category.id}
                        onClick={() => setSelectedCategory(category.id)}
                        className={`inline-flex items-center px-2 py-1 rounded-full text-xs cursor-pointer transition-colors ${
                            selectedCategory === category.id
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground hover:bg-muted/80"
                        }`}
                    >
                        {category.name.split(' ')[0]}
                    </span>
                ))}
                {categories.length > 15 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-xs bg-muted text-muted-foreground">
                        +{categories.length - 15}
                    </span>
                )}
            </div>

            {/* Contador y limpiar búsqueda */}
            <div className="mb-4 flex justify-between items-center gap-3">
                <p className="text-sm font-semibold text-foreground">
                    Productos encontrados: {filteredProducts.length}
                </p>
                {ultimo && !searchTerm && (
                    <p aria-live="polite" className={`truncate text-sm ${ultimo.bien ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                        {ultimo.bien ? "Agregado: " : ""}{ultimo.texto}
                    </p>
                )}
                {searchTerm && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setSearchTerm("")
                            searchInputRef.current?.focus()
                        }}
                        className="text-xs"
                    >
                        Limpiar búsqueda
                    </Button>
                )}
            </div>
            
            {/* Grid de productos - Responsivo */}
            {loading || searching ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3">
                    {Array.from({ length: 10 }).map((_, i) => (
                        <Card key={i} className="p-2 sm:p-3 animate-pulse">
                            <div className="h-24 sm:h-28 bg-muted rounded mb-2"></div>
                            <div className="h-3 bg-muted rounded mb-1"></div>
                            <div className="h-3 bg-muted rounded w-2/3 mb-2"></div>
                            <div className="h-5 bg-muted rounded w-1/2"></div>
                        </Card>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3">
                    {filteredProducts.map((product) => {
                        const totalStock = getTotalStock(product.inventarios)
                        const stockStatus = getStockStatus(totalStock)

                        return (
                            <Card
                                key={product.id}
                                className="cursor-pointer transition-all hover:shadow-lg group border overflow-hidden flex flex-col h-full"
                                onClick={() => handleProductSelect(product)}
                            >
                                {/* Imagen / placeholder */}
                                <div className="relative bg-muted aspect-square w-full overflow-hidden">
                                    {product.familia?.nombre && (
                                        <div className="absolute top-1 left-1 bg-black/50 text-white text-[9px] sm:text-[10px] px-1.5 py-0.5 rounded-sm z-10 font-medium uppercase tracking-wider backdrop-blur-[1px]">
                                            {product.familia.nombre}
                                        </div>
                                    )}
                                    {product.imagen ? (
                                        <img
                                            src={getImageUrl(product.imagen) || ''}
                                            alt={product.nombre}
                                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                            onError={(e) => {
                                                e.currentTarget.style.display = 'none'
                                            }}
                                        />
                                    ) : (
                                        <div className="absolute inset-0 flex items-center justify-center">
                                            <Package className="h-8 w-8 sm:h-10 sm:w-10 text-muted-foreground" />
                                        </div>
                                    )}
                                </div>

                                {/* Contenido */}
                                <div className="p-2 sm:p-3 flex flex-col flex-1">
                                    <h3 className="font-bold text-xs sm:text-sm line-clamp-2 leading-tight text-center min-h-[2rem]">
                                        {product.nombre}
                                    </h3>
                                    <div className="text-center my-1 sm:my-2">
                                        {(() => {
                                            const precioNumber = Number(product.precio)
                                            const formattedPrice = formatPrice(`${precioNumber}`)
                                            const isHighPrice = precioNumber >= 1000000
                                            return (
                                                <div className={`${isHighPrice ? "text-sm sm:text-base" : "text-base sm:text-lg"} font-bold text-primary/90 group-hover:text-primary`}>
                                                    {formattedPrice}
                                                </div>
                                            )
                                        })()}
                                    </div>
                                    <div className="flex items-center justify-between gap-1 mt-auto border-t pt-1.5 sm:pt-2 text-[10px] sm:text-xs">
                                        <div className="flex items-center gap-1">
                                            <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${
                                                stockStatus.color === "destructive"
                                                    ? "bg-destructive"
                                                    : stockStatus.color === "warning"
                                                    ? "bg-warning"
                                                    : "bg-success"
                                            }`} />
                                            <span className="text-muted-foreground">{stockStatus.text}</span>
                                        </div>
                                        <span className="font-mono bg-muted px-1.5 py-0.5 rounded">
                                            {totalStock}
                                        </span>
                                    </div>
                                </div>
                            </Card>
                        )
                    })}
                </div>
            )}

            {/* Estado vacío */}
            {filteredProducts.length === 0 && !loading && !searching && (
                <div className="text-center py-12">
                    <Package className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                    <p className="text-muted-foreground mb-2">No se encontraron productos</p>
                    {searchTerm && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setSearchTerm("")
                                searchInputRef.current?.focus()
                            }}
                        >
                            Ver todos los productos
                        </Button>
                    )}
                </div>
            )}
        </div>
    )
}
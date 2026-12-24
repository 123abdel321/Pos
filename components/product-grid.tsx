// components/product-grid.tsx

"use client"

import { memo, useState, useEffect, useRef, useMemo, useDeferredValue, useCallback } from "react"
import { ID_BUSCADOR } from "@/hooks/useAtajos"
import { useCatalogo } from "@/hooks/useCatalogo"
import { avisar } from "@/lib/avisar"
import { buscarEnCatalogo } from "@/lib/catalogo"
import { leer, sonar } from "@/lib/escaner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Package, Warehouse, ScanBarcode, LayoutGrid, Plus, X, CheckCircle2, AlertCircle, PackageSearch } from "lucide-react"
import { cn } from "@/lib/utils"
import { Producto, Familia } from '@/types/producto'
import apiClient from "@/app/api/apiClient"

interface ProductGridProps {
    onProductSelect: (product: Producto, quantity?: number) => void
    bodegaId: number | null
    /** Con la empresa, el catálogo guardado en el equipo no se mezcla entre empresas. */
    empresaId: number | null
    selectedCliente: any | null
}

/** Cuántas tarjetas se dibujan de una vez: el resto aparece al bajar. */
const POR_TANDA = 60

const formatoPeso = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0 })

const urlImagen = (imagenPath: string | null) => {
    if (!imagenPath) return null
    if (imagenPath.startsWith('http')) return imagenPath
    return 'https://porfaolioerpbucket.nyc3.digitaloceanspaces.com/' + imagenPath.replace(/^\//, '')
}

const existenciasDe = (producto: Producto) =>
    producto.inventarios.reduce((total, inv) => total + (Number.parseFloat(inv.cantidad) || 0), 0)

/**
 * Catálogo de la bodega. Con el catálogo en el equipo, buscar y escanear no esperan al servidor;
 * si el ERP todavía no lo ofrece, busca en el servidor como antes.
 */
export const ProductGrid = memo(function ProductGrid({ onProductSelect, bodegaId, empresaId, selectedCliente }: ProductGridProps) {
    const { catalogo, estado } = useCatalogo(empresaId, bodegaId)
    const local = estado === "local" && catalogo !== null

    const [searchTerm, setSearchTerm] = useState("")
    // Mientras se escribe, el campo responde primero y la lista se pone al día después
    const busqueda = useDeferredValue(searchTerm)
    const [idFamilia, setIdFamilia] = useState<number | null>(null)
    const [limite, setLimite] = useState(POR_TANDA)
    const searchInputRef = useRef<HTMLInputElement>(null)

    // --- Búsqueda en el servidor: solo si no hay catálogo en el equipo ---
    const [delServidor, setDelServidor] = useState<Producto[]>([])
    const [familiasServidor, setFamiliasServidor] = useState<Familia[]>([])
    const [searching, setSearching] = useState(false)
    const cargado = useRef<string | null>(null)

    useEffect(() => {
        if (estado !== "servidor") return
        apiClient.get('/familia/combo-familia')
            .then(({ data }) => setFamiliasServidor(Array.isArray(data.data) ? data.data : []))
            .catch(() => setFamiliasServidor([]))
    }, [estado])

    useEffect(() => {
        if (estado !== "servidor" || !bodegaId) return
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
                setDelServidor(Array.isArray(lista) ? lista : [])
                cargado.current = consulta
            } catch (error) {
                console.error('Error cargando productos:', error)
            } finally {
                if (vigente) setSearching(false)
            }
        }, cargado.current === null ? 0 : 400)

        return () => {
            vigente = false
            clearTimeout(espera)
            setSearching(false)
        }
    }, [searchTerm, bodegaId, estado])

    // --- Lo que se muestra ---
    const todos = local ? catalogo.productos : delServidor
    const familias: Familia[] = local ? catalogo.familias : familiasServidor

    const encontrados = useMemo(
        () => local ? buscarEnCatalogo(catalogo, busqueda) : delServidor,
        [local, catalogo, busqueda, delServidor]
    )

    const cuentaPorFamilia = useMemo(() => encontrados.reduce<Record<number, number>>((cuenta, p) => {
        if (p.familia?.id) cuenta[p.familia.id] = (cuenta[p.familia.id] || 0) + 1
        return cuenta
    }, {}), [encontrados])

    const filteredProducts = useMemo(
        () => idFamilia === null ? encontrados : encontrados.filter(p => p.familia?.id === idFamilia),
        [encontrados, idFamilia]
    )

    // Con el catálogo completo, solo las familias que tienen algo para vender en esta bodega
    const familiasVisibles = local ? familias.filter(f => cuentaPorFamilia[f.id] || f.id === idFamilia) : familias

    useEffect(() => { setLimite(POR_TANDA) }, [busqueda, idFamilia, bodegaId])

    // Al llegar al final de la lista se dibuja la siguiente tanda
    const final = useRef<HTMLDivElement>(null)
    useEffect(() => {
        const marca = final.current
        if (!marca || filteredProducts.length <= limite) return
        const observador = new IntersectionObserver(([entrada]) => {
            if (entrada.isIntersecting) setLimite(actual => actual + POR_TANDA)
        }, { rootMargin: "600px" })
        observador.observe(marca)
        return () => observador.disconnect()
    }, [filteredProducts.length, limite])

    // --- Lector de códigos ---
    // Las lecturas van en fila: el lector puede mandar la siguiente antes de que responda la anterior
    const fila = useRef(Promise.resolve())
    const [leyendo, setLeyendo] = useState(0)
    const [ultimo, setUltimo] = useState<{ texto: string; bien: boolean } | null>(null)
    const alLeer = useRef<(texto: string) => Promise<void>>(async () => {})

    alLeer.current = async (texto) => {
        if (!sePuedeAgregar()) return
        const lectura = await leer(texto, bodegaId!, todos, local ? catalogo : null)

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

    function sePuedeAgregar(): boolean {
        if (!bodegaId) {
            avisar('Selecciona una bodega primero', 'warning', 5000)
            return false
        }
        if (!selectedCliente) {
            avisar('Selecciona un cliente primero', 'warning', 5000)
            return false
        }
        return true
    }

    // La tarjeta no se vuelve a dibujar por cada cambio del pedido: la función es siempre la misma
    const alElegir = useRef<(producto: Producto) => void>(() => {})
    alElegir.current = (product) => {
        if (!sePuedeAgregar()) return
        onProductSelect(product)

        // Solo enfocar si NO es dispositivo táctil (evita teclado emergente en móvil/tablet)
        if (!window.matchMedia('(pointer: coarse)').matches) {
            setTimeout(() => searchInputRef.current?.focus(), 100)
        }
    }
    const handleProductSelect = useCallback((producto: Producto) => alElegir.current(producto), [])

    const limpiarBusqueda = () => {
        setSearchTerm("")
        searchInputRef.current?.focus()
    }

    // Si no hay bodega, no se pueden cargar productos
    if (!bodegaId) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-warning-soft">
                    <Warehouse className="h-8 w-8 text-warning" />
                </div>
                <h3 className="text-base font-semibold">Elige una bodega para vender</h3>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">Los productos y su inventario salen de la bodega. Elígela en la barra de arriba.</p>
            </div>
        )
    }

    const cargando = estado === "cargando" || (estado === "servidor" && cargado.current === null) || (!local && searching)

    return (
        <div className="min-h-full">
            {/* Buscador y familias */}
            <div className="sticky top-0 z-20 border-b bg-background/90 px-4 pb-3 pt-4 backdrop-blur-md sm:px-5">
                <div className="group relative">
                    <ScanBarcode className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary" />
                    <Input
                        ref={searchInputRef}
                        id={ID_BUSCADOR}
                        autoComplete="off"
                        title="F2 para volver aquí. Escribe 3* antes del código para agregar 3"
                        placeholder="Escanea el código de barras o busca un producto…"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        onKeyDown={handleKeyDown}
                        autoFocus
                        className="h-12 rounded-xl pl-12 pr-24 text-base font-medium shadow-xs md:text-[15px]"
                    />
                    <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-2">
                        {(searching || leyendo > 0 || cargando) && (
                            <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                        )}
                        {searchTerm ? (
                            <button
                                onClick={limpiarBusqueda}
                                className="flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                title="Limpiar (Esc)"
                            >
                                <X className="h-3.5 w-3.5" /> Limpiar
                            </button>
                        ) : (
                            <kbd className="tecla hidden text-muted-foreground sm:inline-flex">F2</kbd>
                        )}
                    </div>
                </div>

                {familiasVisibles.length > 0 && (
                    <div className="sin-barra -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1">
                        <BotonFamilia activa={idFamilia === null} cuenta={encontrados.length} onClick={() => setIdFamilia(null)}>
                            <LayoutGrid className="h-3.5 w-3.5" />
                            <span>Todos</span>
                        </BotonFamilia>
                        {familiasVisibles.map((familia) => (
                            <BotonFamilia
                                key={familia.id}
                                activa={idFamilia === familia.id}
                                cuenta={cuentaPorFamilia[familia.id]}
                                onClick={() => setIdFamilia(actual => actual === familia.id ? null : familia.id)}
                            >
                                <span className="max-w-[160px] truncate">{familia.nombre}</span>
                            </BotonFamilia>
                        ))}
                    </div>
                )}
            </div>

            <div className="px-4 py-4 sm:px-5">
                {/* Resultado y último escaneo */}
                <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
                    <p className="text-[13px] text-muted-foreground">
                        {cargando ? "Cargando productos…" : (
                            <><b className="font-semibold text-foreground">{filteredProducts.length.toLocaleString("es-CO")}</b> {filteredProducts.length === 1 ? "producto" : "productos"}{busqueda ? <> para «{busqueda}»</> : null}</>
                        )}
                    </p>
                    {ultimo && !searchTerm && (
                        <p
                            aria-live="polite"
                            className={cn(
                                "flex min-w-0 items-center gap-1.5 truncate rounded-full border px-2.5 py-1 text-xs font-semibold",
                                ultimo.bien ? "border-success-line bg-success-soft text-success" : "border-destructive-line bg-destructive-soft text-destructive"
                            )}
                        >
                            {ultimo.bien ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
                            <span className="truncate">{ultimo.bien ? "Agregado: " : ""}{ultimo.texto}</span>
                        </p>
                    )}
                </div>

                {/* Productos */}
                {cargando && filteredProducts.length === 0 ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
                        {Array.from({ length: 12 }).map((_, i) => (
                            <div key={i} className="overflow-hidden rounded-xl border bg-card">
                                <div className="aspect-[4/3] animate-pulse bg-muted" />
                                <div className="space-y-2 p-3">
                                    <div className="h-3 animate-pulse rounded bg-muted" />
                                    <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                                    <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : filteredProducts.length > 0 ? (
                    <>
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
                            {filteredProducts.slice(0, limite).map((product) => (
                                <TarjetaProducto key={product.id} product={product} onSelect={handleProductSelect} />
                            ))}
                        </div>
                        {filteredProducts.length > limite && (
                            <div ref={final} className="flex justify-center py-6">
                                <Button variant="outline" size="sm" onClick={() => setLimite(actual => actual + POR_TANDA)}>
                                    Ver más ({(filteredProducts.length - limite).toLocaleString("es-CO")})
                                </Button>
                            </div>
                        )}
                    </>
                ) : (
                    <div className="flex flex-col items-center py-16 text-center">
                        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" />
                        </div>
                        <p className="text-base font-semibold">No encontramos productos</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {searchTerm ? "Revisa el código o busca con otra palabra." : idFamilia !== null ? "Esta familia no tiene productos en la bodega." : "Esta bodega no tiene productos para vender."}
                        </p>
                        {(searchTerm || idFamilia !== null) && (
                            <Button variant="outline" size="sm" onClick={() => { setIdFamilia(null); limpiarBusqueda() }} className="mt-4">
                                Ver todos los productos
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
})

function BotonFamilia({ activa, cuenta, onClick, children }: { activa: boolean; cuenta?: number; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            onClick={onClick}
            aria-pressed={activa}
            className={cn(
                "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
                activa
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-secondary-foreground hover:border-primary hover:text-foreground"
            )}
        >
            {children}
            {!!cuenta && (
                <span className={cn("cifra text-[11px] font-semibold", activa ? "text-white/75" : "text-muted-foreground")}>{cuenta.toLocaleString("es-CO")}</span>
            )}
        </button>
    )
}

/** Solo se vuelve a dibujar si cambia ese producto (precio, existencias, foto). */
const TarjetaProducto = memo(function TarjetaProducto({ product, onSelect }: { product: Producto; onSelect: (producto: Producto) => void }) {
    const totalStock = existenciasDe(product)
    const precio = Number(product.precio)

    return (
        <button
            onClick={() => onSelect(product)}
            title={`${product.codigo} - ${product.nombre}`}
            className="group relative flex flex-col overflow-hidden rounded-xl border bg-card text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-primary-line hover:shadow-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25 active:translate-y-0 active:scale-[0.98]"
        >
            <div className="relative aspect-[4/3] w-full overflow-hidden">
                <ImagenProducto
                    url={urlImagen(product.imagen ?? null)}
                    nombre={product.nombre}
                    familia={product.familia?.nombre}
                />
                <span
                    className={cn(
                        "cifra absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10.5px] font-bold shadow-xs backdrop-blur",
                        totalStock <= 0
                            ? "bg-destructive text-white"
                            : totalStock <= 5
                                ? "bg-warning text-warning-foreground"
                                : "bg-white/85 text-[#344054] dark:bg-black/50 dark:text-white"
                    )}
                    title={totalStock <= 0 ? "Sin stock" : totalStock <= 5 ? "Poco stock" : "En stock"}
                >
                    {totalStock <= 0 ? "Agotado" : `${totalStock.toLocaleString("es-CO")} und`}
                </span>
                <span className="absolute bottom-2 right-2 flex h-8 w-8 translate-y-1 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow-md transition-all group-hover:translate-y-0 group-hover:opacity-100">
                    <Plus className="h-4 w-4" />
                </span>
            </div>

            <div className="flex flex-1 flex-col gap-1 p-3">
                <h3 className="line-clamp-2 min-h-[2.4em] text-[13px] font-semibold leading-[1.2]">
                    {product.nombre}
                </h3>
                <p className="truncate font-mono text-[10.5px] text-muted-foreground">{product.codigo}</p>
                <p className={cn(
                    "cifra mt-auto pt-1 font-bold text-foreground transition-colors group-hover:text-primary",
                    precio >= 1000000 ? "text-[14px]" : "text-[16px]"
                )}>
                    {formatoPeso.format(precio || 0)}
                </p>
            </div>
        </button>
    )
})

// Tonos para los productos sin foto: cada familia conserva el suyo
const TONOS = [
    "bg-[#eef3ff] text-[#1d4ed8] dark:bg-[#1d4ed8]/15 dark:text-[#7ea6ff]",
    "bg-[#ecfdf3] text-[#067647] dark:bg-[#17b26a]/15 dark:text-[#47cd89]",
    "bg-[#fffaeb] text-[#b54708] dark:bg-[#f79009]/15 dark:text-[#fdb022]",
    "bg-[#fdf2fa] text-[#c11574] dark:bg-[#ee46bc]/15 dark:text-[#f670c7]",
    "bg-[#f4f3ff] text-[#5925dc] dark:bg-[#7a5af8]/15 dark:text-[#9b8afb]",
    "bg-[#ecfdff] text-[#0e7090] dark:bg-[#06aed4]/15 dark:text-[#22ccee]",
]

const tonoDe = (texto = "") => TONOS[texto.split("").reduce((suma, letra) => suma + letra.charCodeAt(0), 0) % TONOS.length]

function ImagenProducto({ url, nombre, familia }: { url: string | null; nombre: string; familia?: string }) {
    const [fallo, setFallo] = useState(false)

    if (url && !fallo) {
        return (
            <img
                src={url}
                alt={nombre}
                loading="lazy"
                decoding="async"
                onError={() => setFallo(true)}
                className="h-full w-full bg-muted object-cover transition-transform duration-300 group-hover:scale-105"
            />
        )
    }

    const iniciales = nombre.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase()

    return (
        <div className={cn("flex h-full w-full flex-col items-center justify-center gap-1", tonoDe(familia || nombre))}>
            <span className="text-2xl font-bold tracking-tight opacity-90">{iniciales || <Package className="h-8 w-8" />}</span>
            {familia && <span className="max-w-[85%] truncate text-[10px] font-semibold uppercase tracking-wider opacity-70">{familia}</span>}
        </div>
    )
}

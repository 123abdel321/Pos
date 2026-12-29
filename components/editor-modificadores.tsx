"use client"

import { useEffect, useMemo, useState } from "react"
import { Check, Loader2, Package, Plus, Search, SlidersHorizontal, Star, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useCatalogo } from "@/hooks/useCatalogo"
import { buscarEnCatalogo, normalizar } from "@/lib/catalogo"
import { guardarModificadores, leerModificadores, type ConfigModificadores, type GrupoModificador, type OpcionModificador, type ProductoDelGrupo } from "@/lib/modificadores"
import { formatoPeso } from "@/lib/pedidos"
import { cn } from "@/lib/utils"

const NUEVO: GrupoModificador = { nombre: "", familias: [], productos: [], obligatorio: false, multiple: true, opciones: [{ nombre: "", id_producto: null, producto: null }] }

/**
 * Grupos de modificadores de la empresa: «Término» (elige una, obligatorio), «Sin…» (varias), «Adiciones» (con precio).
 * Una opción con producto del ERP se cobra como adición; sin producto, va como observación.
 */
export function EditorModificadores({ empresaId, bodegaId, onGuardado, onClose }: {
    empresaId: number | null
    bodegaId: number | null
    onGuardado: () => void
    onClose: () => void
}) {
    const [config, setConfig] = useState<ConfigModificadores | null>(null)
    const [grupos, setGrupos] = useState<GrupoModificador[]>([])
    const [elegido, setElegido] = useState(0)
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState("")
    /** Índice de la opción a la que se le busca el producto que cobra, o «grupo» para agregar un producto al grupo. */
    const [buscandoPara, setBuscandoPara] = useState<number | "grupo" | null>(null)

    useEffect(() => {
        leerModificadores()
            .then(c => { setConfig(c); setGrupos(c.grupos.map(g => ({ ...g, productos: g.productos ?? [] }))) })
            .catch(() => setError("No se pudieron leer los modificadores. Revisa la conexión o que el ERP esté actualizado."))
    }, [])

    const actual = grupos[elegido]

    const cambiar = (cambio: Partial<GrupoModificador>) =>
        setGrupos(lista => lista.map((g, i) => i === elegido ? { ...g, ...cambio } : g))

    const cambiarOpcion = (j: number, cambio: Partial<OpcionModificador>) =>
        cambiar({ opciones: actual.opciones.map((o, k) => k === j ? { ...o, ...cambio } : o) })

    const agregar = () => {
        setGrupos(lista => [...lista, { ...NUEVO, opciones: [...NUEVO.opciones] }])
        setElegido(grupos.length)
    }

    const quitar = () => {
        setGrupos(lista => lista.filter((_, i) => i !== elegido))
        setElegido(e => Math.max(0, e - 1))
    }

    const problema = grupos.some(g => !g.nombre.trim()) ? "Cada grupo necesita un nombre."
        : grupos.some(g => !g.opciones.length || g.opciones.some(o => !o.nombre.trim())) ? "Cada opción necesita un nombre."
            : grupos.some(g => !g.familias.length && !g.productos.length) ? "Cada grupo necesita al menos un producto o una familia: si no, no aparece en ninguno."
                : ""

    const guardar = async () => {
        if (guardando || problema) return
        setGuardando(true)
        try {
            const nueva = await guardarModificadores(grupos)
            setConfig(nueva)
            setGrupos(nueva.grupos)
            onGuardado()
        } catch {
            // apiClient ya mostró el motivo
        } finally {
            setGuardando(false)
        }
    }

    return (
        <Dialog open onOpenChange={abierto => !abierto && !guardando && onClose()}>
            <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-2xl p-0">
                <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b px-5 py-4 text-left">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><SlidersHorizontal className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0">
                        <DialogTitle className="text-[17px]">Modificadores</DialogTitle>
                        <DialogDescription className="text-[13px]">
                            Lo que se elige al tocar un producto: las partes de un menú (sopa, principio, proteína), el término o las adiciones. Una opción con producto se cobra aparte; sin producto va escrita en la comanda.
                        </DialogDescription>
                    </div>
                </DialogHeader>

                {!config ? (
                    <div className="flex min-h-[240px] items-center justify-center p-8 text-center text-[13px] text-muted-foreground">
                        {error || <Loader2 className="h-5 w-5 animate-spin" />}
                    </div>
                ) : (
                    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden sm:grid-cols-[220px_1fr]">
                        <div className="flex min-h-0 flex-col border-b bg-surface-2 sm:border-b-0 sm:border-r">
                            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
                                {grupos.length === 0 && <p className="px-2 py-6 text-center text-[12.5px] text-muted-foreground">Sin grupos: los productos se agregan directo, como siempre.</p>}
                                {grupos.map((g, i) => (
                                    <button
                                        key={i}
                                        onClick={() => setElegido(i)}
                                        aria-pressed={i === elegido}
                                        className={cn(
                                            "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold transition-colors",
                                            i === elegido ? "bg-card text-foreground shadow-xs ring-1 ring-border" : "text-secondary-foreground hover:bg-card/70"
                                        )}
                                    >
                                        <span className="truncate">{g.nombre.trim() || "Sin nombre"}</span>
                                        <span className="cifra shrink-0 rounded-full bg-muted px-2 text-[11px] font-bold leading-5 text-muted-foreground">{g.opciones.length}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="border-t p-2">
                                <Button variant="ghost" size="sm" className="w-full justify-start" onClick={agregar} disabled={grupos.length >= 40}>
                                    <Plus /> Agregar grupo
                                </Button>
                            </div>
                        </div>

                        {actual ? (
                            <div className="min-h-0 space-y-5 overflow-y-auto p-4">
                                <div className="flex items-center gap-2">
                                    <Input
                                        value={actual.nombre}
                                        onChange={e => cambiar({ nombre: e.target.value })}
                                        maxLength={60}
                                        placeholder="Nombre: Sopa, Principio, Proteína, Término…"
                                        className="h-10 font-semibold"
                                        aria-label="Nombre del grupo"
                                    />
                                    <Button variant="peligro" size="icon" className="h-10 w-10 shrink-0" title="Quitar este grupo" onClick={quitar}>
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    <Opcion activa={actual.obligatorio} onClick={() => cambiar({ obligatorio: !actual.obligatorio })}>Obligatorio</Opcion>
                                    <Opcion activa={actual.multiple} onClick={() => cambiar({ multiple: !actual.multiple })}>Se pueden elegir varias</Opcion>
                                </div>

                                <section>
                                    <h3 className="mb-2 text-[13px] font-semibold">Opciones</h3>
                                    <div className="space-y-2">
                                        {actual.opciones.map((o, j) => (
                                            <div key={j} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-2">
                                                <Input
                                                    value={o.nombre}
                                                    onChange={e => cambiarOpcion(j, { nombre: e.target.value })}
                                                    maxLength={60}
                                                    placeholder="Ej.: Término medio, Sin cebolla, Extra queso"
                                                    className="h-9 min-w-[180px] flex-1"
                                                    aria-label="Nombre de la opción"
                                                />
                                                {o.producto ? (
                                                    <span className="flex h-9 items-center gap-1.5 rounded-lg bg-primary-soft pl-2.5 pr-1 text-[12.5px] font-semibold text-primary">
                                                        Cobra {o.producto.codigo} · <span className="cifra">{formatoPeso(Number(o.producto.precio) || 0)}</span>
                                                        <button onClick={() => cambiarOpcion(j, { id_producto: null, producto: null })} title="No cobrar: solo observación" className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-card">
                                                            <X className="h-3.5 w-3.5" />
                                                        </button>
                                                    </span>
                                                ) : (
                                                    <Button variant="outline" size="sm" className="h-9" onClick={() => setBuscandoPara(j)}>Cobrar con un producto</Button>
                                                )}
                                                <button
                                                    onClick={() => cambiar({
                                                        // En «elige una», solo una puede venir marcada
                                                        opciones: actual.opciones.map((x, k) => k === j ? { ...x, defecto: !x.defecto } : actual.multiple ? x : { ...x, defecto: false }),
                                                    })}
                                                    aria-pressed={!!o.defecto}
                                                    title="Viene marcada al abrir: solo se toca si el cliente quiere otra"
                                                    className={cn(
                                                        "flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-semibold transition-colors",
                                                        o.defecto ? "border-primary bg-primary-soft text-primary" : "border-border text-muted-foreground hover:border-primary",
                                                    )}
                                                >
                                                    <Star className={cn("h-3.5 w-3.5", o.defecto && "fill-current")} /> Por defecto
                                                </button>
                                                <Button variant="ghost" size="icon" className="h-9 w-9" title="Quitar la opción" onClick={() => cambiar({ opciones: actual.opciones.filter((_, k) => k !== j) })}>
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        ))}
                                        <Button variant="ghost" size="sm" onClick={() => cambiar({ opciones: [...actual.opciones, { nombre: "", id_producto: null, producto: null }] })} disabled={actual.opciones.length >= 30}>
                                            <Plus /> Agregar opción
                                        </Button>
                                    </div>
                                </section>

                                <Productos elegidos={actual.productos} onQuitar={id => cambiar({ productos: actual.productos.filter(p => p.id !== id) })} onAgregar={() => setBuscandoPara("grupo")} />
                                <Familias config={config} elegidas={actual.familias} onCambio={familias => cambiar({ familias })} />
                            </div>
                        ) : (
                            <div className="flex items-center justify-center p-8 text-center text-[13px] text-muted-foreground">
                                Crea un grupo, por ejemplo «Sopa» para el Menú #1 o «Término» para las carnes.
                            </div>
                        )}
                    </div>
                )}

                <div className="flex flex-col gap-2 border-t bg-surface-2 px-5 py-3 sm:flex-row sm:items-center">
                    <p className="flex-1 text-[12.5px] font-medium text-destructive">{config ? problema : ""}</p>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={onClose} disabled={guardando}>Cancelar</Button>
                        <Button onClick={guardar} disabled={!config?.puede_configurar || guardando || !!problema}>
                            {guardando ? <Loader2 className="animate-spin" /> : <Check />} Guardar
                        </Button>
                    </div>
                </div>

                {buscandoPara !== null && actual && (
                    <BuscarProducto
                        empresaId={empresaId}
                        bodegaId={bodegaId}
                        titulo={buscandoPara === "grupo" ? "Producto que pregunta este grupo" : undefined}
                        descripcion={buscandoPara === "grupo" ? "Al tocarlo en la caja se abre el armador con este grupo. Ej.: Menú #1." : undefined}
                        onElegir={p => {
                            if (buscandoPara === "grupo") {
                                if (!actual.productos.some(x => x.id === p.id)) cambiar({ productos: [...actual.productos, { id: p.id, codigo: p.codigo, nombre: p.nombre }] })
                                setBuscandoPara(null)
                                return
                            }
                            const opcion = actual.opciones[buscandoPara]
                            cambiarOpcion(buscandoPara, {
                                id_producto: p.id,
                                producto: p,
                                nombre: opcion?.nombre.trim() ? opcion.nombre : p.nombre,
                            })
                            setBuscandoPara(null)
                        }}
                        onClose={() => setBuscandoPara(null)}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}

function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            onClick={onClick}
            aria-pressed={activa}
            className={cn(
                "flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors",
                activa ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-secondary-foreground hover:border-primary"
            )}
        >
            {activa && <Check className="h-3.5 w-3.5" />}
            {children}
        </button>
    )
}

function Familias({ config, elegidas, onCambio }: { config: ConfigModificadores; elegidas: number[]; onCambio: (familias: number[]) => void }) {
    const [busqueda, setBusqueda] = useState("")
    const lista = useMemo(() => {
        const q = normalizar(busqueda)
        return q ? config.familias.filter(f => normalizar(`${f.codigo} ${f.nombre}`).includes(q)) : config.familias
    }, [busqueda, config.familias])

    return (
        <section>
            <h3 className="mb-2 text-[13px] font-semibold">
                O en todos los productos de estas familias <span className="cifra font-medium text-muted-foreground">({elegidas.length})</span>
            </h3>
            <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar familia" className="h-9 pl-9" />
            </div>
            <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {lista.map(f => {
                    const activa = elegidas.includes(f.id)
                    return (
                        <button
                            key={f.id}
                            onClick={() => onCambio(activa ? elegidas.filter(id => id !== f.id) : [...elegidas, f.id])}
                            aria-pressed={activa}
                            className={cn(
                                "flex h-8 items-center gap-1 rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
                                activa ? "border-primary bg-primary-soft text-primary" : "border-border bg-card text-secondary-foreground hover:border-primary"
                            )}
                        >
                            {activa && <Check className="h-3.5 w-3.5" />}{f.nombre}
                        </button>
                    )
                })}
            </div>
        </section>
    )
}

function Productos({ elegidos, onQuitar, onAgregar }: { elegidos: ProductoDelGrupo[]; onQuitar: (id: number) => void; onAgregar: () => void }) {
    return (
        <section>
            <h3 className="mb-2 text-[13px] font-semibold">
                Se pregunta en estos productos <span className="cifra font-medium text-muted-foreground">({elegidos.length})</span>
            </h3>
            <div className="flex flex-wrap gap-1.5">
                {elegidos.map(p => (
                    <span key={p.id} className="flex h-8 items-center gap-1.5 rounded-full border border-primary bg-primary-soft pl-3 pr-1 text-[12.5px] font-semibold text-primary">
                        <Package className="h-3.5 w-3.5" /> {p.nombre}
                        <button onClick={() => onQuitar(p.id)} title="Quitar" className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-card">
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </span>
                ))}
                <Button variant="outline" size="sm" className="h-8 rounded-full" onClick={onAgregar}>
                    <Plus /> Agregar producto
                </Button>
            </div>
        </section>
    )
}

/** Busca un producto en el catálogo del equipo: el que cobra una opción, o el que pregunta el grupo. */
function BuscarProducto({ empresaId, bodegaId, titulo, descripcion, onElegir, onClose }: {
    empresaId: number | null
    bodegaId: number | null
    titulo?: string
    descripcion?: string
    onElegir: (producto: NonNullable<OpcionModificador["producto"]>) => void
    onClose: () => void
}) {
    const { catalogo } = useCatalogo(empresaId, bodegaId)
    const [texto, setTexto] = useState("")
    const resultados = useMemo(() => catalogo && texto.trim() ? buscarEnCatalogo(catalogo, texto).slice(0, 30) : [], [catalogo, texto])

    return (
        <Dialog open onOpenChange={abierto => !abierto && onClose()}>
            <DialogContent className="flex max-h-[80dvh] w-[calc(100vw-1.5rem)] max-w-md flex-col gap-0 overflow-hidden rounded-2xl p-0">
                <DialogHeader className="space-y-1 border-b px-5 py-4 text-left">
                    <DialogTitle className="text-[16px]">{titulo ?? "Producto que se cobra"}</DialogTitle>
                    <DialogDescription className="text-[13px]">{descripcion ?? "Se agrega como una línea más, con su precio e impuestos. Créalo en el ERP si todavía no existe."}</DialogDescription>
                </DialogHeader>
                <div className="border-b p-3">
                    <Input autoFocus value={texto} onChange={e => setTexto(e.target.value)} placeholder="Buscar por código o nombre" className="h-10 text-[16px]" />
                </div>
                <div className="min-h-[160px] flex-1 overflow-y-auto p-2">
                    {!catalogo ? (
                        <p className="py-8 text-center text-[13px] text-muted-foreground">Cargando el catálogo…</p>
                    ) : !texto.trim() ? (
                        <p className="py-8 text-center text-[13px] text-muted-foreground">Escribe para buscar, por ejemplo «queso».</p>
                    ) : resultados.length === 0 ? (
                        <p className="py-8 text-center text-[13px] text-muted-foreground">Nada con «{texto}».</p>
                    ) : resultados.map(p => (
                        <button
                            key={p.id}
                            onClick={() => onElegir(p as unknown as NonNullable<OpcionModificador["producto"]>)}
                            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2"
                        >
                            <span className="min-w-0 flex-1 truncate text-[13.5px]"><span className="font-mono text-[12px] text-muted-foreground">{p.codigo}</span> {p.nombre}</span>
                            <span className="cifra shrink-0 text-[13px] font-semibold">{formatoPeso(Number(p.precio) || 0)}</span>
                        </button>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    )
}

"use client";

import { memo, useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { ChevronDown, MapPin, Search, X } from "lucide-react";
import { Ubicacion } from "@/types/ubicacion";
import apiClient from "@/app/api/apiClient";
import { cn } from "@/lib/utils";

interface LocationSelectorProps {
    selectedLocation: Ubicacion | null;
    onLocationSelect: (location: Ubicacion) => void;
    occupiedLocationIds: number[];
    onClearLocation?: () => void;
}

function SelectorDeUbicacion({
    selectedLocation,
    onLocationSelect,
    occupiedLocationIds,
    onClearLocation,
}: LocationSelectorProps) {
    const [ubicaciones, setUbicaciones] = useState<Ubicacion[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [loading, setLoading] = useState(true);
    const [searching, setSearching] = useState(false);
    const [showSearch, setShowSearch] = useState(false);
    const [verTodas, setVerTodas] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            try {
                setSearching(true);
                const response = await apiClient.get("/ubicaciones-combo-general", {
                    params: { search: searchTerm },
                });
                setUbicaciones(response.data.data || []);
            } catch {
                setUbicaciones([]);
            } finally {
                setLoading(false);
                setSearching(false);
            }
        };

        const timeout = setTimeout(fetchData, 300);
        return () => clearTimeout(timeout);
    }, [searchTerm]);

    if (ubicaciones.length === 0 && !loading && !searchTerm) return null;

    const ocupadas = ubicaciones.filter(u => occupiedLocationIds.includes(u.id)).length;

    return (
        <div className="border-b bg-card px-4 py-2.5 sm:px-5">
            {/* Encabezado */}
            <div className="mb-2 flex items-center gap-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    Mesas y ubicaciones
                </div>
                <div className="hidden items-center gap-3 text-[11.5px] text-muted-foreground sm:flex">
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" />{ubicaciones.length - ocupadas} libres</span>
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warning" />{ocupadas} ocupadas</span>
                </div>
                <div className="ml-auto flex items-center gap-1">
                    {showSearch ? (
                        <div className="relative w-44 sm:w-56">
                            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                autoFocus
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === "Escape") {
                                        setShowSearch(false);
                                        setSearchTerm("");
                                    }
                                }}
                                placeholder="Buscar mesa…"
                                className="h-8 pl-8 pr-8 text-[13px]"
                            />
                            {searching ? (
                                <span className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                            ) : (
                                <button
                                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                                    onClick={() => {
                                        setShowSearch(false);
                                        setSearchTerm("");
                                    }}
                                    title="Cerrar búsqueda"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                    ) : (
                        <button
                            onClick={() => setShowSearch(true)}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            title="Buscar mesa"
                        >
                            <Search className="h-4 w-4" />
                        </button>
                    )}
                    <button
                        onClick={() => setVerTodas(v => !v)}
                        className="flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        title={verTodas ? "Ver en una fila" : "Ver todas"}
                    >
                        <span className="hidden sm:inline">{verTodas ? "Menos" : "Todas"}</span>
                        <ChevronDown className={cn("h-4 w-4 transition-transform", verTodas && "rotate-180")} />
                    </button>
                </div>
            </div>

            {/* Fichas */}
            <div className={cn(
                "flex gap-1.5",
                verTodas ? "max-h-44 flex-wrap overflow-y-auto" : "sin-barra overflow-x-auto pb-0.5"
            )}>
                {loading || searching ? (
                    Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-9 w-24 shrink-0 animate-pulse rounded-lg bg-muted" />
                    ))
                ) : ubicaciones.length > 0 ? (
                    ubicaciones.map((location) => {
                        const isSelected = selectedLocation?.id === location.id;
                        const isOccupied = occupiedLocationIds.includes(location.id);
                        return (
                            <div
                                key={location.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => onLocationSelect(location)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        onLocationSelect(location);
                                    }
                                }}
                                title={`${location.codigo ? `${location.codigo} - ` : ""}${location.nombre}${isOccupied ? " · con pedido abierto" : " · libre"}`}
                                className={cn(
                                    "group inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border pl-2.5 pr-3 text-[13px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/25",
                                    isSelected
                                        ? "border-primary bg-primary text-primary-foreground shadow-md"
                                        : isOccupied
                                            ? "border-warning-line bg-warning-soft text-foreground hover:border-warning"
                                            : "border-border bg-card text-foreground hover:border-primary-line hover:bg-primary-soft"
                                )}
                            >
                                <span className={cn(
                                    "h-2 w-2 shrink-0 rounded-full",
                                    isSelected ? "bg-white" : isOccupied ? "bg-warning" : "bg-success"
                                )} />
                                <span className="max-w-[120px] truncate">{location.nombre}</span>
                                {isSelected && onClearLocation && (
                                    <button
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onClearLocation();
                                        }}
                                        className="-mr-1 rounded p-0.5 text-white/80 transition-colors hover:bg-white/20 hover:text-white"
                                        title="Quitar la mesa de este pedido"
                                    >
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </div>
                        );
                    })
                ) : (
                    <p className="py-2 text-xs text-muted-foreground">
                        {searchTerm ? `Sin resultados para "${searchTerm}"` : "No hay ubicaciones"}
                    </p>
                )}
            </div>
        </div>
    );
}

/** Solo se vuelve a dibujar cuando cambian sus datos, no con cada cambio de la pantalla. */
export const LocationSelector = memo(SelectorDeUbicacion)

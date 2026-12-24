"use client"

import React, { createContext, useContext, useState, useCallback, useRef } from "react"
import { AlertTriangle, X } from "lucide-react"
import { Button } from "@/components/ui/button"

// --- TIPOS ---
interface ConfirmationOptions {
    title?: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    confirmButtonVariant?: 'default' | 'destructive' | 'outline' | 'ghost';
    key?: string; 
}

interface ConfirmationContextValue {
    confirm: (options: ConfirmationOptions) => Promise<boolean>;
}

// --- CONTEXTO ---
const ConfirmationContext = createContext<ConfirmationContextValue | undefined>(undefined)

export function useConfirmation() {
    const context = useContext(ConfirmationContext)
    if (!context) {
        throw new Error("useConfirmation must be used within a ConfirmationProvider")
    }
    return context
}

// --- ESTADO DEL MODAL ---
interface ConfirmationState extends ConfirmationOptions {
    isOpen: boolean;
    resolvePromise: ((value: boolean) => void) | null;
}

// --- COMPONENTE MODAL GENÉRICO ---
function ConfirmationModal({ state, onClose, onConfirm, onCancel }: { 
    state: ConfirmationState, 
    onClose: () => void, 
    onConfirm: () => void, 
    onCancel: () => void 
}) {
    if (!state.isOpen) return null;

    const { 
        title = "¿Estás seguro?", 
        message = "Esta acción es irreversible. ¿Deseas continuar?", 
        confirmText = "Confirmar", 
        cancelText = "Cancelar",
        confirmButtonVariant = 'destructive'
    } = state;

    const peligro = confirmButtonVariant === 'destructive';

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0c1322]/55 p-4 backdrop-blur-[2px] animate-in fade-in duration-150"
            onClick={onCancel}
            role="alertdialog"
            aria-modal="true"
        >
            <div
                className="w-full max-w-md rounded-2xl border bg-card text-card-foreground shadow-xl animate-in zoom-in-95 slide-in-from-bottom-2 duration-200"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex gap-4 px-6 pb-4 pt-6">
                    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-8 ${peligro ? "bg-destructive-soft text-destructive ring-destructive-soft/50" : "bg-warning-soft text-warning ring-warning-soft/50"}`}>
                        <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                        <h2 className="text-[17px] font-semibold leading-snug tracking-[-0.01em]">{title}</h2>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{message}</p>
                    </div>
                    <button
                        onClick={onCancel}
                        className="-mr-2 -mt-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        aria-label="Cerrar"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>

                <div className="flex flex-col-reverse gap-2 px-6 pb-6 pt-2 sm:flex-row sm:justify-end">
                    <Button variant="outline" onClick={onCancel} className="h-10 sm:min-w-28">
                        {cancelText}
                    </Button>
                    <Button variant={confirmButtonVariant} onClick={onConfirm} className="h-10 sm:min-w-28">
                        {confirmText}
                    </Button>
                </div>
            </div>
        </div>
    );
}

// --- PROVIDER ---
export function ConfirmationProvider({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<ConfirmationState>({
        isOpen: false,
        resolvePromise: null,
    });

    const resolveRef = useRef<((value: boolean) => void) | null>(null);

    const confirm = useCallback((options: ConfirmationOptions): Promise<boolean> => {
        return new Promise((resolve) => {
            resolveRef.current = resolve;

            setState({
                ...options,
                isOpen: true,
                resolvePromise: resolve,
            });
        });
    }, []);

    const handleClose = useCallback((result: boolean) => {
        if (resolveRef.current) {
            resolveRef.current(result);
        }
        
        setState(prev => ({ 
            ...prev, 
            isOpen: false, 
            resolvePromise: null,
        }));
        resolveRef.current = null;
    }, []);

    const handleConfirm = () => handleClose(true);
    const handleCancel = () => handleClose(false);

    return (
        <ConfirmationContext.Provider value={{ confirm }}>
            {children}
            <ConfirmationModal 
                state={state} 
                onClose={handleCancel}
                onConfirm={handleConfirm} 
                onCancel={handleCancel}
            />
        </ConfirmationContext.Provider>
    );
}
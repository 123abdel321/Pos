'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import apiClient from '@/app/api/apiClient';

/**
 * Entrada directa desde el menú del avatar de Portafolio ERP.
 * El ERP abre /entrar#<pase>: el pase sirve una sola vez y vence en 2 minutos.
 * Se cambia por una sesión (POST /pos/entrar) y se recarga la caja para que cargue
 * la bodega y el cliente por defecto del usuario que entra (puede ser otro usuario u otra empresa).
 */
export default function EntrarPage() {
    const [error, setError] = useState('');
    const iniciado = useRef(false);

    useEffect(() => {
        if (iniciado.current) return;
        iniciado.current = true;

        const pase = decodeURIComponent(window.location.hash.slice(1));
        // El pase no se queda en la barra ni en el historial
        window.history.replaceState(null, '', '/entrar');

        if (!pase) {
            setError('El enlace no trae el pase de entrada. Vuelve a entrar desde Portafolio ERP o inicia sesión aquí.');
            return;
        }

        apiClient.post('/pos/entrar', { pase }, { sinAviso: true } as object)
            .then(({ data }) => {
                if (!data?.success || !data.access_token) throw new Error(data?.message);
                // Los valores por defecto eran del usuario anterior: la caja los vuelve a pedir
                localStorage.removeItem('clientePorDefecto');
                localStorage.removeItem('bodegaPorDefecto');
                localStorage.setItem('authToken', data.access_token);
                localStorage.setItem('authData', JSON.stringify({
                    token: data.access_token,
                    user: { id: 0, name: '', email: '' },
                    expiresAt: Date.now() + 18 * 60 * 60 * 1000,
                }));
                window.location.replace('/');
            })
            .catch((e) => {
                setError(e?.response?.data?.message || e?.message || 'No se pudo entrar. Inicia sesión con tu correo y contraseña.');
            });
    }, []);

    return (
        <div className="flex min-h-screen items-center justify-center bg-background px-6">
            {error ? (
                <div className="w-full max-w-[400px] rounded-xl border bg-card p-6 shadow-sm">
                    <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warning-soft text-warning">
                            <AlertTriangle className="h-4 w-4" />
                        </span>
                        <div>
                            <h1 className="text-[15px] font-semibold">No se pudo entrar directo</h1>
                            <p className="mt-1 text-[13.5px] text-muted-foreground">{error}</p>
                        </div>
                    </div>
                    <Link href="/login" className="mt-5 flex h-10 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                        Iniciar sesión
                    </Link>
                </div>
            ) : (
                <div className="flex flex-col items-center gap-4">
                    <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
                    <p className="text-sm font-medium text-muted-foreground">Entrando al punto de venta…</p>
                </div>
            )}
        </div>
    );
}

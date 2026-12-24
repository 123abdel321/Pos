'use client';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useEffect, ReactNode, useState } from 'react';

interface ProtectedRouteProps {
    children: ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
    const { isAuthenticated, loading } = useAuth();
    const router = useRouter();
    const [showLoading, setShowLoading] = useState(true);

    useEffect(() => {
        if (!loading && !isAuthenticated) {
            router.push('/login');
        }
    }, [isAuthenticated, loading, router]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setShowLoading(loading);
        }, 300);

        return () => clearTimeout(timer);
    }, [loading]);

    if (showLoading) {
        // Esqueleto con la forma del punto de venta: riel, barra, pedidos, catálogo y pedido
        const bloque = "animate-pulse rounded-lg bg-muted";
        return (
            <div className="flex h-screen overflow-hidden bg-background">
                <div className="hidden w-[76px] shrink-0 flex-col items-center gap-3 bg-sidebar py-3 lg:flex">
                    <div className="h-11 w-11 rounded-lg bg-white/10" />
                    {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-12 w-12 rounded-xl bg-white/5" />)}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex h-[60px] items-center gap-3 border-b bg-card px-5">
                        <div className={`${bloque} h-5 w-40`} />
                        <div className={`${bloque} h-9 w-44`} />
                        <div className={`${bloque} ml-auto h-9 w-32`} />
                    </div>
                    <div className="flex min-h-0 flex-1">
                        <div className="hidden w-[280px] space-y-2 border-r bg-card p-3 lg:block">
                            <div className={`${bloque} h-9`} />
                            {Array.from({ length: 4 }).map((_, i) => <div key={i} className={`${bloque} h-20 rounded-xl`} />)}
                        </div>
                        <div className="flex-1 p-5">
                            <div className={`${bloque} h-12 rounded-xl`} />
                            <div className="mt-3 flex gap-2">
                                {Array.from({ length: 5 }).map((_, i) => <div key={i} className={`${bloque} h-8 w-24 rounded-full`} />)}
                            </div>
                            <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
                                {Array.from({ length: 10 }).map((_, i) => <div key={i} className={`${bloque} h-52 rounded-xl`} />)}
                            </div>
                        </div>
                        <div className="hidden w-[400px] space-y-3 border-l bg-card p-4 lg:block">
                            <div className={`${bloque} h-10`} />
                            <div className={`${bloque} h-14 rounded-xl`} />
                            <div className={`${bloque} mt-auto h-14 rounded-xl`} />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return isAuthenticated ? <>{children}</> : null;
};

export default ProtectedRoute;
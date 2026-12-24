'use client';
import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import apiClient from "@/app/api/apiClient";
import { Eye, EyeOff, AlertTriangle, Mail, Lock, ArrowRight, ScanBarcode, FileCheck2, Boxes, Vault } from 'lucide-react';
import clsx from 'clsx';

export default function LoginPage() {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [formData, setFormData] = useState({ email: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [touched, setTouched] = useState({ email: false, password: false });

    const { login, isAuthenticated, loading: authLoading } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();

    useEffect(() => {
        if (isAuthenticated && !authLoading) router.push('/');

        const errorParam = searchParams.get('error');
        if (errorParam === 'validation_error') setError('Error de validación. Intente nuevamente.');
    }, [isAuthenticated, authLoading, router, searchParams]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
        const { name } = e.target;
        setTouched(prev => ({ ...prev, [name]: true }));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        if (!formData.email || !formData.password) {
            setError('Por favor, complete todos los campos');
            setLoading(false);
            return;
        }

        try {
            const response = await apiClient.post('/pos/login', {
                email: formData.email,
                password: formData.password
            });

            if (response.data.success) {
                const result = await login(response.data.access_token);
                if (result.success) router.push('/');
                else setError(result.error || 'Error de autenticación');
            } else {
                setError(response.data.message || 'Error en el login');
            }
        } catch (err: any) {
            if (err.response?.data?.message) setError(err.response.data.message);
            else if (err.response?.status === 401) setError('Credenciales incorrectas');
            else if (err.response?.status === 422) setError('Datos de entrada inválidos');
            else setError('Error de conexión. Intente nuevamente.');
        } finally {
            setLoading(false);
        }
    };

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-background">
                <div className="flex flex-col items-center gap-4">
                    <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
                    <p className="text-sm font-medium text-muted-foreground">Verificando la sesión…</p>
                </div>
            </div>
        );
    }

    const hasError = (field: keyof typeof formData) => touched[field] && !formData[field];

    return (
        <div className="grid min-h-screen bg-card lg:grid-cols-2">
            {/* Lado de marca: el mismo del acceso de Portafolio Shop */}
            <aside
                className="relative hidden flex-col justify-between overflow-hidden p-12 text-white lg:flex"
                style={{ background: "radial-gradient(1200px 600px at 100% 0%, #1d4ed8 0%, transparent 60%), radial-gradient(900px 500px at 0% 100%, #0e7490 0%, transparent 55%), #0c1322" }}
            >
                <div className="flex items-center gap-3">
                    <img src="https://app.portafolioerp.com/img/logo_contabilidad.png" alt="" className="h-10 w-10 rounded-lg bg-white object-contain p-1" />
                    <div className="leading-tight">
                        <p className="text-[15px] font-semibold">Portafolio ERP</p>
                        <p className="text-[11px] uppercase tracking-[0.08em] text-[#a3adbd]">Punto de venta</p>
                    </div>
                </div>

                <div className="max-w-md space-y-5">
                    <h2 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.02em]">Vende rápido. Todo queda en tu contabilidad.</h2>
                    <p className="text-[15px] text-[#c3cad6]">Cada venta del POS sale facturada ante la DIAN, descuenta el inventario de tu bodega y queda contabilizada en el ERP.</p>
                    <ul className="space-y-3 pt-2">
                        {[
                            { icono: ScanBarcode, texto: "Lector de códigos y atajos de teclado" },
                            { icono: FileCheck2, texto: "Factura electrónica al cobrar" },
                            { icono: Boxes, texto: "Inventario por bodega en tiempo real" },
                            { icono: Vault, texto: "Apertura, retiros y cierre de caja" },
                        ].map(({ icono: Icono, texto }) => (
                            <li key={texto} className="flex items-center gap-3 text-[14.5px] text-[#dbe1ea]">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.07] ring-1 ring-white/10">
                                    <Icono className="h-4 w-4 text-[#7ea6ff]" />
                                </span>
                                {texto}
                            </li>
                        ))}
                    </ul>
                </div>

                <p className="text-xs text-[#6b7686]">© {new Date().getFullYear()} Portafolio ERP · Hecho en Colombia</p>
            </aside>

            {/* Formulario */}
            <main className="flex items-center justify-center px-6 py-12">
                <div className="w-full max-w-[380px]">
                    <img src="https://app.portafolioerp.com/img/logo_contabilidad.png" alt="Portafolio ERP" className="mb-8 h-12 w-12 rounded-xl object-contain lg:hidden" />

                    <h1 className="text-2xl font-semibold tracking-[-0.02em]">Entra al punto de venta</h1>
                    <p className="mt-1.5 text-[14.5px] text-muted-foreground">Usa el mismo correo y contraseña de Portafolio ERP.</p>

                    <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
                        {error && (
                            <div className="flex items-start gap-2.5 rounded-lg border border-destructive-line bg-destructive-soft px-3 py-2.5 text-[13px] font-medium text-destructive" role="alert">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <label htmlFor="email" className="text-[13px] font-medium text-secondary-foreground">Correo electrónico</label>
                            <div className="relative">
                                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="email"
                                    type="email"
                                    name="email"
                                    autoComplete="username"
                                    placeholder="tu@empresa.com"
                                    value={formData.email}
                                    onChange={handleChange}
                                    onBlur={handleBlur}
                                    disabled={loading}
                                    autoFocus
                                    className={clsx('h-11 pl-10', hasError('email') && 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/15')}
                                    required
                                />
                            </div>
                            {hasError('email') && <p className="text-xs font-medium text-destructive">Escribe tu correo electrónico</p>}
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="password" className="text-[13px] font-medium text-secondary-foreground">Contraseña</label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    id="password"
                                    type={showPassword ? "text" : "password"}
                                    name="password"
                                    autoComplete="current-password"
                                    placeholder="Tu contraseña"
                                    value={formData.password}
                                    onChange={handleChange}
                                    onBlur={handleBlur}
                                    disabled={loading}
                                    className={clsx('h-11 pl-10 pr-11', hasError('password') && 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/15')}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                    title={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                                    tabIndex={-1}
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                            {hasError('password') && <p className="text-xs font-medium text-destructive">Escribe tu contraseña</p>}
                        </div>

                        <Button
                            type="submit"
                            size="lg"
                            className="w-full"
                            disabled={loading || !formData.email || !formData.password}
                        >
                            {loading ? (
                                <>
                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                                    Entrando…
                                </>
                            ) : (
                                <>
                                    Entrar
                                    <ArrowRight />
                                </>
                            )}
                        </Button>
                    </form>

                    <p className="mt-8 text-center text-[13px] text-muted-foreground">
                        Los usuarios, bodegas y permisos se administran en Portafolio ERP.
                    </p>
                </div>
            </main>
        </div>
    );
}

import { useEffect, useRef, useState } from 'react';
import Pusher from 'pusher-js';
import { ponerSocketDeTiempoReal } from '@/lib/tiempoReal';

const ERP_URL = (process.env.NEXT_PUBLIC_ERP_URL || 'http://localhost:8000').replace(/\/$/, '');

/** privado: llegan los pedidos completos, solo de esta empresa (canal con sesión). */
export type CanalPedidos = 'privado' | 'sin-conexion';

/** Si el ERP no autoriza el canal (caído, sesión por renovar…), se vuelve a intentar cada tanto. */
const REINTENTO_MS = 30_000;

export interface AvisoPedido {
    tipo: 'pedido_creado' | 'pedido_actualizado' | 'pedido_eliminado' | 'pedido_completado';
    id_pedido: number;
    usuario_id: number;
    /** Cuándo quedó guardado en el ERP: un aviso que llega tarde no pisa uno más nuevo. */
    actualizado?: string;
    /** El pedido tal como lo devuelve /pos/pedidos/{id}. No llega si pesa más de lo que deja Pusher. */
    pedido?: any;
}

interface UseRealtimeOrdersProps {
    idEmpresa: number | null;
    onEvent: (data: AvisoPedido) => void;
    /** Volvió la conexión: lo que pasó mientras tanto no llegó, hay que consultar. */
    onReconectado?: () => void;
    /** Comanda nueva o que cambió de estado. Solo llega por el canal privado. */
    onComanda?: (data: { tipo: string; comanda?: any; id_comanda?: number }) => void;
}

export function useRealtimeOrders({ idEmpresa, onEvent, onReconectado, onComanda }: UseRealtimeOrdersProps): CanalPedidos {
    const [canal, setCanal] = useState<CanalPedidos>('sin-conexion');
    const alAviso = useRef(onEvent);
    const alReconectar = useRef(onReconectado);
    alAviso.current = onEvent;
    alReconectar.current = onReconectado;
    const alComanda = useRef(onComanda);
    alComanda.current = onComanda;

    useEffect(() => {
        if (!idEmpresa) return;

        const pusherKey = process.env.NEXT_PUBLIC_PUSHER_APP_KEY;
        const cluster = process.env.NEXT_PUBLIC_PUSHER_APP_CLUSTER;
        if (!pusherKey || !cluster) {
            console.error('Faltan variables de entorno de Pusher');
            return;
        }

        const pusher = new Pusher(pusherKey, {
            cluster,
            channelAuthorization: {
                endpoint: `${ERP_URL}/api/broadcasting/auth`,
                transport: 'ajax',
                headersProvider: () => ({
                    Accept: 'application/json',
                    Authorization: `Bearer ${localStorage.getItem('authToken') ?? ''}`,
                }),
            },
        });

        const nombre = `private-pos-pedidos.${idEmpresa}`;
        let suscrito = false;
        let seCayo = false;
        let reintento: ReturnType<typeof setTimeout> | undefined;

        const suscribir = () => {
            const privado = pusher.subscribe(nombre);
            privado.bind('pedido', (data: AvisoPedido) => alAviso.current(data));
            privado.bind('comanda', (data: any) => alComanda.current?.(data));
            privado.bind('pusher:subscription_succeeded', () => {
                // Lo que pasó mientras no estaba suscrito no llegó
                if (seCayo) alReconectar.current?.();
                seCayo = false;
                suscrito = true;
                setCanal('privado');
            });
            privado.bind('pusher:subscription_error', (error: unknown) => {
                console.warn('El ERP no autorizó el canal de pedidos; se reintenta en 30 s', error);
                suscrito = false;
                seCayo = true;
                setCanal('sin-conexion');
                pusher.unsubscribe(nombre);
                clearTimeout(reintento);
                reintento = setTimeout(suscribir, REINTENTO_MS);
            });
        };
        suscribir();

        pusher.connection.bind('state_change', ({ current }: { previous: string; current: string }) => {
            if (current === 'connected') {
                ponerSocketDeTiempoReal(pusher.connection.socket_id);
                // Pusher vuelve a suscribir solo al reconectar
                if (suscrito) {
                    setCanal('privado');
                    if (seCayo) alReconectar.current?.();
                    seCayo = false;
                }
            } else if (['unavailable', 'failed', 'disconnected'].includes(current)) {
                ponerSocketDeTiempoReal(null);
                seCayo = true;
                setCanal('sin-conexion');
            }
        });

        return () => {
            clearTimeout(reintento);
            ponerSocketDeTiempoReal(null);
            pusher.disconnect();
            setCanal('sin-conexion');
        };
    }, [idEmpresa]);

    return canal;
}

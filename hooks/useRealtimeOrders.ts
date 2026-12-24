import { useEffect, useRef, useState } from 'react';
import Pusher from 'pusher-js';
import { ponerSocketDeTiempoReal } from '@/lib/tiempoReal';

const ERP_URL = (process.env.NEXT_PUBLIC_ERP_URL || 'http://localhost:8000').replace(/\/$/, '');

/**
 * privado: llegan los pedidos completos, solo de esta empresa.
 * publico: el canal de antes, solo con el id (ERP sin actualizar): hay que consultar el pedido.
 */
export type CanalPedidos = 'privado' | 'publico' | 'sin-conexion';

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
    /** Para el canal público de antes. */
    empresaToken: string | null;
    onEvent: (data: AvisoPedido, canal: Exclude<CanalPedidos, 'sin-conexion'>) => void;
    /** Volvió la conexión: lo que pasó mientras tanto no llegó, hay que consultar. */
    onReconectado?: () => void;
    /** Comanda nueva o que cambió de estado. Solo llega por el canal privado. */
    onComanda?: (data: { tipo: string; comanda?: any; id_comanda?: number }) => void;
}

export function useRealtimeOrders({ idEmpresa, empresaToken, onEvent, onReconectado, onComanda }: UseRealtimeOrdersProps): CanalPedidos {
    const [canal, setCanal] = useState<CanalPedidos>('sin-conexion');
    const alAviso = useRef(onEvent);
    const alReconectar = useRef(onReconectado);
    alAviso.current = onEvent;
    alReconectar.current = onReconectado;
    const alComanda = useRef(onComanda);
    alComanda.current = onComanda;

    useEffect(() => {
        if (!idEmpresa || !empresaToken) return;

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

        let modo: Exclude<CanalPedidos, 'sin-conexion'> = 'privado';
        let seCayo = false;

        const privado = pusher.subscribe(`private-pos-pedidos.${idEmpresa}`);
        privado.bind('pedido', (data: AvisoPedido) => alAviso.current(data, 'privado'));
        privado.bind('comanda', (data: any) => alComanda.current?.(data));
        privado.bind('pusher:subscription_succeeded', () => {
            modo = 'privado';
            setCanal('privado');
        });

        // El ERP todavía no autoriza el canal privado: se usa el de antes
        privado.bind('pusher:subscription_error', () => {
            if (modo === 'publico') return;
            modo = 'publico';
            pusher.unsubscribe(`private-pos-pedidos.${idEmpresa}`);
            const publico = pusher.subscribe(`pedidos-${empresaToken}`);
            publico.bind('notificaciones', (data: AvisoPedido) => alAviso.current(data, 'publico'));
            publico.bind('pusher:subscription_succeeded', () => setCanal('publico'));
        });

        pusher.connection.bind('state_change', ({ current }: { previous: string; current: string }) => {
            if (current === 'connected') {
                ponerSocketDeTiempoReal(pusher.connection.socket_id);
                setCanal(modo);
                if (seCayo) alReconectar.current?.();
                seCayo = false;
            } else if (['unavailable', 'failed', 'disconnected'].includes(current)) {
                ponerSocketDeTiempoReal(null);
                seCayo = true;
                setCanal('sin-conexion');
            }
        });

        return () => {
            ponerSocketDeTiempoReal(null);
            pusher.disconnect();
            setCanal('sin-conexion');
        };
    }, [idEmpresa, empresaToken]);

    return canal;
}

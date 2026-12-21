"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useConfirmation } from "@/components/ConfirmationContext";
import { LocationSelector } from "@/components/location-selector"
import { Ubicacion } from '@/types/ubicacion';
import { ProductGrid } from "@/components/product-grid"
import { OrderPanel } from "@/components/order-panel"
import { PaymentModal } from "@/components/payment-modal"
import { OrdersTableView } from "@/components/orders-table-view"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useTheme } from "@/components/theme-provider"
import { useAuthStorage } from '@/hooks/useAuthStorage'
import { useRealtimeOrders } from '@/hooks/useRealtimeOrders'
import { useColaPedidos } from '@/hooks/useColaPedidos'
import { useCaja } from '@/hooks/useCaja'
import { ID_BUSCADOR, useAtajos } from '@/hooks/useAtajos'
import { AvisoGuardado } from '@/components/aviso-guardado'
import { CajaModal } from '@/components/caja-modal'
import { DevolucionModal } from '@/components/devolucion-modal'
import { avisar } from '@/lib/avisar'
import { abrirImpresion } from '@/lib/imprimir'
import { aPedido, calcularLinea, calcularTotales, totalesDelErp } from '@/lib/pedidos'
import {
	Sun,
	Moon,
	Table,
	LogOut,
	Menu,
	User,
	Warehouse,
	ChevronDown,
	Search,
	ShoppingCart,
	ClipboardList,
	Package,
	Vault,
} from "lucide-react" // Añadidos iconos para la barra móvil
import { useAuth } from "@/contexts/AuthContext"
import ProtectedRoute from "@/components/sistem/ProtectedRoute"
import LoginPage from "@/app/login/page"
import apiClient from "@/app/api/apiClient"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { OrdersManagerPanel } from "@/components/OrdersManagerPanel"
import { Input } from "@/components/ui/input";

// --- INTERFACES ---
export interface Product {
	id: number
	codigo: string
	nombre: string
	precio: string
	inventarios: Array<{ cantidad: string }>
	familia: {
		nombre: string
		cuenta_venta_descuento?: {
			id: number
		}
		cuenta_venta_iva?: {
			id?: number
			impuesto?: {
				porcentaje: string
			}
		}
		cuenta_venta_retencion?: {
			id?: number
			impuesto?: {
				porcentaje: string
				base: string
			}
		}
	}
}

export interface OrderItem {
	consecutivo: number
	id_producto: number
	nombre: string
	cantidad: number
	costo: number
	subtotal: number
	descuento_porcentaje: number
	descuento_valor: number
	iva_porcentaje: number
	iva_valor: number
	retencion_porcentaje: number
	retencion_valor: number
	total: number
	concepto: string
	id_cuenta_venta_iva: number | null
	id_cuenta_venta_descuento: number | null
	id_cuenta_venta_retencion: number | null
}

export interface Order {
	id: string
	id_backend: number | null
	id_ubicacion: number | null
	id_bodega: number | null
	id_venta: number | null
	id_cliente: number | null
	cliente: any
	bodega: any
	ubicacion: any
	ubicacion_nombre: string
	productos: OrderItem[]
	subtotal: number
	iva: number
	retencion: number
	porcentaje_retencion: number | null,
	total: number
	fecha: string
	estado: "pendiente" | "completado"
	iva_desglose?: { [key: number]: number }
}

export interface Cliente {
	id: number
	id_tipo_documento: number
	id_ciudad: number | null
	primer_nombre: string
	segundo_nombre: string | null
	primer_apellido: string
	segundo_apellido: string | null
	email: string
	sumar_aiu: number | null
	porcentaje_aiu: number | null
	porcentaje_reteica: number | null
	apartamentos: string
	id_responsabilidades: number | null
	telefono: string | null
	text: string
	nombre_completo: string
	numero_documento: string | null
}

export interface Bodega {
	id: number
	codigo: string
	nombre: string
	ubicacion: string
	id_centro_costos: number
	id_responsable: number | null
	id_cuenta_cartera: number
	consecutivo: number
	consecutivo_parqueadero: number
	created_by: number | null
	updated_by: number | null
	created_at: string | null
	updated_at: string | null
	text: string | null
}

export interface BackendPedido {
	id: number
	consecutivo: string
	subtotal: string
	total_iva: string
	total_factura: string
	total_rete_fuente: string
	porcentaje_rete_fuente: string
	created_at: string
	estado: number;
	id_ubicacion: number | null
	id_venta: number | null
	id_cliente: number | null
	id_bodega: number | null
	cliente: any
	bodega: any
	ubicacion: any
	iva_desglose?: { [key: number]: number }
	detalles: any[]
}

export interface Empresa {
	id: number;
	nit: string;
	dv: string | null;
	razon_social: string;
	otros_nombres: string | null;
	primer_nombre: string | null;
	segundo_nombre: string | null;
	primer_apellido: string | null;
	segundo_apellido: string | null;
	direccion: string | null;
	email: string | null;
	telefono: string;
	tipo_contribuyente: number;
	codigos_responsabilidades: string;
	id_nit: number | null;
	fecha_ultimo_cierre: string | null;
	fecha_retiro: string | null;
	id_empresa_referido: number | null;
	id_usuario_owner: number;
	estado: number;
	notas_negociacion: string | null;
	token_db: string;
	logo: string;
	servidor: string;
	hash: string;
	created_at: string;
	updated_at: string;
}

// Interfaz para la configuración de validación
interface ValidationConfig {
	iva_incluido: boolean,
	bodega: Bodega,
	cliente: Cliente,
	empresa: Empresa,
	porcentaje_propina: number | null
	/** No llega si el ERP no está actualizado. */
	permisos?: Permisos
}

export interface Permisos {
	precio: boolean
	descuento: boolean
	eliminar: boolean
	devolver?: boolean
}

const TODOS_LOS_PERMISOS: Permisos = { precio: true, descuento: true, eliminar: true }

function POSContent() {
	const { getUser } = useAuthStorage()
	const { theme, setTheme } = useTheme()
	const confirmDialog = useConfirmation()
	const [orders, setOrders] = useState<Order[]>([])
	const [empresa, setEmpresa] = useState<Empresa | null>(null)
	const { user, logout, isAuthenticated, loading } = useAuth()
	const [showOrdersTable, setShowOrdersTable] = useState(false) // Ya no se usará en móvil, pero se mantiene para escritorio
	// Qué pedido se está cobrando: si otra caja lo cierra, el cobro no puede pasar al siguiente pedido
	const [pagando, setPagando] = useState<string | null>(null)
	const [currentOrder, setCurrentOrder] = useState<Order | null>(null)
	const { caja, actualizar: actualizarCaja, ponerTurno } = useCaja()
	const [verCaja, setVerCaja] = useState<'normal' | 'cobrar' | null>(null)
	// null cerrada, 0 para buscar la factura, o el id de la factura
	const [devolucion, setDevolucion] = useState<number | null>(null)
	const ultimoProducto = useRef<number | null>(null)
	const [loadingOrderId, setLoadingOrderId] = useState<string | null>(null)
	const [selectedCliente, setSelectedCliente] = useState<Cliente | null>(null)
	const [selectedLocation, setSelectedLocation] = useState<Ubicacion | null>(null);
	const [ivaIncluido, setIvaIncluido] = useState<boolean>(false)
	const [clienteDefecto, setClienteDefecto] = useState<Cliente | null>(null)
	const [bodegaDefecto, setBodegaDefecto] = useState<Bodega | null>(null)
	const [validationConfig, setValidationConfig] = useState<ValidationConfig | null>(null)
	const [empresaToken, setEmpresaToken] = useState<string | null>(null)
	const [porcentajePropina, setPorcentajePropina] = useState<number | null>(null)
	

	// Búsqueda de bodegas
	const [allBodegas, setAllBodegas] = useState<Bodega[]>([]);
	const [bodegasResultado, setBodegasResultado] = useState<Bodega[]>([]);
	const [searchBodega, setSearchBodega] = useState('');
	const [loadingBodegas, setLoadingBodegas] = useState(false);
	const [selectedBodega, setSelectedBodega] = useState<Bodega | null>(null);

	// NUEVO: Estado para la pestaña activa en móvil/tablet
	const [activeTab, setActiveTab] = useState<'products' | 'order' | 'orders'>('products');
	// NUEVO: Detectar si es pantalla pequeña (< 1024px)
	const [isMobile, setIsMobile] = useState(false);

	useEffect(() => {
		const checkScreen = () => setIsMobile(!window.matchMedia('(min-width: 1024px)').matches);
		checkScreen();
		window.addEventListener('resize', checkScreen);
		return () => window.removeEventListener('resize', checkScreen);
	}, []);

	// MOSTRAR UBICACIONES ACTIVAS
	const occupiedLocationIds = useMemo(() => {
		return orders
			.filter(o => o.id_ubicacion !== null && o.estado !== 'completado')
			.map(o => o.id_ubicacion!)
			.filter((value, index, self) => self.indexOf(value) === index); // Obtener únicos
	}, [orders]);

	//CARGAR TODAS LAS BODEGAS AL INICIAR COMPONENTE
	useEffect(() => {
		const fetchBodegas = async () => {
			setLoadingBodegas(true);
			try {
				const response = await apiClient.get('/bodega/combo-bodega'); // tu endpoint
				const data = response.data.data || response.data;
				const bodegasList = Array.isArray(data) ? data : [];
				setAllBodegas(bodegasList);
				setBodegasResultado(bodegasList); // inicialmente mostrar todas
			} catch (error) {
				console.error('Error cargando bodegas:', error);
				setAllBodegas([]);
				setBodegasResultado([]);
			} finally {
				setLoadingBodegas(false);
			}
		};
		fetchBodegas();
	}, []);

	//FILTRAR LOCALMENTE LAS BODEGAS
	useEffect(() => {
		if (!searchBodega.trim()) {
			setBodegasResultado(allBodegas);
			return;
		}
		const lowerSearch = searchBodega.toLowerCase();
		const filtered = allBodegas.filter(bodega =>
			bodega.codigo?.toLowerCase().includes(lowerSearch) ||
			bodega.nombre?.toLowerCase().includes(lowerSearch) ||
			bodega.ubicacion?.toLowerCase().includes(lowerSearch)
		);
		setBodegasResultado(filtered);
	}, [searchBodega, allBodegas]);

	// CARGAR CONFIGURACIÓN AL INICIAR
	useEffect(() => {
		const loadValidationConfig = async () => {
			try {
				const response = await apiClient.get('/pos/validate')
				const config: ValidationConfig = response.data.data
				const estadoIvaInlucido = config.iva_incluido

				setEmpresa(config.empresa)
				setValidationConfig(config)
				setIvaIncluido(estadoIvaInlucido || false)
				setClienteDefecto(config.cliente)
				setBodegaDefecto(config.bodega)
				setEmpresaToken(config.empresa?.token_db);
				setPorcentajePropina(config.porcentaje_propina)

			} catch (error) {
				console.error('❌ Error cargando configuración:', error)
				// setIvaIncluido(false)
			}
		}

		loadValidationConfig()
	}, [])

	// Efecto para buscar bodegas en el header
	useEffect(() => {
		if (searchBodega.trim() === "") {
			setBodegasResultado([])
			return
		}
		const delayDebounceFn = setTimeout(async () => {
			try {
				setLoadingBodegas(true)
				const response = await apiClient.get('/bodega/combo-bodega', {
					params: { search: searchBodega }
				})
				const data = response.data.data || response.data
				setBodegasResultado(Array.isArray(data) ? data : [])
			} catch (error) {
				console.error('Error searching bodegas:', error)
				setBodegasResultado([])
			} finally {
				setLoadingBodegas(false)
			}
		}, 500)
		return () => clearTimeout(delayDebounceFn)
	}, [searchBodega])

	const permisos = validationConfig?.permisos ?? TODOS_LOS_PERMISOS;

	const handleLogout = async () => {
		if (caja?.turno && !(await confirmDialog.confirm({
			title: "Tu caja sigue abierta",
			message: "Puedes salir y seguir después con la misma caja. Si ya terminaste, ciérrala antes de salir.",
			confirmText: "Salir sin cerrarla",
			cancelText: "Quedarme",
		}))) return;
		logout();
	};

	const abrirCaja = async (motivo: 'normal' | 'cobrar' = 'normal') => {
		// Al día: pudo cambiar en otro equipo, y las ventas nuevas ya cuentan
		const actual = await actualizarCaja();
		if (motivo === 'cobrar' && actual?.turno) completeOrder(true);
		else if (actual?.activa) setVerCaja(motivo);
		else if (!actual) avisar('No se pudo consultar la caja. Revisa la conexión e intenta de nuevo.', 'error');
	};

	// --- PEDIDOS ---
	// Las referencias tienen siempre lo último: con el estado de React, dos toques rápidos perdían uno
	const ordersRef = useRef<Order[]>([]);
	const currentOrderRef = useRef<Order | null>(null);

	const cambiarPedidos = useCallback((cambio: (pedidos: Order[]) => Order[]) => {
		ordersRef.current = cambio(ordersRef.current);
		setOrders(ordersRef.current);
	}, []);

	/** Deja un pedido como activo, con su propio cliente, bodega y mesa. */
	const activarPedido = useCallback((order: Order | null) => {
		currentOrderRef.current = order;
		setCurrentOrder(order);
		setSelectedLocation(order ? order.ubicacion : null);
		if (!order) return;
		setSelectedCliente(order.cliente);
		if (order.bodega) setSelectedBodega(order.bodega);
	}, []);

	/** Reemplaza un pedido en la lista (o lo agrega) y en el panel si es el activo. */
	const ponerPedido = useCallback((order: Order) => {
		cambiarPedidos(pedidos => pedidos.some(o => o.id === order.id)
			? pedidos.map(o => o.id === order.id ? order : o)
			: [...pedidos, order]);
		if (currentOrderRef.current?.id === order.id) {
			currentOrderRef.current = order;
			setCurrentOrder(order);
		}
	}, [cambiarPedidos]);

	const quitarPedido = useCallback((id: string) => {
		cambiarPedidos(pedidos => pedidos.filter(o => o.id !== id));
		if (currentOrderRef.current?.id === id) activarPedido(ordersRef.current[0] ?? null);
	}, [activarPedido, cambiarPedidos]);

	const cola = useColaPedidos({
		clave: empresaToken,
		onGuardado: (id, pedido, completo) => {
			const order = ordersRef.current.find(o => o.id === id);
			if (order) ponerPedido({ ...order, id_backend: pedido.id, ...(completo ? totalesDelErp(pedido) : {}) });
		},
		onRestaurar: pedidos => {
			pedidos.forEach(ponerPedido);
			if (!currentOrderRef.current) activarPedido(pedidos[0]);
		},
		onRechazado: () => refreshOrders(),
	});
	const { pendiente, rechazado, quitar } = cola;

	// Después, sin pedido activo se queda así: un aviso de otra caja no debe abrirle uno ajeno al que está vendiendo
	const primeraCarga = useRef(true);

	/** Trae los pendientes del ERP sin pisar lo que este equipo todavía no ha enviado. */
	const refreshOrders = useCallback(async () => {
		try {
			const response = await apiClient.get('/pos/pedidos', { params: { pendientes: 1 } });
			const delErp: Order[] = (response.data.data || [])
				.filter((p: BackendPedido) => p.estado === 1) // un ERP sin actualizar los manda todos
				.map(aPedido);

			// Rechazado y ya no está pendiente en el ERP: lo cobraron o anularon en otra caja
			ordersRef.current
				.filter(o => o.id_backend && rechazado(o.id) && !delErp.some(e => e.id === o.id))
				.forEach(o => {
					quitar(o.id);
					cambiarPedidos(pedidos => pedidos.filter(p => p.id !== o.id));
					avisar(`El pedido #${o.id_backend} ya fue cobrado o anulado en otra caja.`, 'warning', 10000);
				});

			cambiarPedidos(locales => {
				const sinEnviar = locales.filter(o => o.estado === 'pendiente' && (pendiente(o.id) || !o.id_backend));
				return [
					...delErp.map(o => {
						const local = sinEnviar.find(l => l.id === o.id);
						return local ? { ...local, id_backend: o.id_backend } : o;
					}),
					...sinEnviar.filter(l => !delErp.some(o => o.id === l.id)),
				];
			});

			const actual = currentOrderRef.current;
			const vigente = actual && ordersRef.current.find(o => o.id === actual.id);
			if (vigente) activarPedido(vigente);
			else if (primeraCarga.current || actual?.estado === 'pendiente') activarPedido(ordersRef.current[0] ?? null);
			primeraCarga.current = false;
		} catch (error) {
			console.error('Error cargando los pedidos:', error);
		}
	}, [activarPedido, cambiarPedidos, pendiente, quitar, rechazado]);

	useEffect(() => { refreshOrders(); }, [refreshOrders]);

	const handleRealtimeEvent = useCallback((data: any) => {
		if (data.usuario_id === getUser()?.id) return;

		if (data.tipo === 'pedido_eliminado') {
			const order = ordersRef.current.find(o => o.id_backend === data.id_pedido);
			if (!order) return;
			quitar(order.id);
			quitarPedido(order.id);
		} else if (['pedido_creado', 'pedido_actualizado', 'pedido_completado'].includes(data.tipo)) {
			refreshOrders();
		}
	}, [getUser, quitar, quitarPedido, refreshOrders]);

	useRealtimeOrders({
		empresaToken,
		onEvent: handleRealtimeEvent,
	});

	/** Muestra el cambio de una vez y lo manda a guardar. */
	const guardarPedido = (order: Order) => {
		ponerPedido(order);
		if (order.id_cliente && order.id_bodega) cola.guardar(order);
	};

	// Carga Cliente y Bodega por defecto desde localStorage
	useEffect(() => {
		if (currentOrderRef.current) return;
		try {
			const cliente = localStorage.getItem('clientePorDefecto');
			const bodega = localStorage.getItem('bodegaPorDefecto');
			if (cliente) setSelectedCliente(JSON.parse(cliente));
			if (bodega) setSelectedBodega(JSON.parse(bodega));
		} catch (error) {
			console.error('Error cargando cliente y bodega por defecto:', error);
		}
	}, []);

	// --- FUNCIONES DE MANEJO DE ORDENES ---

	const selectOrder = async (order: Order) => {
		// Con cambios sin enviar, lo de este equipo es lo más nuevo
		if (!order.id_backend || cola.pendiente(order.id)) {
			activarPedido(order);
			return;
		}

		setLoadingOrderId(order.id);

		try {
			const response = await apiClient.get(`/pos/pedidos/${order.id_backend}`);
			const fresco = aPedido(response.data.data);
			if (fresco.estado === 'pendiente') ponerPedido(fresco);
			activarPedido(fresco);
		} catch (error) {
			console.error('Error al cargar el pedido:', error);
			activarPedido(order);
		} finally {
			setLoadingOrderId(null);
		}
	};

	const createNewOrder = (
		ubicacion: Ubicacion | null = null,
		cliente: Cliente | null = clienteDefecto || selectedCliente,
		bodega: Bodega | null = selectedBodega || bodegaDefecto
	): Order => {
		const newOrder: Order = {
			id: `order-${Date.now()}`,
			id_backend: null,
			id_venta: null,
			id_bodega: bodega?.id ?? null,
			bodega,
			id_cliente: cliente?.id ?? null,
			cliente,
			id_ubicacion: ubicacion?.id ?? null,
			ubicacion,
			ubicacion_nombre: ubicacion?.nombre || "Mostrador",
			productos: [],
			subtotal: 0,
			iva: 0,
			retencion: 0,
			porcentaje_retencion: 0,
			total: 0,
			fecha: new Date().toISOString(),
			estado: "pendiente",
		};

		guardarPedido(newOrder);
		activarPedido(newOrder);

		if (!cliente) avisar('Selecciona un cliente primero', 'warning');

		return newOrder;
	};

	/** El pedido activo si todavía se puede cambiar. */
	const pedidoEditable = () => {
		const order = currentOrderRef.current;
		if (order && order.estado !== 'pendiente') {
			avisar('Este pedido ya está cerrado. Abre un pedido nuevo para seguir vendiendo.', 'warning');
			return null;
		}
		return order;
	};

	const cambiarProductos = (productos: OrderItem[]) => {
		const order = pedidoEditable();
		if (order) guardarPedido(calcularTotales({ ...order, productos }, ivaIncluido));
	};

	const addProductToOrder = (product: Product, quantity = 1) => {
		if (!currentOrderRef.current) {
			createNewOrder(selectedLocation, selectedCliente || clienteDefecto, selectedBodega || bodegaDefecto);
		}

		const order = pedidoEditable();
		if (!order) return;
		ultimoProducto.current = product.id;

		const familia = product.familia;
		const existente = order.productos.find(item => item.id_producto === product.id);

		if (existente) {
			updateProductQuantity(product.id, existente.cantidad + quantity);
			return;
		}

		cambiarProductos([...order.productos, calcularLinea({
			consecutivo: Math.max(0, ...order.productos.map(p => p.consecutivo)) + 1,
			id_producto: product.id,
			nombre: `${product.codigo} - ${product.nombre}`,
			cantidad: quantity,
			costo: Number.parseFloat(product.precio) || 0,
			subtotal: 0,
			descuento_porcentaje: 0,
			descuento_valor: 0,
			iva_porcentaje: Number.parseFloat(familia?.cuenta_venta_iva?.impuesto?.porcentaje || '0') || 0,
			iva_valor: 0,
			retencion_porcentaje: 0,
			retencion_valor: 0,
			total: 0,
			concepto: "",
			id_cuenta_venta_iva: familia?.cuenta_venta_iva?.id ?? null,
			id_cuenta_venta_descuento: familia?.cuenta_venta_descuento?.id ?? null,
			id_cuenta_venta_retencion: familia?.cuenta_venta_retencion?.id ?? null,
		}, ivaIncluido)]);
	};

	const updateProductQuantity = (productId: number, cantidad: number) => {
		if (cantidad <= 0) {
			removeProductFromOrder(productId);
			return;
		}

		cambiarProductos((currentOrderRef.current?.productos ?? []).map(item =>
			item.id_producto === productId ? calcularLinea({ ...item, cantidad }, ivaIncluido) : item
		));
	};

	const removeProductFromOrder = (productId: number) => {
		cambiarProductos((currentOrderRef.current?.productos ?? []).filter(item => item.id_producto !== productId));
	};

	const updateProductInOrder = (producto: OrderItem) => {
		cambiarProductos((currentOrderRef.current?.productos ?? []).map(item =>
			item.consecutivo === producto.consecutivo ? producto : item
		));
	};

	const handleUpdateBodega = (bodega: Bodega | null) => {
		if (!currentOrderRef.current || !bodega) {
			setSelectedBodega(bodega);
			return;
		}
		const order = pedidoEditable();
		if (!order) return;
		setSelectedBodega(bodega);
		guardarPedido({ ...order, id_bodega: bodega.id, bodega });
	};

	const handleUpdateCliente = (cliente: Cliente | null) => {
		if (!currentOrderRef.current || !cliente) {
			setSelectedCliente(cliente);
			return;
		}
		const order = pedidoEditable();
		if (!order) return;
		setSelectedCliente(cliente);
		guardarPedido({ ...order, id_cliente: cliente.id, cliente });
	};

	const handleUpdateUbicacion = async (ubicacion: Ubicacion | null) => {
		if (!ubicacion) {
			const order = currentOrderRef.current;
			setSelectedLocation(null);
			if (order?.estado === 'pendiente') {
				guardarPedido({ ...order, id_ubicacion: null, ubicacion: null, ubicacion_nombre: "Sin Ubicación" });
			}
			return;
		}

		// Si la mesa ya tiene pedido, se abre ese
		let enLaMesa = ordersRef.current.find(o => o.id_ubicacion === ubicacion.id && o.estado === 'pendiente');
		if (!enLaMesa) {
			try {
				const response = await apiClient.get(`/pos/pedidos/ubicacion/${ubicacion.id}`);
				if (response.data.data) enLaMesa = aPedido(response.data.data);
			} catch (error) {
				console.error('Error consultando la ubicación:', error);
			}
		}

		// El mismo pedido puede estar aquí con otra mesa, todavía sin enviar
		if (enLaMesa && !cola.pendiente(enLaMesa.id)) ponerPedido(enLaMesa);
		const local = enLaMesa && ordersRef.current.find(o => o.id === enLaMesa!.id);

		if (local && local.id_ubicacion === ubicacion.id) {
			if (currentOrderRef.current?.id !== local.id) await selectOrder(local);
			return;
		}

		const order = currentOrderRef.current;
		if (order?.estado === 'pendiente') {
			setSelectedLocation(ubicacion);
			guardarPedido({ ...order, id_ubicacion: ubicacion.id, ubicacion, ubicacion_nombre: ubicacion.nombre });
			return;
		}

		createNewOrder(ubicacion);
	};

	const handleClearLocation = () => handleUpdateUbicacion(null);

	const eliminarPedido = async (order: Order) => {
		const nombre = `${order.ubicacion?.nombre || order.ubicacion_nombre}${order.id_backend ? ` #${order.id_backend}` : ''}`;

		const isConfirmed = await confirmDialog.confirm({
			title: "Eliminar pedido",
			message: `¿Eliminar el pedido de ${nombre} por ${new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(order.total)}?`,
			confirmText: "Sí, eliminar",
			cancelText: "Cancelar",
			confirmButtonVariant: 'destructive'
		});

		if (!isConfirmed) return;

		const idErp = (await cola.quitar(order.id)) ?? order.id_backend;

		try {
			if (idErp) await apiClient.delete('/pos/pedidos', { data: { id: idErp } });
			quitarPedido(order.id);
		} catch (error) {
			console.error('Error eliminando el pedido:', error);
			refreshOrders();
		}
	};

	const cancelCurrentOrder = () => {
		if (currentOrderRef.current) eliminarPedido(currentOrderRef.current);
	};

	/** Se cobra lo que está guardado en el ERP: primero se asegura que lo último llegó. */
	const completeOrder = async (recienAbierta = false) => {
		const order = currentOrderRef.current;
		if (!order || order.estado !== 'pendiente') return;

		if (caja?.activa && !caja.turno && !recienAbierta) {
			abrirCaja('cobrar');
			return;
		}

		const guardado = await cola.asegurar(order.id);

		if (!guardado || !currentOrderRef.current?.id_backend) {
			avisar('No se puede cobrar todavía: el pedido no está guardado en el servidor.', 'error', 8000);
			return;
		}

		if (currentOrderRef.current.id === order.id) setPagando(order.id);
	};

	const processPayment = async (paymentData: any) => {
		const order = currentOrderRef.current;
		if (!order) return;

		try {
			const { data } = await apiClient.post('/pos/venta', {
				...paymentData,
				id_cliente: order.id_cliente,
				id_bodega: order.id_bodega,
			}, { sinAvisoDeConexion: true } as object);

			setPagando(null);
			quitarPedido(order.id);
			// El siguiente cliente empieza limpio: lo que se escanee no puede caer en otro pedido pendiente
			activarPedido(null);
			if (clienteDefecto) setSelectedCliente(clienteDefecto);

			const recibido = paymentData.pagos.reduce((suma: number, pago: any) => suma + pago.valor, 0);
			const cambio = Math.round(recibido - order.total - (paymentData.propina || 0));
			avisar(cambio > 0 ? `Venta creada. Cambio: $${cambio.toLocaleString('es-CO')}` : 'Venta creada con éxito', 'success', cambio > 0 ? 12000 : 5000);

			if (data.aviso_fe) {
				avisar(`La venta quedó guardada, pero la factura electrónica no salió: ${data.aviso_fe}. Envíala desde el informe de ventas del ERP.`, 'warning', 25000);
			}
			if (data.url_impresion) abrirImpresion(data.url_impresion);
		} catch (error: any) {
			console.error('Error procesando el pago:', error);

			// La cerraron desde otro equipo
			if (error.response?.data?.sin_caja) {
				setPagando(null);
				abrirCaja('cobrar');
				return;
			}

			// La venta pudo quedar aunque aquí llegara un error: se cortó la respuesta, el navegador repitió
			// el envío o la cobró otra caja. Se pregunta antes de dejar cobrar otra vez
			try {
				const { data } = await apiClient.get(`/pos/pedidos/${order.id_backend}`, { sinAvisoDeConexion: true } as object);

				if (data.data?.id_venta) {
					setPagando(null);
					quitarPedido(order.id);
					avisar(`El pedido #${order.id_backend} ya quedó facturado, no lo cobres otra vez. Imprime la factura desde Pedidos.`, 'warning', 20000);
				} else if (!error.response) {
					avisar('Se perdió la conexión y la venta no quedó guardada. Intenta cobrar de nuevo.', 'error', 12000);
				}
			} catch {
				avisar('Sin conexión: no sabemos si la venta quedó guardada. Cuando vuelva, intenta cobrar otra vez; si ya había quedado, el sistema avisa y no la duplica.', 'warning', 25000);
			}
		}
	};

	useAtajos({
		teclas: {
			F2: () => {
				setActiveTab('products');
				const buscador = document.getElementById(ID_BUSCADOR) as HTMLInputElement | null;
				buscador?.focus();
				buscador?.select();
			},
			F4: () => { if (currentOrderRef.current?.productos.length) completeOrder(); },
			F8: () => { createNewOrder(); },
			F9: () => { if (permisos.devolver) setDevolucion(0); },
			F10: () => { if (caja?.activa) abrirCaja(); },
		},
		onCantidad: cambio => {
			const productos = currentOrderRef.current?.productos ?? [];
			const item = productos.find(p => p.id_producto === ultimoProducto.current) ?? productos[productos.length - 1];
			// Para quitarlo está el botón: aquí no se baja de 1
			if (item && item.cantidad + cambio >= 1) updateProductQuantity(item.id_producto, item.cantidad + cambio);
		},
	})

	if (!isAuthenticated && !loading) {
		return <LoginPage />
	}

	if (loading) {
		return (
			<div className="min-h-screen bg-background flex items-center justify-center">
				<div className="text-center">
					<div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary mx-auto"></div>
					<p className="mt-4 text-foreground">Verificando autenticación...</p>
				</div>
			</div>
		)
	}

	return (
		<div className="h-screen flex flex-col bg-background">
			<header className="border-b border-border bg-card/70 backdrop-blur-xl sticky top-0 z-50">
				{/* Header sin cambios (igual que en tu código actual) */}
				<div className="flex h-14 items-center justify-between px-4 sm:px-6">
					{/* Logo + nombre empresa */}
					<div className="flex items-center gap-2">
						{empresa?.logo ? (
							<img
								src={empresa.logo.startsWith('http') ? empresa.logo : `https://porfaolioerpbucket.nyc3.digitaloceanspaces.com/${empresa.logo}`}
								className="h-7 w-7 rounded-lg object-cover"
								alt="logo"
							/>
						) : (
							<div className="h-7 w-7 rounded-lg bg-primary/20 flex items-center justify-center">
								<span className="text-xs font-black text-primary">
									{empresa?.razon_social?.charAt(0) || 'P'}
									{empresa?.razon_social?.charAt(1) || 'P'}
								</span>
							</div>
						)}
						<h1 className="text-sm font-bold hidden sm:block">{empresa?.razon_social || "POS"}</h1>
					</div>

					{/* Selector de bodega */}
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="outline" size="sm" className="h-8 gap-1 px-2">
								<Warehouse className="h-4 w-4" />
								<span className="text-xs truncate max-w-[100px]">
									{selectedBodega ? `${selectedBodega.codigo} - ${selectedBodega.nombre}` : "Bodega"}
								</span>
								<ChevronDown className="h-3 w-3" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent className="w-64 p-1">
							<div className="relative mb-1">
								<Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
								<Input
									placeholder="Buscar bodega..."
									value={searchBodega}
									onChange={(e) => setSearchBodega(e.target.value)}
									className="pl-6 h-6 text-xs"
								/>
							</div>
							<div className="max-h-44 overflow-auto">
								{loadingBodegas ? (
									<div className="text-center py-2">
										<div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mx-auto"></div>
										<p className="text-[10px] mt-1 text-muted-foreground">Cargando bodegas...</p>
									</div>
								) : bodegasResultado.length > 0 ? (
									bodegasResultado.map((bodega) => (
										<DropdownMenuItem
											key={bodega.id}
											onClick={() => {
												setSearchBodega("");
												handleUpdateBodega(bodega);
											}}
											className="flex flex-col items-start p-2 mb-1"
										>
											<div className="font-medium text-[11px] leading-tight">
												{bodega.codigo} - {bodega.nombre}
											</div>
											<div className="text-[10px] text-muted-foreground">{bodega.ubicacion}</div>
										</DropdownMenuItem>
									))
								) : (
									<div className="text-center py-2 text-muted-foreground text-[11px]">
										{allBodegas.length === 0 ? "No tiene bodegas asignadas" : "Sin resultados"}
									</div>
								)}
							</div>
						</DropdownMenuContent>
					</DropdownMenu>

					{/* Botón de pedidos pendientes (solo en desktop/tablet) */}
					<Button
						variant="ghost"
						size="sm"
						onClick={() => setShowOrdersTable(true)}
						className="hidden md:flex h-8 gap-1 text-muted-foreground"
					>
						<Table className="h-4 w-4" />
						<span className="text-xs">Pedidos</span>
						<Badge variant="secondary" className="h-5 px-1 text-[10px]">
							{orders.filter(o => o.estado === "pendiente").length}
						</Badge>
					</Button>

					{caja?.activa && (
						<Button
							variant={caja.turno ? "ghost" : "outline"}
							size="sm"
							onClick={() => abrirCaja()}
							title={caja.turno ? caja.turno.avisos[0] ?? "Retiros y cierre de caja" : "Abrir la caja para cobrar"}
							className={`h-8 gap-1 px-2 ${caja.turno ? "text-muted-foreground" : "border-amber-500/60 text-amber-700 dark:text-amber-400"}`}
						>
							<Vault className="h-4 w-4" />
							<span className={caja.turno ? "hidden text-xs sm:inline" : "text-xs"}>{caja.turno ? "Caja" : "Abrir caja"}</span>
							{caja.turno && <span className={`h-2 w-2 rounded-full ${caja.turno.avisos.length ? "bg-amber-500" : "bg-emerald-500"}`} />}
						</Button>
					)}

					{/* Botón de tema */}
					<Button
						variant="ghost"
						size="icon"
						onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
						className="hidden sm:flex h-8 w-8"
					>
						{theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
					</Button>

					{/* Menú de usuario */}
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="ghost" className="h-8 w-8 rounded-full p-0">
								<div className="relative h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center">
									<span className="text-xs font-bold">
										{user?.firstname ? user.firstname.slice(0, 2).toUpperCase() : 'US'}
									</span>
								</div>
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-56">
							<DropdownMenuLabel>{user?.username || 'Usuario'}</DropdownMenuLabel>
							<DropdownMenuSeparator />
							<DropdownMenuItem onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="sm:hidden">
								{theme === "dark" ? "Modo claro" : "Modo oscuro"}
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => setShowOrdersTable(true)} className="md:hidden">
								Ver pedidos pendientes ({orders.filter(o => o.estado === "pendiente").length})
							</DropdownMenuItem>
							{permisos.devolver && (
								<DropdownMenuItem onClick={() => setDevolucion(0)}>
									Devolución <span className="ml-auto hidden text-xs text-muted-foreground lg:inline">F9</span>
								</DropdownMenuItem>
							)}
							<div className="hidden px-2 py-1.5 text-xs text-muted-foreground lg:block">
								<p className="mb-1 font-semibold">Teclado</p>
								<p>F2 buscar · F4 cobrar · F8 pedido nuevo</p>
								<p>{permisos.devolver && "F9 devolución · "}{caja?.activa && "F10 caja · "}+ y − cantidad</p>
								<p>3*código agrega 3</p>
							</div>
							<DropdownMenuSeparator />
							<DropdownMenuItem onClick={handleLogout} className="text-destructive">
								Cerrar sesión
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</header>

			<AvisoGuardado
				estado={cola.estado}
				orders={orders}
				onReintentar={cola.enviarTodos}
				onVerPedido={selectOrder}
			/>

			{/* ========== LAYOUT PARA ESCRITORIO (>= lg) ========== */}
			{!isMobile && <div className="hidden lg:flex flex-row flex-1 min-h-0 overflow-hidden relative">
				{/* Panel de gestión de pedidos */}
				<div className="flex-shrink-0 border-r border-border overflow-y-auto bg-muted/20">
					<OrdersManagerPanel
						orders={orders}
						currentOrder={currentOrder}
						onSelectOrder={selectOrder}
						onNewOrder={() => createNewOrder()}
						loadingOrderId={loadingOrderId}
					/>
				</div>

				{/* Área central */}
				<div className="flex-1 flex flex-col overflow-hidden min-h-0">
					<LocationSelector
						selectedLocation={selectedLocation}
						onLocationSelect={handleUpdateUbicacion}
						occupiedLocationIds={occupiedLocationIds}
						onClearLocation={handleClearLocation}
					/>
					<div className="flex-1 overflow-auto">
						<ProductGrid
							onProductSelect={addProductToOrder}
							bodegaId={selectedBodega?.id ?? null}
							selectedCliente={selectedCliente}
						/>
					</div>
				</div>

				{/* OrderPanel */}
				<div className="flex-shrink-0">
					<OrderPanel
						currentOrder={currentOrder}
						onCompleteOrder={() => completeOrder()}
						onNewOrder={() => createNewOrder()}
						onUpdateQuantity={updateProductQuantity}
						onRemoveProduct={removeProductFromOrder}
						onUpdateProduct={updateProductInOrder}
						onUpdateCliente={handleUpdateCliente}
						onCancelOrder={cancelCurrentOrder}
						selectedCliente={selectedCliente}
						selectedBodega={selectedBodega}
						ivaIncluido={ivaIncluido}
						porcentajePropina={porcentajePropina}
						permisos={permisos}
					/>
				</div>
			</div>}

			{/* ========== LAYOUT PARA MÓVIL/TABLET (< lg) ========== */}
			{isMobile && <div className="lg:hidden flex flex-col flex-1 min-h-0 overflow-hidden relative">
				{/* LocationSelector solo cuando no estamos en la pestaña de pedidos (opcional) */}
				{activeTab !== 'orders' && activeTab !== 'order' && (
					<div className="flex-shrink-0 border-b border-border">
						<LocationSelector
							selectedLocation={selectedLocation}
							onLocationSelect={handleUpdateUbicacion}
							occupiedLocationIds={occupiedLocationIds}
							onClearLocation={handleClearLocation}
						/>
					</div>
				)}

				{/* Contenido según pestaña activa */}
				<div className="flex-1 overflow-auto">
					{activeTab === 'products' && (
						<ProductGrid
							onProductSelect={addProductToOrder}
							bodegaId={selectedBodega?.id ?? null}
							selectedCliente={selectedCliente}
						/>
					)}
					{activeTab === 'order' && (
						<OrderPanel
							currentOrder={currentOrder}
							onCompleteOrder={() => completeOrder()}
							onNewOrder={() => createNewOrder()}
							onUpdateQuantity={updateProductQuantity}
							onRemoveProduct={removeProductFromOrder}
							onUpdateProduct={updateProductInOrder}
							onUpdateCliente={handleUpdateCliente}
							onCancelOrder={cancelCurrentOrder}
							selectedCliente={selectedCliente}
							selectedBodega={selectedBodega}
							ivaIncluido={ivaIncluido}
							disableCollapse={true}
							porcentajePropina={porcentajePropina}
							permisos={permisos}
						/>
					)}
					{activeTab === 'orders' && (
						<OrdersManagerPanel
							orders={orders}
							currentOrder={currentOrder}
							onSelectOrder={selectOrder}
							onNewOrder={() => createNewOrder()}
							loadingOrderId={loadingOrderId}
							disableCollapse={true}
						/>
					)}
				</div>

				{/* Barra inferior con 3 botones (pestañas) */}
				<div className="bg-background/95 backdrop-blur-md border-t border-border/50 shadow-lg rounded-t-2xl">
					<div className="flex items-stretch justify-around p-1.5 gap-1">
						{/* Productos */}
						<button
							onClick={() => setActiveTab('products')}
							className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 ${activeTab === 'products'
								? 'bg-primary/15 text-primary shadow-sm ring-1 ring-primary/20'
								: 'text-muted-foreground hover:bg-muted/40 active:scale-95'
								}`}
						>
							<Package className={`h-5 w-5 ${activeTab === 'products' ? 'text-primary' : ''}`} />
							<span className="text-[11px] font-medium">Productos</span>
						</button>

						{/* Pedido actual */}
						<button
							onClick={() => setActiveTab('order')}
							className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 relative ${activeTab === 'order'
								? 'bg-primary/15 text-primary shadow-sm ring-1 ring-primary/20'
								: 'text-muted-foreground hover:bg-muted/40 active:scale-95'
								}`}
						>
							<div className="relative">
								<ShoppingCart className={`h-5 w-5 ${activeTab === 'order' ? 'text-primary' : ''}`} />
								{currentOrder && currentOrder.productos.length > 0 && (
									<span className="absolute -top-2 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
										{currentOrder.productos.length}
									</span>
								)}
							</div>
							<span className="text-[11px] font-medium">Pedido</span>
							{currentOrder && currentOrder.total > 0 && (
								<span className="text-[10px] font-bold text-primary leading-tight mt-0.5">
									{new Intl.NumberFormat("es-CO", {
										style: "currency",
										currency: "COP",
										minimumFractionDigits: 0,
									}).format(currentOrder.total)}
								</span>
							)}
						</button>

						{/* Lista de pedidos */}
						<button
							onClick={() => setActiveTab('orders')}
							className={`flex-1 flex flex-col items-center justify-center gap-1 py-2 rounded-xl transition-all duration-200 relative ${activeTab === 'orders'
								? 'bg-primary/15 text-primary shadow-sm ring-1 ring-primary/20'
								: 'text-muted-foreground hover:bg-muted/40 active:scale-95'
								}`}
						>
							<div className="relative">
								<ClipboardList className={`h-5 w-5 ${activeTab === 'orders' ? 'text-primary' : ''}`} />
								{orders.filter(o => o.estado === 'pendiente').length > 0 && (
									<span className="absolute -top-2 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-destructive-foreground">
										{orders.filter(o => o.estado === 'pendiente').length}
									</span>
								)}
							</div>
							<span className="text-[11px] font-medium">Pedidos</span>
						</button>
					</div>
				</div>
			</div>}

			{devolucion !== null && (
				<DevolucionModal
					idVenta={devolucion || null}
					onDevuelta={() => {
						setDevolucion(null);
						actualizarCaja();
					}}
					onSinCaja={() => {
						setDevolucion(null);
						abrirCaja();
					}}
					onClose={() => setDevolucion(null)}
				/>
			)}

			{/* Modales (para escritorio y consistencia) */}
			{showOrdersTable && (
				<OrdersTableView
					orders={orders}
					onSelectOrder={selectOrder}
					onDeleteOrder={eliminarPedido}
					onDevolver={idVenta => {
						setShowOrdersTable(false);
						setDevolucion(idVenta);
					}}
					permisos={permisos}
					onClose={() => setShowOrdersTable(false)}
				/>
			)}
			{caja?.activa && verCaja && (
				<CajaModal
					caja={caja}
					idBodega={selectedBodega?.id ?? null}
					pendientes={{
						cantidad: orders.filter(o => o.estado === "pendiente" && o.productos.length).length,
						total: orders.filter(o => o.estado === "pendiente").reduce((suma, o) => suma + o.total, 0),
					}}
					paraCobrar={verCaja === 'cobrar'}
					onTurno={ponerTurno}
					onAbierta={() => {
						setVerCaja(null);
						completeOrder(true);
					}}
					onClose={() => setVerCaja(null)}
				/>
			)}
			{currentOrder && pagando === currentOrder.id && (
				<PaymentModal
					order={currentOrder}
					onPayment={processPayment}
					onClose={() => setPagando(null)}
					porcentajePropina={porcentajePropina}
				/>
			)}
		</div>
	)
}

export default function POSPage() {
	return (
		<ProtectedRoute>
			<POSContent />
		</ProtectedRoute>
	)
}
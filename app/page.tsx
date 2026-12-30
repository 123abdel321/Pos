"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useConfirmation } from "@/components/ConfirmationContext";
import { Ubicacion } from '@/types/ubicacion';
import { ProductGrid } from "@/components/product-grid"
import { OrderPanel } from "@/components/order-panel"
import { PaymentModal } from "@/components/payment-modal"
import { OrdersTableView } from "@/components/orders-table-view"
import { useTheme } from "@/components/theme-provider"
import { useAuthStorage } from '@/hooks/useAuthStorage'
import { useRealtimeOrders, type AvisoPedido, type CanalPedidos } from '@/hooks/useRealtimeOrders'
import { avisarCambioDeCatalogo } from '@/hooks/useCatalogo'
import { useEvento } from '@/hooks/useEvento'
import { useColaPedidos } from '@/hooks/useColaPedidos'
import { useCaja } from '@/hooks/useCaja'
import { ID_BUSCADOR, useAtajos } from '@/hooks/useAtajos'
import { AvisoGuardado } from '@/components/aviso-guardado'
import { CajaModal } from '@/components/caja-modal'
import { DevolucionModal } from '@/components/devolucion-modal'
import { avisar, textoDeError } from '@/lib/avisar'
import { pedirAutorizacion } from '@/lib/autorizacion'
import { AutorizacionHost } from '@/components/autorizacion-host'
import { DividirCuentaModal, type LineaADividir } from '@/components/dividir-cuenta-modal'
import { BalanzaModal } from '@/components/balanza-modal'
import { ArmadorMenu } from '@/components/armador-menu'
import { EditorModificadores } from '@/components/editor-modificadores'
import { adicionesDe, esAdicion, gruposDelProducto, leerModificadores, marcarHoy, modificadoresGuardados, paraProducto, type Eleccion, type GrupoModificador } from '@/lib/modificadores'
import { ponerConfigBalanza, type ConfigBalanza } from '@/lib/balanza'
import { abrirPantallaCliente, enviarAlCliente, escucharCliente } from '@/lib/pantalla-cliente'
import { useVentasSinConexion } from '@/hooks/useVentasSinConexion'
import { imprimirReciboProvisional } from '@/lib/recibo-provisional'
import { VentasPorFacturar } from '@/components/ventas-por-facturar'
import { VentaCerrada, type DatosVentaCerrada } from '@/components/venta-cerrada'
import { aPedido, calcularLinea, calcularTotales, formatoPeso as formatoPesoCorto, nombreDePedido, totalesDelErp } from '@/lib/pedidos'
import {
	Sun,
	Moon,
	ChefHat,
	Printer,
	LogOut,
	Warehouse,
	ChevronDown,
	Search,
	ShoppingCart,
	ClipboardList,
	Package,
	Vault,
	Plus,
	Undo2,
	Keyboard,
	Check,
	Scale,
	SlidersHorizontal,
	MonitorSmartphone,
	LayoutGrid,
	ShoppingBasket,
} from "lucide-react"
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
import { PestanasPedidos, type VistaPrincipal } from "@/components/pestanas-pedidos"
import { MapaUbicaciones } from "@/components/mapa-ubicaciones"
import { useUbicaciones } from "@/hooks/useUbicaciones"
import { cambiarEstado, comandasVigentes, enviarComanda, enviadoDelPedido, guardarComandaEnCaja, imprimirComandas, leerComandaEnCaja, sonarComanda, type Comanda, type ComandaEnCaja, type EstadoComanda } from "@/lib/comanda"
import { Input } from "@/components/ui/input";

// --- INTERFACES ---
const CLAVE_VISTA_NUEVO = "pos-vista-nuevo"

export interface Product {
	id: number
	codigo: string
	nombre: string
	precio: string
	inventarios: Array<{ cantidad: string }>
	familia: {
		id?: number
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
	/** Pases de la clave de supervisor para el precio o el descuento de esta línea. El ERP los gasta al guardar. */
	autorizaciones?: string[]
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
	balanza?: ConfigBalanza | null
	/** Administra la empresa: puede configurar la balanza. */
	administra?: boolean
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
	/** Consecutivo de la última línea tocada: las teclas + y − le cambian la cantidad. */
	const ultimoProducto = useRef<number | null>(null)
	// Modificadores de la empresa (término, sin…, adiciones). Lo guardado sirve sin internet
	const [modificadores, setModificadores] = useState<GrupoModificador[]>([])
	// El producto que se está armando (Menú #1): el armador reemplaza la lista de productos mientras tanto
	const [eligiendo, setEligiendo] = useState<{ product: Product; quantity: number } | null>(null)
	const [puedeMarcarHoy, setPuedeMarcarHoy] = useState(false)
	const cargarModificadores = useCallback(() => {
		leerModificadores().then(c => { setModificadores(c.grupos); setPuedeMarcarHoy(c.puede_configurar) }).catch(() => {})
	}, [])
	useEffect(() => {
		setModificadores(modificadoresGuardados())
		cargarModificadores()
	}, [cargarModificadores])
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
	// Productos o mapa de mesas; «moviendo» = el mapa está para pasar el pedido actual a otra ubicación
	const [vista, setVista] = useState<VistaPrincipal>("productos");
	// Qué se muestra al crear un pedido en esta caja: productos (mostrador) o el mapa de mesas (restaurante)
	const [vistaNuevo, setVistaNuevo] = useState<VistaPrincipal>("productos");
	useEffect(() => {
		try { if (localStorage.getItem(CLAVE_VISTA_NUEVO) === "ubicaciones") setVistaNuevo("ubicaciones"); } catch { /* sin almacenamiento */ }
	}, []);
	const cambiarVistaNuevo = (nueva: VistaPrincipal) => {
		setVistaNuevo(nueva);
		try { localStorage.setItem(CLAVE_VISTA_NUEVO, nueva); } catch { /* sin almacenamiento */ }
	};
	const [moviendo, setMoviendo] = useState(false);
	const { ubicaciones: listaUbicaciones, cargando: cargandoUbicaciones } = useUbicaciones(isAuthenticated);
	// Con «ubicaciones» en esta caja, el mapa es la pantalla de inicio: al abrir el POS y cada vez que no
	// queda un pedido abierto (se anuló o se cerró la venta), sin que haya que tocar «Nuevo pedido».
	const hayUbicaciones = listaUbicaciones.length > 0;
	const mapaInicial = useRef(false);
	useEffect(() => {
		if (vistaNuevo !== "ubicaciones" || !hayUbicaciones) return;
		if (!mapaInicial.current || !currentOrder) {
			mapaInicial.current = true;
			setVista("ubicaciones");
			setMoviendo(false);
		}
	}, [vistaNuevo, hayUbicaciones, currentOrder?.id]); // eslint-disable-line react-hooks/exhaustive-deps

	// Comanda: lo que ya se envió de cada pedido (por id del POS), y si esta caja la usa e imprime
	const [enviados, setEnviados] = useState<Record<string, Record<string, number>>>({});
	const [enviandoComanda, setEnviandoComanda] = useState(false);
	const [comandaCaja, setComandaCaja] = useState<ComandaEnCaja>({ usar: null, imprimir: false });
	useEffect(() => { setComandaCaja(leerComandaEnCaja()); }, []);
	// Si nadie lo eligió en este equipo, la usan los negocios con mesas o barra
	const usaComanda = comandaCaja.usar ?? listaUbicaciones.length > 0;
	const cambiarComandaCaja = (cambio: Partial<ComandaEnCaja>) => {
		const nuevo = { ...comandaCaja, usar: usaComanda, ...cambio };
		setComandaCaja(nuevo);
		guardarComandaEnCaja(nuevo);
	};

	// Mesa lista: el estado de cada comanda vigente, para saber qué pedidos tienen algo listo para entregar
	const [estadoComandas, setEstadoComandas] = useState<Record<number, { id_pedido: number; estado: EstadoComanda }>>({});
	const estadoComandasRef = useRef(estadoComandas);
	estadoComandasRef.current = estadoComandas;
	const cargarComandas = useCallback(() => {
		comandasVigentes()
			.then(lista => setEstadoComandas(Object.fromEntries(lista.map(c => [c.id, { id_pedido: c.id_pedido, estado: c.estado }]))))
			.catch(() => { /* sin comandas en el ERP o sin conexión: no hay aviso de mesa lista */ });
	}, []);
	useEffect(() => {
		if (isAuthenticated && usaComanda) cargarComandas();
	}, [isAuthenticated, usaComanda, cargarComandas]);
	const listos = useMemo(
		() => new Set(Object.values(estadoComandas).filter(c => c.estado === 2).map(c => c.id_pedido)),
		[estadoComandas]
	);

	useEffect(() => {
		const checkScreen = () => setIsMobile(!window.matchMedia('(min-width: 1024px)').matches);
		checkScreen();
		window.addEventListener('resize', checkScreen);
		return () => window.removeEventListener('resize', checkScreen);
	}, []);

	// MOSTRAR UBICACIONES ACTIVAS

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
				ponerConfigBalanza(config.balanza ?? null)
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

	const permisos = validationConfig?.permisos ?? TODOS_LOS_PERMISOS;

	const handleLogout = async () => {
		if (caja?.turno && !(await confirmDialog.confirm({
			title: "Tu caja sigue abierta",
			message: "Puedes salir y seguir después con la misma caja. Si ya terminaste, ciérrala antes de salir.",
			confirmText: "Salir sin cerrarla",
			cancelText: "Quedarme",
		}))) return;
		const porFacturar = sinConexion.ventas.length;
		if (porFacturar && !(await confirmDialog.confirm({
			title: `${porFacturar === 1 ? "Hay 1 venta" : `Hay ${porFacturar} ventas`} sin facturar`,
			message: "Se cobraron sin conexión y siguen guardadas en este equipo. Se facturan cuando alguien de esta empresa vuelva a entrar aquí con internet.",
			confirmText: "Salir igual",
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

	// Ventas cobradas sin conexión: se facturan solas al volver el internet
	const sinConexion = useVentasSinConexion(empresaToken);
	const [cobroSinConexion, setCobroSinConexion] = useState(false);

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

	// La última versión vista de cada pedido: un aviso que llega tarde no pisa uno más nuevo
	const versiones = useRef(new Map<number, string>());

	/** Otra caja cobró o anuló el pedido: sale de esta. */
	const cerradoEnOtraCaja = useCallback((idErp: number, cobrado: boolean) => {
		const order = ordersRef.current.find(o => o.id_backend === idErp);
		if (!order) return;
		const eraElActivo = currentOrderRef.current?.id === order.id;
		quitar(order.id);
		quitarPedido(order.id);
		if (eraElActivo) {
			avisar(`${order.ubicacion?.nombre || order.ubicacion_nombre} #${idErp} ${cobrado ? 'lo cobró' : 'lo anuló'} otra caja.`, 'warning', 8000);
		}
	}, [quitar, quitarPedido]);

	/** Lo que avisa el ERP cuando otra caja cambia un pedido. Con el canal privado el pedido viene en el aviso. */
	const handleRealtimeEvent = useCallback(async (data: AvisoPedido) => {
		// Los avisos propios no llegan: el ERP los excluye por el X-Socket-ID

		if (data.actualizado) {
			const vista = versiones.current.get(data.id_pedido);
			if (vista && data.actualizado < vista) return;
			versiones.current.set(data.id_pedido, data.actualizado);
		}

		if (data.tipo === 'pedido_eliminado' || data.tipo === 'pedido_completado') {
			cerradoEnOtraCaja(data.id_pedido, data.tipo === 'pedido_completado');
			// Se vendió: cambiaron las existencias
			if (data.tipo === 'pedido_completado') avisarCambioDeCatalogo();
			return;
		}

		let pedido: BackendPedido | undefined = data.pedido;
		if (!pedido) {
			try {
				const { data: respuesta } = await apiClient.get(`/pos/pedidos/${data.id_pedido}`, { sinAviso: true, sinAvisoDeConexion: true } as object);
				pedido = respuesta.data;
			} catch {
				// Se pone al día al volver la conexión
				return;
			}
		}
		if (!pedido) return;

		const fresco = aPedido(pedido);
		if (fresco.estado !== 'pendiente') {
			cerradoEnOtraCaja(fresco.id_backend!, !!fresco.id_venta);
			return;
		}

		// Lo que este equipo todavía no ha enviado es lo más nuevo
		const local = ordersRef.current.find(o => o.id === fresco.id);
		if (local && pendiente(local.id)) {
			if (!local.id_backend) ponerPedido({ ...local, id_backend: fresco.id_backend });
			return;
		}

		ponerPedido(fresco);
		// El activo también trae su cliente, bodega y mesa, por si los cambió la otra caja
		if (currentOrderRef.current?.id === fresco.id) activarPedido(fresco);
	}, [activarPedido, cerradoEnOtraCaja, pendiente, ponerPedido]);

	const canalPedidos = useRealtimeOrders({
		idEmpresa: empresa?.id ?? null,
		onEvent: handleRealtimeEvent,
		onReconectado: () => {
			refreshOrders();
			if (usaComanda) cargarComandas();
		},
		// Otra caja envió a cocina un pedido que esta tiene: se pone al día lo enviado
		onComanda: data => {
			const recibida: Comanda | undefined = data.comanda;
			if (usaComanda) {
				// Muy grande para Pusher: llegó solo el id
				if (!recibida) cargarComandas();
				else {
					const antes = estadoComandasRef.current[recibida.id]?.estado;
					setEstadoComandas(actuales => ({ ...actuales, [recibida.id]: { id_pedido: recibida.id_pedido, estado: recibida.estado } }));
					const esDeAqui = ordersRef.current.some(o => o.id_backend === recibida.id_pedido && o.estado === "pendiente");
					if (recibida.estado === 2 && antes !== 2 && esDeAqui) {
						avisar(`${recibida.ubicacion}: listo para entregar${recibida.estacion ? ` (${recibida.estacion})` : ""}`, "success", 8000);
						sonarComanda();
					}
				}
			}

			const idPedido = data.comanda?.id_pedido;
			const order = idPedido && ordersRef.current.find(o => o.id_backend === idPedido);
			if (!order || data.tipo !== "comanda_creada") return;
			enviadoDelPedido(idPedido).then(enviado => {
				if (enviado) setEnviados(actuales => ({ ...actuales, [order.id]: enviado }));
			});
		},
	});

	// Al volver a la pestaña tras un buen rato, por si se perdió algún aviso
	useEffect(() => {
		let oculta = 0;
		const alCambiar = () => {
			if (document.visibilityState === 'hidden') oculta = Date.now();
			else if (oculta && Date.now() - oculta > 60000) refreshOrders();
		};
		document.addEventListener('visibilitychange', alCambiar);
		return () => document.removeEventListener('visibilitychange', alCambiar);
	}, [refreshOrders]);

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

	// El último pedido que se pidió abrir: si tocan otra pestaña mientras carga, gana la última
	const abriendo = useRef<string | null>(null);

	const selectOrder = async (order: Order) => {
		// Un segundo toque a la misma pestaña mientras carga no hace nada
		if (abriendo.current === order.id) return;

		// Con cambios sin enviar, lo de este equipo es lo más nuevo. Con el canal privado también:
		// cada cambio de otra caja ya llegó completo, así que se abre de una vez sin consultar
		if (!order.id_backend || cola.pendiente(order.id) || canalPedidos === 'privado') {
			abriendo.current = null;
			setLoadingOrderId(null);
			activarPedido(order);
			return;
		}

		abriendo.current = order.id;
		setLoadingOrderId(order.id);

		try {
			const response = await apiClient.get(`/pos/pedidos/${order.id_backend}`);
			const fresco = aPedido(response.data.data);
			if (fresco.estado === 'pendiente') ponerPedido(fresco);
			if (abriendo.current === order.id) activarPedido(fresco);
		} catch (error) {
			console.error('Error al cargar el pedido:', error);
			if (abriendo.current === order.id) activarPedido(order);
		} finally {
			if (abriendo.current === order.id) {
				abriendo.current = null;
				setLoadingOrderId(null);
			}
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

	/** Agregar desde el catálogo o el lector. Si la familia tiene modificadores, primero se pregunta. */
	const addProductToOrder = (product: Product, quantity = 1) => {
		if (gruposDelProducto(modificadores, product).length) {
			if (currentOrderRef.current && currentOrderRef.current.estado !== 'pendiente') { pedidoEditable(); return; }
			setEligiendo({ product, quantity });
			// Lo de hoy pudo cambiar en otra caja: se refresca mientras eligen
			cargarModificadores();
			return;
		}
		agregarLineas(product, quantity, "");
	};

	const alElegirModificadores = (eleccion: Eleccion, cantidad: number) => {
		if (!eligiendo) return;
		const { product } = eligiendo;
		setEligiendo(null);
		agregarLineas(product, cantidad, eleccion.observacion, eleccion.adiciones);
		setTimeout(() => (document.getElementById(ID_BUSCADOR) as HTMLInputElement | null)?.focus(), 0);
	};

	const alCancelarArmador = () => {
		setEligiendo(null);
		setTimeout(() => (document.getElementById(ID_BUSCADOR) as HTMLInputElement | null)?.focus(), 0);
	};

	const alMarcarHoy = async (grupo: GrupoModificador, opcion: string, hay: boolean) => {
		if (!grupo.id) return;
		try {
			const config = await marcarHoy(grupo.id, opcion, hay);
			setModificadores(config.grupos);
		} catch {
			// apiClient ya mostró el motivo
		}
	};

	/**
	 * Suma a la línea del mismo producto con la misma observación, o abre una línea nueva.
	 * Las adiciones (lo que se cobra aparte, como el cambio a salmón) van pegadas debajo de su producto,
	 * cada una en su línea con su precio e impuestos, y se mueven con él al cambiar la cantidad o quitarlo.
	 */
	const agregarLineas = (product: Product, quantity: number, concepto: string, adiciones: Product[] = []) => {
		if (!currentOrderRef.current) {
			createNewOrder(selectedLocation, selectedCliente || clienteDefecto, selectedBodega || bodegaDefecto);
		}

		const order = pedidoEditable();
		if (!order) return;

		const productos = [...order.productos];
		const siguiente = () => Math.max(0, ...productos.map(p => p.consecutivo)) + 1;

		// La misma elección da las mismas adiciones: se suma al mismo bloque
		let inicio = productos.findIndex(item => !esAdicion(item.concepto) && item.id_producto === product.id && (item.concepto ?? "") === concepto);
		if (inicio >= 0) {
			productos[inicio] = calcularLinea({ ...productos[inicio], cantidad: productos[inicio].cantidad + quantity }, ivaIncluido);
		} else {
			productos.push(nuevaLinea(product, quantity, concepto, siguiente()));
			inicio = productos.length - 1;
		}
		ultimoProducto.current = productos[inicio].consecutivo;

		let fin = inicio + 1 + adicionesDe(productos, inicio).length;
		const marca = paraProducto(product.nombre);
		adiciones.forEach(adicion => {
			const k = productos.findIndex((item, i) => i > inicio && i < fin && item.id_producto === adicion.id);
			if (k >= 0) {
				productos[k] = calcularLinea({ ...productos[k], cantidad: productos[k].cantidad + quantity }, ivaIncluido);
			} else {
				productos.splice(fin, 0, nuevaLinea(adicion, quantity, marca, siguiente()));
				fin++;
			}
		});
		cambiarProductos(productos);
	};

	const nuevaLinea = (product: Product, quantity: number, concepto: string, consecutivo: number): OrderItem => {
		const familia = product.familia;
		return calcularLinea({
			consecutivo,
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
			concepto,
			id_cuenta_venta_iva: familia?.cuenta_venta_iva?.id ?? null,
			id_cuenta_venta_descuento: familia?.cuenta_venta_descuento?.id ?? null,
			id_cuenta_venta_retencion: familia?.cuenta_venta_retencion?.id ?? null,
		}, ivaIncluido);
	};

	/** Por consecutivo: el mismo producto puede estar en varias líneas (con y sin cebolla). */
	const updateProductQuantity = (consecutivo: number, cantidad: number) => {
		if (cantidad <= 0) {
			removeProductFromOrder(consecutivo);
			return;
		}

		const productos = currentOrderRef.current?.productos ?? [];
		const linea = productos.find(item => item.consecutivo === consecutivo);
		if (!linea) return;
		updateProductInOrder(calcularLinea({ ...linea, cantidad }, ivaIncluido));
	};

	/** Quitar un producto quita también sus adiciones: no se cobra un cambio a salmón sin el menú. */
	const removeProductFromOrder = (consecutivo: number) => {
		const productos = currentOrderRef.current?.productos ?? [];
		const indice = productos.findIndex(item => item.consecutivo === consecutivo);
		const fuera = new Set([indice, ...adicionesDe(productos, indice)]);
		cambiarProductos(productos.filter((_, i) => !fuera.has(i)));
	};

	/** Si cambia la cantidad de un producto, sus adiciones cambian en la misma proporción. */
	const updateProductInOrder = (producto: OrderItem) => {
		const productos = currentOrderRef.current?.productos ?? [];
		const indice = productos.findIndex(item => item.consecutivo === producto.consecutivo);
		if (indice < 0) return;
		const antes = productos[indice].cantidad;
		const suyas = new Set(antes > 0 && producto.cantidad !== antes ? adicionesDe(productos, indice) : []);
		cambiarProductos(productos.map((item, i) => {
			if (i === indice) return producto;
			if (!suyas.has(i)) return item;
			return calcularLinea({ ...item, cantidad: Math.round(item.cantidad * producto.cantidad / antes * 1000) / 1000 }, ivaIncluido);
		}));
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

	/**
	 * Tocar una ubicación. Con pedido abre ese pedido. Libre: con «mover» pasa allá el pedido actual;
	 * si no, abre uno nuevo (o le pone la mesa al actual si está vacío y sin mesa, para no dejar pedidos vacíos).
	 */
	const handleUpdateUbicacion = async (ubicacion: Ubicacion | null, mover = false) => {
		if (!ubicacion) {
			const order = currentOrderRef.current;
			setSelectedLocation(null);
			if (order?.estado === 'pendiente') {
				guardarPedido({ ...order, id_ubicacion: null, ubicacion: null, ubicacion_nombre: "Mostrador" });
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
		const vacioSinMesa = order && !order.id_ubicacion && order.productos.length === 0;
		if (order?.estado === 'pendiente' && (mover || vacioSinMesa)) {
			setSelectedLocation(ubicacion);
			guardarPedido({ ...order, id_ubicacion: ubicacion.id, ubicacion, ubicacion_nombre: ubicacion.nombre });
			return;
		}

		createNewOrder(ubicacion);
	};

	const handleClearLocation = () => handleUpdateUbicacion(null);

	// Pedidos con la eliminación en curso (también mientras se pregunta): un segundo clic no hace nada
	const eliminando = useRef(new Set<string>());
	const [eliminandoId, setEliminandoId] = useState<string | null>(null);

	const eliminarPedido = async (order: Order) => {
		if (eliminando.current.has(order.id)) return;
		eliminando.current.add(order.id);
		try {
			await eliminarSinRepetir(order);
		} finally {
			eliminando.current.delete(order.id);
			setEliminandoId(actual => actual === order.id ? null : actual);
		}
	};

	const eliminarSinRepetir = async (order: Order) => {
		const nombre = `${order.ubicacion?.nombre || order.ubicacion_nombre}${order.id_backend ? ` #${order.id_backend}` : ''}`;
		const total = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(order.total);
		const pedirClave = (idPedido: number) => pedirAutorizacion([{
			accion: "eliminar",
			id_pedido: idPedido,
			detalle: `Pedido de ${nombre} por ${total}, con ${order.productos.length} producto${order.productos.length === 1 ? "" : "s"}.`,
		}]).then(pases => pases?.[0] ?? null);

		// Sin permiso, la autorización del supervisor es la confirmación
		let autorizacion: string | null = null;
		if (!permisos.eliminar && order.id_backend && order.productos.length) {
			autorizacion = await pedirClave(order.id_backend);
			if (!autorizacion) return;
		} else {
			const isConfirmed = await confirmDialog.confirm({
				title: "Eliminar pedido",
				message: `¿Eliminar el pedido de ${nombre} por ${total}?`,
				confirmText: "Sí, eliminar",
				cancelText: "Cancelar",
				confirmButtonVariant: 'destructive'
			});
			if (!isConfirmed) return;
		}
		setEliminandoId(order.id);

		const idErp = (await cola.quitar(order.id)) ?? order.id_backend;

		try {
			if (idErp) {
				try {
					await apiClient.delete('/pos/pedidos', { data: { id: idErp, autorizacion }, sinAviso: true } as object);
				} catch (error: any) {
					// Se guardó en el ERP mientras se confirmaba, o los permisos cambiaron: se pide la clave y se reintenta
					if (error?.response?.data?.pide_autorizacion !== 'eliminar') throw error;
					autorizacion = await pedirClave(idErp);
					if (!autorizacion) { refreshOrders(); return; }
					await apiClient.delete('/pos/pedidos', { data: { id: idErp, autorizacion }, sinAviso: true } as object);
				}
			}
			quitarPedido(order.id);
		} catch (error: any) {
			console.error('Error eliminando el pedido:', error);
			avisar(textoDeError(error?.response?.data?.message) || "No se pudo eliminar el pedido.", "error");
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
			// Sin internet se cobra igual: recibo provisional y la factura sale al volver
			if ((cola.estado.sinConexion || !navigator.onLine) && !cola.rechazado(order.id) && order.productos.length) {
				setCobroSinConexion(true);
				if (currentOrderRef.current?.id === order.id) setPagando(order.id);
				return;
			}
			avisar('No se puede cobrar todavía: el pedido no está guardado en el servidor.', 'error', 8000);
			return;
		}

		setCobroSinConexion(false);
		if (currentOrderRef.current.id === order.id) setPagando(order.id);
	};

	/** Cobro sin conexión: queda en el equipo, el cliente se lleva un recibo provisional y se factura al volver. */
	const cobrarSinConexion = async (order: Order, paymentData: any) => {
		const idErp = (await cola.quitar(order.id)) ?? order.id_backend;
		sinConexion.agregar({ id: order.id, order: { ...order, id_backend: idErp }, pago: paymentData, id_pedido: idErp });

		setPagando(null);
		setCobroSinConexion(false);
		quitarPedido(order.id);
		activarPedido(null);
		if (clienteDefecto) setSelectedCliente(clienteDefecto);

		const recibido = paymentData.pagos.reduce((suma: number, pago: any) => suma + pago.valor, 0);
		const cambio = Math.round(recibido - order.total - (paymentData.propina || 0));
		enviarAlCliente({ tipo: "cobro", total: order.total + (paymentData.propina || 0), recibido, cambio });
		imprimirReciboProvisional(order, paymentData, empresa);
		avisar(`Venta guardada sin conexión${cambio > 0 ? `. Cambio: $${cambio.toLocaleString('es-CO')}` : ""}. Se entregó un recibo provisional; la factura sale sola cuando vuelva el internet.`, 'warning', 12000);
	};

	const processPayment = async (paymentData: any) => {
		const order = currentOrderRef.current;
		if (!order) return;

		if (cobroSinConexion || !order.id_backend) return cobrarSinConexion(order, paymentData);

		try {
			const { data } = await apiClient.post('/pos/venta', {
				...paymentData,
				id_cliente: order.id_cliente,
				id_bodega: order.id_bodega,
			}, { sinAvisoDeConexion: true } as object);

			setPagando(null);
			quitarPedido(order.id);
			avisarCambioDeCatalogo();
			// El siguiente cliente empieza limpio: lo que se escanee no puede caer en otro pedido pendiente
			activarPedido(null);
			if (clienteDefecto) setSelectedCliente(clienteDefecto);

			const propina = paymentData.propina || 0;
			const recibido = paymentData.pagos.reduce((suma: number, pago: any) => suma + pago.valor, 0);
			const cambio = Math.max(0, Math.round(recibido - order.total - propina));
			const productos = order.productos.map(p => ({ consecutivo: p.consecutivo, nombre: p.nombre, cantidad: p.cantidad, total: p.total, concepto: p.concepto }));
			enviarAlCliente({
				tipo: "cobro", total: order.total + propina, recibido, cambio,
				factura: data.factura ?? null, propina,
				productos: productos.map(p => ({ nombre: p.nombre.replace(/^[^\s-]+\s+-\s+/, ""), cantidad: p.cantidad, total: p.total })),
			});

			// En vez de abrir otra pestaña e imprimir: la venta cerrada queda en pantalla, con la factura a la vista
			setVentaCerrada({
				factura: data.factura ?? null,
				cliente: order.cliente?.nombre_completo ?? null,
				lugar: nombreDePedido(order),
				productos,
				subtotal: order.subtotal,
				iva: order.iva,
				descuento: order.productos.reduce((suma, p) => suma + (p.descuento_valor || 0), 0),
				propina,
				total: order.total + propina,
				recibido,
				cambio,
				url_impresion: data.url_impresion ?? null,
				url_vista: data.url_vista ?? null,
				formato_impresion: data.formato_impresion === 'pdf' ? 'pdf' : 'tiquete',
				aviso_fe: data.aviso_fe || null,
			});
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
				// Se cayó el internet en pleno cobro: queda como venta sin conexión. Si el ERP alcanzó a facturarla,
				// al volver responde que el pedido ya está facturado y no se repite
				if (!error.response) cobrarSinConexion(order, paymentData);
			}
		}
	};

	useAtajos({
		teclas: {
			F2: () => {
				setActiveTab('products');
				setVista("productos");
				setMoviendo(false);
				const buscador = document.getElementById(ID_BUSCADOR) as HTMLInputElement | null;
				buscador?.focus();
				buscador?.select();
			},
			F4: () => { if (currentOrderRef.current?.productos.length) completeOrder(); },
			F8: () => { nuevoPedido(); },
			F9: () => { if (permisos.devolver) setDevolucion(0); },
			F10: () => { if (caja?.activa) abrirCaja(); },
			F7: () => { if (usaComanda) alEnviarComanda(); },
			F6: () => {
				if (!listaUbicaciones.length) return;
				setActiveTab('products');
				setMoviendo(false);
				setVista(actual => actual === "ubicaciones" ? "productos" : "ubicaciones");
			},
		},
		onPedido: numero => {
			const order = ordersRef.current.filter(o => o.estado === "pendiente")[numero - 1];
			if (order) selectOrder(order);
		},
		onCantidad: cambio => {
			const productos = currentOrderRef.current?.productos ?? [];
			const item = productos.find(p => p.consecutivo === ultimoProducto.current) ?? productos[productos.length - 1];
			// Para quitarlo está el botón: aquí no se baja de 1
			if (item && item.cantidad + cambio >= 1) updateProductQuantity(item.consecutivo, item.cantidad + cambio);
		},
	})

	// Siempre las mismas funciones: el catálogo y los paneles no se vuelven a dibujar por cada producto agregado
	const alAgregarProducto = useEvento(addProductToOrder)
	const alCambiarCantidad = useEvento(updateProductQuantity)
	const alQuitarProducto = useEvento(removeProductFromOrder)
	const alCambiarProducto = useEvento(updateProductInOrder)
	const alCambiarCliente = useEvento(handleUpdateCliente)
	const alCobrar = useEvento(() => completeOrder())
	/**
	 * Pedido nuevo (F8, botón Nuevo). Con «ubicaciones» en esta caja se abre el mapa: el pedido se crea al tocar
	 * la mesa (o Mostrador). Con «productos», se crea de una en el mostrador, como siempre.
	 */
	const nuevoPedido = () => {
		setMoviendo(false);
		setActiveTab("products");
		if (vistaNuevo === "ubicaciones" && listaUbicaciones.length) {
			setVista("ubicaciones");
			return;
		}
		setVista("productos");
		createNewOrder();
	}
	const alPedidoNuevo = useEvento(nuevoPedido)
	const alAnularPedido = useEvento(cancelCurrentOrder)
	const alElegirPedido = useEvento(selectOrder)
	const alElegirUbicacion = useEvento(async (ubicacion: Ubicacion) => {
		const mover = moviendo
		setMoviendo(false)
		setVista("productos")
		await handleUpdateUbicacion(ubicacion, mover)
	})
	const alSinUbicacion = useEvento(() => {
		setMoviendo(false)
		setVista("productos")
		handleClearLocation()
	})
	const alMostrador = useEvento(() => {
		setVista("productos")
		createNewOrder()
	})
	const alMoverUbicacion = useEvento(() => {
		setMoviendo(true)
		setVista("ubicaciones")
		setActiveTab("products")
	})
	const alCancelarMover = useEvento(() => setMoviendo(false))
	const alCambiarVista = useEvento((nueva: VistaPrincipal) => {
		setVista(nueva)
		setMoviendo(false)
	})
	const pendienteDeEnvio = useEvento((id: string) => cola.pendiente(id))

	const idPedidoActual = currentOrder?.id ?? null
	const idErpActual = currentOrder?.id_backend ?? null
	useEffect(() => {
		if (!usaComanda || !idPedidoActual || !idErpActual || enviados[idPedidoActual]) return
		let vigente = true
		enviadoDelPedido(idErpActual).then(enviado => {
			if (vigente && enviado) setEnviados(actuales => ({ ...actuales, [idPedidoActual]: enviado }))
		})
		return () => { vigente = false }
	}, [usaComanda, idPedidoActual, idErpActual, enviados])

	/** Manda a preparar lo nuevo del pedido actual. Primero se asegura de que el ERP tenga lo último. */
	const [verBalanza, setVerBalanza] = useState(false);
	const [verModificadores, setVerModificadores] = useState(false);

	// Pantalla para el cliente: lo que se le muestra en el segundo monitor
	const mostrarAlCliente = useCallback(() => {
		if (empresa) enviarAlCliente({
			tipo: "empresa",
			nombre: empresa.razon_social,
			logo: empresa.logo ? `https://porfaolioerpbucket.nyc3.digitaloceanspaces.com/${empresa.logo}` : null,
		});
		const order = currentOrderRef.current;
		if (!order || order.estado !== "pendiente") return enviarAlCliente({ tipo: "libre" });
		enviarAlCliente({
			tipo: "pedido",
			nombre: order.ubicacion?.nombre || order.ubicacion_nombre,
			productos: order.productos.map(p => ({ nombre: p.nombre.replace(/^[^\s-]+\s+-\s+/, ""), cantidad: p.cantidad, total: p.total })),
			subtotal: order.subtotal,
			iva: order.iva,
			descuento: order.productos.reduce((suma, p) => suma + (p.descuento_valor || 0), 0),
			total: order.total,
		});
	}, [empresa]);
	useEffect(() => { mostrarAlCliente(); }, [currentOrder, mostrarAlCliente]);
	// Una pantalla recién abierta pide lo que se está mostrando
	useEffect(() => escucharCliente(mensaje => { if (mensaje.tipo === "hola") mostrarAlCliente(); }), [mostrarAlCliente]);

	// Dividir la cuenta: el pedido que se está dividiendo
	const [dividiendo, setDividiendo] = useState<Order | null>(null);
	const [ventaCerrada, setVentaCerrada] = useState<DatosVentaCerrada | null>(null);

	/** Pasa lo elegido a una cuenta nueva en la misma mesa y deja esa cuenta abierta para cobrarla. */
	const alDividir = async (lineas: LineaADividir[]): Promise<boolean> => {
		const order = dividiendo;
		if (!order) return false;
		const guardado = await cola.asegurar(order.id);
		const idErp = ordersRef.current.find(o => o.id === order.id)?.id_backend;
		if (!guardado || !idErp) {
			avisar("No se puede dividir todavía: el pedido no está guardado en el servidor.", "error", 8000);
			return false;
		}
		try {
			const { data } = await apiClient.post(`/pos/pedidos/${idErp}/dividir`, { lineas, consecutivo: String(Date.now()) });
			const original = aPedido(data.data.original);
			const nuevo = aPedido(data.data.nuevo);
			ponerPedido(original);
			ponerPedido(nuevo);
			activarPedido(nuevo);
			// Lo enviado a cocina se trasladó con los productos
			if (usaComanda) {
				for (const pedido of [original, nuevo]) {
					enviadoDelPedido(pedido.id_backend!).then(enviado => {
						if (enviado) setEnviados(actuales => ({ ...actuales, [pedido.id]: enviado }));
					});
				}
			}
			avisar(`Cuenta dividida: la nueva queda abierta para cobrar (${formatoPesoCorto(nuevo.total)}).`, "success", 5000);
			return true;
		} catch {
			return false; // apiClient ya mostró lo que respondió el ERP
		}
	};

	/** El mesero entregó lo que la cocina tenía listo de este pedido. */
	const alEntregado = useEvento(async () => {
		const idPedido = currentOrderRef.current?.id_backend;
		if (!idPedido) return;
		const ids = Object.entries(estadoComandasRef.current)
			.filter(([, c]) => c.id_pedido === idPedido && c.estado === 2)
			.map(([id]) => Number(id));
		if (!ids.length) return;

		setEstadoComandas(actuales => {
			const nuevos = { ...actuales };
			ids.forEach(id => { nuevos[id] = { ...nuevos[id], estado: 3 }; });
			return nuevos;
		});
		try {
			await Promise.all(ids.map(id => cambiarEstado(id, 3)));
		} catch {
			avisar("No se pudo marcar como entregado. Intenta de nuevo.", "error");
			cargarComandas();
		}
	});

	const alEnviarComanda = useEvento(async () => {
		const order = currentOrderRef.current
		if (!order || order.estado !== "pendiente" || !order.productos.length || enviandoComanda) return
		setEnviandoComanda(true)
		try {
			const guardado = await cola.asegurar(order.id)
			const idErp = ordersRef.current.find(o => o.id === order.id)?.id_backend
			if (!guardado || !idErp) {
				avisar("No se puede enviar a cocina todavía: el pedido no está guardado en el servidor.", "error", 8000)
				return
			}
			const { comandas, enviado } = await enviarComanda(idErp)
			setEnviados(actuales => ({ ...actuales, [order.id]: enviado }))
			const lineas = comandas.reduce((suma, c) => suma + c.detalles.length, 0)
			const primera = comandas[0]
			const destino = comandas.some(c => c.estacion)
				? comandas.map(c => c.estacion ?? "sin estación").join(" y ")
				: primera.numero > 1 ? `adición ${primera.numero - 1}` : "cocina"
			avisar(`${primera.ubicacion}: enviado a ${destino}, ${lineas} ${lineas === 1 ? "línea" : "líneas"}.`, "success", 4000)
			if (comandaCaja.imprimir) imprimirComandas(comandas)
		} catch {
			// apiClient ya mostró lo que respondió el ERP
		} finally {
			setEnviandoComanda(false)
		}
	})

	const pendientes = orders.filter(o => o.estado === "pendiente")
	const nombreEmpresa = empresa?.razon_social || "Punto de venta"
	const iniciales = (empresa?.razon_social || "PE").replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join("").toUpperCase() || "PE"
	const logoEmpresa = empresa?.logo
		? (empresa.logo.startsWith('http') ? empresa.logo : `https://porfaolioerpbucket.nyc3.digitaloceanspaces.com/${empresa.logo}`)
		: null
	const inicialesUsuario = user?.firstname ? user.firstname.slice(0, 2).toUpperCase() : (user?.username || 'US').slice(0, 2).toUpperCase()
	const oscuro = theme === "dark"
	const cambiarTema = () => setTheme(oscuro ? "light" : "dark")

	if (!isAuthenticated && !loading) {
		return <LoginPage />
	}

	if (loading) {
		return (
			<div className="min-h-dvh bg-background flex items-center justify-center">
				<div className="flex flex-col items-center gap-4">
					<div className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
					<p className="text-sm font-medium text-muted-foreground">Verificando la sesión…</p>
				</div>
			</div>
		)
	}

	// --- PIEZAS COMPARTIDAS ---

	const logo = (tamano: string) => logoEmpresa ? (
		<img src={logoEmpresa} alt="" className={`${tamano} shrink-0 rounded-lg bg-white object-contain p-0.5`} />
	) : (
		<div className={`${tamano} flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1d4ed8] to-[#0e7490] text-[13px] font-bold text-white`}>
			{iniciales}
		</div>
	)

	const selectorBodega = (compacto = false) => (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					className={`group inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-lg border px-2.5 text-left shadow-xs transition-colors hover:bg-surface-2 ${selectedBodega ? "border-input bg-card" : "border-warning-line bg-warning-soft text-warning"}`}
					title="Cambiar de bodega"
				>
					<Warehouse className={`h-4 w-4 shrink-0 ${selectedBodega ? "text-muted-foreground" : ""}`} />
					{!compacto && <span className="hidden text-[11px] font-medium text-muted-foreground xl:inline">Bodega</span>}
					<span className={`truncate text-[13px] font-semibold ${compacto ? "" : "max-w-[220px]"}`}>
						{selectedBodega ? selectedBodega.nombre : "Elegir bodega"}
					</span>
					<ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-72 p-1.5">
				<div className="relative mb-1.5">
					<Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
					<Input
						placeholder="Buscar bodega…"
						value={searchBodega}
						onChange={(e) => setSearchBodega(e.target.value)}
						onKeyDown={(e) => { if (e.key.length === 1) e.stopPropagation() }}
						className="h-8 pl-8 text-[13px]"
					/>
				</div>
				<div className="max-h-64 overflow-auto">
					{loadingBodegas ? (
						<div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
							<span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
							Cargando bodegas…
						</div>
					) : bodegasResultado.length > 0 ? (
						bodegasResultado.map((bodega) => {
							const elegida = selectedBodega?.id === bodega.id
							return (
								<DropdownMenuItem
									key={bodega.id}
									onClick={() => {
										setSearchBodega("");
										handleUpdateBodega(bodega);
									}}
									className={`items-start gap-2.5 py-2 ${elegida ? "bg-primary-soft" : ""}`}
								>
									<span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${elegida ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
										<Warehouse className="h-3.5 w-3.5" />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[13px] font-semibold">{bodega.nombre}</span>
										<span className="block truncate text-[11.5px] text-muted-foreground">
											{bodega.codigo}{bodega.ubicacion ? ` · ${bodega.ubicacion}` : ""}
										</span>
									</span>
									{elegida && <Check className="mt-1.5 h-4 w-4 text-primary" />}
								</DropdownMenuItem>
							)
						})
					) : (
						<div className="py-4 text-center text-xs text-muted-foreground">
							{allBodegas.length === 0 ? "No tienes bodegas asignadas en el ERP" : "Sin resultados"}
						</div>
					)}
				</div>
			</DropdownMenuContent>
		</DropdownMenu>
	)

	const estadoCaja = caja?.activa ? (
		<button
			onClick={() => abrirCaja()}
			title={caja.turno ? caja.turno.avisos[0] ?? "Retiros, ingresos y cierre de caja (F10)" : "Abrir la caja para cobrar (F10)"}
			className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-[13px] font-semibold shadow-xs transition-colors ${caja.turno
				? caja.turno.avisos.length
					? "border-warning-line bg-warning-soft text-warning hover:border-warning"
					: "border-success-line bg-success-soft text-success hover:border-success"
				: "border-warning bg-warning text-warning-foreground hover:bg-warning/90"
				}`}
		>
			<Vault className="h-4 w-4" />
			<span className="hidden sm:inline">{caja.turno ? "Caja abierta" : "Abrir caja"}</span>
			{caja.turno && (
				<span className="relative flex h-2 w-2">
					<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-40" />
					<span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
				</span>
			)}
		</button>
	) : null

	const listaAtajos = (
		<div className="grid gap-1 p-1 text-[13px]">
			{[
				["F2", "Buscar producto"],
				["F4", "Cerrar venta"],
				["F8", "Pedido nuevo"],
				["Alt+1…9", "Ir al pedido abierto"],
				...(usaComanda ? [["F7", "Enviar a cocina"]] : []),
				...(listaUbicaciones.length ? [["F6", "Mesas y ubicaciones"]] : []),
				...(permisos.devolver ? [["F9", "Devolución"]] : []),
				...(caja?.activa ? [["F10", "Caja"]] : []),
				["+ / −", "Cantidad del último"],
				["3*código", "Agrega 3 unidades"],
			].map(([tecla, texto]) => (
				<div key={tecla} className="flex items-center justify-between gap-6 rounded-md px-2 py-1">
					<span className="text-muted-foreground">{texto}</span>
					<kbd className="tecla text-foreground">{tecla}</kbd>
				</div>
			))}
		</div>
	)

	const menuUsuario = (lado: "right" | "bottom") => (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					title={user?.username || "Usuario"}
					className={lado === "right"
						? "flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#7ea6ff] to-[#1d4ed8] text-[13px] font-bold text-white ring-2 ring-white/10 transition hover:ring-white/30"
						: "flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#7ea6ff] to-[#1d4ed8] text-xs font-bold text-white"}
				>
					{inicialesUsuario}
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent side={lado} align="end" sideOffset={10} className="w-64">
				<div className="flex items-center gap-3 px-2 py-2">
					<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#7ea6ff] to-[#1d4ed8] text-xs font-bold text-white">
						{inicialesUsuario}
					</div>
					<div className="min-w-0">
						<p className="truncate text-sm font-semibold">{user?.name || user?.firstname || user?.username || "Usuario"}</p>
						<p className="truncate text-xs text-muted-foreground">{user?.email || nombreEmpresa}</p>
					</div>
				</div>
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={cambiarTema}>
					{oscuro ? <Sun /> : <Moon />}
					{oscuro ? "Modo claro" : "Modo oscuro"}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Comanda en esta caja</DropdownMenuLabel>
				<DropdownMenuItem onSelect={e => { e.preventDefault(); cambiarComandaCaja({ usar: !usaComanda }) }}>
					<ChefHat />
					Enviar pedidos a cocina
					{usaComanda && <Check className="ml-auto" />}
				</DropdownMenuItem>
				{usaComanda && (
					<>
						<DropdownMenuItem onSelect={e => { e.preventDefault(); cambiarComandaCaja({ imprimir: !comandaCaja.imprimir }) }}>
							<Printer />
							Imprimir al enviar
							{comandaCaja.imprimir && <Check className="ml-auto" />}
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => window.open("/comanda", "_blank")}>
							<ChefHat />
							Abrir pantalla de comanda
						</DropdownMenuItem>
					</>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={abrirPantallaCliente}>
					<MonitorSmartphone />
					Pantalla para el cliente
				</DropdownMenuItem>
				{listaUbicaciones.length > 0 && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Al crear un pedido, mostrar</DropdownMenuLabel>
						<DropdownMenuItem onSelect={e => { e.preventDefault(); cambiarVistaNuevo("productos") }}>
							<ShoppingBasket />
							Productos
							{vistaNuevo === "productos" && <Check className="ml-auto" />}
						</DropdownMenuItem>
						<DropdownMenuItem onSelect={e => { e.preventDefault(); cambiarVistaNuevo("ubicaciones") }}>
							<LayoutGrid />
							Ubicaciones (mesas)
							{vistaNuevo === "ubicaciones" && <Check className="ml-auto" />}
						</DropdownMenuItem>
					</>
				)}
				{validationConfig?.administra && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Empresa</DropdownMenuLabel>
						<DropdownMenuItem onClick={() => setVerBalanza(true)}>
							<Scale />
							Etiquetas de balanza
							{validationConfig.balanza?.activa && <Check className="ml-auto" />}
						</DropdownMenuItem>
						<DropdownMenuItem onClick={() => setVerModificadores(true)}>
							<SlidersHorizontal />
							Modificadores
							{modificadores.length > 0 && <Check className="ml-auto" />}
						</DropdownMenuItem>
					</>
				)}
				<DropdownMenuItem onClick={() => setShowOrdersTable(true)} className="lg:hidden">
					<ClipboardList />
					Pedidos y ventas
					<span className="ml-auto text-xs text-muted-foreground">{pendientes.length}</span>
				</DropdownMenuItem>
				{permisos.devolver && (
					<DropdownMenuItem onClick={() => setDevolucion(0)} className="lg:hidden">
						<Undo2 />
						Devolución
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={handleLogout} className="text-destructive focus:bg-destructive-soft focus:text-destructive">
					<LogOut />
					Cerrar sesión
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	)

	const panelPedido = (movil: boolean) => (
		<OrderPanel
			currentOrder={currentOrder}
			onCompleteOrder={alCobrar}
			onNewOrder={alPedidoNuevo}
			onUpdateQuantity={alCambiarCantidad}
			onRemoveProduct={alQuitarProducto}
			onUpdateProduct={alCambiarProducto}
			onUpdateCliente={alCambiarCliente}
			onCancelOrder={alAnularPedido}
			eliminando={!!currentOrder && eliminandoId === currentOrder.id}
			selectedCliente={selectedCliente}
			selectedBodega={selectedBodega}
			ivaIncluido={ivaIncluido}
			disableCollapse={movil}
			porcentajePropina={porcentajePropina}
			permisos={permisos}
			onMoverUbicacion={listaUbicaciones.length ? alMoverUbicacion : undefined}
			onDividir={() => currentOrderRef.current && setDividiendo(currentOrderRef.current)}
			comanda={usaComanda ? {
				enviado: currentOrder ? enviados[currentOrder.id] ?? null : null,
				enviando: enviandoComanda,
				onEnviar: alEnviarComanda,
				listas: currentOrder?.id_backend
					? Object.values(estadoComandas).filter(c => c.id_pedido === currentOrder.id_backend && c.estado === 2).length
					: 0,
				onEntregado: alEntregado,
			} : undefined}
		/>
	)

	const catalogo = (
		<ProductGrid
			onProductSelect={alAgregarProducto}
			bodegaId={selectedBodega?.id ?? null}
			empresaId={empresa?.id ?? null}
			selectedCliente={selectedCliente}
		/>
	)

	const verMapa = vista === "ubicaciones" && listaUbicaciones.length > 0
	const armando = !!eligiendo && !verMapa
	const ocupadas = new Set(pendientes.filter(o => o.id_ubicacion).map(o => o.id_ubicacion)).size

	const contenido = (
		<>
			<div className={verMapa || armando ? "hidden" : "contents"}>{catalogo}</div>
			{armando && eligiendo && (
				<ArmadorMenu
					key={eligiendo.product.id}
					producto={eligiendo.product.nombre}
					precio={Number.parseFloat(eligiendo.product.precio) || 0}
					grupos={gruposDelProducto(modificadores, eligiendo.product)}
					cantidadInicial={eligiendo.quantity}
					puedeMarcar={puedeMarcarHoy}
					onAgregar={alElegirModificadores}
					onCancelar={alCancelarArmador}
					onMarcarHoy={alMarcarHoy}
				/>
			)}
			{verMapa && (
				<MapaUbicaciones
					ubicaciones={listaUbicaciones}
					cargando={cargandoUbicaciones}
					pedidos={pendientes}
					pedidoActual={currentOrder}
					moviendo={moviendo}
					onElegir={alElegirUbicacion}
					onMostrador={alMostrador}
					onSinUbicacion={alSinUbicacion}
					onCancelarMover={alCancelarMover}
					listos={usaComanda ? listos : undefined}
				/>
			)}
		</>
	)

	const pestanas = (
		<PestanasPedidos
			pedidos={pendientes}
			idActual={currentOrder?.id ?? null}
			cargandoId={loadingOrderId}
			pendienteDeEnvio={pendienteDeEnvio}
			onElegir={alElegirPedido}
			onNuevo={alPedidoNuevo}
			vista={verMapa ? "ubicaciones" : "productos"}
			onVista={alCambiarVista}
			ubicaciones={{ total: listaUbicaciones.length, ocupadas }}
			listos={usaComanda ? listos : undefined}
		/>
	)

	const formatoPeso = (valor: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor)

	return (
		<div className="flex h-dvh overflow-hidden bg-background">
			{/* ========== RIEL LATERAL (escritorio) ========== */}
			{!isMobile && (
				<aside className="hidden w-[76px] shrink-0 flex-col items-center gap-1 bg-sidebar px-2 py-3 lg:flex">
					<div className="mb-3" title={nombreEmpresa}>{logo("h-11 w-11")}</div>

					<nav className="flex flex-col items-center gap-1">
						<BotonRiel
							icono={ShoppingCart}
							texto="Vender"
							tecla="F2"
							activo
							onClick={() => {
								const buscador = document.getElementById(ID_BUSCADOR) as HTMLInputElement | null
								buscador?.focus()
							}}
						/>
						<BotonRiel icono={Plus} texto="Nuevo" tecla="F8" onClick={alPedidoNuevo} />
						<BotonRiel icono={ClipboardList} texto="Pedidos" cuenta={pendientes.length} onClick={() => setShowOrdersTable(true)} />
						{usaComanda && <BotonRiel icono={ChefHat} texto="Comanda" onClick={() => window.open("/comanda", "_blank")} />}
						{caja?.activa && <BotonRiel icono={Vault} texto="Caja" tecla="F10" onClick={() => abrirCaja()} />}
						{permisos.devolver && <BotonRiel icono={Undo2} texto="Devolver" tecla="F9" onClick={() => setDevolucion(0)} />}
					</nav>

					<div className="mt-auto flex flex-col items-center gap-1">
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<button title="Atajos de teclado" className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6b7686] transition-colors hover:bg-sidebar-accent hover:text-white">
									<Keyboard className="h-5 w-5" />
								</button>
							</DropdownMenuTrigger>
							<DropdownMenuContent side="right" align="end" sideOffset={10} className="w-64">
								<DropdownMenuLabel>Atajos de teclado</DropdownMenuLabel>
								{listaAtajos}
							</DropdownMenuContent>
						</DropdownMenu>
						<button
							onClick={cambiarTema}
							title={oscuro ? "Modo claro" : "Modo oscuro"}
							className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6b7686] transition-colors hover:bg-sidebar-accent hover:text-white"
						>
							{oscuro ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
						</button>
						<div className="my-1 h-px w-8 bg-sidebar-border" />
						{menuUsuario("right")}
					</div>
				</aside>
			)}

			<div className="flex min-w-0 flex-1 flex-col">
				{/* ========== BARRA SUPERIOR ========== */}
				<header className="sticky top-0 z-40 flex h-[60px] shrink-0 items-center gap-3 border-b bg-card/90 px-3 backdrop-blur-md sm:px-5">
					{isMobile && logo("h-9 w-9")}
					<div className="hidden min-w-0 sm:block lg:mr-2">
						<h1 className="truncate text-[15px] font-semibold leading-tight tracking-[-0.01em]">{nombreEmpresa}</h1>
						<p className="hidden truncate text-xs text-muted-foreground sm:block">
							{empresa?.nit ? `NIT ${empresa.nit}${empresa.dv ? `-${empresa.dv}` : ""} · ` : ""}Punto de venta
						</p>
					</div>

					<div className="hidden h-8 w-px bg-border sm:block" />
					<div className="min-w-0 flex-1 sm:flex-none">{selectorBodega(isMobile)}</div>

					<div className="ml-auto flex items-center gap-2">
						<VentasPorFacturar ventas={sinConexion.ventas} onReintentar={() => sinConexion.facturar(true)} />
						<EnVivo canal={canalPedidos} />
						{estadoCaja}
						{!isMobile && <Reloj />}
						{isMobile && menuUsuario("bottom")}
					</div>
				</header>

				<AvisoGuardado
					estado={cola.estado}
					orders={orders}
					onReintentar={cola.enviarTodos}
					onVerPedido={selectOrder}
				/>

				{/* ========== ESCRITORIO (>= lg) ========== */}
				{!isMobile && (
					<>
						{pestanas}
						<div className="relative hidden min-h-0 flex-1 overflow-hidden lg:flex">
							<main className="min-h-0 min-w-0 flex-1 overflow-auto">{contenido}</main>
							{panelPedido(false)}
						</div>
					</>
				)}

				{/* ========== MÓVIL / TABLETA (< lg) ========== */}
				{isMobile && (
					<div className="relative flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
						{activeTab !== 'orders' && pestanas}

						<div className="min-h-0 flex-1 overflow-auto">
							<div className={activeTab === 'products' ? "contents" : "hidden"}>{contenido}</div>
							{activeTab === 'order' && panelPedido(true)}
							{activeTab === 'orders' && (
								<OrdersManagerPanel
									orders={orders}
									currentOrder={currentOrder}
									onSelectOrder={order => {
										selectOrder(order)
										setActiveTab('order')
									}}
									onNewOrder={() => {
										createNewOrder()
										setActiveTab('products')
									}}
									loadingOrderId={loadingOrderId}
									disableCollapse={true}
								/>
							)}
						</div>

						{/* Barra inferior */}
						<nav className="shrink-0 border-t bg-card/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md">
							<div className="grid grid-cols-3 gap-1.5">
								{([
									{ id: 'products', texto: 'Productos', icono: Package, cuenta: 0 },
									{ id: 'order', texto: 'Pedido', icono: ShoppingCart, cuenta: currentOrder?.productos.length ?? 0 },
									{ id: 'orders', texto: 'Abiertos', icono: ClipboardList, cuenta: pendientes.length },
								] as const).map(({ id, texto, icono: Icono, cuenta }) => {
									const activo = activeTab === id
									return (
										<button
											key={id}
											onClick={() => setActiveTab(id)}
											className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 transition-all active:scale-95 ${activo ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent'}`}
										>
											<span className="relative">
												<Icono className="h-5 w-5" />
												{cuenta > 0 && (
													<span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9.5px] font-bold text-primary-foreground ring-2 ring-card">
														{cuenta}
													</span>
												)}
											</span>
											<span className="text-[11px] font-semibold">{texto}</span>
											{id === 'order' && currentOrder && currentOrder.total > 0 && (
												<span className="cifra text-[10.5px] font-bold leading-none text-primary">{formatoPeso(currentOrder.total)}</span>
											)}
										</button>
									)
								})}
							</div>
						</nav>
					</div>
				)}
			</div>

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
					onClose={() => { setPagando(null); setCobroSinConexion(false); }}
					porcentajePropina={porcentajePropina}
					sinConexion={cobroSinConexion}
				/>
			)}
			{verBalanza && (
				<BalanzaModal
					actual={validationConfig?.balanza ?? null}
					onGuardada={balanza => {
						ponerConfigBalanza(balanza);
						setValidationConfig(actual => actual && { ...actual, balanza });
						setVerBalanza(false);
					}}
					onClose={() => setVerBalanza(false)}
				/>
			)}
			{verModificadores && (
				<EditorModificadores
					empresaId={empresa?.id ?? null}
					bodegaId={selectedBodega?.id ?? null}
					onGuardado={() => { setVerModificadores(false); cargarModificadores(); }}
					onClose={() => setVerModificadores(false)}
				/>
			)}
			{ventaCerrada && (
				<VentaCerrada
					datos={ventaCerrada}
					onNuevaVenta={() => {
						setVentaCerrada(null);
						enviarAlCliente({ tipo: "libre", ya: true });
						// La siguiente venta arranca donde se configuró esta caja: productos o mesas
						if (vistaNuevo === "ubicaciones" && listaUbicaciones.length) { setVista("ubicaciones"); setMoviendo(false); }
						else document.getElementById(ID_BUSCADOR)?.focus();
					}}
				/>
			)}
			{dividiendo && (
				<DividirCuentaModal order={dividiendo} onDividir={alDividir} onClose={() => setDividiendo(null)} />
			)}
			{/* Clave de supervisor: la abren el editar línea y el eliminar pedido cuando falta el permiso */}
			<AutorizacionHost />
		</div>
	)
}

/** Hora y fecha en la barra: el cajero no tiene que salir del POS para mirarla. */
function Reloj() {
	const [ahora, setAhora] = useState<Date | null>(null)
	useEffect(() => {
		setAhora(new Date())
		const intervalo = setInterval(() => setAhora(new Date()), 20000)
		return () => clearInterval(intervalo)
	}, [])
	if (!ahora) return null
	const fecha = ahora.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "short" })
	return (
		<div className="hidden items-center gap-2 rounded-lg px-2 text-right xl:flex">
			<div>
				<p className="cifra text-[13px] font-semibold leading-tight">{ahora.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })}</p>
				<p className="text-[11px] leading-tight text-muted-foreground">{fecha.charAt(0).toUpperCase() + fecha.slice(1)}</p>
			</div>
		</div>
	)
}

/** Si las otras cajas se ven al instante. Sin conexión, los pedidos se siguen guardando y se ponen al día al volver. */
function EnVivo({ canal }: { canal: CanalPedidos }) {
	const enVivo = canal !== 'sin-conexion'
	return (
		<span
			title={enVivo
				? "Los pedidos de las otras cajas aparecen al instante"
				: "Sin conexión en tiempo real: los cambios de otras cajas aparecerán cuando vuelva"}
			className={`hidden h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold md:inline-flex ${enVivo ? "text-success" : "bg-warning-soft text-warning"}`}
		>
			<span className="relative flex h-2 w-2">
				{enVivo && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-40" />}
				<span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
			</span>
			{enVivo ? "En vivo" : "Sin tiempo real"}
		</span>
	)
}

/** Botón del riel oscuro, como el menú lateral del ERP. */
function BotonRiel({ icono: Icono, texto, tecla, activo, onClick, cuenta }: {
	icono: typeof Package
	texto: string
	tecla?: string
	activo?: boolean
	onClick: () => void
	cuenta?: number
}) {
	return (
		<button
			onClick={onClick}
			title={tecla ? `${texto} (${tecla})` : texto}
			className={`group relative flex w-[60px] flex-col items-center gap-1 rounded-xl px-1 py-2 text-[10.5px] font-medium transition-colors ${activo
				? "bg-sidebar-accent text-white"
				: "text-sidebar-foreground hover:bg-sidebar-accent hover:text-white"
				}`}
		>
			{activo && <span className="absolute -left-[6px] top-2.5 bottom-2.5 w-[3px] rounded-r-full bg-sidebar-primary" />}
			<Icono className={`h-5 w-5 transition-colors ${activo ? "text-sidebar-primary" : "text-[#6b7686] group-hover:text-[#c4ccd8]"}`} />
			<span className="leading-none">{texto}</span>
			{!!cuenta && (
				<span className="absolute right-1.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sidebar-primary px-1 text-[9.5px] font-bold text-sidebar-primary-foreground">
					{cuenta}
				</span>
			)}
		</button>
	)
}

export default function POSPage() {
	return (
		<ProtectedRoute>
			<POSContent />
		</ProtectedRoute>
	)
}

// Conexión de tiempo real de esta caja. Va en cada petición (X-Socket-ID, ver apiClient)
// para que el ERP avise a las otras cajas y no a esta, que ya tiene el cambio.
// Aparte del hook para no cargar Pusher en cada pantalla que usa apiClient.
let socketActual: string | null = null

export const socketDeTiempoReal = () => socketActual
export const ponerSocketDeTiempoReal = (socket: string | null) => { socketActual = socket }

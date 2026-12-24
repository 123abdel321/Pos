/**
 * Etiquetas de balanza: un EAN-13 que empieza por 2 y trae dentro el código del producto (PLU)
 * y el peso o el precio. Ej. con prefijo 20, PLU de 5 y peso con 3 decimales:
 *   20 00123 01250 7  →  producto 00123, 1,250 kg
 * El formato lo configura quien administra la empresa y llega con /pos/validate.
 */
export interface ConfigBalanza {
    activa: boolean
    /** "2" o dos dígitos de 20 a 29. */
    prefijo: string
    /** Dígitos del código del producto. */
    plu: number
    /** Lo que trae la etiqueta después del PLU. */
    valor: "peso" | "precio"
    /** Peso en kilos con 3 decimales es lo común (gramos). Precio, 0. */
    decimales: number
}

export const BALANZA_POR_DEFECTO: ConfigBalanza = { activa: false, prefijo: "20", plu: 5, valor: "peso", decimales: 3 }

export interface Etiqueta {
    plu: string
    valor: number
    tipo: ConfigBalanza["valor"]
}

let config: ConfigBalanza | null = null

/** La pone la caja al validar la sesión; el escáner la lee sin pasarla por todos los componentes. */
export function ponerConfigBalanza(nueva: ConfigBalanza | null) {
    config = nueva
}

export function configBalanza() {
    return config
}

/** Dígitos del valor: lo que queda entre el PLU y el dígito de control. */
export const digitosDelValor = (c: ConfigBalanza) => 12 - c.prefijo.length - c.plu

/** El dígito de control de un EAN-13: descarta lecturas mal hechas. */
function controlValido(codigo: string) {
    const suma = codigo.slice(0, 12).split("").reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0)
    return (10 - (suma % 10)) % 10 === Number(codigo[12])
}

export function leerEtiqueta(codigo: string, c: ConfigBalanza | null = config): Etiqueta | null {
    if (!c?.activa || !/^\d{13}$/.test(codigo) || !codigo.startsWith(c.prefijo) || digitosDelValor(c) < 3) return null
    if (!controlValido(codigo)) return null

    const inicio = c.prefijo.length
    const plu = codigo.slice(inicio, inicio + c.plu)
    const valor = Number(codigo.slice(inicio + c.plu, 12)) / 10 ** c.decimales
    if (!valor) return null

    return { plu, valor, tipo: c.valor }
}

/** Formas en que el PLU puede estar como código del producto: tal cual o sin los ceros de adelante. */
export const codigosDelPlu = (plu: string) => Array.from(new Set([plu, plu.replace(/^0+(?=\d)/, "")]))

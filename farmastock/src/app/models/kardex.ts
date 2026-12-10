/**
 * Kardex: reglas de negocio de movimientos de inventario.
 * Funciones puras (sin HTTP ni UI) para poder probarlas de forma aislada.
 */

export type TipoMovimiento = 'entrada' | 'salida' | 'merma' | 'ajuste';

export interface Movimiento {
  id?: string | number;
  productoId: string;
  tipo: TipoMovimiento; 
  cantidad: number;
  motivo: string;
  fecha: string; 
  usuario: string; 
  referenciaId?: string;
}

export interface MovimientoConSaldo extends Movimiento {
  saldo: number;
}

export const ETIQUETA_TIPO: Record<TipoMovimiento, string> = {
  entrada: 'Entrada',
  salida: 'Salida',
  merma: 'Merma',
  ajuste: 'Ajuste inverso',
};

/** Las salidas y mermas restan; las entradas suman. */
export function cantidadConSigno(tipo: Exclude<TipoMovimiento, 'ajuste'>, cantidad: number): number {
  return tipo === 'entrada' ? Math.abs(cantidad) : -Math.abs(cantidad);
}

/** El stock SIEMPRE es la suma de los movimientos; nunca se edita a mano. */
export function calcularStock(movimientos: Movimiento[]): number {
  return movimientos.reduce((total, m) => total + m.cantidad, 0);
}

/** Ordena por fecha y agrega el saldo acumulado de cada fila. */
export function conSaldo(movimientos: Movimiento[]): MovimientoConSaldo[] {
  let saldo = 0;
  return [...movimientos]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((m) => ({ ...m, saldo: (saldo += m.cantidad) }));
}

/** Prohibición de stock negativo: devuelve el error o null si el movimiento es válido. */
export function validarMovimiento(stockActual: number, cantidad: number): string | null {
  if (!Number.isInteger(cantidad) || cantidad === 0) {
    return 'La cantidad debe ser un número entero distinto de cero.';
  }
  if (stockActual + cantidad < 0) {
    return `Stock insuficiente: hay ${stockActual} unidades y se intenta retirar ${Math.abs(cantidad)}.`;
  }
  return null;
}

/** Indica por qué un movimiento no se puede revertir, o null si sí se puede. */
export function motivoNoReversible(mov: Movimiento, todos: Movimiento[]): string | null {
  if (mov.tipo === 'ajuste') return 'Un ajuste no se puede revertir.';
  if (todos.some((m) => m.tipo === 'ajuste' && String(m.referenciaId) === String(mov.id))) {
    return 'Este movimiento ya fue revertido.';
  }
  return null;
}

/**
 * Inmutabilidad: un movimiento confirmado nunca se edita ni se borra.
 * Para corregirlo se crea un AJUSTE INVERSO con la cantidad de signo contrario.
 */
export function crearAjusteInverso(mov: Movimiento, usuario: string, fecha = new Date()): Movimiento {
  return {
    productoId: mov.productoId,
    tipo: 'ajuste',
    cantidad: -mov.cantidad,
    motivo: `Ajuste inverso del movimiento #${mov.id}`,
    fecha: fecha.toISOString(),
    usuario,
    referenciaId: String(mov.id),
  };
}

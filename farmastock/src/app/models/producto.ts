/** Modelo de producto de FarmaStock (coincide con db.json / json-server). */
export interface Producto {
  id?: string | number;
  sku: string;
  codigoBarras: string;
  nombre: string;
  categoria: string;
  costoCompra: number;
  precioVenta: number;
  stockActual: number;
  stockMinimo: number;
  esPerecedero: boolean;
  fechaVencimiento: string | null;
  activo: boolean;
}

export const CATEGORIAS = [
  'Analgésicos',
  'Antibióticos',
  'Antigripales',
  'Vitaminas',
  'Cuidado personal',
  'Material médico',
] as const;

/** Ícono de Material para cada categoría (barra de categorías y tarjetas). */
export const ICONO_CATEGORIA: Partial<Record<string, string>> = {
  'Analgésicos': 'healing',
  'Antibióticos': 'vaccines',
  'Antigripales': 'sick',
  'Vitaminas': 'eco',
  'Cuidado personal': 'clean_hands',
  'Material médico': 'medical_services',
};

/**
 * Formato de SKU: 3 letras, guion y 4 dígitos (ej. MED-4821).
 * Se acepta en minúsculas al escribir; al guardar se normaliza a mayúsculas.
 */
export const SKU_REGEX = /^[A-Z]{3}-\d{4}$/i;

/** Código de barras EAN-13: exactamente 13 dígitos. */
export const EAN13_REGEX = /^\d{13}$/;

/** Verifica el dígito de control de un EAN-13 (pesos 1 y 3 alternados). */
export function ean13Valido(codigo: string): boolean {
  if (!EAN13_REGEX.test(codigo)) return false;
  const digitos = codigo.split('').map(Number);
  const suma = digitos.slice(0, 12).reduce((t, d, i) => t + d * (i % 2 ? 3 : 1), 0);
  return (10 - (suma % 10)) % 10 === digitos[12];
}

/** Días antes del vencimiento a partir de los cuales se avisa "Por vencer". */
export const DIAS_AVISO_VENCIMIENTO = 30;

export type EstadoStock = 'normal' | 'critico';
export type EstadoVencimiento = 'vigente' | 'por-vencer' | 'vencido' | 'no-aplica';

/** Punto de reorden: crítico cuando el stock actual es menor o igual al mínimo. */
export function estadoStock(p: Pick<Producto, 'stockActual' | 'stockMinimo'>): EstadoStock {
  return p.stockActual <= p.stockMinimo ? 'critico' : 'normal';
}

export function estadoVencimiento(
  p: Pick<Producto, 'esPerecedero' | 'fechaVencimiento'>,
  hoy: Date = new Date(),
): EstadoVencimiento {
  if (!p.esPerecedero || !p.fechaVencimiento) return 'no-aplica';
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const [a, m, d] = p.fechaVencimiento.split('-').map(Number);
  const vence = new Date(a, m - 1, d);
  const dias = Math.round((vence.getTime() - inicioHoy.getTime()) / 86_400_000);
  if (dias < 0) return 'vencido';
  if (dias <= DIAS_AVISO_VENCIMIENTO) return 'por-vencer';
  return 'vigente';
}

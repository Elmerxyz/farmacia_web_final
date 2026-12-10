import { AbstractControl, AsyncValidatorFn, ValidationErrors, ValidatorFn } from '@angular/forms';
import { ean13Valido } from '../models/producto';
import {
  Observable,
  catchError,
  debounceTime,
  distinctUntilChanged,
  first,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';

/**
 * Validador cruzado a nivel de FormGroup: el precio de venta debe ser
 * MAYOR que el costo de compra. Marca el error en el grupo.
 */
export function precioVentaMayorQueCosto(
  campoCosto = 'costoCompra',
  campoPrecio = 'precioVenta',
): ValidatorFn {
  return (grupo: AbstractControl): ValidationErrors | null => {
    const costo = grupo.get(campoCosto)?.value;
    const precio = grupo.get(campoPrecio)?.value;
    if (costo == null || precio == null || costo === '' || precio === '') return null;
    return Number(precio) <= Number(costo)
      ? { precioNoRentable: { costo: Number(costo), precio: Number(precio) } }
      : null;
  };
}

/** Entero positivo (> 0). */
export function enteroPositivo(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v == null || v === '') return null; // lo cubre Validators.required
  return Number.isInteger(Number(v)) && Number(v) > 0 ? null : { enteroPositivo: true };
}

/** Entero mayor o igual a cero (para el stock inicial). */
export function enteroNoNegativo(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v == null || v === '') return null;
  return Number.isInteger(Number(v)) && Number(v) >= 0 ? null : { enteroNoNegativo: true };
}

/** Código de barras EAN-13 con dígito de control correcto. */
export function codigoBarrasValido(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v == null || v === '') return null;
  if (!/^\d{13}$/.test(String(v))) return { ean13Formato: true };
  return ean13Valido(String(v)) ? null : { ean13Control: true };
}

/**
 * Validador asíncrono de SKU único.
 * Escucha valueChanges con debounceTime + distinctUntilChanged y usa switchMap
 * para cancelar la consulta anterior si el usuario sigue escribiendo.
 */
export function skuDisponibleValidator(
  verificar: (sku: string) => Observable<boolean>,
  esperaMs = 400,
): AsyncValidatorFn {
  return valorUnicoValidator(verificar, 'skuDuplicado', esperaMs);
}

/** Validador asíncrono de código de barras único (mismo patrón que el SKU). */
export function codigoBarrasDisponibleValidator(
  verificar: (codigo: string) => Observable<boolean>,
  esperaMs = 400,
): AsyncValidatorFn {
  return valorUnicoValidator(verificar, 'codigoBarrasDuplicado', esperaMs);
}

/**
 * Patrón común: escucha valueChanges con debounceTime + distinctUntilChanged
 * y usa switchMap para cancelar la consulta anterior si el usuario sigue escribiendo.
 */
function valorUnicoValidator(
  verificar: (valor: string) => Observable<boolean>,
  error: string,
  esperaMs: number,
): AsyncValidatorFn {
  return (control: AbstractControl): Observable<ValidationErrors | null> => {
    if (!control.value) return of(null);
    return control.valueChanges.pipe(
      startWith(control.value),
      debounceTime(esperaMs),
      map((v: string) => String(v).trim().toUpperCase()),
      distinctUntilChanged(),
      switchMap((valor) => verificar(valor)),
      map((existe) => (existe ? { [error]: true } : null)),
      catchError(() => of(null)), // si la API falla no bloqueamos el formulario
      first(),
    );
  };
}

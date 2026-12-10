import { fakeAsync, tick } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { of } from 'rxjs';

import {
  codigoBarrasValido,
  enteroPositivo,
  precioVentaMayorQueCosto,
  skuDisponibleValidator,
} from './producto.validators';
import { estadoStock, estadoVencimiento } from '../models/producto';

describe('Validadores de producto', () => {
  it('validación cruzada: error si el precio de venta es menor o igual al costo', () => {
    const grupo = new FormGroup(
      { costoCompra: new FormControl(10), precioVenta: new FormControl(10) },
      { validators: precioVentaMayorQueCosto() },
    );
    expect(grupo.hasError('precioNoRentable')).toBeTrue();

    grupo.controls.precioVenta.setValue(15);
    expect(grupo.hasError('precioNoRentable')).toBeFalse();
  });

  it('stock mínimo: solo acepta enteros positivos', () => {
    expect(enteroPositivo(new FormControl(5))).toBeNull();
    expect(enteroPositivo(new FormControl(0))).toEqual({ enteroPositivo: true });
    expect(enteroPositivo(new FormControl(2.5))).toEqual({ enteroPositivo: true });
  });

  it('SKU asíncrono: espera el debounce y marca skuDuplicado si existe', fakeAsync(() => {
    const verificar = jasmine.createSpy('verificar').and.returnValue(of(true));
    const sku = new FormControl('MED-4821', { asyncValidators: skuDisponibleValidator(verificar) });

    expect(sku.pending).toBeTrue();
    tick(399);
    expect(verificar).not.toHaveBeenCalled(); // aún dentro del debounce
    tick(1);
    expect(verificar).toHaveBeenCalledOnceWith('MED-4821');
    expect(sku.hasError('skuDuplicado')).toBeTrue();
  }));

  it('estado de stock y de vencimiento', () => {
    expect(estadoStock({ stockActual: 20, stockMinimo: 20 })).toBe('critico');
    expect(estadoStock({ stockActual: 21, stockMinimo: 20 })).toBe('normal');

    const hoy = new Date(2026, 11, 10);
    expect(estadoVencimiento({ esPerecedero: true, fechaVencimiento: '2026-12-01' }, hoy)).toBe('vencido');
    expect(estadoVencimiento({ esPerecedero: true, fechaVencimiento: '2026-12-28' }, hoy)).toBe('por-vencer');
    expect(estadoVencimiento({ esPerecedero: true, fechaVencimiento: '2027-08-15' }, hoy)).toBe('vigente');
    expect(estadoVencimiento({ esPerecedero: false, fechaVencimiento: null }, hoy)).toBe('no-aplica');
  });

  it('código de barras: exige 13 dígitos y dígito de control EAN-13 válido', () => {
    expect(codigoBarrasValido(new FormControl('7751000000011'))).toBeNull();
    expect(codigoBarrasValido(new FormControl('7751000000012'))).toEqual({ ean13Control: true });
    expect(codigoBarrasValido(new FormControl('12345'))).toEqual({ ean13Formato: true });
  });
});

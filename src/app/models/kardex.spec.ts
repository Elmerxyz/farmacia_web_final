import {
  Movimiento,
  calcularStock,
  cantidadConSigno,
  conSaldo,
  crearAjusteInverso,
  motivoNoReversible,
  validarMovimiento,
} from './kardex';

describe('Reglas del kardex', () => {
  const base = { productoId: '101', motivo: 'x', usuario: 'supervisor' };
  const movs: Movimiento[] = [
    { ...base, id: '2', tipo: 'salida', cantidad: -8, fecha: '2026-11-02T10:00:00' },
    { ...base, id: '1', tipo: 'entrada', cantidad: 20, fecha: '2026-11-01T09:00:00' },
  ];

  it('el stock es la suma de entradas menos salidas', () => {
    expect(calcularStock(movs)).toBe(12);
    expect(calcularStock([])).toBe(0);
  });

  it('salidas y mermas restan; entradas suman', () => {
    expect(cantidadConSigno('entrada', 5)).toBe(5);
    expect(cantidadConSigno('salida', 5)).toBe(-5);
    expect(cantidadConSigno('merma', 5)).toBe(-5);
  });

  it('prohíbe dejar el stock en negativo', () => {
    expect(validarMovimiento(12, -12)).toBeNull();
    expect(validarMovimiento(12, -13)).toContain('Stock insuficiente');
    expect(validarMovimiento(12, 0)).not.toBeNull();
  });

  it('calcula el saldo acumulado en orden cronológico', () => {
    expect(conSaldo(movs).map((m) => m.saldo)).toEqual([20, 12]);
  });

  it('el ajuste inverso invierte el signo y referencia al original', () => {
    const ajuste = crearAjusteInverso(movs[0], 'supervisor');
    expect(ajuste.tipo).toBe('ajuste');
    expect(ajuste.cantidad).toBe(8);
    expect(ajuste.referenciaId).toBe('2');
  });

  it('no permite revertir dos veces ni revertir un ajuste', () => {
    const ajuste = { ...crearAjusteInverso(movs[0], 'supervisor'), id: '3' };
    const todos = [...movs, ajuste];
    expect(motivoNoReversible(movs[1], todos)).toBeNull();
    expect(motivoNoReversible(movs[0], todos)).toBe('Este movimiento ya fue revertido.');
    expect(motivoNoReversible(ajuste, todos)).toBe('Un ajuste no se puede revertir.');
  });
});

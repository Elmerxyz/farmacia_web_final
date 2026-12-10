import { TestBed } from '@angular/core/testing';
import { RolService } from './rol.service';

describe('RolService (roles y permisos)', () => {
  let rol: RolService;

  beforeEach(() => {
    localStorage.removeItem('farmastock-rol');
    TestBed.configureTestingModule({});
    rol = TestBed.inject(RolService);
  });

  afterEach(() => localStorage.removeItem('farmastock-rol'));

  it('el supervisor tiene acceso completo', () => {
    rol.cambiar('supervisor');
    expect(rol.puede('crear-producto')).toBeTrue();
    expect(rol.puede('editar-precios')).toBeTrue();
    expect(rol.puede('ajuste-inverso')).toBeTrue();
  });

  it('el operador registra movimientos pero no cambia precios ni descontinúa', () => {
    rol.cambiar('operador');
    expect(rol.puede('registrar-movimiento')).toBeTrue();
    expect(rol.puede('editar-precios')).toBeFalse();
    expect(rol.puede('descontinuar')).toBeFalse();
    expect(rol.puede('crear-producto')).toBeFalse();
    expect(rol.puede('ajuste-inverso')).toBeFalse();
  });
});

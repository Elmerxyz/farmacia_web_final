import { Injectable, computed, signal } from '@angular/core';

export type Rol = 'supervisor' | 'operador';

export type Permiso =
  | 'crear-producto'
  | 'editar-producto'
  | 'editar-precios'
  | 'descontinuar'
  | 'registrar-movimiento'
  | 'ajuste-inverso';

/**
 * Roles y permisos de la guía:
 *  - Operador de almacén: consulta el catálogo y registra entradas/salidas,
 *    pero NO cambia precios ni elimina (descontinúa) productos.
 *  - Supervisor: acceso completo, incluidos los ajustes de inventario.
 */
const PERMISOS: Record<Rol, readonly Permiso[]> = {
  supervisor: [
    'crear-producto',
    'editar-producto',
    'editar-precios',
    'descontinuar',
    'registrar-movimiento',
    'ajuste-inverso',
  ],
  operador: ['editar-producto', 'registrar-movimiento'],
};

const CLAVE = 'farmastock-rol';

@Injectable({ providedIn: 'root' })
export class RolService {
  private readonly _rol = signal<Rol>(this.leerGuardado());

  readonly rol = this._rol.asReadonly();
  readonly esSupervisor = computed(() => this._rol() === 'supervisor');
  readonly nombre = computed(() => (this.esSupervisor() ? 'Supervisor' : 'Operador de almacén'));
  readonly iniciales = computed(() => (this.esSupervisor() ? 'SP' : 'OP'));

  puede(permiso: Permiso): boolean {
    return PERMISOS[this._rol()].includes(permiso);
  }

  cambiar(rol: Rol): void {
    this._rol.set(rol);
    try {
      localStorage.setItem(CLAVE, rol);
    } catch {
      /* almacenamiento no disponible: el rol dura solo esta sesión */
    }
  }

  private leerGuardado(): Rol {
    try {
      const guardado = localStorage.getItem(CLAVE);
      return guardado === 'operador' ? 'operador' : 'supervisor';
    } catch {
      return 'supervisor';
    }
  }
}

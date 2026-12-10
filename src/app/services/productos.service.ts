import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, throwError } from 'rxjs';

import { API_URL } from '../core/api.config';
import { Producto, estadoStock } from '../models/producto';
import {
  Movimiento,
  calcularStock,
  cantidadConSigno,
  crearAjusteInverso,
  motivoNoReversible,
  validarMovimiento,
} from '../models/kardex';

export interface DatosMovimiento {
  tipo: 'entrada' | 'salida' | 'merma';
  cantidad: number;
  motivo: string;
}

export interface ResultadoMovimiento {
  movimiento: Movimiento;
  stockActual: number;
}

@Injectable({ providedIn: 'root' })
export class ProductosService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly url = `${this.api}/productos`;
  private readonly urlMovimientos = `${this.api}/movimientos`;

  /**
   * Búsqueda unificada. Solo se envían los query params que tienen valor:
   *  - q: búsqueda de texto completo de json-server (nombre, SKU, categoría...).
   *  - categoria: filtro exacto.
   * "Solo críticos" compara dos campos del mismo registro (stockActual <= stockMinimo),
   * algo que json-server no permite, por eso se filtra al recibir la respuesta.
   */
  buscarProductos(termino: string, categoria: string, soloCriticos: boolean): Observable<Producto[]> {
    let params = new HttpParams();
    const texto = termino?.trim();
    if (texto) params = params.set('q', texto);
    if (categoria) params = params.set('categoria', categoria);

    return this.http.get<Producto[]>(this.url, { params }).pipe(
      map((productos) =>
        soloCriticos ? productos.filter((p) => estadoStock(p) === 'critico') : productos,
      ),
      catchError((e) => this.manejarError(e, 'buscar los productos')),
    );
  }

  /** Devuelve true si el SKU ya existe (ocupado) y false si está disponible. */
  verificarSku(sku: string): Observable<boolean> {
    const params = new HttpParams().set('sku', sku.trim().toUpperCase());
    return this.http.get<Producto[]>(this.url, { params }).pipe(map((res) => res.length > 0));
  }

  /**
   * Devuelve true si el código de barras ya lo usa OTRO producto.
   * En edición se excluye el propio producto para no marcarse a sí mismo.
   */
  verificarCodigoBarras(codigo: string, excluirId?: string | number): Observable<boolean> {
    const params = new HttpParams().set('codigoBarras', codigo.trim());
    return this.http
      .get<Producto[]>(this.url, { params })
      .pipe(map((res) => res.some((p) => String(p.id) !== String(excluirId ?? ''))));
  }

  crearProducto(data: Producto): Observable<Producto> {
    return this.http
      .post<Producto>(this.url, data)
      .pipe(catchError((e) => this.manejarError(e, 'crear el producto')));
  }

  actualizarProducto(id: string | number, data: Partial<Producto>): Observable<Producto> {
    return this.http
      .patch<Producto>(`${this.url}/${id}`, data)
      .pipe(catchError((e) => this.manejarError(e, 'actualizar el producto')));
  }

  // ---------------------------------------------------------------
  // Kardex de movimientos
  // ---------------------------------------------------------------

  obtenerMovimientos(productoId: string | number): Observable<Movimiento[]> {
    const params = new HttpParams().set('productoId', String(productoId));
    return this.http
      .get<Movimiento[]>(this.urlMovimientos, { params })
      .pipe(catchError((e) => this.manejarError(e, 'consultar los movimientos')));
  }

  /**
   * Registra una entrada, salida o merma.
   * 1) Recalcula el stock con TODOS los movimientos (nunca confía en un número editable).
   * 2) Rechaza la operación si dejaría el stock en negativo (no se llega a hacer el POST).
   * 3) Guarda el movimiento y actualiza el stock calculado del producto.
   */
  registrarMovimiento(
    producto: Producto,
    datos: DatosMovimiento,
    usuario: string,
  ): Observable<ResultadoMovimiento> {
    const cantidad = cantidadConSigno(datos.tipo, datos.cantidad);
    return this.guardarMovimiento(producto, usuario, () => ({
      productoId: String(producto.id),
      tipo: datos.tipo,
      cantidad,
      motivo: datos.motivo.trim(),
      fecha: new Date().toISOString(),
      usuario,
    }));
  }

  /**
   * Inmutabilidad: en lugar de editar o borrar un movimiento confirmado,
   * se registra un ajuste inverso que lo compensa y conserva la auditoría.
   */
  revertirMovimiento(producto: Producto, original: Movimiento, usuario: string): Observable<ResultadoMovimiento> {
    return this.guardarMovimiento(producto, usuario, (todos) => {
      const motivo = motivoNoReversible(original, todos);
      if (motivo) throw new Error(motivo);
      return crearAjusteInverso(original, usuario);
    });
  }

  /** Movimiento inicial de un producto nuevo: el stock inicial también es una entrada. */
  registrarStockInicial(producto: Producto, usuario: string): Observable<Producto> {
    if (!producto.stockActual) return of(producto);
    const movimiento: Movimiento = {
      productoId: String(producto.id),
      tipo: 'entrada',
      cantidad: producto.stockActual,
      motivo: 'Stock inicial',
      fecha: new Date().toISOString(),
      usuario,
    };
    return this.http.post<Movimiento>(this.urlMovimientos, movimiento).pipe(
      map(() => producto),
      catchError((e) => this.manejarError(e, 'registrar el stock inicial')),
    );
  }

  private guardarMovimiento(
    producto: Producto,
    usuario: string,
    construir: (todos: Movimiento[]) => Movimiento,
  ): Observable<ResultadoMovimiento> {
    return this.obtenerMovimientos(producto.id!).pipe(
      switchMap((todos) => {
        let movimiento: Movimiento;
        try {
          movimiento = construir(todos);
        } catch (e) {
          return throwError(() => e);
        }
        const stock = calcularStock(todos);
        const error = validarMovimiento(stock, movimiento.cantidad);
        if (error) return throwError(() => new Error(error));

        const nuevoStock = stock + movimiento.cantidad;
        return this.http.post<Movimiento>(this.urlMovimientos, movimiento).pipe(
          switchMap((creado) =>
            this.http
              .patch<Producto>(`${this.url}/${producto.id}`, { stockActual: nuevoStock })
              .pipe(map(() => ({ movimiento: creado, stockActual: nuevoStock }))),
          ),
          catchError((e) => this.manejarError(e, 'registrar el movimiento')),
        );
      }),
    );
  }

  /** Borrado lógico (soft delete): el producto se marca inactivo, nunca se elimina. */
  cambiarEstado(id: string | number, activo: boolean): Observable<Producto> {
    return this.actualizarProducto(id, { activo });
  }

  /** Convierte cualquier error HTTP en un mensaje legible y controlado. */
  private manejarError(error: HttpErrorResponse, accion: string): Observable<never> {
    let mensaje: string;
    if (error.status === 0) {
      mensaje = `No se pudo conectar con el servidor al ${accion}. Verifique que la API esté en ejecución.`;
    } else if (error.status === 404) {
      mensaje = `Recurso no encontrado (404) al ${accion}.`;
    } else if (error.status >= 500) {
      mensaje = `Error interno del servidor (${error.status}) al ${accion}. Intente más tarde.`;
    } else {
      mensaje = `Error ${error.status} al ${accion}.`;
    }
    console.error('[ProductosService]', error);
    return throwError(() => new Error(mensaje));
  }
}

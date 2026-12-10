import { AfterViewInit, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AsyncPipe, CurrencyPipe, DatePipe } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatPaginator, MatPaginatorIntl, MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule, MatSort } from '@angular/material/sort';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { RolService } from '../../core/rol.service';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';

import {
  CATEGORIAS,
  ICONO_CATEGORIA,
  Producto,
  estadoStock,
  estadoVencimiento,
} from '../../models/producto';
import { ProductosService } from '../../services/productos.service';
import { ProductoDialog, ProductoDialogData } from '../../components/producto-dialog/producto-dialog';
import {
  ConfirmarDialog,
  ConfirmarDialogData,
} from '../../components/confirmar-dialog/confirmar-dialog';
import { paginadorEnEspanol } from '../../core/paginador-es';

@Component({
  selector: 'app-productos-lista',
  imports: [
    ReactiveFormsModule,
    AsyncPipe,
    CurrencyPipe,
    DatePipe,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatProgressBarModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    RouterLink,
  ],
  providers: [{ provide: MatPaginatorIntl, useFactory: paginadorEnEspanol }],
  templateUrl: './productos-lista.html',
  styleUrl: './productos-lista.scss',
})
export class ProductosLista implements AfterViewInit {
  private readonly service = inject(ProductosService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly rol = inject(RolService);

  readonly categorias = CATEGORIAS;
  readonly iconoCategoria = ICONO_CATEGORIA;
  /** Vista de resultados: tabla de Material o cuadrícula de tarjetas. */
  readonly vista = signal<'tabla' | 'tarjetas'>('tabla');
  readonly columnas = ['sku', 'nombre', 'categoria', 'precioVenta', 'stock', 'vencimiento', 'acciones'];
  readonly estadoStock = estadoStock;
  readonly estadoVencimiento = estadoVencimiento;

  // Filtros
  readonly busqueda = new FormControl('', { nonNullable: true });
  readonly categoria = new FormControl('', { nonNullable: true });
  readonly soloCriticos = new FormControl(false, { nonNullable: true });

  // Estado de la vista
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly productos = signal<Producto[]>([]);
  readonly totalCriticos = computed(
    () => this.productos().filter((p) => p.activo && estadoStock(p) === 'critico').length,
  );
  readonly totalPorVencer = computed(
    () =>
      this.productos().filter((p) => p.activo && ['por-vencer', 'vencido'].includes(estadoVencimiento(p)))
        .length,
  );

  readonly dataSource = new MatTableDataSource<Producto>([]);
  /** Página actual ya filtrada/ordenada/paginada (la usan las tarjetas). */
  readonly paginaActual$ = this.dataSource.connect();
  private readonly paginator = viewChild.required(MatPaginator);
  private readonly sort = viewChild.required(MatSort);

  /** Permite volver a consultar (tras crear/editar) aunque los filtros no cambien. */
  private readonly recargar$ = new BehaviorSubject<void>(undefined);

  constructor() {
    // La categoría viene del menú lateral como query param (?categoria=Vitaminas)
    const categoriaDeRuta = (): string => {
      const c = this.route.snapshot.queryParamMap.get('categoria') ?? '';
      return (CATEGORIAS as readonly string[]).includes(c) ? c : '';
    };
    this.categoria.setValue(categoriaDeRuta(), { emitEvent: false });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const c = categoriaDeRuta();
      if (c !== this.categoria.value) this.categoria.setValue(c);
    });

    // Texto: debounceTime(350) + distinctUntilChanged() para no saturar la API
    const termino$ = this.busqueda.valueChanges.pipe(
      startWith(this.busqueda.value),
      debounceTime(350),
      map((t) => t.trim()),
      distinctUntilChanged(),
    );
    const categoria$ = this.categoria.valueChanges.pipe(startWith(this.categoria.value));
    const criticos$ = this.soloCriticos.valueChanges.pipe(startWith(this.soloCriticos.value));

    // combineLatest unifica los 3 filtros en UNA consulta; switchMap cancela la petición anterior
    combineLatest([termino$, categoria$, criticos$, this.recargar$])
      .pipe(
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([termino, categoria, criticos]) =>
          this.service.buscarProductos(termino, categoria, criticos).pipe(
            catchError((e: Error) => {
              this.error.set(e.message);
              return of([] as Producto[]);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((productos) => {
        this.productos.set(productos);
        this.dataSource.data = productos;
        this.cargando.set(false);
      });
  }

  ngAfterViewInit(): void {
    this.dataSource.paginator = this.paginator();
    this.dataSource.sort = this.sort();
    this.dataSource.sortingDataAccessor = (p, col) =>
      col === 'stock' ? p.stockActual - p.stockMinimo : ((p as never)[col] ?? '');
  }

  hayFiltros(): boolean {
    return !!this.busqueda.value || !!this.categoria.value || this.soloCriticos.value;
  }

  limpiarFiltros(): void {
    this.busqueda.setValue('');
    this.soloCriticos.setValue(false);
    if (this.categoria.value) {
      this.router.navigate([], { relativeTo: this.route, queryParams: {} });
    }
  }

  abrirDialogo(producto?: Producto): void {
    this.dialog
      .open<ProductoDialog, ProductoDialogData, Producto>(ProductoDialog, {
        data: { producto },
        width: '720px',
        maxWidth: '95vw',
        autoFocus: 'first-tabbable',
      })
      .afterClosed()
      .subscribe((resultado) => {
        if (!resultado) return;
        this.snack.open(
          producto ? `Producto ${resultado.sku} actualizado.` : `Producto ${resultado.sku} creado.`,
          'OK',
          { duration: 3000 },
        );
        this.recargar$.next();
      });
  }

  /** Borrado lógico: desactivar / reactivar (nunca se elimina el registro). */
  cambiarEstado(p: Producto): void {
    const desactivar = p.activo;
    this.dialog
      .open<ConfirmarDialog, ConfirmarDialogData, boolean>(ConfirmarDialog, {
        data: {
          titulo: desactivar ? 'Descontinuar producto' : 'Reactivar producto',
          mensaje: desactivar
            ? `"${p.nombre}" se marcará como inactivo. Su historial se conserva para los reportes.`
            : `"${p.nombre}" volverá a estar activo en el catálogo.`,
          textoAceptar: desactivar ? 'Descontinuar' : 'Reactivar',
        },
      })
      .afterClosed()
      .pipe(switchMap((ok) => (ok ? this.service.cambiarEstado(p.id!, !p.activo) : of(null))))
      .subscribe({
        next: (r) => r && this.recargar$.next(),
        error: (e: Error) => this.snack.open(e.message, 'Cerrar', { duration: 5000 }),
      });
  }
}

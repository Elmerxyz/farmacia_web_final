import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormGroupDirective,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, catchError, combineLatest, map, of, switchMap, tap } from 'rxjs';

import { ICONO_CATEGORIA, Producto, estadoStock } from '../../models/producto';
import {
  ETIQUETA_TIPO,
  Movimiento,
  MovimientoConSaldo,
  TipoMovimiento,
  calcularStock,
  conSaldo,
  motivoNoReversible,
} from '../../models/kardex';
import { DatosMovimiento, ProductosService } from '../../services/productos.service';
import { RolService } from '../../core/rol.service';
import { enteroPositivo } from '../../validators/producto.validators';
import {
  ConfirmarDialog,
  ConfirmarDialogData,
} from '../../components/confirmar-dialog/confirmar-dialog';

@Component({
  selector: 'app-kardex',
  imports: [
    ReactiveFormsModule,
    DatePipe,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatTableModule,
    MatTooltipModule,
    MatProgressBarModule,
  ],
  templateUrl: './kardex.html',
  styleUrl: './kardex.scss',
})
export class Kardex {
  private readonly service = inject(ProductosService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  readonly rol = inject(RolService);
  /** Para reiniciar también el estado "enviado" y que no queden errores en rojo. */
  private readonly formDir = viewChild(FormGroupDirective);

  readonly etiquetaTipo = ETIQUETA_TIPO;
  readonly iconoCategoria = ICONO_CATEGORIA;
  readonly columnas = ['fecha', 'tipo', 'cantidad', 'saldo', 'motivo', 'usuario', 'acciones'];

  /** Catálogo para el selector (incluye descontinuados: su historial se conserva). */
  readonly productos = toSignal(
    this.service.buscarProductos('', '', false).pipe(
      map((ps) => [...ps].sort((a, b) => a.nombre.localeCompare(b.nombre))),
      catchError(() => of([] as Producto[])),
    ),
    { initialValue: [] as Producto[] },
  );

  /** Producto elegido: viaja en la URL (/kardex?producto=101). */
  readonly productoId = toSignal(
    this.route.queryParamMap.pipe(map((q) => q.get('producto') ?? '')),
    { initialValue: '' },
  );
  readonly producto = computed(() =>
    this.productos().find((p) => String(p.id) === this.productoId()),
  );

  readonly movimientos = signal<Movimiento[]>([]);
  readonly filas = computed<MovimientoConSaldo[]>(() => conSaldo(this.movimientos()));
  /** Stock calculado: suma de entradas menos salidas (nunca un número editable). */
  readonly stock = computed(() => calcularStock(this.movimientos()));
  readonly critico = computed(() => {
    const p = this.producto();
    return !!p && estadoStock({ stockActual: this.stock(), stockMinimo: p.stockMinimo }) === 'critico';
  });
  readonly totalEntradas = computed(() =>
    this.movimientos().filter((m) => m.cantidad > 0).reduce((t, m) => t + m.cantidad, 0),
  );
  readonly totalSalidas = computed(() =>
    this.movimientos().filter((m) => m.cantidad < 0).reduce((t, m) => t - m.cantidad, 0),
  );

  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  private readonly recargar$ = new BehaviorSubject<void>(undefined);

  readonly form = this.fb.group(
    {
      tipo: this.fb.nonNullable.control<DatosMovimiento['tipo']>('entrada'),
      cantidad: this.fb.control<number | null>(null, [Validators.required, enteroPositivo]),
      motivo: this.fb.nonNullable.control('', [
        Validators.required,
        Validators.minLength(3),
        Validators.maxLength(80),
      ]),
    },
    { validators: (g) => this.stockSuficiente(g) },
  );

  constructor() {
    const productoId$ = this.route.queryParamMap.pipe(map((q) => q.get('producto') ?? ''));
    combineLatest([productoId$, this.recargar$])
      .pipe(
        tap(() => {
          this.cargando.set(true);
          this.error.set(null);
        }),
        switchMap(([id]) =>
          id
            ? this.service.obtenerMovimientos(id).pipe(
                catchError((e: Error) => {
                  this.error.set(e.message);
                  return of([] as Movimiento[]);
                }),
              )
            : of([] as Movimiento[]),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((movs) => {
        this.movimientos.set(movs);
        this.cargando.set(false);
        this.form.updateValueAndValidity(); // el stock cambió: revalidar la salida
      });

    this.form.controls.tipo.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.form.updateValueAndValidity());
  }

  /** Validador de grupo: una salida o merma no puede superar el stock disponible. */
  private stockSuficiente(g: AbstractControl): ValidationErrors | null {
    const tipo = g.get('tipo')?.value;
    const cantidad = Number(g.get('cantidad')?.value);
    if (tipo === 'entrada' || !cantidad) return null;
    return cantidad > this.stock() ? { stockInsuficiente: { disponible: this.stock() } } : null;
  }

  seleccionar(id: string): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { producto: id || null } });
    this.reiniciarFormulario('entrada');
  }

  private reiniciarFormulario(tipo: DatosMovimiento['tipo']): void {
    const valores = { tipo, cantidad: null, motivo: '' };
    const dir = this.formDir();
    if (dir) dir.resetForm(valores);
    else this.form.reset(valores);
  }

  registrar(): void {
    const producto = this.producto();
    if (!producto || this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const datos: DatosMovimiento = { tipo: v.tipo, cantidad: Number(v.cantidad), motivo: v.motivo };
    this.guardando.set(true);
    this.service.registrarMovimiento(producto, datos, this.rol.rol()).subscribe({
      next: (r) => {
        this.guardando.set(false);
        this.snack.open(
          `${this.etiquetaTipo[datos.tipo]} de ${datos.cantidad} u. registrada. Stock actual: ${r.stockActual}.`,
          'OK',
          { duration: 3500 },
        );
        this.reiniciarFormulario(v.tipo);
        this.recargar$.next();
      },
      error: (e: Error) => {
        this.guardando.set(false);
        this.snack.open(e.message, 'Cerrar', { duration: 5000 });
      },
    });
  }

  etiqueta(tipo: TipoMovimiento): string {
    return this.etiquetaTipo[tipo];
  }

  noReversible(m: Movimiento): string | null {
    return motivoNoReversible(m, this.movimientos());
  }

  revertir(m: Movimiento): void {
    const producto = this.producto();
    if (!producto) return;
    this.dialog
      .open<ConfirmarDialog, ConfirmarDialogData, boolean>(ConfirmarDialog, {
        data: {
          titulo: 'Registrar ajuste inverso',
          mensaje: `El movimiento #${m.id} no se borra: se registrará un ajuste de ${-m.cantidad > 0 ? '+' : ''}${-m.cantidad} u. que lo compensa.`,
          textoAceptar: 'Registrar ajuste',
        },
      })
      .afterClosed()
      .pipe(
        switchMap((ok) =>
          ok ? this.service.revertirMovimiento(producto, m, this.rol.rol()) : of(null),
        ),
      )
      .subscribe({
        next: (r) => {
          if (!r) return;
          this.snack.open(`Ajuste registrado. Stock actual: ${r.stockActual}.`, 'OK', { duration: 3500 });
          this.recargar$.next();
        },
        error: (e: Error) => this.snack.open(e.message, 'Cerrar', { duration: 5000 }),
      });
  }
}

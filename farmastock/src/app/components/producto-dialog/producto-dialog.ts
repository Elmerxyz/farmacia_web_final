import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { filter, merge, switchMap } from 'rxjs';

import { CATEGORIAS, Producto, SKU_REGEX } from '../../models/producto';
import { ProductosService } from '../../services/productos.service';
import { RolService } from '../../core/rol.service';
import {
  codigoBarrasDisponibleValidator,
  codigoBarrasValido,
  enteroNoNegativo,
  enteroPositivo,
  precioVentaMayorQueCosto,
  skuDisponibleValidator,
} from '../../validators/producto.validators';
import { ConfirmarDialog, ConfirmarDialogData } from '../confirmar-dialog/confirmar-dialog';

export interface ProductoDialogData {
  /** Si viene un producto, el modal se abre en modo Edición; si no, en modo Creación. */
  producto?: Producto;
}

@Component({
  selector: 'app-producto-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './producto-dialog.html',
  styleUrl: './producto-dialog.scss',
})
export class ProductoDialog {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(ProductosService);
  private readonly dialogRef = inject(MatDialogRef<ProductoDialog, Producto>);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly data = inject<ProductoDialogData>(MAT_DIALOG_DATA, { optional: true });
  readonly rol = inject(RolService);
  /** Regla de roles: el operador de almacén no puede cambiar precios. */
  readonly puedeEditarPrecios = this.rol.puede('editar-precios');

  readonly categorias = CATEGORIAS;
  readonly modoEdicion = !!this.data?.producto;
  readonly titulo = this.modoEdicion ? 'Editar Producto' : 'Nuevo Producto';
  readonly textoBoton = this.modoEdicion ? 'Actualizar Producto' : 'Guardar Producto';
  readonly guardando = signal(false);
  readonly errorServidor = signal<string | null>(null);
  private confirmando = false;

  readonly form = this.fb.group({
    identificacion: this.fb.group({
      sku: this.fb.nonNullable.control('', {
        validators: [Validators.required, Validators.pattern(SKU_REGEX)],
        asyncValidators: [skuDisponibleValidator((sku) => this.service.verificarSku(sku))],
      }),
      codigoBarras: this.fb.nonNullable.control('', {
        validators: [Validators.required, codigoBarrasValido],
        asyncValidators: [
          codigoBarrasDisponibleValidator((codigo) =>
            this.service.verificarCodigoBarras(codigo, this.data?.producto?.id),
          ),
        ],
      }),
      nombre: this.fb.nonNullable.control('', [
        Validators.required,
        Validators.minLength(4),
        Validators.maxLength(80),
      ]),
      categoria: this.fb.nonNullable.control('', Validators.required),
    }),
    precios: this.fb.group(
      {
        costoCompra: this.fb.control<number | null>(null, [Validators.required, Validators.min(0.01)]),
        precioVenta: this.fb.control<number | null>(null, [Validators.required, Validators.min(0.01)]),
      },
      { validators: precioVentaMayorQueCosto() },
    ),
    inventario: this.fb.group({
      stockInicial: this.fb.control<number | null>(0, [Validators.required, enteroNoNegativo]),
      stockMinimo: this.fb.control<number | null>(null, [Validators.required, enteroPositivo]),
      esPerecedero: this.fb.nonNullable.control(false),
      fechaVencimiento: this.fb.control<string | null>({ value: null, disabled: true }),
    }),
  });

  get identificacion() {
    return this.form.controls.identificacion.controls;
  }
  get precios() {
    return this.form.controls.precios;
  }
  get inventario() {
    return this.form.controls.inventario.controls;
  }

  constructor() {
    this.configurarCampoCondicional();
    this.configurarCierreControlado();

    if (this.modoEdicion) {
      this.cargarProducto(this.data!.producto!);
    }
  }

  /** Modo Edición: precarga datos, bloquea SKU y el stock (solo cambia por movimientos). */
  private cargarProducto(p: Producto): void {
    this.form.patchValue({
      identificacion: {
        sku: p.sku,
        codigoBarras: p.codigoBarras ?? '',
        nombre: p.nombre,
        categoria: p.categoria,
      },
      precios: { costoCompra: p.costoCompra, precioVenta: p.precioVenta },
      inventario: {
        stockInicial: p.stockActual,
        stockMinimo: p.stockMinimo,
        esPerecedero: p.esPerecedero,
        fechaVencimiento: p.fechaVencimiento,
      },
    });
    this.identificacion.sku.disable(); // regla de negocio: el SKU no se edita
    this.inventario.stockInicial.disable(); // el stock no es editable manualmente
    if (!this.puedeEditarPrecios) this.precios.disable();
    this.form.markAsPristine();
  }

  /** Perecedero → habilita la fecha y la hace obligatoria; si no, la limpia y la deshabilita. */
  private configurarCampoCondicional(): void {
    const fecha = this.inventario.fechaVencimiento;
    this.inventario.esPerecedero.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((esPerecedero) => {
        if (esPerecedero) {
          fecha.setValidators([Validators.required]);
          fecha.enable({ emitEvent: false });
        } else {
          fecha.clearValidators();
          fecha.reset(null, { emitEvent: false });
          fecha.disable({ emitEvent: false });
        }
        fecha.updateValueAndValidity();
      });
  }

  /** Clic fuera o Escape: si el formulario está "dirty" se pide confirmación. */
  private configurarCierreControlado(): void {
    this.dialogRef.disableClose = true;
    merge(
      this.dialogRef.backdropClick(),
      this.dialogRef.keydownEvents().pipe(filter((e) => e.key === 'Escape')),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cancelar());
  }

  cancelar(): void {
    if (!this.form.dirty) {
      this.dialogRef.close();
      return;
    }
    if (this.confirmando) return;
    this.confirmando = true;
    this.dialog
      .open<ConfirmarDialog, ConfirmarDialogData, boolean>(ConfirmarDialog, {
        data: {
          titulo: '¿Descartar cambios?',
          mensaje: 'Modificó campos del formulario. Si cierra ahora, perderá los cambios.',
          textoAceptar: 'Descartar',
          textoCancelar: 'Seguir editando',
        },
      })
      .afterClosed()
      .subscribe((descartar) => {
        this.confirmando = false;
        if (descartar) this.dialogRef.close();
      });
  }

  guardar(): void {
    if (this.form.invalid || this.form.pending) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const datos: Producto = {
      sku: v.identificacion.sku.trim().toUpperCase(),
      codigoBarras: v.identificacion.codigoBarras.trim(),
      nombre: v.identificacion.nombre.trim(),
      categoria: v.identificacion.categoria,
      costoCompra: Number(v.precios.costoCompra),
      precioVenta: Number(v.precios.precioVenta),
      stockActual: Number(v.inventario.stockInicial),
      stockMinimo: Number(v.inventario.stockMinimo),
      esPerecedero: v.inventario.esPerecedero,
      fechaVencimiento: v.inventario.esPerecedero ? v.inventario.fechaVencimiento : null,
      activo: this.data?.producto?.activo ?? true,
    };

    this.guardando.set(true);
    this.errorServidor.set(null);

    const peticion$ = this.modoEdicion
      ? // En edición no se envían SKU ni stock (inmutables desde este formulario)
        this.service.actualizarProducto(this.data!.producto!.id!, {
          codigoBarras: datos.codigoBarras,
          nombre: datos.nombre,
          categoria: datos.categoria,
          // El operador no envía precios (solo el supervisor puede cambiarlos)
          ...(this.puedeEditarPrecios
            ? { costoCompra: datos.costoCompra, precioVenta: datos.precioVenta }
            : {}),
          stockMinimo: datos.stockMinimo,
          esPerecedero: datos.esPerecedero,
          fechaVencimiento: datos.fechaVencimiento,
        })
      : // El stock inicial queda registrado como el primer movimiento del kardex
        this.service
          .crearProducto(datos)
          .pipe(switchMap((p) => this.service.registrarStockInicial(p, this.rol.rol())));

    peticion$.subscribe({
      next: (producto) => this.dialogRef.close(producto), // el padre refresca la tabla
      error: (e: Error) => {
        this.guardando.set(false);
        this.errorServidor.set(e.message);
      },
    });
  }
}

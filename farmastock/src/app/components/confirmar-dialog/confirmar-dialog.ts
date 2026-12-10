import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

export interface ConfirmarDialogData {
  titulo: string;
  mensaje: string;
  textoAceptar?: string;
  textoCancelar?: string;
}

/** Diálogo genérico de confirmación. Devuelve true si el usuario acepta. */
@Component({
  selector: 'app-confirmar-dialog',
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content>{{ data.mensaje }}</mat-dialog-content>
    <mat-dialog-actions class="acciones">
      <button mat-button class="btn-enlace" [mat-dialog-close]="false">{{ data.textoCancelar ?? 'Cancelar' }}</button>
      <button mat-flat-button class="btn-primario" [mat-dialog-close]="true" cdkFocusInitial>
        {{ data.textoAceptar ?? 'Aceptar' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    h2 { font-weight: 700; letter-spacing: -0.3px; }
    mat-dialog-content { color: var(--fs-texto-suave); }
    .acciones { justify-content: space-between; padding: 8px 24px 20px; }
  `,
})
export class ConfirmarDialog {
  readonly data = inject<ConfirmarDialogData>(MAT_DIALOG_DATA);
}

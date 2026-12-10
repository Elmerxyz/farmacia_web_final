import { Component, inject, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatSidenav, MatSidenavModule } from '@angular/material/sidenav';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { filter, map } from 'rxjs';

import { CATEGORIAS, ICONO_CATEGORIA } from './models/producto';
import { RolService } from './core/rol.service';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatSidenavModule,
    MatIconModule,
    MatButtonModule,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly router = inject(Router);
  protected readonly sidenav = viewChild.required(MatSidenav);

  readonly rol = inject(RolService);
  readonly categorias = CATEGORIAS;
  readonly iconoCategoria = ICONO_CATEGORIA;

  /** Para que "Todas" y cada categoría solo se marquen activas con su query param exacto. */
  readonly activoExacto = {
    paths: 'exact',
    queryParams: 'exact',
    matrixParams: 'ignored',
    fragment: 'ignored',
  } as const;
  /** Kardex activo en su ruta, sin importar el producto elegido. */
  readonly activoRuta = {
    paths: 'exact',
    queryParams: 'ignored',
    matrixParams: 'ignored',
    fragment: 'ignored',
  } as const;

  /** En pantallas pequeñas el menú lateral se superpone y se abre con el botón ☰. */
  readonly esMovil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 900px)')
      .pipe(map((r) => r.matches)),
    { initialValue: false },
  );

  constructor() {
    // En móvil, cerrar el menú después de navegar
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => {
        if (this.esMovil()) this.sidenav().close();
      });
  }
}

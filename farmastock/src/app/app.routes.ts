import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'productos' },
  {
    path: 'productos',
    title: 'Catálogo · FarmaStock',
    loadComponent: () =>
      import('./pages/productos-lista/productos-lista').then((m) => m.ProductosLista),
  },
  {
    path: 'kardex',
    title: 'Kardex · FarmaStock',
    loadComponent: () => import('./pages/kardex/kardex').then((m) => m.Kardex),
  },
  { path: '**', redirectTo: 'productos' },
];

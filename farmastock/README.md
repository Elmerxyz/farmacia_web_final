# FarmaStock · Gestión de Catálogo y Abastecimiento de Farmacia

Examen Final – IS-882 Desarrollo Web (Laboratorio 14).
Panel de administración de inventario de farmacia hecho con **Angular 20 + Angular Material**,
que consume una API REST fake (**json-server**) con operaciones CRUD.

## Requisitos

- Node.js 20.19 o superior (o 22 / 24)
- npm 10+
- Google Chrome (para las pruebas)
- Docker (opcional)

## Cómo ejecutarlo

```bash
npm install          # instala dependencias
npm run api          # Terminal 1: API fake en http://localhost:3000 (/productos y /movimientos)
npm start            # Terminal 2: app en http://localhost:4200
```

## Pruebas unitarias (Jasmine + Karma)

```bash
npm test -- --watch=false --browsers=ChromeHeadless
# En Linux como root / contenedores:
npm run test:ci
```

Resultado esperado: **27 pruebas exitosas** (13 del servicio, 6 del kardex, 5 de validadores,
2 de roles, 1 de la app).

## Diseño

Estilo limpio inspirado en Airbnb: fondo blanco, bordes redondeados, sombras suaves y
**naranja cálido** (`#F26A1B`, con degradado hacia ámbar) como color primario.
Tipografía *Plus Jakarta Sans*. El tema se define en `src/styles.scss`
(`mat.theme` + `mat.theme-overrides`).

- **Menú lateral** (`mat-sidenav`) con navegación y categorías. En pantallas de menos de 900 px
  se oculta y se abre con el botón ☰.
- La categoría elegida en el menú viaja en la URL (`/productos?categoria=Vitaminas`).
- Buscador tipo píldora (texto + filtro de stock).
- Vista de **tabla** (Material) o de **tarjetas**, con el mismo paginador.
- Diseño adaptable a móvil.

## Funcionalidades

### Listado con búsqueda dinámica (RxJS) — `pages/productos-lista`
- Buscador con `valueChanges` → `debounceTime(350)` → `distinctUntilChanged()` → `switchMap()`
  (cancela la petición HTTP anterior si el usuario sigue escribiendo).
- Filtro de **categoría** (menú lateral) y **"Solo stock crítico"** unidos con `combineLatest`
  en **una sola consulta**.
- `mat-progress-bar` mientras se resuelve la petición.
- Tabla de Material con **paginación**, **ordenamiento** y badges de stock
  (**verde** = normal, **rojo** = crítico `stockActual <= stockMinimo`).
- Badge **"Por vencer"** (≤ 30 días) y **"Vencido"**.
- Tarjetas de resumen: resultados, stock crítico, por vencer.
- **Borrado lógico**: "Descontinuar / Reactivar" cambia `activo`, nunca elimina el registro.

### Modal reutilizable Crear / Editar — `components/producto-dialog`
- **Creación:** formulario vacío, SKU editable, botón "Guardar Producto".
- **Edición:** precarga con `patchValue`, **SKU bloqueado**, título "Editar Producto".
  El stock se muestra en solo lectura (solo cambia por movimientos).
- **Cierre controlado:** si el formulario está `dirty`, al presionar Escape o hacer clic fuera
  se pide confirmación antes de descartar.
- Al guardar devuelve el producto al componente padre, que refresca la tabla.

### Validaciones (formulario reactivo por secciones)
| Sección | Campo | Regla |
|---|---|---|
| Identificación | SKU | Obligatorio · RegExp `AAA-0000` · **asíncrona**: verifica en la API si ya existe (`debounceTime` + `switchMap`) |
| | Nombre | Obligatorio · 4 a 80 caracteres |
| | Categoría | Obligatoria |
| Precios | Costo / Precio | Obligatorios · mayores a 0 |
| | **Validación cruzada** | Validador en el `FormGroup`: error si precio de venta ≤ costo |
| Inventario | Stock mínimo | Obligatorio · entero positivo |
| | ¿Perecedero? | Si se activa, **Fecha de vencimiento** se habilita y es obligatoria (`setValidators` + `updateValueAndValidity`); si se desactiva se limpia |

### Kardex de movimientos — `pages/kardex` (`/kardex?producto=ID`)
- **Stock calculado:** el stock de un producto es la suma de sus movimientos
  (entradas suman; salidas, mermas y ajustes con signo). `stockActual` se actualiza
  después de cada movimiento.
- **Stock negativo prohibido:** una salida o merma mayor al stock se rechaza en el formulario
  y también en el servicio (no se envía el POST).
- **Inmutabilidad:** los movimientos nunca se editan ni se borran. Un error se corrige con un
  **ajuste inverso** (cantidad con signo contrario y `referenciaId` al original). No se puede
  revertir dos veces ni revertir un ajuste.
- **Alertas de reorden:** badge "Punto de reorden" cuando el stock ≤ stock mínimo.
- Al crear un producto, su stock inicial se registra como la primera entrada.

### Código de barras único (EAN-13)
- Validador síncrono: 13 dígitos y **dígito de control** EAN-13 correcto.
- Validador **asíncrono** contra la API (`codigoBarrasDuplicado`); en edición ignora el
  propio producto.

### Roles y permisos — `core/rol.service.ts`
Selector **Supervisor / Operador** en el menú lateral (se guarda en `localStorage`).

| Acción | Supervisor | Operador |
|---|:-:|:-:|
| Registrar entradas, salidas y mermas | ✔ | ✔ |
| Editar datos del producto | ✔ | ✔ |
| Crear producto | ✔ | ✖ |
| Cambiar precios | ✔ | ✖ |
| Descontinuar / reactivar | ✔ | ✖ |
| Aprobar ajustes inversos | ✔ | ✖ |

### Servicio — `services/productos.service.ts`
`buscarProductos(termino, categoria, soloCriticos)`, `verificarSku(sku)`,
`verificarCodigoBarras(codigo, excluirId)`, `crearProducto(data)`, `actualizarProducto(id, data)`,
`cambiarEstado(id, activo)`, `obtenerMovimientos(id)`, `registrarMovimiento(...)`,
`revertirMovimiento(...)` y `registrarStockInicial(...)`.
Los errores HTTP (0, 404, 500…) se convierten en mensajes legibles.

> json-server no permite comparar dos campos del mismo registro, por eso el filtro
> "solo críticos" (`stockActual <= stockMinimo`) se aplica al recibir la respuesta.

## Estructura

```
src/app/
├── core/            api.config.ts, paginador-es.ts, rol.service.ts (+ spec)
├── models/          producto.ts (interfaz, EAN-13, stock y vencimiento), kardex.ts (+ spec)
├── services/        productos.service.ts + .spec.ts
├── validators/      producto.validators.ts + .spec.ts
├── pages/           productos-lista/ (catálogo), kardex/ (movimientos)
└── components/      producto-dialog/, confirmar-dialog/
db.json              27 productos y 36 movimientos de ejemplo
```

## Docker (opcional)

```bash
docker build -t farmastock .
docker run -p 8080:80 farmastock        # http://localhost:8080

# Web + API juntas:
docker compose up --build               # web :8080 · API :3000
```

- `Dockerfile` multi-stage: `node:20-alpine` (build) → `nginx:alpine` (servidor).
- `nginx.conf` redirige todas las rutas a `index.html` (enrutamiento SPA).

## CI/CD (opcional) — `.github/workflows/ci-cd.yml`

Se ejecuta con cada `push` o `pull_request` a `main`:

1. **test**: `npm ci` + pruebas en ChromeHeadless.
2. **build** (`needs: test`): build de producción.
3. **docker** (`needs: build`): Buildx, imagen etiquetada con `github.sha` (no se publica).

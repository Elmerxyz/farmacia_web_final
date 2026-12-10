# FarmaStock 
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

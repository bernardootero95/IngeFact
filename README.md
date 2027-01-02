# IngeFact

SaaS de facturación electrónica para empresas en Colombia. Cada empresa
(tenant) emite facturas, notas crédito y notas débito ante la DIAN a través de
Alegra como proveedor tecnológico. IngeFact no implementa un motor DIAN propio.

Desarrollado por TecnoIngeniería B.O.

## Aplicaciones

| Carpeta | Qué es | Stack | Producción |
|---|---|---|---|
| [`apps/api`](apps/api/README.md) | Backend y API externa para integradores | FastAPI, PostgreSQL, SQLAlchemy, Alembic | `api.ingefact.com` |
| [`apps/user`](apps/user/README.md) | Panel de cada empresa: clientes, productos, facturas, notas, configuración | React 19 + Vite | `app.ingefact.com` |
| [`apps/admin`](apps/admin/README.md) | Back-office interno: empresas, usuarios, planes, catálogos DIAN | React 19 + Vite | `admi.ingefact.com` |
| `apps/landing` | Sitio público | Next.js (export estático) | `ingefact.com` |

Paquetes compartidos (workspaces npm):

- `packages/core-api`: cliente HTTP, sesión (JWT y refresh token) y servicios por entidad.
- `packages/ui`: componentes compartidos entre `user` y `admin`.
- `packages/utils`: utilidades comunes.

## Levantar en local

Requisitos: Node 18+, Python 3.12 y Docker.

1. Base de datos: `docker compose up -d postgres` (queda en el puerto 5434).
2. API: sigue [`apps/api/README.md`](apps/api/README.md) (`.env`, venv,
   `alembic upgrade head`, uvicorn en el puerto 8000).
3. Frontends, desde la raíz:

```bash
npm install
npm run dev --workspace=apps/user      # puerto 3001
npm run dev --workspace=apps/admin
npm run dev --workspace=apps/landing   # puerto 3002
```

## Tests y lint

```bash
npm test          # Vitest en todos los workspaces
npm run lint
cd apps/api && python -m pytest   # necesita el Postgres local
```

GitHub Actions (`.github/workflows/ci.yml`) corre lo mismo en cada PR.

## Despliegue

Todo corre en un servidor de Hetzner detrás de Cloudflare.

- **API**: al mergear a `main` un cambio en `apps/api/**` o `deploy/Caddyfile`,
  `.github/workflows/deploy-api.yml` despliega en el servidor y corre las
  migraciones.
- **Frontends**: `.github/workflows/deploy-front.yml` compila las tres apps
  al mergear a `main` y las publica como archivos estáticos en el mismo
  servidor (Hetzner), detrás de Caddy.
- Servidor, firewall, respaldos y cómo reconstruir producción:
  [`deploy/README.md`](deploy/README.md).

## Documentación

- [`INGEFACT_ROADMAP.md`](INGEFACT_ROADMAP.md): fases y estado del proyecto.
- [`INGEFACT_VISTAS_Y_FLUJOS.md`](INGEFACT_VISTAS_Y_FLUJOS.md): pantallas y flujos.
- Las convenciones de código de cada app están en su propio README.

## Licencia

Software privado. Todos los derechos reservados.

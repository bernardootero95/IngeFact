# Despliegue de producción

Copia versionada de la configuración que vive en el servidor
(`ingefact-api-prod`, Hetzner, carpeta `~/ingefact`). **La fuente de verdad
es el servidor**: si cambias algo allá, actualiza también este archivo en el
mismo cambio.

## Arquitectura

```
Usuario → Cloudflare (proxy) → Caddy (80/443, HTTPS) ─┬→ api:8000 (uvicorn) → Postgres
                                                      └→ /srv/www (frontends estáticos)
```

- Solo Caddy expone puertos (80/443). El puerto 8000 de la API **no** se
  publica: si se publicara, cualquiera podría falsificar su IP.
- Firewall de Hetzner Cloud (panel, no en el servidor): 22 abierto; 80 y 443
  solo desde los rangos de Cloudflare (los mismos de `trusted_proxies` en el
  `Caddyfile`). Docker se salta `ufw`, por eso va en el panel de Hetzner.
- Los frontends (`ingefact.com`, `app.ingefact.com`, `admi.ingefact.com`)
  son archivos estáticos que sirve el mismo Caddy (sección "Frontends"). Sin
  Node en el servidor.

## Archivos

| Archivo | Ruta en el servidor | Estado |
|---|---|---|
| `Caddyfile` | `~/ingefact/Caddyfile` | Versionado (2026-09-24) |
| `docker-compose.prod.yml` | `~/ingefact/docker-compose.prod.yml` | Versionado sin secretos (2026-11-28). Se copia a mano (ver abajo) |
| `../.github/workflows/deploy-front.yml` | `~/ingefact/www/` | Lo publica solo al mergear (ver "Frontends") |
| `backup.sh` | cron de `ingefact`, todos los días 03:00 UTC | Versionado (2026-11-28) |
| `prod.env.example` | `~/ingefact/.env` | Plantilla: solo nombres de variables, los valores viven en el servidor |
| — | `~/ingefact/apps/api/.env` | Config del API; plantilla en `apps/api/.env.example` |

Los dos `.env` son lo único que no está en git. Guarda una copia de ambos
en un lugar seguro fuera del servidor (gestor de contraseñas): sin ellos no
se puede reconstruir producción.

## IP real del cliente

La API usa la IP del cliente para el límite de intentos de login y como
prueba de la aceptación de términos (tabla `aceptaciones_legales`). La
cadena para que llegue la IP real:

1. **Cloudflare** envía la IP del usuario en la cabecera `CF-Connecting-IP`.
2. **Caddy** solo le cree esa cabecera a peticiones que vienen de los rangos
   de Cloudflare (`trusted_proxies`); a cualquier otra le usa la IP de
   conexión, así que no se puede falsificar. La reenvía como
   `X-Forwarded-For {client_ip}`.
3. **uvicorn** confía en `X-Forwarded-For` solo si viene de la red de Docker:
   el `command` de la API en `docker-compose.prod.yml` debe terminar en
   `--forwarded-allow-ips 172.18.0.0/16`.

Comprobar que funciona (debe verse la IP pública del usuario, no `172.18.x.x`
ni `172.64`–`172.71.x.x`):

```bash
cd ~/ingefact && docker compose -f docker-compose.prod.yml logs --tail 10 api
```

Si vuelven a aparecer IP de Cloudflare, Cloudflare cambió sus rangos:
actualiza `trusted_proxies` con https://www.cloudflare.com/ips-v4 y
https://www.cloudflare.com/ips-v6.

## Frontends

Al mergear a `main` un cambio en `apps/user`, `apps/admin`, `apps/landing`,
`packages/` o las dependencias, `.github/workflows/deploy-front.yml` compila
las tres apps en GitHub Actions (no en el servidor) y las sube a
`~/ingefact/www/releases/<commit>/{app,admin,landing}`. Luego cambia el enlace
`~/ingefact/www/current` a esa versión de forma atómica y conserva las últimas
5. Caddy monta `~/ingefact/www` en `/srv/www` (solo lectura) y no necesita
recargarse: sirve lo que apunte `current`.

- `app` y `admin` (Vite): cualquier ruta desconocida devuelve `index.html`.
  `VITE_API_URL` se fija en el workflow.
- `landing` (Next): `output: "export"` en `next.config.ts`; `/precios` sale de
  `precios.html`. Nada que dependa de un servidor Node (rutas API, server
  actions, `next/image` optimizado) funciona ahí: el build falla si se usa.

Volver a la versión anterior (sin compilar nada):

```bash
cd ~/ingefact/www && ls -1t releases/
cd ~/ingefact/www && ln -sfn releases/<commit-anterior> current.tmp && mv -Tf current.tmp current
```

El próximo merge que toque el front vuelve a publicar `main`.

## Cambiar el docker-compose.prod.yml

A diferencia del Caddyfile, el deploy **no** lo copia solo: un cambio aquí
puede recrear Postgres o Caddy, y eso conviene hacerlo mirando. Después de
mergear:

```bash
cd ~/ingefact && cp docker-compose.prod.yml docker-compose.prod.yml.bak
cd ~/ingefact && cp deploy/docker-compose.prod.yml docker-compose.prod.yml
cd ~/ingefact && docker compose -f docker-compose.prod.yml config -q
cd ~/ingefact && docker compose -f docker-compose.prod.yml up -d
```

`config -q` no imprime nada si está bien. Si falla, restaura con
`cp docker-compose.prod.yml.bak docker-compose.prod.yml`. `up -d` solo recrea
los servicios cuya configuración cambió.

## Respaldo de la base de datos

`deploy/backup.sh` corre a las 03:00 UTC (cron del usuario `ingefact`):
`pg_dump --format=custom` → `b2:ingefact-backups-prod/pg/AAAA/MM/` en
Backblaze B2 (bucket privado, cifrado, guarda todas las versiones) y un ping a
healthchecks.io, que avisa si un día no llega. Log: `~/backup.log`. Como corre
desde `deploy/`, el deploy lo mantiene al día.

Lo que se pierde en el peor caso: lo hecho desde el último respaldo (hasta
24 h).

### Probar una restauración (sin tocar producción)

Restaura un respaldo en un Postgres temporal y compara con producción; los
datos no salen del servidor. Cambia la fecha por la del respaldo a probar:

```bash
cd ~/ingefact && F=ingefact-2026-11-28.dump && Q="select 'empresas', count(*)::text from empresas union all select 'facturas', count(*)::text from facturas union all select 'migracion', version_num from alembic_version"   && rclone copy b2:ingefact-backups-prod/pg/2026/11/$F /tmp/   && docker run -d --name restore-test --memory 512m -e POSTGRES_PASSWORD=prueba postgres:16-alpine >/dev/null && sleep 10   && docker cp /tmp/$F restore-test:/tmp/r.dump   && docker exec restore-test pg_restore -U postgres -d postgres --create --no-owner --no-privileges /tmp/r.dump   && docker exec restore-test psql -U postgres -d ingefact -tAc "$Q"   && docker compose -f docker-compose.prod.yml exec -T postgres psql -U ingefact -d ingefact -tAc "$Q";   docker rm -f restore-test >/dev/null; rm -f /tmp/$F
```

Última prueba: 2026-11-28, respaldo del mismo día; misma migración, conteos
coherentes.

### Restaurar de verdad (desastre)

Con el servidor nuevo levantado según la sección siguiente y **el API
detenido** (`docker compose -f docker-compose.prod.yml stop api`):

```bash
cd ~/ingefact && rclone copy b2:ingefact-backups-prod/pg/AAAA/MM/ingefact-AAAA-MM-DD.dump /tmp/
docker cp /tmp/ingefact-AAAA-MM-DD.dump ingefact-postgres:/tmp/r.dump
docker compose -f docker-compose.prod.yml exec -T postgres pg_restore -U ingefact -d ingefact --clean --if-exists --no-owner /tmp/r.dump
docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head
docker compose -f docker-compose.prod.yml start api
```

## Reconstruir el servidor desde cero

1. VPS Ubuntu en Hetzner con Docker y el plugin `docker compose`; aplicarle
   el firewall descrito arriba.
2. `git clone` del repo en `~/ingefact`.
3. Copiar los archivos versionados a la raíz:
   `cp deploy/Caddyfile deploy/docker-compose.prod.yml ~/ingefact/` y crear
   `mkdir -p ~/ingefact/www` (si no existe, Docker la crea como root y el
   deploy del front no puede escribir).
4. Restaurar `~/ingefact/.env` y `~/ingefact/apps/api/.env` desde la copia
   segura (plantillas: `deploy/prod.env.example`, `apps/api/.env.example`).
5. Configurar `rclone` con el remoto `b2` (clave de aplicación de Backblaze)
   y restaurar la base desde el último respaldo (sección anterior).
6. `docker compose -f docker-compose.prod.yml up -d`, luego
   `docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head`.
7. Apuntar el DNS de Cloudflare a la IP nueva y actualizar el secret
   `PROD_SSH_HOST` del repo en GitHub. Correr a mano "Deploy Front to
   Production" (pestaña Actions → Run workflow) para publicar los frontends.
8. Volver a poner los cron del usuario `ingefact` (`crontab -e`): el respaldo
   (ver `deploy/backup.sh`) y la reconciliación cada 15 min:
   `*/15 * * * * cd /home/ingefact/ingefact && flock -n /tmp/reconciliar.lock docker compose -f docker-compose.prod.yml exec -T api python scripts/reconciliar_documentos_enviados.py --aplicar --notificar >> /home/ingefact/reconciliacion.log 2>&1`

## Cambiar el Caddyfile sin cortar el servicio

Al mergear a main un cambio en `deploy/Caddyfile`, el workflow
`deploy-api.yml` lo valida, guarda el anterior en `~/ingefact/Caddyfile.bak`,
lo copia a `~/ingefact/Caddyfile` y recarga Caddy. A mano (solo si hace falta):

```bash
cd ~/ingefact && cp Caddyfile Caddyfile.bak
# editar Caddyfile (o copiar el de este repo)
cd ~/ingefact && docker compose -f docker-compose.prod.yml exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
cd ~/ingefact && docker compose -f docker-compose.prod.yml exec -w /etc/caddy caddy caddy reload
```

Si `validate` falla, restaura con `cp Caddyfile.bak Caddyfile` antes de
recargar.

## Verificar los PDF con WeasyPrint real

En Windows no hay GTK, así que los PDF solo se pueden probar dentro del
contenedor de la API:

```bash
docker compose run --rm -e PYTHONPATH=/app -v "${PWD}/apps/api:/app" api python scripts/verificar_pdf_seguro.py
```

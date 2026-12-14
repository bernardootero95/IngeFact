# Videos de los instructivos

Graba los videos de `apps/landing` → `/instructivos/<slug>` manejando la app real
con Playwright, para dos productos:

| Producto | App que se graba | Guiones | Datos demo |
|---|---|---|---|
| IngeFact | `apps/user` de este repo | `src/guiones/<slug>.js` | `src/datosDemo.js` |
| IngeFact POS | `apps/pos` del repo IngeFact-POS (copia) | `src/guiones/pos-<slug>.js` con `producto: "pos"` | `src/datosDemoPos.js` + `src/demoPos/` |

El API se **simula dentro del navegador** (`src/mockApi.js`): no hace falta
backend ni base de datos, y nada sale a Alegra, la DIAN ni Resend. Cada video se
graba siempre igual, así que se puede regenerar cuando cambie la interfaz.

## Preparar (una vez)

```powershell
cd tools/videos-instructivos
npm install
npm run preparar   # baja ffmpeg y el Chromium de Playwright
```

`preparar` existe porque npm 12 ya no corre los scripts de instalación de las
dependencias, y `ffmpeg-static` baja su binario en uno de ellos.

Para los videos del POS, además:

```powershell
npm run preparar-pos
```

Copia `apps/pos` (con sus paquetes) del repo IngeFact-POS a `salida/pos-app` con
`git archive` e instala sus dependencias. **No toca ese repo**: solo hace `git
fetch` y lee la rama. Por defecto busca el repo junto a este (`../IngeFact-POS`) y
copia `origin/main`; se cambia con `INGEFACT_POS_REPO` e `INGEFACT_POS_REF`.
Vuelve a correrlo cuando cambie el POS.

## Grabar

```powershell
npm run grabar -- emitir-factura   # uno o varios slugs; sin argumentos, todos
```

Por cada guion deja `apps/landing/public/videos/instructivos/<slug>.mp4`
(H.264, 1280×720, sin audio) y `<slug>.jpg` (póster). Luego, en
`apps/landing/src/data/guides.ts`, la guía lleva `video: { duracion: "m:ss" }` para
que la página muestre el reproductor (las del POS, en `posGuides.ts`).

Cada producto levanta su propio Vite (IngeFact en el puerto 3101, POS en el 3111)
solo si hay guiones suyos que grabar.

Si un paso falla, deja una captura en `salida/error-<slug>.png` y lista los
endpoints que la pantalla pidió y no están simulados.

## Agregar un video

1. Crea `src/guiones/<slug>.js` (el slug es el de `guides.ts` o `posGuides.ts`)
   siguiendo `emitir-factura.js` (IngeFact) o `pos-hacer-venta.js` (POS):
   `d.paso(n, texto)` muestra el subtítulo, y `d.clic`, `d.escribir`, `d.elegir`
   y `d.resaltar` mueven el cursor y actúan. Los del POS llevan `producto: "pos"`
   y pueden pasar `opciones` a los datos demo (`sinTurno`, `soloPrincipal`,
   `tiendaNueva`, `primerIngreso`, `sinCajaGuardada`); `src/ayudasPos.js` ubica
   tarjetas, diálogos y el menú lateral del POS.
2. Para ver qué pide una pantalla: `npm run explorar -- /ruta /otra-ruta`
   (agrega `--pos` para el POS). Guarda capturas en `salida/explorar/` y lista
   los endpoints sin simular. En Git Bash, antepón `MSYS_NO_PATHCONV=1` para que
   no convierta `/ruta` en una ruta de Windows.
3. Agrega los endpoints que falten: IngeFact en `src/datosDemo.js`, con la forma
   de los modelos de `apps/api/src/domain/`; el POS en `src/demoPos/rutas.js`, con
   la forma de lo que pide `@ingefact-pos/core-api`. Los datos demo son ficticios:
   no uses NIT, nombres ni correos reales.

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/grabar.js` | Levanta la app de cada producto, graba cada guion y lo convierte con ffmpeg |
| `src/productos.js` | Configuración de cada producto: app, puerto, API simulado, inicio de sesión |
| `src/servidorApp.js` | Arranca y apaga el Vite de una app |
| `src/prepararPos.js` | Copia `apps/pos` del repo IngeFact-POS a `salida/pos-app` |
| `src/director.js` | Acciones del guion: cursor suave, encuadre, clic, escritura, selección |
| `src/capaVisual.js` | Cursor con halo, onda de clic, resaltado, subtítulo y tarjetas (tokens de `packages/ui/tailwind.preset.js`) |
| `src/mockApi.js` | Intercepta las llamadas al API simulado (`http://api.demo.test`, `http://api-pos.demo.test`) |
| `src/datosDemo.js` | Empresa demo y rutas simuladas, con estado en memoria |
| `src/fixtures/referencias.json` | Tablas DIAN, volcadas de la BD local |
| `src/datosDemoPos.js` | Entrada de los datos demo del POS y scripts iniciales (caja guardada, impresión simulada) |
| `src/demoPos/` | Tienda demo del POS (`estado.js`), sus rutas simuladas (`rutas.js`) y utilidades |
| `src/ayudasPos.js` | Localizadores de tarjetas, diálogos y menú del POS |

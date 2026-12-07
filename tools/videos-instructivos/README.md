# Videos de los instructivos

Graba los videos de `apps/landing` → `/instructivos/<slug>` manejando la app real
del cliente (`apps/user`) con Playwright. El API se **simula dentro del navegador**
(`src/mockApi.js` + `src/datosDemo.js`): no hace falta backend ni base de datos, y
nada sale a Alegra, la DIAN ni Resend. Cada video se graba siempre igual, así que
se puede regenerar cuando cambie la interfaz.

## Preparar (una vez)

```powershell
cd tools/videos-instructivos
npm install
npm run preparar   # baja ffmpeg y el Chromium de Playwright
```

`preparar` existe porque npm 12 ya no corre los scripts de instalación de las
dependencias, y `ffmpeg-static` baja su binario en uno de ellos.

## Grabar

```powershell
npm run grabar -- emitir-factura   # uno o varios slugs; sin argumentos, todos
```

Por cada guion deja `apps/landing/public/videos/instructivos/<slug>.mp4`
(H.264, 1280×720, sin audio) y `<slug>.jpg` (póster). Luego, en
`apps/landing/src/data/guides.ts`, la guía lleva `video: { duracion: "m:ss" }` para
que la página muestre el reproductor.

Si un paso falla, deja una captura en `salida/error-<slug>.png` y lista los
endpoints que la pantalla pidió y no están simulados.

## Agregar un video

1. Crea `src/guiones/<slug>.js` (el slug es el de `guides.ts`) siguiendo
   `emitir-factura.js`: `d.paso(n, texto)` muestra el subtítulo, y `d.clic`,
   `d.escribir`, `d.elegir` y `d.resaltar` mueven el cursor y actúan.
2. Para ver qué pide una pantalla: `npm run explorar -- /ruta /otra-ruta`. Guarda
   capturas en `salida/explorar/` y lista los endpoints sin simular.
3. Agrega en `src/datosDemo.js` los endpoints que falten, con la forma de los
   modelos de `apps/api/src/domain/`. Los datos demo son ficticios: no uses NIT,
   nombres ni correos reales.

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/grabar.js` | Levanta `apps/user`, graba cada guion y lo convierte con ffmpeg |
| `src/director.js` | Acciones del guion: cursor suave, encuadre, clic, escritura, selección |
| `src/capaVisual.js` | Cursor con halo, onda de clic, resaltado, subtítulo y tarjetas (tokens de `packages/ui/tailwind.preset.js`) |
| `src/mockApi.js` | Intercepta las llamadas a `http://api.demo.test` |
| `src/datosDemo.js` | Empresa demo y rutas simuladas, con estado en memoria |
| `src/fixtures/referencias.json` | Tablas DIAN, volcadas de la BD local |

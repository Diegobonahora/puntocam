# PuntoCam

App web instalable (PWA, empaquetable como APK) que usa la cámara del celular para detectar un puntero láser rojo en interiores. Cuando el punto se queda quieto unos 0,3 segundos, guarda la foto con una marca alrededor y permite adjuntarle información editable.

## Funciones
- Detección automática del punto rojo; descarta formas alargadas, objetos grandes y objetos rojos fijos.
- Marca configurable (mira, anillo o esquinas; cian, amarillo, magenta o lima) con borde negro para que se vea sobre cualquier fondo.
- Sello opcional de fecha y hora en la imagen, sonido y vibración al capturar.
- Foto manual (sin marca), pausa de la detección y linterna (si el celular la admite).
- Ficha por foto: título, notas, objetivo señalado y etiquetas, editables cuando quieras. Favoritas con estrella.
- Fotos: buscador, filtro de favoritas y orden. Descargar, compartir y eliminar.
- Respaldo completo (imágenes + datos) en JSON, con importación. Resumen con estadísticas.
- Selector de lente (evita el gran angular), zoom, reducción de exposición, modo prueba y tema claro/oscuro.

## Archivos
`index.html`, `tema.css`, `parametros.js`, `motor.js`, `principal.js`, `sw.js`, `manifest.json`, `icono-192.png`, `icono-512.png`, `README.md`.

## Publicar y generar el APK
1. Repositorio público en GitHub con los archivos sueltos (sin carpeta).
2. Settings > Pages: rama `main`, carpeta `/ (root)`.
3. Probar `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/` en el celular.
4. En pwabuilder.com pegar esa dirección, elegir Android, definir el Package ID y generar. Instalar el `.apk` firmado y guardar la clave.

## Calibración
| Problema | Qué hacer |
|---|---|
| No detecta el láser | Modo prueba y subir la sensibilidad de a un punto |
| Detecta cosas rojas | Bajar la sensibilidad; en `parametros.js` bajar `alargadoMax` (ej. 1.3) |
| Pierde el láser real | Subir `alargadoMax` un poco |
| Mucha luz | Luz moderada, superficie mate y "Reducir exposición" |

## Limitaciones
- Pensada para interiores y superficies mate.
- Un láser apuntado sobre un objeto rojo que ya estaba quieto no se detecta.
- Las fotos se guardan dentro de la app hasta que se descargan.
- La lógica de detección se probó con imágenes sintéticas; la calibración final se hace con un láser real.

# Mi Rutina

Aplicación web progresiva (**PWA**) instalable en celular, diseñada en modo oscuro para cumplir tus tareas diarias en orden estricto con evidencia fotográfica, reinicio automático a medianoche (`America/Bogota`) y funcionamiento 100 % sin internet.

## Características principales

- **Orden estricto con bloqueo progresivo:** muestra en grande la tarea actual con el botón **Tomar foto** (y opción de **Subir foto de galería**). Cada tarea solo se marca cumplida al adjuntar la foto comprimida, muestra su miniatura y desbloquea la siguiente.
- **Tareas iniciales configuradas:**
  1. Ordenar el cuarto
  2. Lavar la loza
  3. Alistar la cocina
  4. Ordenar el apartamento
  5. Barrer
  6. Trapear
  7. Bañarme *(pide foto del baño o la toalla)*
- **Gestión completa de tareas:** botón visible **+ Nueva tarea**, edición de nombre e indicación de foto, eliminación y reordenamiento (`↑` / `↓`), todo guardado localmente.
- **Reinicio automático cada 24 h (medianoche `America/Bogota`):** al abrir, volver a la app o cruzar la medianoche en Bogotá, las tareas vuelven a estado pendiente y las fotos del día anterior se eliminan.
- **Historial y racha sin fotos:** conserva únicamente el historial diario de cumplimiento y tu racha de días completos en **IndexedDB**.
- **Motivación:** confeti, sonido sintetizado (con botón para silenciar), vibración cuando el dispositivo lo permite, felicitaciones variadas, barra de progreso, celebración a pantalla completa al terminar el día e invitación amable para retomar si fallas un día.
- **Privacidad y modo offline:** sin servidor ni cuentas; funciona completamente offline gracias a su Service Worker e IndexedDB.

## Estructura del proyecto

```text
mi-rutina/
├── .github/workflows/deploy.yml   # Despliegue automático en GitHub Pages
├── icons/                         # Íconos PWA (SVG y PNG)
├── src/
│   ├── db.js                      # Persistencia local en IndexedDB
│   ├── feedback.js                # Confeti, Web Audio, vibración y mensajes
│   ├── main.js                    # Interfaz, eventos y ciclo de vida PWA
│   ├── media.js                   # Compresión de fotos y miniaturas con Canvas
│   └── routine.js                 # Lógica de orden, medianoche Bogotá y racha
├── tests/
│   └── routine.test.mjs           # Pruebas unitarias (node --test)
├── index.html
├── manifest.webmanifest
├── styles.css
└── sw.js
```

## Probar en local

Puedes ejecutar las pruebas unitarias con Node.js (v20+):

```bash
node --test tests/routine.test.mjs
```

Para probar la PWA en el navegador localmente, sirve la carpeta con cualquier servidor estático (por ejemplo, `npx serve .` o `python -m http.server 8080`) y abre `http://localhost:8080`.

## Publicación automática en GitHub Pages

El repositorio usa rutas relativas (`./`) y un flujo de GitHub Actions en `.github/workflows/deploy.yml` que publica automáticamente cada cambio en la rama `main`:

1. Sube este repositorio a GitHub en la rama `main`.
2. En tu repositorio de GitHub ve a **Settings → Pages**.
3. En **Build and deployment → Source**, elige **GitHub Actions**.
4. Tu app quedará publicada en `https://<tu-usuario>.github.io/<tu-repositorio>/`.

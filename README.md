# ✈️ Sling Glider 3D

Juego casero estilo hiper-casual: lanza un planeador con una resortera gigante,
mantén presionado para usar el cohete, recoge monedas, llega lo más lejos posible
y mejora tu **Resortera**, **Avión** e **Ingresos**.

Inspirado en las mecánicas de los juegos de "lanzar el avión" (tap to fly), pero
hecho 100% desde cero con [Three.js](https://threejs.org/) — código y gráficos
low-poly propios, sin assets de terceros.

## 🎮 Cómo jugar

- **Toca / clic / barra espaciadora**: lanzar el avión.
- **Mantén presionado** durante el vuelo: cohete 🚀 (gasta combustible).
- Al aterrizar ganas `$` según la distancia y las monedas recogidas.
- Compra mejoras con las cartas de abajo. La partida se guarda sola (localStorage).
- Llega a la distancia meta para subir de nivel.

## 🛩️ Evolución y escenarios

- Cada **3 niveles** el avión evoluciona: **Planeador ✈️ → Avioneta 🛩️ → Jet ⚡ → Cohete 🚀**.
  Cada tipo lanza más rápido, planea mejor y trae más combustible (editable en
  `PLANE_TIERS` dentro de `game.js`).
- Cada nivel cambia el **escenario** (ciclo de 4): Desierto → Oasis → Nieve → Volcán
  (colores en `THEMES` dentro de `game.js`).

## ⚙️ Trucos y ajustes en vivo

Botón **⚙️** arriba a la derecha:

- Velocidad del juego (0.25x a 5x)
- Gravedad
- Potencia del boost y combustible extra
- Multiplicador de dinero (hasta 100x)
- Botones de +1M monedas, +1 nivel de mundo (para ver los aviones/escenarios), +10 niveles a todo, borrar partida

Para cambios permanentes, edita el objeto `CONFIG` al inicio de [`game.js`](game.js):
velocidad de lanzamiento, planeo, costos de mejoras, crecimiento de metas, etc.
Todo está comentado.

## ▶️ Jugar en local

Es un sitio estático, solo necesita un servidor (por los módulos ES):

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## 🚀 Publicar en GitHub Pages

El repo ya incluye el workflow [`deploy-pages.yml`](.github/workflows/deploy-pages.yml).
Solo falta activarlo una vez:

1. En GitHub: **Settings → Pages → Source → GitHub Actions**.
2. Haz push a `main` (o corre el workflow a mano en la pestaña **Actions → Deploy a GitHub Pages → Run workflow**).
3. El juego quedará en `https://<tu-usuario>.github.io/<nombre-del-repo>/`.

## 📁 Estructura

```
index.html                  UI, HUD y estilos
game.js                     lógica del juego (CONFIG editable arriba)
vendor/three.module.min.js  Three.js r160 (MIT), vendoreado para no depender de CDNs
.github/workflows/          deploy automático a GitHub Pages
```

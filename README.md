# Juego de bolsa

Prototipo de Financial Transurfing: el jugador ve un gráfico de velas anónimo e intenta acertar el rumbo de la acción.

Al empezar hay 250 sesiones visibles, 10.000 USD y 0 acciones. Cada turno avanza una sesión:

- **Comprar** 1, 10, 100 o MAX: se opera al precio de **apertura**. Si no hay efectivo, se compra el máximo posible.
- **Vender** 1, 10, 100 o MAX: se opera al precio de **cierre**.
- **HOLD**: solo pasa el turno.
- **Agotar Sesiones**: equivale a pulsar HOLD hasta que se acaban las sesiones; entonces se liquida y se revela la acción.

Al terminar se compara la ganancia con la de comprar el máximo en el primer turno y mantener hasta el último cierre de esa partida.

Los precios se normalizan al inicio: el último cierre visible vale 100.

## Requisitos

- Node.js 18+
- npm

## Datos

La base local está en `public/data/`:

- `catalog.json`: listado de acciones, rango histórico y ruta al JSON de cada una
- `stocks/<SYMBOL>.json`: fechas y OHLC de cada sesión

Para regenerarla (Yahoo Finance, una acción cada pocos segundos):

```bash
npm run data:download
```

El script toma las 100 primeras del NASDAQ-100 y del S&P 500 por peso, quita duplicados y se queda con 100 acciones que tengan al menos 500 sesiones. Intenta Yahoo Finance y, si la IP está limitada, usa un espejo público de los mismos datos.

## Comandos

```bash
npm install
npm run data:download
npm run dev
npm test
npm run build
```

## Publicación

El juego se publica en GitHub Pages:

https://jsrmalvarez.github.io/juego-bolsa/

Cada push a `master` construye la web y la despliega con el workflow `.github/workflows/deploy-pages.yml`.

## Notas

- Interfaz en español de España; los textos salen de `src/labels/es_ES.ts`.
- Las velas se pintan con [Lightweight Charts](https://github.com/tradingview/lightweight-charts).
- Durante la partida el eje temporal muestra números de sesión, no fechas reales.

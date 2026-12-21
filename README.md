# Bot Binance P2P

Proyecto independiente (no relacionado con Unium ni FDV).

Bot que automatiza la compra y venta de USDT en Binance P2P (mercado VES), con ajuste
automático de precios (repricing), pagos móviles y verificación de cobros en bancos
venezolanos (BDV, Banesco, Mercantil), y un panel de administración.

## Documentación

- [Plan técnico y arquitectura](docs/Plan%20Tecnico%20y%20Arquitectura%20Bot%20Binance%20P2P%20(1).pdf)
- [Manual de usuario y guía operativa](docs/Manual%20de%20Usuario%20y%20Gu%C3%ADa%20Operativa%20-%20Bot%20Binance%20P2P.pdf)

## Componentes (según el plan)

| Componente | Tecnología | Función |
|---|---|---|
| Orquestador | Node.js + TypeScript | Escucha órdenes de Binance, máquina de estados, repricing |
| Colas | Redis + BullMQ | Garantiza que un pago no se ejecute dos veces |
| Base de datos | PostgreSQL | Órdenes, balances, auditoría |
| Workers bancarios | Python + Appium / ADB | Pago Móvil y lectura de movimientos en apps Android |
| Lector de notificaciones | App Android (NotificationListener / SMS) | Detecta cobros entrantes en segundos |
| Panel admin | Next.js + Tailwind | Monitor de órdenes, repricing, bancos, caja, botón de pausa |

## Estados de una orden

`CREATED → PENDING_PAYMENT → PAID → (VERIFYING_BANK_PAYMENT) → RELEASED / COMPLETED`
Excepciones: `MANUAL_REVIEW`, `DISPUTE_IN_PROGRESS`.

## Reglas de seguridad clave

- Nunca liberar USDT por una captura del chat: solo con el abono confirmado en el banco.
- Monto exacto y cédula del emisor igual a la del comprador de Binance; si no, revisión manual.
- Botón de pausa global (kill switch) siempre disponible.

## Cómo usarlo (Fase 1: solo lectura)

La Fase 1 **no mueve dinero ni cambia anuncios**: solo lee el mercado, calcula el precio
que pondría el repricer y guarda tus órdenes en la base de datos.

1. Copia `.env.example` como `.env` y rellena tus límites (`VENTA_PRECIO_MINIMO`,
   `COMPRA_PRECIO_MAXIMO`, `MI_APODO`). Las claves de Binance son opcionales al principio
   y deben ser **solo de lectura**.
2. Instala dependencias: `npm install`
3. Prueba rápida del mercado (no necesita base de datos ni claves): `npm run mercado`
4. Prueba de tus claves de Binance: `npm run ordenes`
5. Arranca la base de datos (Docker Desktop encendido): `docker compose up -d`
6. Arranca el bot: `npm start` (crea las tablas solo, y repite cada pocos segundos)
7. Abre el panel en el navegador: <http://localhost:4700> (se actualiza solo cada 5 s)

Otros comandos: `npm test` (pruebas), `npm run typecheck` (revisa tipos).

## Repricing real (Fase 2A)

Con la API Key de tu cuenta merchant, el bot lee tus anuncios y les ajusta el precio.
Todo se controla desde el panel:

- **Modo SIMULACIÓN** (por defecto): registra lo que haría, sin tocar Binance.
- **Modo REAL**: cambia el precio de verdad, pero solo en los anuncios con **Automático** encendido.
- **Pausa de emergencia**: el bot deja de cambiar precios; en modo REAL además pone tus anuncios fuera de línea.

Frenos de seguridad: nunca pasa tus límites (`VENTA_PRECIO_MINIMO`, `COMPRA_PRECIO_MAXIMO`),
espera `REPRICING_MIN_SEG_ENTRE_CAMBIOS` entre cambios y cada cambio es como mucho
`REPRICING_CAMBIO_MAX_PCT` %. Solo trabaja con anuncios de precio **fijo**.
Todos los cambios quedan registrados en la tabla `repricing_cambios`.

Endpoints usados (solo merchants): `/sapi/v1/c2c/agent/ads/listWithPagination`,
`getDetailByNo`, `update` y `updateStatus`.

## Estructura del código

```
src/
  config.ts                 configuración desde .env
  binance/mercado.ts        libro de anuncios público de Binance P2P
  binance/cliente.ts        API privada firmada (historial de órdenes)
  binance/firma.ts          firma HMAC-SHA256
  repricing/repricer.ts     cálculo del precio para quedar de primeros
  ordenes/estados.ts        estados de orden y transiciones permitidas
  db/                       conexión, migraciones y guardado
  tareas/                   ciclos de mercado y de órdenes
  cli/                      comandos de prueba
db/migrations/              tablas de PostgreSQL
test/                       pruebas
```

## Fases

1. Infraestructura y repricer (conexión Binance, base de datos)
2. Motor RPA bancario
3. Orquestador y colas
4. Panel admin y alertas de Telegram
5. Pruebas con montos mínimos y puesta en marcha

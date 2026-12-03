# PROJECT_CONTEXT · gymbox-dash (Delfina / GymBox)

> Índice del proyecto. **Este repo es público:** acá no van IDs, URLs de webhooks, credenciales, prompts ni datos de socios.
> Todo eso vive en `docs/`, que está en `.gitignore` y nunca se sube. Este archivo solo dice dónde buscar.
> Estado al **03/12/2026**.

## Qué es y para quién

- **Delfina** es la asistente IA de GymBox (gimnasio): contesta leads por **WhatsApp** e **Instagram**. Corre en n8n, usa Gemini y
  recibe y manda mensajes por ManyChat.
- **Este repo** es el dashboard de Delfina (React + Vite + Supabase), con login. Pestañas: Leads, Delfina, Quejas, Difusión y Armar
  difusión.
- Alrededor hay: detector de quejas con aviso por Telegram, reportes diario y semanal por Telegram, clasificador de respuestas de las
  difusiones y las difusiones mensuales a ex socios (no renovados).

## Quién es quién

| Quién | Rol |
|---|---|
| Beto | Dueño de GymBox. Pide cambios, manda los CSV de no renovados y socios. No se le manda nada sin OK de Nano. |
| Nano (Nahuel, Powerglide AI) | Arma y mantiene todo. Aprueba cada publicación en producción y cada difusión. |
| Recepción del gym | Recibe a los que vienen a la clase de prueba y a los ex socios que quieren volver. |

## Stack

- **Front:** React 19 + Vite + Tailwind 4 + Recharts (`src/`). Pestañas en `src/components/tabs/`, lógica en `src/lib/`.
- **Datos:** Supabase (proyecto de GymBox). El dashboard lee funciones y vistas que solo responden a los mails de `dashboard_acceso`.
- **Automatizaciones:** n8n (dos workflows de Delfina, uno por canal, más quejas, reportes y clasificador), ManyChat, Google Sheet de
  información del gym, Telegram.
- **Producción:** Vercel, conectado a GitHub: publica lo que entra en `main`; cada rama da un preview. Nunca desplegar desde la
  carpeta de trabajo (tiene archivos sueltos con datos).

## Mapa de docs (todo en `docs/`, local, no versionado)

| Archivo | Qué tiene |
|---|---|
| `docs/README.md` | Índice y resumen en 30 segundos. **Empezar acá.** |
| `docs/01-ecosistema.md` | Mapa de piezas, dónde vive cada una e IDs clave |
| `docs/02-n8n-workflows.md` | Los workflows de n8n nodo por nodo, versiones activas y rollback |
| `docs/03-manychat.md` | Cuenta de ManyChat: flows, custom fields, tags, limpiezas y Billing |
| `docs/04-audios.md` | Transcripción de audios |
| `docs/05-supabase-datos.md` | Tablas, vistas y SQL útil |
| `docs/06-runbook-ejecuciones.md` | Diagnóstico, cómo probar sin tocar clientes reales, cómo publicar y hacer rollback |
| `docs/08-pendientes.md` | Pendientes, bugs conocidos y mejoras |
| `docs/12-reportes-delfina.md` | Reportes de Telegram y tabla `envios` |
| `docs/14-propuesta-detector-quejas.md` | Detector de quejas (en producción) |
| `docs/17-dashboard-quejas-delfina.md` | Pestañas Quejas y Delfina, función `dashboard_metricas` |
| `docs/18` a `docs/23` | Difusiones a ex socios (octubre y noviembre), clasificador y pestaña Difusión por campaña |
| `docs/25-plan-difusion-mensual.md` | Plan y **runbook mensual** de la difusión a no renovados (segmentos A/B/C, control, medición) |
| `docs/prompts/` | Copia exacta de los prompts vigentes y anteriores |
| `docs/workflows/` | Exports JSON de los workflows, scripts de diff y set de prueba de quejas (`workflows/quejas/`) |
| `docs/supabase/` | SQL de cada cambio en la base, con vuelta atrás |
| `docs/difusion/` | Script local de armado de lista (referencia de paridad con `src/lib/difusionArmado.js`) |

Las reglas que no se pueden olvidar están en `CLAUDE.md` (sección "Reglas clave de Delfina").

## Estado al 03/12/2026

- Delfina en producción en los dos canales, con detector de quejas, debounce, anti-repetición y sin punto final en las burbujas.
- Precios nuevos desde el 02/11 en los dos prompts. La Promo Noviembre tenía que salir el 01/12: verificar que se sacó de los dos.
- Difusiones a ex socios: octubre (28/10) y noviembre (26/11, oferta hasta el 05/12). Desde el 30/11 la mensual se arma en la pestaña
  **Armar difusión** (en `main` desde el PR #8); la base ya está aplicada en producción.
- ManyChat en el tramo Pro 2.500: hay que estar debajo del tope antes del cobro del último día de cada mes.

## Pendientes principales

1. Hacer la carga única de octubre y noviembre en Armar difusión (paso 0 del runbook de `docs/25`), si todavía no se hizo.
2. Medir quién volvió de la difusión de noviembre con el CSV de socios de diciembre.
3. Borrar en ManyChat los no respondedores de la difusión 2 **después del 05/12**.
4. Armar la difusión de diciembre (fines de mes).
5. Reporte de Telegram con `dashboard_metricas`, arreglo de `LEAD_STATUS` con tilde en WhatsApp y el resto de `docs/08-pendientes.md`.

## Equipo de especialistas (`.claude/agents/`)

| Especialista | Para qué | Anota en |
|---|---|---|
| `n8n-delfina` | Cambiar o diagnosticar los workflows de n8n (Delfina, quejas, reportes, clasificador) | `docs/02-n8n-workflows.md`, `docs/08-pendientes.md` |
| `prompt-delfina` | Cambiar los prompts de WhatsApp e Instagram con paridad entre canales | `docs/prompts/`, `docs/02-n8n-workflows.md` |
| `qa-delfina` | Probar antes y después de publicar (runbook 06, set de quejas) | `docs/06-runbook-ejecuciones.md`, `docs/08-pendientes.md` |
| `tablero` | Cambios en el dashboard (`src/`) y sus funciones de Supabase | `docs/17-dashboard-quejas-delfina.md` o el doc de la pestaña |
| `difusiones` | Difusión mensual a no renovados: armar, cargar, medir | `docs/25-plan-difusion-mensual.md` |

# Odonto-Family

Sistema de gestión para la clínica dental Odonto-Family: agenda por doctor, pacientes, historia clínica con odontograma, caja y recordatorios por WhatsApp.

## Estado actual

| Parte | Estado |
|---|---|
| Inicio de sesión (roles) | Diseñado y funcionando |
| Odontograma interactivo | Diseñado y funcionando (guarda en la base de datos, con historial) |
| Inicio, agenda, pacientes, caja, recordatorios | Esqueleto funcional con datos reales, diseño básico |
| Notas de evolución y plan de tratamiento | Esqueleto funcional |
| Anamnesis, recetas, consentimientos | Pendiente: se arman con los formatos de cada doctor |
| Crear citas desde la agenda, facturación SUNAT, app móvil | Pendiente |

## Requisitos

- Node.js 20.12 o superior
- Docker Desktop (para la base de datos PostgreSQL)

## Primera vez

```bash
npm install                                  # instala todo (API y web)
cp apps/api/.env.example apps/api/.env       # configuración local
npm run db:up                                # levanta PostgreSQL en Docker (puerto 5433)
npm run setup                                # crea las tablas y carga datos de demostración
npm run dev                                  # API en :3000 y web en :5173
```

Abre <http://localhost:5173>.

Cuentas de demostración (contraseña `demo1234`):

| Correo | Rol |
|---|---|
| `admin@odontofamily.pe` | Administración (no atiende pacientes) |
| `doctora@odontofamily.pe` | Dra. Lucía Ramos |
| `doctor@odontofamily.pe` | Dr. Carlos Mendoza |
| `recepcion@odontofamily.pe` | Recepción (no edita el odontograma) |

El paciente con datos de ejemplo es **María Elena Quispe Huamán**.

¿Sin Docker? Instala PostgreSQL (`brew install postgresql@17`), crea una base y pon su dirección en `DATABASE_URL` dentro de `apps/api/.env`.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Levanta API y web con recarga automática |
| `npm run db:up` / `npm run db:down` | Enciende o apaga la base de datos |
| `npm run db:push` | Aplica a la base los cambios de `schema.ts` |
| `npm run db:seed` | **Borra todo** y recarga los datos de demostración |
| `npm run build` | Compila API y web para producción |
| `npm run db:studio -w apps/api` | Abre un visor de la base de datos |

## Arquitectura

```
odonto-family/
├── docker-compose.yml        PostgreSQL para desarrollo
├── apps/
│   ├── api/                  Backend: NestJS + Drizzle ORM + PostgreSQL
│   │   └── src/
│   │       ├── db/           schema.ts (tablas), seed.ts (datos demo)
│   │       ├── auth/         login, sesión JWT, guardia global y roles
│   │       ├── clinica/      sede (una sola), doctores, indicadores de inicio
│   │       ├── pacientes/    pacientes y consulta de DNI
│   │       ├── historia/     odontograma, notas de evolución, plan de tratamiento
│   │       ├── agenda/       citas, recordatorios y enlace público de confirmación
│   │       ├── caja/         ingresos y egresos
│   │       └── common/       validación (Zod), fechas en hora de Lima
│   └── web/                  Frontend: React + Vite + Tailwind + Motion
│       └── src/
│           ├── pages/        una pantalla por archivo
│           ├── features/odontograma/   modelo, diente, panel de pieza
│           ├── components/   layout, logo y piezas de interfaz
│           └── lib/          cliente de la API, sesión, formatos
```

Todo está en TypeScript. Más adelante, la app móvil (React Native) podrá reutilizar los tipos y el modelo del odontograma.

### Cómo funciona la seguridad

- Todas las rutas de la API piden sesión, salvo las marcadas con `@Publico()` (login y el enlace de confirmación de cita).
- `@Roles('admin', 'doctor')` limita una ruta por rol. El odontograma y las notas solo los edita el personal clínico; la caja, administración y recepción.
- Las contraseñas se guardan cifradas con bcrypt.
- Cada cambio del odontograma queda en `odontograma_historial` con usuario y fecha.

### Odontograma

- Numeración FDI: permanentes (11–48) y temporales (51–85).
- Cada pieza guarda sus cinco caras (`v`, `l`, `m`, `d`, `o`) y un estado de pieza completa (extracción, ausente, corona, endodoncia, implante).
- Rojo = pendiente; azul = realizado o existente.
- Atajos: teclas `1`–`9` cambian de herramienta; `Esc` vuelve a Seleccionar.

### Recordatorios por WhatsApp

El sistema arma el mensaje y un enlace `wa.me`. Al pulsar **Enviar** se abre WhatsApp con el texto listo y la persona lo envía. El mensaje lleva un enlace (`/c/<token>`) con el que el paciente confirma o pide reprogramar, y la agenda se actualiza sola.

### Verificación de DNI

Funciona con dos proveedores y se puede cambiar de uno a otro sin tocar código:

| Proveedor | Variable en `apps/api/.env` | Consultas al mes (por defecto) |
|---|---|---|
| Apis Perú (apisperu.com) | `APISPERU_TOKEN` | 1000 (`APISPERU_LIMITE_MENSUAL`) |
| Decolecta (decolecta.com) | `DECOLECTA_TOKEN` (también acepta el antiguo `DNI_API_TOKEN`) | 100 (`DECOLECTA_LIMITE_MENSUAL`) |

- En **Configuración** (solo administración) se elige el proveedor principal y se ve cuántas consultas lleva cada uno en el mes.
- Con **Respaldo automático**, si el principal no responde o llega a su límite mensual, se usa el otro.
- Los DNI ya consultados se guardan en `dni_cache` y no vuelven a gastar consultas.
- Si RENIEC no tiene un DNI, no se prueba con el otro proveedor: daría el mismo resultado y gastaría una consulta.
- Cada consulta queda registrada en `dni_consultas` (proveedor, resultado, usuario y fecha).
- Para agregar otro proveedor, súmalo en `apps/api/src/dni/proveedores.ts`.

## Antes de usarlo con pacientes reales

- Cambiar `JWT_SECRET` por una clave larga y aleatoria, y quitar los usuarios de demostración.
- Limitar los intentos de inicio de sesión.
- Servir todo por HTTPS y programar respaldos diarios de la base de datos.
- Registrar quién consulta cada historia clínica (hoy solo se registran los cambios del odontograma).
- Usar migraciones versionadas (`npm run db:generate -w apps/api`) en lugar de `db:push`.
- Revisar los requisitos de la Ley 29733 de protección de datos personales para datos de salud.

## Una sola sede

La clínica trabaja en una sola sede con dos doctores. La sede ya no aparece en la interfaz ni se elige al ingresar, pero la tabla `sedes` sigue en la base: si algún día abren otra sede, basta con crearla y volver a mostrar el selector.

# Cómo instalar el sistema a varios clientes

## La idea

**Un solo código y una copia por cliente.** Cada clínica tiene su propio servidor, su propia base de datos y su propio dominio (por ejemplo `odontofamily.tudominio.pe` y `sonrisas.tudominio.pe`). El código es el mismo para todos.

Lo que cambia de una clínica a otra **no está en el código**: se guarda en su base de datos y se edita desde el mismo sistema.

| Qué | Dónde se cambia |
|---|---|
| Nombre, dirección, teléfonos, horario | Configuración → Datos de la clínica |
| Logo, color, letra, frase | Configuración → Marca de la clínica |
| Doctores, usuarios, horarios de cada doctor | Configuración → Usuarios |
| Tratamientos y precios | Tratamientos |
| Claves de APIs (DNI), dominio | Variables de entorno del servidor (Railway) |

Así nunca hay que hacer "una versión distinta" para cada cliente: se instala la misma y se configura.

## 1. Poner el código en GitHub (una sola vez)

```bash
cd odonto-family
git init
git add .
git commit -m "Versión 1.0"
# crea un repositorio PRIVADO en github.com y luego:
git remote add origin https://github.com/TU_USUARIO/odonto-system.git
git push -u origin main
```

`main` es tu rama de trabajo: ahí haces las mejoras.

## 2. Una rama por cliente: así eliges a quién actualizar

Cada cliente se instala desde **su propia rama**:

```
main                    ← donde programas
clientes/odonto-family  ← lo que tiene instalado Odonto-Family
clientes/sonrisas       ← lo que tiene instalado Sonrisas
```

En Railway, el servidor de cada cliente sigue su rama. Cuando subes algo a esa rama, Railway lo instala solo en ese cliente.

**Actualizar a un cliente** (le llega todo lo nuevo de `main`):

```bash
git push origin main:clientes/odonto-family
```

**Actualizar a varios a la vez:**

```bash
for c in odonto-family sonrisas dentalcare; do git push origin main:clientes/$c; done
```

**Dejar a un cliente en la versión que tiene**: no le subas nada, y su rama se queda como está.

**Probar primero con uno** (lo recomendable):
1. Actualizas a un cliente de confianza.
2. Esperas unos días.
3. Si todo va bien, actualizas al resto.

**Volver atrás si algo falló:**

```bash
git push --force origin <commit-anterior>:clientes/odonto-family
```

Ponle un número a cada versión para saber qué tiene cada uno (`git tag v1.3 && git push --tags`). Anota en una tabla qué versión tiene cada cliente.

## 3. Instalar un cliente nuevo (Railway)

1. En Railway: **New Project → Deploy from GitHub** → tu repositorio, rama `clientes/<nombre>`.
2. Agrega una base de datos **PostgreSQL** al proyecto.
3. Configura las variables del servidor:
   - `DATABASE_URL`: la da Railway.
   - `JWT_SECRET`: una clave larga y distinta para cada cliente.
   - `WEB_URL`: el dominio del cliente, por ejemplo `https://sonrisas.tudominio.pe`.
   - `APISPERU_TOKEN` / `DECOLECTA_TOKEN`: si usa consulta de DNI.
4. Crea las tablas: `npm run db:push` (con la `DATABASE_URL` del cliente).
5. Crea el usuario administrador del cliente.
6. Entra como administrador y llena Configuración:
   - Datos de la clínica, horario y marca (logo y color).
   - Usuarios y tratamientos.
7. Conecta su dominio en Railway (Settings → Domains).

Cada cliente paga su propio hosting en Railway, como en el contrato.

## 4. Cambios en la base de datos al actualizar

Si una actualización agrega columnas o tablas, después de subirla hay que correr `npm run db:push` contra la base de ese cliente. Si no, pasa lo del error "column … does not exist".

Más adelante conviene cambiar a **migraciones** (`drizzle-kit generate` + `migrate`), que se aplican solas al desplegar. Así no te olvidas de ningún cliente.

## 5. Cuándo pasar a "un solo servidor para todos"

Con pocos clientes (hasta unos 15–20), una copia por cliente es lo más simple y seguro:
- Si uno falla, los demás siguen.
- Los datos de cada clínica están separados del todo.
- Cada uno paga su hosting.

Con muchos clientes conviene un solo servidor **multi-clínica**, con cada clínica separada por un identificador y su subdominio. Es un cambio grande en la base de datos y en los permisos: se hace cuando el volumen lo justifique.

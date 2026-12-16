# Auditoría de Odonto-Family · casos de prueba

Corre `npm run db:seed`: borra todo y carga estos casos. Las citas de "hoy" se crean a partir de la hora en que
corres el seed (si es muy tarde, pasan a mañana a las 9:00), así siempre se pueden atender.

Usuarios (contraseña `demo1234`):

| Usuario | Rol |
|---|---|
| doctora@odontofamily.pe | Dra. Lucía Ramos (doctora) |
| doctor@odontofamily.pe | Dr. Carlos Mendoza (doctor) |
| recepcion@odontofamily.pe | Ana Torres (recepción) |
| admin@odontofamily.pe | Patricia Salas (administradora, no atiende) |

Marca cada casilla cuando lo compruebes. Si algo falla, anota el caso y el paso (por ejemplo "C1 · paso 4").

---

## Pacientes nuevos (primera vez)

### N0 · Paciente que llega por primera vez, sin registro (lo creas tú)
Entra como **doctora**.
- [ ] 1. Inicio → **Nuevo paciente**. Escribe un DNI real: se llenan los nombres y el cursor salta a la fecha de nacimiento; la edad aparece al escribirla.
- [ ] 2. Abajo salen dos opciones: **Registrar y agendar** (pide celular y abre la agenda con el paciente elegido) y **Registrar y atender** (doctor) / **Registrar y llenar historia** (recepción), que abre su ficha en la historia corta.
- [ ] 3. Llena lo obligatorio y pulsa **Guardar y atender** → aparece la franja negra "Atención en curso" y te lleva a la pestaña **2 Odontograma**.
- [ ] 4. Marca algunas caries → **Guardar como inicial** → pasa a **3 Plan**.
- [ ] 5. **Generar plan sugerido** → aparecen los tratamientos → **Ir a Hoy**.
- [ ] 6. En **Hoy**: aviso de consentimiento general → **Preparar e imprimir** (sale el PDF A4 sin firmas).
- [ ] 7. Marca un procedimiento como **Hecho hoy**, escribe la evolución, haz una receta y cobra.
- [ ] 8. **Cerrar atención** → la franja queda gris "cerrada" y en la pestaña Atenciones aparece la sesión.
- [ ] 9. Repite con otro DNI **sin marcar nada** en el odontograma: el plan sale vacío, **Ir a Hoy**, y el formulario "¿Qué hiciste hoy?" ya viene abierto.

### N1 · Jorge Ccama — primera vez, agendado, recepción ya llenó la historia básica
- [ ] 1. Como **doctor** (Carlos): en Inicio, la línea del día lo muestra **confirmado**; pulsa **Atender**.
- [ ] 2. No pide historia: entra directo a **2 Odontograma** (Historia ya tiene check verde).
- [ ] 3. Termina los pasos 2 y 3. En Hoy, como **solo evaluación**: pulsa **Cobrar evaluación S/ 50** (o **Sin costo**); el plan queda para otro día.
- [ ] 4. Cobra la evaluación, cierra la atención. En Agenda, su cita pasa a **Atendida** y en su plan siguen los tratamientos pendientes para agendarlos.
- [ ] 5. En la Agenda, Camila sale con la etiqueta naranja **Sin historia**; Jorge no.

### N2 · Camila Ríos — primera vez, agendada, sin historia, menor de edad (16)
- [ ] 1. Como **doctora**: **Atender** desde la agenda → te pide primero la historia básica.
- [ ] 2. **Guardar y atender** → misma pantalla, franja de atención, paso 2.
- [ ] 3. Consentimiento: elige **Un familiar directo**, escribe nombre, DNI y parentesco → en el PDF sale marcado "FAMILIAR DIRECTO".
- [ ] 4. Recepción no debe poder llenar la parte clínica: entra como **recepción**, abre a Camila durante la atención → solo puede cobrar.

### N3 · Diego Salazar — registrado por recepción, sin historia y sin cita
- [ ] 1. Como **recepción**: Pacientes → Diego → llena la historia básica. Solo ve el botón **Lista para el doctor** (no puede abrir la atención).
- [ ] 2. Como **doctora**: abre a Diego → la historia ya tiene check verde → botón **Iniciar atención** arriba (o el aviso azul en Odontograma).
- [ ] 3. Al iniciarla aparecen la franja "Atención en curso", los pasos 2 y 3 y la pestaña Hoy.
- [ ] 4. Un doctor que llena la historia solo ve **Guardar y atender**.

---

## Pacientes que ya vinieron antes

### C1 · María Quispe — hoy, sesión 1 del plan (resinas 16 y 24) · alérgica a la penicilina
- [ ] 1. Como **doctora**: **Atender** desde Inicio o Agenda → entra directo a **Hoy** (sin pasos numerados).
- [ ] 2. Arriba de procedimientos salen las dos resinas "de esta cita" listas para **Hecho hoy**.
- [ ] 3. Odontograma: la pestaña **Inicial** muestra cómo llegó hace 8 días. Al marcar la resina, la 16 pasa a azul (restaurada).
- [ ] 4. Receta: la **Amoxicilina** sale tachada por alergia con el botón **Usar Clindamicina**.
- [ ] 5. Consentimientos: el general ya está firmado (no avisa). La exodoncia de la 48 es de la sesión 2: el aviso **no** debe salir hoy.
- [ ] 6. Plan: la sesión 2 (exodoncia + placa) está sin agendar → **Agendar esta sesión**; el aviso de consentimiento de exodoncia sí sale en la pestaña Consentimientos.
- [ ] 7. Cobrar "lo de hoy" (S/ 360), cerrar la atención.
- [ ] 8. PDF de la historia clínica completa (botón PDF arriba).

### C2 · José Mamani — hoy, endodoncia de la 36 · alérgico a AINEs · cuota vencida
- [ ] 1. Como **doctor** (Carlos): **Atender** → Hoy muestra la endodoncia de esta cita.
- [ ] 2. Aviso naranja: **falta consentimiento de Endodoncia** → Preparar e imprimir → luego **Ya firmó**; el aviso desaparece.
- [ ] 3. Receta: **Ibuprofeno**, Naproxeno y Ketorolaco salen bloqueados por alergia; sugiere Paracetamol.
- [ ] 4. Cobro: la **cuota 1 está vencida** (S/ 400); cobrarla la deja pagada.
- [ ] 5. Como **recepción**: Pacientes → José → la insignia "Debe S/ …" coincide con la cuenta.

---

## Agenda y estados de las citas

Entra como **recepción** (todo esto lo puede hacer también un doctor o la admin).

- [ ] **A1 · Luis Condori** (cita de hoy que ya pasó): ábrela → aparece **No asistió** → al marcarla queda gris y se oculta (botón "Ver canceladas / no vino").
- [ ] **A2 · Rosa Huanca** (mañana, pidió otra fecha): en la agenda de mañana sale en rojo "Pide otra fecha" con lo que escribió → **Reprogramar** → elige un hueco → queda **Pendiente** y el historial muestra "Reprogramada (antes: …)".
- [ ] **A3 · Valeria Choque** (cancelada hoy): "Ver canceladas" → ábrela → **Volver a activar** → queda pendiente en el mismo horario.
- [ ] **Cancelar** cualquier cita: pide motivo; sin motivo no deja. El historial guarda quién y por qué.
- [ ] **Paciente que llama y no está registrado**: Agenda → Nueva cita → busca su DNI → **Registrar paciente nuevo** → al registrarlo vuelve a la cita con él elegido.
- [ ] **Confirmar** por teléfono una pendiente (Camila): pasa a verde.
- [ ] **Recordatorios → Pasado mañana**: Pedro aparece sin avisar → **Abrir en WhatsApp** con el mensaje y el enlace de su cita.

### Enlace del paciente (abre el enlace de la cita en otra ventana o en el celular)
El enlace está en la vista previa del mensaje en **Recordatorios** (cópialo de ahí).
- [ ] **A4 · Ana Lucía** (mañana 8:30, confirmada, faltan menos de 24 h): no puede pedir cambio ni cancelar; dice "avísanos por WhatsApp".
- [ ] **A5 · Pedro** (pasado mañana): puede **Confirmar**, **Otra fecha** (elige "Por la tarde" + nota) y **Cancelar** (con motivo). Lo que pide aparece en la agenda de la clínica.
- [ ] Después de cancelar desde el enlace, el paciente **no** puede reactivarla.
- [ ] **Agregar a mi calendario** descarga el archivo .ics.

---

## Roles y permisos
- [ ] **Recepción**: no ve "Iniciar atención" ni puede marcar procedimientos; sí cobra, agenda, confirma y cancela.
- [ ] **Admin** (Patricia): Configuración → usuarios (crear, editar, cambiar clave) y datos de la clínica (WhatsApp para citas).
- [ ] **Doctor**: Tratamientos → editar precios, reglas de recomendación, medicamentos sugeridos y plantillas de consentimiento.
- [ ] **Mi perfil**: cada usuario cambia sus datos y su contraseña.

## Agenda visual
- [ ] Línea roja de la hora actual en la agenda de hoy; la página baja sola hasta ella.
- [ ] **Agendar cita**: clic en un hueco libre del doctor; no deja cruzar con otra cita.

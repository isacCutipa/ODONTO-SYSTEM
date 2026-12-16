import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, CircleCheck, ClipboardList, Save, ShieldCheck, Stethoscope } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Aviso, Boton, CLASE_CAMPO, Insignia } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cx, fechaLarga } from '../../lib/formato';
import type { Paciente } from '../../lib/tipos';

/** Antecedentes médicos de la ficha clínica (los mismos de la plantilla LaTeX). */
export const ANTECEDENTES = [
  ['hta', 'Hipertensión arterial'], ['diabetes', 'Diabetes'], ['cardio', 'Enfermedad cardiaca'],
  ['hepatitis', 'Hepatitis'], ['vih', 'VIH / ITS'], ['asma', 'Asma / enf. respiratoria'],
  ['epilepsia', 'Epilepsia / convulsiones'], ['coagulacion', 'Trastornos de coagulación'],
  ['anestesia', 'Reacción a anestesia'], ['alergias', 'Alergias'], ['medicacion', 'Medicación actual'],
  ['cirugias', 'Cirugías / hospitalización'], ['embarazo', 'Embarazo / lactancia'],
  ['fuma', 'Tabaco / alcohol'], ['bruxismo', 'Bruxismo / otros hábitos'],
] as const;
type ClaveAntecedente = (typeof ANTECEDENTES)[number][0];
interface Antecedente { si: boolean | null; detalle: string }

/** Lo mínimo que el doctor necesita saber antes de tocar al paciente. */
const ESENCIALES: { texto: string; claves: ClaveAntecedente[]; ayuda?: string }[] = [
  { texto: 'Alergias (medicamentos, látex, otros)', claves: ['alergias'] },
  { texto: 'Toma medicamentos (anticoagulantes u otros)', claves: ['medicacion'] },
  { texto: 'Problemas de coagulación o sangrado', claves: ['coagulacion'] },
  { texto: 'Presión alta, diabetes o enfermedad del corazón', claves: ['hta', 'diabetes', 'cardio'] },
  { texto: 'Reacción a la anestesia antes', claves: ['anestesia'] },
  { texto: 'Embarazo o lactancia', claves: ['embarazo'] },
];
const NOMBRE_CORTO: Partial<Record<ClaveAntecedente, string>> = { hta: 'Presión alta', diabetes: 'Diabetes', cardio: 'Corazón' };

/** Lo que se guarda en `pacientes.anamnesis` (JSON). Una sola historia por paciente. */
export interface Anamnesis {
  basicaEn?: string; basicaPor?: string;
  completadaEn?: string; completadaPor?: string;
  estadoCivil?: string; ocupacion?: string; seguro?: string; contactoEmergencia?: string; apoderado?: string; referido?: string;
  motivoConsulta?: string; enfermedadActual?: string;
  antecedentes?: Partial<Record<ClaveAntecedente, Antecedente>>;
  antOdontologicos?: string; cepillado?: string; hiloDental?: string; higieneOral?: string;
  vitales?: { presion?: string; fc?: string; fr?: string; temperatura?: string; peso?: string; talla?: string };
  examenExtraoral?: string; examenIntraoral?: string;
}

const an = (p: Paciente) => (p.anamnesis ?? {}) as Anamnesis;
export const historiaCompleta = (p: Paciente) => !!an(p).completadaEn;
/** Con la básica ya se puede atender. */
export const historiaBasica = (p: Paciente) => !!(an(p).basicaEn || an(p).completadaEn);

interface Filiacion { sexo: string; direccion: string; email: string }
export type Guardado = 'basica' | 'basica-y-atender' | 'completa' | 'cambios';

export function HistoriaClinica({ paciente, alGuardar }: { paciente: Paciente; alGuardar?: (como: Guardado) => void }) {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const inicial = an(paciente);
  const [h, setH] = useState<Anamnesis>(() => {
    const ant = { ...inicial.antecedentes };
    if (!ant.alergias && paciente.alergias) ant.alergias = { si: true, detalle: paciente.alergias };
    return { ...inicial, antecedentes: ant };
  });
  const [fil, setFil] = useState<Filiacion>({ sexo: paciente.sexo ?? '', direccion: paciente.direccion ?? '', email: paciente.email ?? '' });
  const [intento, setIntento] = useState(false);
  const [sistAbierto, setSistAbierto] = useState(false); // eligió "Sí" en presión/diabetes/corazón
  const basica = !!(inicial.basicaEn || inicial.completadaEn);
  const completada = !!inicial.completadaEn;

  const ant = (k: ClaveAntecedente): Antecedente => h.antecedentes?.[k] ?? { si: null, detalle: '' };
  const setAnt = (k: ClaveAntecedente, v: Partial<Antecedente>) =>
    setH((x) => ({ ...x, antecedentes: { ...x.antecedentes, [k]: { ...(x.antecedentes?.[k] ?? { si: null, detalle: '' }), ...v } } }));
  const texto = (k: keyof Anamnesis) => ({
    value: (h[k] as string | undefined) ?? '',
    onChange: (e: { target: { value: string } }) => setH((x) => ({ ...x, [k]: e.target.value })),
  });
  const vital = (k: keyof NonNullable<Anamnesis['vitales']>) => ({
    value: h.vitales?.[k] ?? '',
    onChange: (e: { target: { value: string } }) => setH((x) => ({ ...x, vitales: { ...x.vitales, [k]: e.target.value } })),
  });

  // Respuesta de una pregunta esencial (las que agrupan varias claves: "sí" si alguna es sí)
  const respuesta = (claves: ClaveAntecedente[]): boolean | null => {
    if (claves.some((k) => ant(k).si)) return true;
    if (claves.length > 1 && sistAbierto) return true;
    if (claves.every((k) => ant(k).si === false)) return false;
    return null;
  };
  const respondidaEsencial = (claves: ClaveAntecedente[]) =>
    claves.length > 1 ? claves.some((k) => ant(k).si) || claves.every((k) => ant(k).si === false) : ant(claves[0]).si !== null;

  const faltaMotivo = !h.motivoConsulta?.trim();
  const esencialesOk = ESENCIALES.filter((e) => respondidaEsencial(e.claves)).length;
  const basicaLista = !faltaMotivo && esencialesOk === ESENCIALES.length;
  const respondidos = ANTECEDENTES.filter(([k]) => ant(k).si !== null).length;
  const completaLista = basicaLista && respondidos === ANTECEDENTES.length;

  const guardar = useMutation({
    mutationFn: (como: Guardado | 'borrador') => {
      const ahora = new Date().toISOString();
      const anamnesis: Anamnesis = { ...h };
      if ((como === 'basica' || como === 'basica-y-atender') && !anamnesis.basicaEn) Object.assign(anamnesis, { basicaEn: ahora, basicaPor: usuario!.nombre });
      if (como === 'completa') Object.assign(anamnesis, { completadaEn: ahora, completadaPor: usuario!.nombre, basicaEn: anamnesis.basicaEn ?? ahora });
      const alergia = ant('alergias');
      return api<Paciente>(`/pacientes/${paciente.id}`, {
        method: 'PATCH',
        body: {
          anamnesis, sexo: fil.sexo || null, direccion: fil.direccion || null, email: fil.email || null,
          alergias: alergia.si ? alergia.detalle.trim() || 'Sí (sin detalle)' : alergia.si === false ? null : paciente.alergias,
        },
      });
    },
    onSuccess: (p, como) => {
      cliente.setQueryData(['paciente', paciente.id], p);
      cliente.invalidateQueries({ queryKey: ['pacientes'] });
      if (como !== 'borrador') alGuardar?.(como);
    },
  });
  const intentar = (como: Guardado, valido: boolean) => { setIntento(true); if (valido) guardar.mutate(como); };
  const error = guardar.error as ApiError | null;

  const sec = {
    datos: !!(fil.sexo || h.ocupacion || h.estadoCivil || fil.direccion || h.seguro || h.contactoEmergencia),
    odonto: !!(h.antOdontologicos || h.cepillado || h.hiloDental || h.higieneOral),
    examen: !!(Object.values(h.vitales ?? {}).some(Boolean) || h.examenExtraoral || h.examenIntraoral),
  };

  return (
    <div className="space-y-4 pb-24">
      {completada ? (
        <Banner tono="ok" icono={<CircleCheck className="size-5" />} titulo="Historia clínica completa">
          Completada el {fechaLarga(inicial.completadaEn!)}{inicial.completadaPor && ` por ${inicial.completadaPor}`}. Puedes actualizarla cuando cambie algo.
        </Banner>
      ) : basica ? (
        <Banner tono="info" icono={<ShieldCheck className="size-5" />} titulo="Historia básica lista: ya se puede atender">
          Lo demás se puede completar al final de la cita o en la próxima visita. Abre cada sección para llenarla.
        </Banner>
      ) : (
        <Banner tono="brand" icono={<ClipboardList className="size-5" />} titulo="Primero, lo esencial">
          Solo el motivo y 6 preguntas de seguridad para poder atender. El resto queda plegado para después.
        </Banner>
      )}

      {/* ── Lo esencial ── */}
      <section className={cx('rounded-3xl vidrio p-5', basica ? 'border-line' : 'border-brand/40 ring-4 ring-brand/5')}>
        <header className="mb-3 flex items-center gap-3">
          <span className="grid size-8 place-items-center rounded-lg bg-brand text-white"><ShieldCheck className="size-4" /></span>
          <h3 className="flex-1 text-base font-bold">Antes de atender</h3>
          <Insignia tono={basicaLista ? 'ok' : 'warn'}>{esencialesOk + (faltaMotivo ? 0 : 1)} de {ESENCIALES.length + 1}</Insignia>
        </header>
        <Area etiqueta="Motivo de consulta *" placeholder="En palabras del paciente: dolor en muela de abajo a la derecha…" filas={2}
          error={intento && faltaMotivo ? 'Escribe el motivo de consulta' : undefined} {...texto('motivoConsulta')} />
        <div className="mt-3">
          {ESENCIALES.map((e) => {
            const r = respuesta(e.claves);
            const grupo = e.claves.length > 1;
            return (
              <div key={e.texto} className={cx('border-t border-line py-2.5', intento && !respondidaEsencial(e.claves) && 'rounded-lg bg-warn-soft/60 px-2')}>
                <div className="flex items-center gap-3">
                  <span className={cx('flex-1 text-sm', r ? 'font-bold text-danger' : 'font-medium')}>{e.texto}</span>
                  <SiNo valor={r} onChange={(v) => {
                    if (grupo) { setSistAbierto(v); if (!v) e.claves.forEach((k) => setAnt(k, { si: false })); }
                    else setAnt(e.claves[0], { si: v });
                  }} />
                </div>
                <AnimatePresence initial={false}>
                  {r && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      {grupo && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {e.claves.map((k) => (
                            <button key={k} type="button" onClick={() => setAnt(k, { si: !ant(k).si })}
                              className={cx('rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset', ant(k).si ? 'bg-danger text-white ring-danger' : 'bg-white text-muted ring-line')}>
                              {NOMBRE_CORTO[k]}
                            </button>
                          ))}
                          <span className="self-center text-xs text-muted">Marca cuál o cuáles</span>
                        </div>
                      )}
                      <input value={ant(e.claves.find((k) => ant(k).si) ?? e.claves[0]).detalle}
                        onChange={(ev) => e.claves.forEach((k) => (grupo ? ant(k).si : true) && setAnt(k, { detalle: ev.target.value }))}
                        placeholder="¿Cuál? ¿desde cuándo? ¿qué toma?" className={cx(CLASE_CAMPO, 'mt-2 py-2')} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Para completar después ── */}
      <p className="pt-2 text-[13px] font-semibold text-muted">{completada ? 'Historia completa' : 'Completar después'}</p>

      <Plegable titulo="Datos personales" estado={sec.datos ? 'Con datos' : 'Pendiente'} ok={sec.datos}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Elegir etiqueta="Sexo" value={fil.sexo} onChange={(v) => setFil({ ...fil, sexo: v })} opciones={['Femenino', 'Masculino']} />
          <Elegir etiqueta="Estado civil" value={h.estadoCivil ?? ''} onChange={(v) => setH({ ...h, estadoCivil: v })}
            opciones={['Soltero(a)', 'Casado(a)', 'Conviviente', 'Divorciado(a)', 'Viudo(a)']} />
          <Texto etiqueta="Ocupación" {...texto('ocupacion')} />
          <Texto etiqueta="Dirección" value={fil.direccion} onChange={(e) => setFil({ ...fil, direccion: e.target.value })} />
          <Texto etiqueta="Correo electrónico" type="email" value={fil.email} onChange={(e) => setFil({ ...fil, email: e.target.value })} />
          <Texto etiqueta="Seguro" placeholder="SIS, EsSalud, EPS, ninguno" {...texto('seguro')} />
          <Texto etiqueta="Contacto de emergencia" placeholder="Nombre, parentesco y teléfono" {...texto('contactoEmergencia')} />
          <Texto etiqueta="Apoderado (si es menor)" {...texto('apoderado')} />
          <Texto etiqueta="¿Cómo nos conoció?" placeholder="Referido por, redes, pasaba por aquí…" {...texto('referido')} />
        </div>
      </Plegable>

      <Plegable titulo="Enfermedad actual y antecedentes médicos" estado={`${respondidos} de ${ANTECEDENTES.length}`} ok={respondidos === ANTECEDENTES.length}
        resaltar={intento && basica && respondidos < ANTECEDENTES.length}>
        <Area etiqueta="Enfermedad actual" placeholder="Tiempo, forma de inicio, curso, síntomas" filas={2} {...texto('enfermedadActual')} />
        <div className="mt-3 grid gap-x-8 lg:grid-cols-2">
          {ANTECEDENTES.map(([k, nombre]) => {
            const a = ant(k);
            return (
              <div key={k} className={cx('border-b border-line py-2.5', intento && basica && a.si === null && 'rounded-lg bg-warn-soft/60 px-2')}>
                <div className="flex items-center gap-3">
                  <span className={cx('flex-1 text-sm', a.si ? 'font-bold text-danger' : 'font-medium')}>{nombre}</span>
                  <SiNo valor={a.si} onChange={(v) => setAnt(k, { si: v })} />
                </div>
                {a.si && (
                  <input value={a.detalle} onChange={(e) => setAnt(k, { detalle: e.target.value })} placeholder="Detalle: cuál, desde cuándo, tratamiento…"
                    className={cx(CLASE_CAMPO, 'mt-2 py-2')} />
                )}
              </div>
            );
          })}
        </div>
      </Plegable>

      <Plegable titulo="Antecedentes odontológicos e higiene oral" estado={sec.odonto ? 'Con datos' : 'Pendiente'} ok={sec.odonto}>
        <div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <Texto etiqueta="Tratamientos previos, última visita" {...texto('antOdontologicos')} />
          <Elegir etiqueta="Cepillado" value={h.cepillado ?? ''} onChange={(v) => setH({ ...h, cepillado: v })} opciones={['1 vez al día', '2 veces al día', '3 o más']} />
          <Elegir etiqueta="Hilo dental" value={h.hiloDental ?? ''} onChange={(v) => setH({ ...h, hiloDental: v })} opciones={['Nunca', 'A veces', 'Diario']} />
          <Elegir etiqueta="Higiene oral" value={h.higieneOral ?? ''} onChange={(v) => setH({ ...h, higieneOral: v })} opciones={['Buena', 'Regular', 'Mala']} />
        </div>
      </Plegable>

      <Plegable titulo="Examen clínico" estado={sec.examen ? 'Con datos' : 'Pendiente'} ok={sec.examen}>
        <div className="grid grid-cols-3 gap-3 lg:grid-cols-6">
          <Texto etiqueta="Presión arterial" placeholder="120/80" {...vital('presion')} />
          <Texto etiqueta="Frec. cardiaca" placeholder="lpm" {...vital('fc')} />
          <Texto etiqueta="Frec. respiratoria" placeholder="rpm" {...vital('fr')} />
          <Texto etiqueta="Temperatura" placeholder="°C" {...vital('temperatura')} />
          <Texto etiqueta="Peso" placeholder="kg" {...vital('peso')} />
          <Texto etiqueta="Talla" placeholder="m" {...vital('talla')} />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <Area etiqueta="Examen extraoral" placeholder="Cara, ATM, ganglios, labios" {...texto('examenExtraoral')} />
          <Area etiqueta="Examen intraoral" placeholder="Encía, mucosas, lengua, paladar, oclusión" {...texto('examenIntraoral')} />
        </div>
      </Plegable>

      {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}

      {/* ── Barra fija ── */}
      <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/95 px-5 py-3 shadow-lg backdrop-blur">
        <div className="min-w-0 flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-canvas">
            <motion.div className={cx('h-full rounded-full', basica ? 'bg-ok' : 'bg-brand')} animate={{
              width: `${basica ? (respondidos / ANTECEDENTES.length) * 100 : ((esencialesOk + (faltaMotivo ? 0 : 1)) / (ESENCIALES.length + 1)) * 100}%`,
            }} />
          </div>
          <p className="mt-1.5 truncate text-xs font-medium text-muted">
            {!basica
              ? basicaLista ? 'Lo esencial está listo.' : `Falta: ${[faltaMotivo && 'motivo de consulta', esencialesOk < ESENCIALES.length && `${ESENCIALES.length - esencialesOk} pregunta${ESENCIALES.length - esencialesOk === 1 ? '' : 's'}`].filter(Boolean).join(' y ')}`
              : completada ? 'Historia completa.' : `Para completarla faltan ${ANTECEDENTES.length - respondidos} antecedentes.`}
            {guardar.isSuccess && !guardar.isPending && ' · Guardado'}
          </p>
        </div>
        {!basica ? (
          <>
            {/* Un solo botón por rol: el doctor la guarda y atiende; recepción la deja lista para el doctor */}
            {usuario!.esDoctor ? (
              <Boton cargando={guardar.isPending && guardar.variables === 'basica-y-atender'} onClick={() => intentar('basica-y-atender', basicaLista)}>
                <Stethoscope className="size-4" /> Guardar y atender
              </Boton>
            ) : (
              <Boton cargando={guardar.isPending && guardar.variables === 'basica'} onClick={() => intentar('basica', basicaLista)}>
                <CircleCheck className="size-4" /> Lista para el doctor
              </Boton>
            )}
          </>
        ) : (
          <>
            <Boton variante={completada ? 'primario' : 'secundario'} cargando={guardar.isPending && guardar.variables === 'cambios'} onClick={() => guardar.mutate('cambios')}>
              <Save className="size-4" /> Guardar cambios
            </Boton>
            {!completada && (
              <Boton cargando={guardar.isPending && guardar.variables === 'completa'} onClick={() => intentar('completa', completaLista)}>
                <CircleCheck className="size-4" /> Marcar como completa
              </Boton>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Banner({ tono, icono, titulo, children }: { tono: 'ok' | 'info' | 'brand'; icono: ReactNode; titulo: string; children: ReactNode }) {
  const c = { ok: 'bg-ok-soft text-ok', info: 'bg-info-soft text-info', brand: 'border border-brand/30 bg-brand-soft text-brand' }[tono];
  return (
    <div className={cx('flex items-center gap-3 rounded-3xl px-5 py-3.5', c)}>
      {icono}
      <div><p className="text-sm font-bold">{titulo}</p><p className="text-[13px] text-muted">{children}</p></div>
    </div>
  );
}

function Plegable({ titulo, estado, ok, resaltar, children }: { titulo: string; estado: string; ok: boolean; resaltar?: boolean; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <section className={cx('overflow-hidden rounded-3xl vidrio', resaltar ? 'border-warn' : 'border-line')}>
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-canvas/60">
        <motion.span animate={{ rotate: abierto ? 90 : 0 }}><ChevronRight className="size-4 text-muted" /></motion.span>
        <span className="flex-1 text-[15px] font-bold">{titulo}</span>
        <Insignia tono={ok ? 'ok' : 'neutro'}>{estado}</Insignia>
      </button>
      <AnimatePresence initial={false}>
        {abierto && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }}>
            <div className="border-t border-line px-5 py-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function SiNo({ valor, onChange }: { valor: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="flex gap-0.5 rounded-[9px] bg-canvas p-0.5">
      {([[true, 'Sí'], [false, 'No']] as const).map(([v, t]) => (
        <button key={t} type="button" onClick={() => onChange(v)}
          className={cx('rounded-[7px] px-3.5 py-1 text-xs font-bold transition',
            valor === v ? (v ? 'bg-danger text-white' : 'bg-white text-ink shadow-sm') : 'text-muted hover:text-ink')}>
          {t}
        </button>
      ))}
    </div>
  );
}

type PropsTexto = { etiqueta: string; value: string; onChange: (e: { target: { value: string } }) => void; placeholder?: string; type?: string };
function Texto({ etiqueta, ...resto }: PropsTexto) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <input {...resto} className={CLASE_CAMPO} />
    </label>
  );
}
function Area({ etiqueta, error, filas = 3, ...resto }: PropsTexto & { error?: string; filas?: number }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <textarea rows={filas} {...resto} className={cx(CLASE_CAMPO, 'resize-y', error && 'border-danger')} />
      {error && <span className="mt-1 block text-xs font-medium text-danger">{error}</span>}
    </label>
  );
}
function Elegir({ etiqueta, value, onChange, opciones }: { etiqueta: string; value: string; onChange: (v: string) => void; opciones: string[] }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-semibold">{etiqueta}</span>
      <div className="flex flex-wrap gap-1.5">
        {opciones.map((o) => (
          <button key={o} type="button" onClick={() => onChange(value === o ? '' : o)}
            className={cx('rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition',
              value === o ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line hover:text-ink')}>
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

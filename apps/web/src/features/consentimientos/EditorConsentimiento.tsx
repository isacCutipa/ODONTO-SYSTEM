import type { TipoDocumento } from '../../lib/tipos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { AlertTriangle, Check, ChevronDown, FileSignature, Plus, Printer, ShieldCheck, Sparkles, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Boton, CLASE_CAMPO, Portal } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { cx } from '../../lib/formato';
import type { Consentimiento, PlantillaConsentimiento } from '../../lib/tipos';
import { HojaConsentimiento } from './HojaConsentimiento';
import { procedimientoCon, RIESGO, type ItemConProcedimiento } from './modelo';

const PARENTESCOS = ['Madre', 'Padre', 'Hijo(a)', 'Cónyuge', 'Hermano(a)', 'Apoderado(a)'];

export interface PacienteConsentimiento {
  id: number; nombres: string; apellidos: string; dni: string | null; tipoDocumento?: TipoDocumento; fechaNacimiento: string | null;
  telefono: string | null; email?: string | null; direccion?: string | null;
}

/**
 * Preparar un consentimiento: se elige la plantilla (la sugerida va primero), se completa lo que falte
 * y se firma en la pantalla, o se imprime para firmarlo en papel con huella.
 */
export function EditorConsentimiento({ paciente, items = [], plantillaInicial, sugeridas = [], cerrar, alGuardar }: {
  paciente: PacienteConsentimiento;
  /** Tratamientos del plan o de la sesión: sirven para nombrar el procedimiento y las piezas. */
  items?: ItemConProcedimiento[];
  plantillaInicial?: number | null;
  /** Plantillas que faltan firmar (se destacan). */
  sugeridas?: number[];
  cerrar: () => void;
  alGuardar: (c: Consentimiento, imprimir: boolean) => void;
}) {
  const { usuario } = useAuth();
  const plantillas = useQuery(consultas.plantillasConsentimiento());
  const doctores = useQuery(consultas.doctores());
  const clinica = useQuery(consultas.clinica());
  const perfil = useQuery(consultas.perfil());
  // Datos completos (domicilio, correo) para que la hoja salga llena
  const completo = useQuery(consultas.paciente(paciente.id));
  const datosPaciente = { ...paciente, ...(completo.data ?? {}) };

  const activas = (plantillas.data ?? []).filter((p) => p.activo)
    .sort((a, b) => Number(sugeridas.includes(b.id)) - Number(sugeridas.includes(a.id)));
  const [plantillaId, setPlantillaId] = useState<number | null>(plantillaInicial ?? null);
  const plantilla = activas.find((p) => p.id === plantillaId) ?? null;

  const [familiar, setFamiliar] = useState(false);
  const [rep, setRep] = useState({ nombre: '', dni: '', parentesco: '' });
  const [doctorId, setDoctorId] = useState<number | null>(usuario!.esDoctor ? usuario!.id : null);
  const [diagnostico, setDiagnostico] = useState('');
  const [procedimiento, setProcedimiento] = useState('');
  const [riesgos, setRiesgos] = useState<string[]>([]);
  const [nuevoRiesgo, setNuevoRiesgo] = useState('');
  const [texto, setTexto] = useState('');
  const [verTexto, setVerTexto] = useState(false);
  const [error, setError] = useState('');

  // Al elegir una plantilla se rellena todo con lo suyo (y con las piezas del plan)
  const elegir = (p: PlantillaConsentimiento) => {
    setPlantillaId(p.id);
    const motivos = items.filter((i) => i.procedimientoId && p.procedimientoIds.includes(i.procedimientoId));
    setProcedimiento(procedimientoCon(p, motivos));
    setRiesgos(p.riesgos);
    setTexto(p.texto);
    setError('');
  };
  // Plantilla inicial (o la primera sugerida): se aplica una sola vez, en cuanto llegan las plantillas
  const iniciado = useRef(false);
  useEffect(() => {
    if (iniciado.current || !activas.length) return;
    iniciado.current = true;
    elegir(activas.find((p) => p.id === plantillaInicial) ?? activas[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activas.length]);

  const doctorElegido = doctores.data?.find((d) => d.id === doctorId);
  const doctor = usuario!.esDoctor && doctorId === usuario!.id
    ? { nombre: usuario!.nombre, especialidad: perfil.data?.especialidad ?? usuario!.especialidad, cop: perfil.data?.cop ?? usuario!.cop ?? null }
    : doctorElegido ?? { nombre: 'Doctor(a)', especialidad: null, cop: null };

  const guardar = useMutation({
    mutationFn: () => api<Consentimiento>('/consentimientos', {
      body: {
        pacienteId: paciente.id, plantillaId: plantilla?.id ?? null, doctorId,
        titulo: plantilla?.tipo === 'general' ? 'Consentimiento general' : plantilla?.nombre ?? 'Consentimiento',
        tipo: plantilla?.tipo ?? 'especifico', riesgo: plantilla?.riesgo ?? 'medio',
        diagnostico, procedimiento, riesgos, texto,
        representante: familiar ? rep : null,
      },
    }),
    onSuccess: (c) => alGuardar(c, true),
  });
  const err = guardar.error as ApiError | null;

  const intentar = () => {
    if (!plantilla) return setError('Elige una plantilla');
    if (!doctorId) return setError('Elige el doctor que informa al paciente');
    if (familiar && rep.nombre.trim().length < 3) return setError('Escribe el nombre del familiar que firma');
    setError('');
    guardar.mutate();
  };

  const agregarRiesgo = () => {
    const r = nuevoRiesgo.trim();
    if (r.length < 2) return;
    setRiesgos((x) => (x.includes(r) ? x : [...x, r]));
    setNuevoRiesgo('');
  };
  const todosLosRiesgos = [...new Set([...(plantilla?.riesgos ?? []), ...riesgos])];

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 bg-ink/40 p-3 backdrop-blur-[3px] md:p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <motion.div initial={{ y: 16, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }}
          className="mx-auto grid h-full max-w-7xl grid-cols-1 overflow-hidden rounded-[30px] bg-canvas shadow-2xl lg:grid-cols-[480px_minmax(0,1fr)]">

          {/* ── Izquierda: preparar ── */}
          <div className="flex min-h-0 flex-col bg-white">
            <header className="flex items-center gap-3 border-b border-line px-6 py-4">
              <span className="grid size-10 place-items-center rounded-full bg-ink text-white"><FileSignature className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold tracking-[-0.02em]">Consentimiento informado</h2>
                <p className="truncate text-xs text-muted">{paciente.nombres} {paciente.apellidos}</p>
              </div>
              <button onClick={cerrar} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full text-muted hover:bg-canvas"><X className="size-5" /></button>
            </header>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {plantillas.isSuccess && !activas.length ? <PlantillasVacias /> : (
                <section>
                  <p className="mb-2 text-[13px] font-semibold">¿Qué consentimiento?</p>
                  <div className="grid grid-cols-2 gap-2">
                    {activas.map((p) => {
                      const on = p.id === plantillaId;
                      const falta = sugeridas.includes(p.id);
                      return (
                        <motion.button key={p.id} type="button" whileTap={{ scale: 0.97 }} onClick={() => elegir(p)}
                          className={cx('relative rounded-2xl p-3 text-left ring-1 transition',
                            on ? 'bg-brand-soft ring-2 ring-brand' : 'bg-white ring-line hover:ring-brand/50')}>
                          <span className="flex items-center gap-1.5">
                            {p.tipo === 'general' ? <ShieldCheck className="size-4 text-brand" /> : <AlertTriangle className={cx('size-4', p.riesgo === 'alto' ? 'text-danger' : p.riesgo === 'medio' ? 'text-warn' : 'text-ok')} />}
                            <span className="pr-4 text-[13px] font-bold leading-tight">{p.nombre}</span>
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-1">
                            <span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-semibold', RIESGO[p.riesgo].clase)}>{RIESGO[p.riesgo].texto}</span>
                            {falta && <span className="rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-semibold text-white">Falta firmar</span>}
                          </span>
                          {on && <Check className="absolute right-2.5 top-2.5 size-4 text-brand" strokeWidth={3} />}
                        </motion.button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Quién firma */}
              <section>
                <p className="mb-2 text-[13px] font-semibold">¿Quién firma?</p>
                <div className="grid grid-cols-2 gap-1 rounded-full bg-canvas p-1">
                  {[false, true].map((f) => (
                    <button key={String(f)} type="button" onClick={() => setFamiliar(f)}
                      className={cx('rounded-full py-2 text-[13px] font-semibold transition', familiar === f ? 'bg-white text-ink shadow-sm' : 'text-muted')}>
                      {f ? 'Un familiar directo' : 'El paciente'}
                    </button>
                  ))}
                </div>
                {familiar && (
                  <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 space-y-2.5 rounded-2xl bg-canvas/70 p-3">
                    <p className="flex items-center gap-1.5 text-[11.5px] text-muted"><Users className="size-3.5" /> Para menores de edad o cuando el paciente no puede firmar</p>
                    <input value={rep.nombre} onChange={(e) => setRep({ ...rep, nombre: e.target.value })} placeholder="Nombre completo del familiar" className={CLASE_CAMPO} />
                    <input value={rep.dni} onChange={(e) => setRep({ ...rep, dni: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="DNI" inputMode="numeric" className={CLASE_CAMPO} />
                    <div className="flex flex-wrap gap-1.5">
                      {PARENTESCOS.map((p) => (
                        <button key={p} type="button" onClick={() => setRep({ ...rep, parentesco: p })}
                          className={cx('rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset', rep.parentesco === p ? 'bg-brand text-white ring-brand' : 'bg-white text-muted ring-line')}>{p}</button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </section>

              {!usuario!.esDoctor && (
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-semibold">Doctor que informa</span>
                  <select value={doctorId ?? ''} onChange={(e) => setDoctorId(Number(e.target.value) || null)} className={CLASE_CAMPO}>
                    <option value="">Elige…</option>
                    {doctores.data?.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </label>
              )}

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Diagnóstico <span className="font-normal text-muted">(si lo dejas vacío, queda la línea para escribirlo a mano)</span></span>
                <input value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} placeholder="Pericoronaritis de pieza 48" className={CLASE_CAMPO} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[13px] font-semibold">Procedimiento propuesto</span>
                <input value={procedimiento} onChange={(e) => setProcedimiento(e.target.value)} className={CLASE_CAMPO} />
              </label>

              {/* Riesgos */}
              <section className="rounded-3xl bg-canvas/70 p-4">
                <p className="text-[13px] font-semibold">Riesgos explicados</p>
                <p className="mb-2.5 text-[11.5px] text-muted">Toca para quitar o volver a poner. Explícaselos al paciente antes de firmar.</p>
                <div className="space-y-1.5">
                  {todosLosRiesgos.map((r) => {
                    const on = riesgos.includes(r);
                    return (
                      <button key={r} type="button" onClick={() => setRiesgos((x) => (on ? x.filter((y) => y !== r) : [...x, r]))}
                        className={cx('flex w-full items-start gap-2.5 rounded-2xl px-3 py-2 text-left text-[12.5px] ring-1 transition',
                          on ? 'bg-white ring-line' : 'bg-transparent text-subtle line-through ring-transparent')}>
                        <span className={cx('mt-0.5 grid size-4 shrink-0 place-items-center rounded-md', on ? 'bg-brand text-white' : 'ring-1 ring-line')}>
                          {on && <Check className="size-3" strokeWidth={3} />}
                        </span>
                        {r}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input value={nuevoRiesgo} onChange={(e) => setNuevoRiesgo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), agregarRiesgo())}
                    placeholder="Otro riesgo para este paciente…" className={cx(CLASE_CAMPO, 'py-2 text-[13px]')} />
                  <Boton chico variante="secundario" onClick={agregarRiesgo}><Plus className="size-3.5" /></Boton>
                </div>
              </section>

              <section>
                <button type="button" onClick={() => setVerTexto((v) => !v)} className="flex w-full items-center justify-between text-[13px] font-semibold">
                  Texto legal del documento
                  <ChevronDown className={cx('size-4 text-muted transition', verTexto && 'rotate-180')} />
                </button>
                {verTexto && (
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={10}
                    className={cx(CLASE_CAMPO, 'mt-2 text-[12.5px] leading-relaxed')} />
                )}
                {verTexto && <p className="mt-1 text-[11px] text-muted">Separa los párrafos con una línea en blanco. Este cambio es solo para este paciente; el texto base se edita en Tratamientos → Consentimientos.</p>}
              </section>

              <p className="flex items-start gap-2 rounded-2xl bg-canvas/70 px-4 py-3 text-[12px] text-muted">
                <Printer className="mt-0.5 size-4 shrink-0" />
                Se imprime sin firmas: el paciente firma y pone su huella a mano, y el doctor firma y sella. Luego marcas “Ya firmó” en la ficha (y si quieres, le tomas una foto).
              </p>
            </div>

            <footer className="border-t border-line px-6 py-4">
              {(error || err) && <p className="mb-2.5 text-[12.5px] font-semibold text-danger">{error || err?.message}</p>}
              <div className="flex items-center gap-2">
                <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
                <Boton className="flex-1 whitespace-nowrap" cargando={guardar.isPending} onClick={intentar}>
                  <Printer className="size-4" /> Guardar e imprimir
                </Boton>
              </div>
            </footer>
          </div>

          {/* ── Derecha: así sale ── */}
          <div className="hidden min-h-0 overflow-y-auto px-8 py-6 lg:block">
            <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">Vista previa · A4</p>
            <HojaConsentimiento className="mx-auto min-h-[280mm] max-w-[210mm] rounded-[20px] px-12 py-10 shadow-[0_30px_60px_-30px_rgba(20,30,80,0.35)] ring-1 ring-line" d={{
              fecha: new Date().toISOString(),
              titulo: plantilla?.nombre ?? 'Consentimiento', tipo: plantilla?.tipo ?? 'especifico', riesgo: plantilla?.riesgo ?? 'medio',
              clinica: clinica.data ?? null, doctor, paciente: datosPaciente,
              representante: familiar ? rep : null, diagnostico, procedimiento, riesgos, texto, firma: null,
            }} />
          </div>
        </motion.div>
      </motion.div>
    </Portal>
  );
}

/** Si no hay plantillas (base nueva), se cargan las básicas con un clic. */
export function PlantillasVacias() {
  const cliente = useQueryClient();
  const cargar = useMutation({
    mutationFn: () => api<{ agregadas: number }>('/consentimientos/plantillas/basicas', { method: 'POST' }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['plantillas-consentimiento'] }),
  });
  return (
    <section className="rounded-3xl border border-dashed border-brand/40 bg-brand-soft/50 p-5 text-center">
      <FileSignature className="mx-auto size-7 text-brand" />
      <p className="mt-2 text-sm font-bold">Aún no hay plantillas de consentimiento</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-muted">Carga la general y las de exodoncia, endodoncia, implante y blanqueamiento, ya vinculadas a tus tratamientos. Luego puedes editarlas en Tratamientos → Consentimientos.</p>
      <Boton chico className="mt-3" cargando={cargar.isPending} onClick={() => cargar.mutate()}><Sparkles className="size-3.5" /> Cargar plantillas</Boton>
      {cargar.error && <p className="mt-2 text-xs text-danger">{cargar.error.message}</p>}
    </section>
  );
}

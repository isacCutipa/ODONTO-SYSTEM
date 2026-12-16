import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CalendarPlus, Check, ChevronRight, FileDown, ClipboardList, Phone, Stethoscope, TriangleAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Pagina } from '../components/Layout';
import { Avatar, Aviso, Boton, Cargando, CLASE_CAMPO, Insignia, Tarjeta, Vacio } from '../components/ui';
import { HistoriaClinica, historiaBasica, historiaCompleta } from '../features/historia/HistoriaClinica';
import { Odontograma } from '../features/odontograma/Odontograma';
import { PlanTratamiento } from '../features/plan/PlanTratamiento';
import { CuentaPaciente, estadoCuenta, MiniCuenta } from '../features/cuenta/CuentaPaciente';
import { PasoInicial, PasoPlan, usePrimeraVisita } from '../features/odontograma/PrimeraVisita';
import { BarraAtencion, PanelHoy, useAtencion } from './Atencion';
import { ListaRecetas } from '../features/recetas/ListaRecetas';
import { ListaConsentimientos } from '../features/consentimientos/ListaConsentimientos';
import { NuevaCita } from '../components/NuevaCita';
import { api, ApiError } from '../lib/api';
import { useAbrirAtencion } from '../lib/atenciones';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { cx, edad, fechaCorta, fechaLarga, hora, soles, documento } from '../lib/formato';
import type { Evolucion, Paciente, Tratamiento } from '../lib/tipos';

type Pestana = 'Historia clínica' | 'Odontograma' | 'Plan de tratamiento' | 'Hoy' | 'Recetas' | 'Consentimientos' | 'Atenciones' | 'Cuenta' | 'Notas de evolución';
const BASE: Pestana[] = ['Historia clínica', 'Odontograma', 'Plan de tratamiento', 'Recetas', 'Consentimientos', 'Atenciones', 'Cuenta', 'Notas de evolución'];

/**
 * La ficha del paciente es también la atención: con una atención abierta aparece la franja
 * "Atención en curso" y la pestaña Hoy. En la primera visita, Historia, Odontograma y Plan
 * salen numeradas como los pasos 1, 2 y 3.
 */
export function PacienteFicha() {
  const id = Number(useParams().id);
  const [params, setParams] = useSearchParams();
  const { usuario } = useAuth();
  const [elegida, setPestana] = useState<Pestana | null>(null);
  const [agendando, setAgendando] = useState(false);
  const paciente = useQuery(consultas.paciente(id));
  useQuery(consultas.odontograma(id)); // en paralelo, para que el odontograma no espere a la cabecera
  const lista = useQuery(consultas.atencionesPaciente(id));
  const abrir = useAbrirAtencion();
  const p = paciente.data;
  const enCurso = lista.data?.atenciones.find((a) => a.estado === 'en_curso');
  const saldo = lista.data?.cuenta.saldo ?? 0;

  // Qué atención se muestra: la pedida en la dirección (?atencion=) o la que está en curso
  const atencionId = Number(params.get('atencion')) || enCurso?.id || null;
  const { a, alActualizar } = useAtencion(atencionId);
  const atencion = a && a.pacienteId === id ? a : null;
  const abierta = atencion?.estado === 'en_curso';
  const visita = usePrimeraVisita(id, abierta ? atencion!.id : null);
  useEffect(() => setPestana(null), [id, atencionId]); // al cambiar de paciente o de atención, la pestaña por defecto

  if (paciente.error) return <Pagina titulo="Historia clínica"><Aviso>{(paciente.error as ApiError).message}</Aviso></Pagina>;
  if (!p) return <Pagina titulo="Historia clínica"><Cargando /></Pagina>;
  const completa = historiaCompleta(p);
  const basica = historiaBasica(p);
  const primera = abierta && visita.primera;

  // La pestaña por defecto sigue los pasos: historia → odontograma inicial → plan → hoy
  const porDefecto: Pestana = !basica ? 'Historia clínica'
    : atencion ? (primera && !visita.inicial ? 'Odontograma' : primera && !visita.conPlan ? 'Plan de tratamiento' : 'Hoy')
      : 'Atenciones';
  const pestanas: Pestana[] = atencion ? [...BASE.slice(0, 3), 'Hoy', ...BASE.slice(3)] : BASE;
  // Desde Pacientes o Reportes se puede abrir directo la cuenta (?pestana=cuenta)
  const pedida: Pestana | null = elegida ?? (params.get('pestana') === 'cuenta' ? 'Cuenta' : null);
  const pestana: Pestana = pedida && pestanas.includes(pedida) ? pedida : porDefecto;
  const hecho: Partial<Record<Pestana, boolean>> = { 'Historia clínica': basica, Odontograma: !!visita.inicial, 'Plan de tratamiento': visita.conPlan };
  const numero: Partial<Record<Pestana, number>> = primera ? { 'Historia clínica': 1, Odontograma: 2, 'Plan de tratamiento': 3 } : {};
  const salirDeAtencion = () => { params.delete('atencion'); setParams(params, { replace: true }); };

  return (
    <Pagina titulo={abierta ? 'Atención' : 'Historia clínica'} subtitulo={`Pacientes / ${p.nombres} ${p.apellidos}`}>
      <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl vidrio px-4 py-4 md:px-5">
        <Avatar nombre={`${p.nombres} ${p.apellidos}`} tamano={56} />
        <div className="min-w-0 flex-1 basis-[calc(100%-72px)] xl:basis-0">
          <h2 className="text-lg font-extrabold tracking-tight md:text-xl">{p.nombres} {p.apellidos}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <Insignia tono={p.dniVerificado ? 'ok' : 'neutro'}>
              {p.dniVerificado && <BadgeCheck className="size-3.5" />} {documento(p)}{p.dniVerificado && ' · verificado'}
            </Insignia>
            <Insignia>{edad(p.fechaNacimiento)}{p.sexo && ` · ${p.sexo}`}</Insignia>
            <Insignia>{p.hc}</Insignia>
            {p.telefono && <Insignia><Phone className="size-3" /> {p.telefono}</Insignia>}
            {!completa && basica && (
              <button onClick={() => setPestana('Historia clínica')}>
                <Insignia tono="info"><ClipboardList className="size-3.5" /> Completar historia</Insignia>
              </button>
            )}
            {p.alergias && <Insignia tono="danger"><TriangleAlert className="size-3.5" /> Alergia: {p.alergias}</Insignia>}
            {saldo !== 0 && (
              <button onClick={() => setPestana('Cuenta')} title="Ver la cuenta del paciente">
                <Insignia tono={saldo > 0 ? 'warn' : 'ok'}>{estadoCuenta({ saldo }).corto}</Insignia>
              </button>
            )}
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2 xl:w-auto">
        <Boton variante="secundario" onClick={() => window.open(`/imprimir/historia/${id}?imprimir=1`, '_blank')} title="Descargar la historia clínica en PDF">
          <FileDown className="size-4" /> PDF
        </Boton>
        <Boton variante="secundario" onClick={() => setAgendando(true)}><CalendarPlus className="size-4" /> Agendar cita</Boton>
        {!abierta && !enCurso && usuario!.esDoctor && (
          <Boton cargando={abrir.isPending} onClick={() => (basica ? abrir.mutate({ pacienteId: id }) : setPestana('Historia clínica'))}><Stethoscope className="size-4" /> Iniciar atención</Boton>
        )}
        </div>
      </section>
      {abrir.error && abrir.error.message && !(abrir.error instanceof ApiError && abrir.error.status === 428) && <Aviso>{abrir.error.message}</Aviso>}
      {agendando && <NuevaCita pacienteId={id} cerrar={() => setAgendando(false)} />}

      {atencion && (
        <BarraAtencion a={atencion} alActualizar={alActualizar} salir={salirDeAtencion}
          alCerrar={() => { setParams({ atencion: String(atencion.id) }, { replace: true }); setPestana('Hoy'); }} />
      )}

      <nav className="-mb-2 flex gap-6 overflow-x-auto border-b border-line" role="tablist">
        {pestanas.map((t) => {
          const n = numero[t];
          const listo = n && hecho[t];
          return (
            <button key={t} role="tab" aria-selected={pestana === t} onClick={() => setPestana(t)}
              className={cx('relative flex items-center gap-1.5 whitespace-nowrap pb-3 text-sm transition', pestana === t ? 'font-bold text-brand' : 'font-medium text-muted hover:text-ink')}>
              {n && (
                <span className={cx('grid size-5 place-items-center rounded-full text-[11px] font-bold',
                  listo ? 'bg-ok text-white' : pestana === t ? 'bg-brand text-white' : 'bg-canvas text-muted ring-1 ring-line')}>
                  {listo ? <Check className="size-3" strokeWidth={3} /> : n}
                </span>
              )}
              {t === 'Hoy' && <span className={cx('size-2 rounded-full', abierta ? 'animate-pulse bg-danger' : 'bg-subtle')} />}
              {t === 'Hoy' && !abierta ? `Atención del ${fechaCorta(atencion!.inicio)}` : t}
              {pestana === t && <motion.span layoutId="pestana-activa" className="absolute inset-x-0 -bottom-px h-[3px] rounded-full bg-brand" />}
            </button>
          );
        })}
      </nav>

      {!atencion && !enCurso && usuario!.esDoctor && basica && (pestana === 'Odontograma' || pestana === 'Plan de tratamiento') && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-brand-soft px-5 py-3 text-[13px] text-brand">
          <Stethoscope className="size-4 shrink-0" />
          <span className="min-w-[200px] flex-1">Estás viendo la ficha. Para registrar procedimientos, la nota y el cobro de hoy, inicia la atención.</span>
          <Boton chico cargando={abrir.isPending} onClick={() => abrir.mutate({ pacienteId: id })}><Stethoscope className="size-3.5" /> Iniciar atención</Boton>
        </div>
      )}

      {pestana === 'Historia clínica' && <HistoriaClinica key={p.id} paciente={p} alGuardar={(como) => {
        if (como === 'basica-y-atender') abrir.mutate({ pacienteId: id });
        else if (como === 'basica') setPestana(null);
      }} />}
      {pestana === 'Odontograma' && (
        <>
          {primera && <PasoInicial pacienteId={id} atencionId={atencion!.id} yaGuardado={!!visita.inicial} alListo={() => setPestana('Plan de tratamiento')} />}
          <Odontograma pacienteId={id} atencionId={abierta ? atencion!.id : undefined} />
        </>
      )}
      {pestana === 'Plan de tratamiento' && (
        <>
          {primera && visita.inicial && <PasoPlan pacienteId={id} conPlan={visita.conPlan} irAHoy={() => setPestana('Hoy')} />}
          <PlanTratamiento pacienteId={id} alVerCuenta={() => setPestana('Cuenta')} />
        </>
      )}
      {pestana === 'Hoy' && atencion && <PanelHoy a={atencion} alActualizar={alActualizar} />}
      {pestana === 'Atenciones' && <ListaAtenciones pacienteId={id} alVerCuenta={() => setPestana('Cuenta')} />}
      {pestana === 'Cuenta' && <CuentaPaciente pacienteId={id} nombre={p.nombres} telefono={p.telefono} />}
      {pestana === 'Notas de evolución' && <Evoluciones pacienteId={id} />}
      {pestana === 'Recetas' && <RecetasPaciente paciente={p} />}
      {pestana === 'Consentimientos' && <ConsentimientosPaciente paciente={p} />}
    </Pagina>
  );
}

function Evoluciones({ pacienteId }: { pacienteId: number }) {
  const { usuario } = useAuth();
  const consultas = useQueryClient();
  const clave = ['evoluciones', pacienteId];
  const lista = useQuery({ queryKey: clave, queryFn: () => api<Evolucion[]>(`/pacientes/${pacienteId}/evoluciones`) });
  const [pieza, setPieza] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const crear = useMutation({
    mutationFn: () => api(`/pacientes/${pacienteId}/evoluciones`, { body: { pieza: pieza || null, descripcion } }),
    onSuccess: () => { setPieza(''); setDescripcion(''); consultas.invalidateQueries({ queryKey: clave }); },
  });
  const enviar = (e: FormEvent) => { e.preventDefault(); crear.mutate(); };

  return (
    <Tarjeta titulo="Notas de evolución">
      {usuario!.rol !== 'recepcion' && (
        <form onSubmit={enviar} className="mb-5 flex flex-wrap items-start gap-2 rounded-xl bg-canvas p-3">
          <input value={pieza} onChange={(e) => setPieza(e.target.value)} placeholder="Pieza" className={`${CLASE_CAMPO} !w-24`} />
          <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} required minLength={3} rows={2}
            placeholder="Procedimiento realizado, materiales e indicaciones…" className={`${CLASE_CAMPO} min-w-64 flex-1 resize-none`} />
          <Boton type="submit" cargando={crear.isPending}>Registrar</Boton>
          {crear.error && <p className="w-full text-xs font-medium text-danger">{crear.error.message}</p>}
        </form>
      )}
      {lista.isLoading ? <Cargando /> : !lista.data?.length ? <Vacio>Aún no hay notas de evolución.</Vacio> : (
        <ol className="space-y-4">
          {lista.data.map((e) => (
            <li key={e.id} className="border-l-2 border-brand-soft pl-4">
              <p className="text-xs font-semibold text-muted">{fechaCorta(e.fecha)} · {e.doctor}{e.pieza && ` · Pieza ${e.pieza}`}</p>
              <p className="mt-0.5 text-sm">{e.descripcion}</p>
            </li>
          ))}
        </ol>
      )}
    </Tarjeta>
  );
}


function ListaAtenciones({ pacienteId, alVerCuenta }: { pacienteId: number; alVerCuenta: () => void }) {
  const lista = useQuery(consultas.atencionesPaciente(pacienteId));
  const d = lista.data;
  if (lista.isLoading) return <Tarjeta><Cargando /></Tarjeta>;
  if (!d?.atenciones.length) {
    return <Tarjeta><Vacio>Aún no hay atenciones registradas para este paciente.</Vacio></Tarjeta>;
  }
  return (
    <div className="space-y-5">
      {d.cuenta.totalPlan > 0 && <MiniCuenta cuenta={d.cuenta} alVer={alVerCuenta} />}
      <Tarjeta className="!p-2">
        <ul className="divide-y divide-line">
          {d.atenciones.map((a, i) => (
            <motion.li key={a.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link to={`/atenciones/${a.id}`} className="group flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl px-3 py-3.5 transition hover:bg-canvas sm:flex-nowrap sm:px-4">
                <div className="w-24 shrink-0 sm:w-28">
                  <p className="text-sm font-bold">{fechaCorta(a.inicio)}</p>
                  <p className="text-xs text-muted">{hora(a.inicio)}</p>
                </div>
                <div className="order-last min-w-0 basis-full sm:order-none sm:basis-0 sm:flex-1">
                  <p className="truncate text-[13px] font-semibold">{a.procedimientos.length ? a.procedimientos.join(' · ') : 'Sin procedimientos registrados'}</p>
                  <p className="text-xs text-muted">{a.doctor.nombre}</p>
                </div>
                <div className="ml-auto text-right text-xs sm:ml-0">
                  <p className="font-bold">{soles(a.total)}</p>
                  <p className={a.pagado >= a.total ? 'text-ok' : 'text-muted'}>Pagado {soles(a.pagado)}</p>
                </div>
                {a.estado === 'en_curso' ? <Insignia tono="brand">En curso</Insignia> : <Insignia>Cerrada</Insignia>}
                <ChevronRight className="hidden size-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand sm:block" />
              </Link>
            </motion.li>
          ))}
        </ul>
      </Tarjeta>
      <p className="px-1 text-xs text-muted">Primera atención: {fechaLarga(d.atenciones[d.atenciones.length - 1].inicio)}</p>
    </div>
  );
}


/** Recetas del paciente; una nueva sugiere lo de los tratamientos de su última atención. */
function RecetasPaciente({ paciente }: { paciente: Paciente }) {
  const plan = useQuery(consultas.plan(paciente.id));
  const hechos = (plan.data?.tratamientos ?? []).filter((t) => t.estado === 'completado' && t.atencionId);
  const ultima = Math.max(0, ...hechos.map((t) => t.atencionId ?? 0));
  return (
    <div className="max-w-4xl">
      <ListaRecetas paciente={paciente} titulo="Recetas del paciente"
        hechos={hechos.filter((t) => t.atencionId === ultima).map((t) => ({ procedimientoId: t.procedimientoId, descripcion: t.descripcion, pieza: t.pieza }))} />
    </div>
  );
}

/** Consentimientos del paciente; avisa los que faltan según lo que queda en su plan. */
function ConsentimientosPaciente({ paciente }: { paciente: Paciente }) {
  const plan = useQuery(consultas.plan(paciente.id));
  const pendientes = (plan.data?.tratamientos ?? []).filter((t) => t.estado !== 'completado');
  return (
    <div className="max-w-4xl">
      <ListaConsentimientos paciente={paciente}
        items={pendientes.map((t) => ({ procedimientoId: t.procedimientoId, descripcion: t.descripcion, pieza: t.pieza }))} />
    </div>
  );
}

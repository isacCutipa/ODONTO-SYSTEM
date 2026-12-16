import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity, AlertTriangle, ArrowDown, ArrowUp, BadgeCheck, Bookmark, Cake, CalendarX, ChevronLeft, ChevronRight, CircleDollarSign,
  Clock, Download, FileSignature, MessageCircle, Plus, Search, SlidersHorizontal, Sparkles, Users, X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Pagina } from '../components/Layout';
import { NuevoPaciente } from '../components/NuevoPaciente';
import { Boton, Cargando, Tarjeta, Vacio } from '../components/ui';
import { EnviarMensajes, type Destinatario } from '../features/pacientes/EnviarMensajes';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { consultas as cq } from '../lib/consultas';
import { descargarCsv, diaDe, enlaceWhatsApp, fechaBreve, fechaCita, haceCuanto } from '../lib/exportar';
import { cx, soles } from '../lib/formato';
import type { FilaPaciente, OrdenPacientes, PanelPacientes, SegmentoPacientes } from '../lib/tipos';

// ── Pestañas rápidas ──
const SEGMENTOS: {
  id: SegmentoPacientes; texto: string; icono: typeof Users; color: string;
  ayuda?: string; mensaje?: string;
}[] = [
  { id: 'todos', texto: 'Todos', icono: Users, color: '#14171f' },
  {
    id: 'deuda', texto: 'Con deuda', icono: CircleDollarSign, color: '#d93636',
    ayuda: 'Ya se les hizo algo del tratamiento y falta pagarlo.',
    mensaje: 'Hola {nombre}, te saludamos de {clinica}. Te recordamos que tienes un saldo pendiente de {saldo}. Puedes pagarlo en tu próxima visita o por Yape/Plin. ¡Gracias!',
  },
  {
    id: 'tratamiento', texto: 'En tratamiento', icono: Activity, color: '#4a6cd8',
    ayuda: 'Tienen tratamientos del plan por hacer.',
  },
  {
    id: 'sin_cita', texto: 'Sin cita próxima', icono: CalendarX, color: '#b45309',
    ayuda: 'Tienen tratamientos pendientes y ninguna cita agendada. Escríbeles para que no abandonen.',
    mensaje: 'Hola {nombre}, te saludamos de {clinica}. Para continuar con tu tratamiento te toca tu siguiente sesión. ¿Qué día y hora te queda mejor?',
  },
  {
    id: 'inactivos', texto: 'No vienen hace 6+ meses', icono: Clock, color: '#5b6478',
    ayuda: 'Su última visita fue hace más de 6 meses. Es buen momento para invitarlos a un control o limpieza.',
    mensaje: 'Hola {nombre}, te saludamos de {clinica}. Hace tiempo no te vemos: te recomendamos un control y limpieza cada 6 meses. ¿Te agendamos una cita?',
  },
  {
    id: 'cumple', texto: 'Cumpleaños del mes', icono: Cake, color: '#c0469a',
    ayuda: 'Cumplen años este mes. Un saludo los hace sentir importantes.',
    mensaje: '¡Feliz cumpleaños, {nombre}! 🎉 Todo el equipo de {clinica} te desea un excelente día.',
  },
  { id: 'nuevos', texto: 'Nuevos este mes', icono: Sparkles, color: '#15803d', ayuda: 'Se registraron este mes.' },
];
const MENSAJE_GENERAL = 'Hola {nombre}, te saludamos de {clinica}. ';

const EDADES = [
  { texto: 'Niños', min: 0, max: 11 }, { texto: 'Adolescentes', min: 12, max: 17 },
  { texto: 'Adultos', min: 18, max: 59 }, { texto: 'Adultos mayores', min: 60, max: 120 },
];
const FILTROS = ['q', 'segmento', 'doctorId', 'sexo', 'edadMin', 'edadMax', 'tratamiento', 'consentimiento', 'orden', 'dir', 'pagina'] as const;

// Vistas guardadas: viven en este navegador
const LLAVE_VISTAS = 'odonto.vistasPacientes';
interface Vista { nombre: string; params: string }
function leerVistas(): Vista[] {
  try { return JSON.parse(localStorage.getItem(LLAVE_VISTAS) ?? '[]'); } catch { return []; }
}
function guardarVistas(v: Vista[]) {
  try { localStorage.setItem(LLAVE_VISTAS, JSON.stringify(v)); } catch { /* sin almacenamiento: no pasa nada */ }
}

export function Pacientes() {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const navegar = useNavigate();
  const [params, setParams] = useSearchParams();
  const [creando, setCreando] = useState(false);
  const [verFiltros, setVerFiltros] = useState(false);
  const [elegidos, setElegidos] = useState<Map<number, FilaPaciente>>(new Map());
  const [mensajes, setMensajes] = useState<{ lista: Destinatario[]; plantilla: string } | null>(null);
  const [vistas, setVistas] = useState<Vista[]>(leerVistas);
  const [exportando, setExportando] = useState(false);

  // El buscador escribe en la dirección cuando dejas de escribir (así "Atrás" vuelve a la misma lista)
  const [q, setQ] = useState(params.get('q') ?? '');
  useEffect(() => {
    if (q.trim() === (params.get('q') ?? '')) return;
    const t = setTimeout(() => cambiar({ q: q.trim() || null }), 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const segmento = (params.get('segmento') as SegmentoPacientes) || 'todos';
  const orden = (params.get('orden') as OrdenPacientes) || (segmento === 'deuda' ? 'saldo' : 'creado');
  const dir = (params.get('dir') as 'asc' | 'desc') || (orden === 'nombre' || orden === 'proxima' ? 'asc' : 'desc');
  // El doctor ve primero a sus pacientes; puede cambiar a "Todos los doctores"
  const doctorParam = params.get('doctorId');
  const doctorId = doctorParam === 'todos' ? null : doctorParam ? Number(doctorParam) : usuario?.rol === 'doctor' ? usuario.id : null;

  // Filtros tal cual van a la API (sin valores vacíos)
  const filtros = useMemo(() => {
    const p = new URLSearchParams();
    for (const k of FILTROS) { const v = params.get(k); if (v && k !== 'doctorId') p.set(k, v); }
    if (doctorId) p.set('doctorId', String(doctorId));
    p.set('orden', orden); p.set('dir', dir);
    return p.toString();
  }, [params, doctorId, orden, dir]);
  const panel = useQuery(cq.panelPacientes(filtros));
  const catalogo = useQuery({ ...cq.catalogo(), enabled: verFiltros });
  const d = panel.data;

  function cambiar(cambios: Partial<Record<(typeof FILTROS)[number], string | null>>, mantenerPagina = false) {
    setParams((actual) => {
      const p = new URLSearchParams(actual);
      for (const [k, v] of Object.entries(cambios)) { if (v === null || v === '') p.delete(k); else p.set(k, v); }
      if (!mantenerPagina && !('pagina' in cambios)) p.delete('pagina');
      return p;
    }, { replace: true });
  }
  const ordenarPor = (o: OrdenPacientes) => cambiar(o === orden ? { dir: dir === 'asc' ? 'desc' : 'asc' } : { orden: o, dir: null });

  const precargar = (id: number) => {
    cliente.prefetchQuery(cq.paciente(id));
    cliente.prefetchQuery(cq.odontograma(id));
  };

  // Filtros activos (aparte de la pestaña), para mostrarlos como etiquetas que se pueden quitar
  const nombreDoctor = d?.doctores.find((x) => x.id === doctorId)?.nombre;
  const edadMin = params.get('edadMin'), edadMax = params.get('edadMax');
  const activos: { texto: string; quitar: () => void }[] = [
    ...(doctorId ? [{ texto: doctorId === usuario?.id ? 'Mis pacientes' : nombreDoctor ?? 'Doctor', quitar: () => cambiar({ doctorId: 'todos' }) }] : []),
    ...(params.get('sexo') ? [{ texto: params.get('sexo') === 'F' ? 'Mujeres' : 'Hombres', quitar: () => cambiar({ sexo: null }) }] : []),
    ...(edadMin || edadMax ? [{
      texto: EDADES.find((e) => String(e.min) === edadMin && String(e.max) === edadMax)?.texto
        ?? (edadMin && edadMax ? `${edadMin} a ${edadMax} años` : edadMin ? `${edadMin}+ años` : `Hasta ${edadMax} años`),
      quitar: () => cambiar({ edadMin: null, edadMax: null }),
    }] : []),
    ...(params.get('tratamiento') ? [{ texto: `Tratamiento: ${params.get('tratamiento')}`, quitar: () => cambiar({ tratamiento: null }) }] : []),
    ...(params.get('consentimiento') === '1' ? [{ texto: 'Consentimiento por firmar', quitar: () => cambiar({ consentimiento: null }) }] : []),
  ];

  const seg = SEGMENTOS.find((s) => s.id === segmento)!;
  const filas = d?.filas ?? [];
  const todosEnPagina = filas.length > 0 && filas.every((f) => elegidos.has(f.id));
  const alternar = (f: FilaPaciente) => setElegidos((m) => { const n = new Map(m); if (n.has(f.id)) n.delete(f.id); else n.set(f.id, f); return n; });
  const alternarPagina = () => setElegidos((m) => {
    const n = new Map(m);
    if (todosEnPagina) filas.forEach((f) => n.delete(f.id)); else filas.forEach((f) => n.set(f.id, f));
    return n;
  });
  // Toda la lista filtrada, no solo la página (para exportar o elegir a todos)
  const traerTodos = () => {
    const p = new URLSearchParams(filtros); p.set('todos', '1'); p.delete('pagina');
    return api<PanelPacientes>(`/pacientes/panel?${p}`).then((r) => r.filas);
  };
  const elegirTodos = async () => setElegidos(new Map((await traerTodos()).map((f) => [f.id, f])));

  const exportar = async () => {
    setExportando(true);
    try {
      const lista = elegidos.size ? [...elegidos.values()] : await traerTodos();
      descargarCsv(`pacientes_${seg.texto.toLowerCase().replace(/\W+/g, '_')}_${diaDe(new Date().toISOString())}`, [
        ['HC', 'Nombres', 'Apellidos', 'DNI', 'Edad', 'Sexo', 'Teléfono', 'Última visita', 'Visitas', 'Próxima cita', 'Doctor',
          'Tratamientos hechos', 'Tratamientos pendientes', 'Total tratamiento (S/)', 'Saldo (S/)', 'Alergias'],
        ...lista.map((p) => [
          p.hc, p.nombres, p.apellidos, p.dni, p.edad ?? '', p.sexo ?? '', p.telefono ?? '',
          p.ultimaVisita ? diaDe(p.ultimaVisita) : '', p.visitas, p.proximaCita ? fechaCita(p.proximaCita.inicio) : '',
          p.doctor?.nombre ?? '', p.tratamientos.hechos, p.tratamientos.pendientes, p.totalPlan.toFixed(2), p.saldo.toFixed(2), p.alergias ?? '',
        ]),
      ]);
    } finally { setExportando(false); }
  };

  const guardarVista = () => {
    const nombre = window.prompt('Nombre de esta vista (por ejemplo: "Deudores de ortodoncia")')?.trim();
    if (!nombre) return;
    const p = new URLSearchParams(params); p.delete('pagina');
    const nuevas = [...vistas.filter((v) => v.nombre !== nombre), { nombre, params: p.toString() }];
    setVistas(nuevas); guardarVistas(nuevas);
  };
  const quitarVista = (nombre: string) => { const n = vistas.filter((v) => v.nombre !== nombre); setVistas(n); guardarVistas(n); };
  const abrirVista = (v: Vista) => { setParams(new URLSearchParams(v.params), { replace: true }); setQ(new URLSearchParams(v.params).get('q') ?? ''); };

  const desde = d ? (d.pagina - 1) * d.porPagina + 1 : 0;
  const hasta = d ? Math.min(d.total, d.pagina * d.porPagina) : 0;
  const paginas = d ? Math.max(1, Math.ceil(d.total / d.porPagina)) : 1;

  return (
    <Pagina titulo="Pacientes"
      subtitulo={d ? `${d.conteos.todos} paciente${d.conteos.todos === 1 ? '' : 's'}${d.resumen.deuda > 0 ? ` · ${soles(d.resumen.deuda)} por cobrar` : ''}` : 'Busca, filtra y encuentra a quién llamar'}
      acciones={
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={exportar} cargando={exportando} title="Descargar la lista en Excel">
            <Download className="size-4" /> <span className="hidden sm:inline">Exportar</span>
          </Boton>
          <Boton onClick={() => setCreando(true)}><Plus className="size-4" /> <span className="hidden sm:inline">Nuevo paciente</span><span className="sm:hidden">Nuevo</span></Boton>
        </div>
      }>

      {/* Pestañas rápidas */}
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <div className="flex w-max gap-2 md:w-auto md:flex-wrap" role="tablist" aria-label="Grupos de pacientes">
          {SEGMENTOS.map((s) => {
            const activo = s.id === segmento;
            const n = d?.conteos[s.id];
            return (
              <button key={s.id} role="tab" aria-selected={activo} onClick={() => { cambiar({ segmento: s.id === 'todos' ? null : s.id, orden: null, dir: null }); setElegidos(new Map()); }}
                className={cx('group relative flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition',
                  activo ? 'text-white shadow-[0_10px_24px_-14px_rgba(20,23,31,0.8)]' : 'bg-white/80 text-ink ring-1 ring-inset ring-line hover:bg-white')}>
                {activo && <motion.span layoutId="segmento-activo" className="absolute inset-0 rounded-2xl" style={{ background: s.color }} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                <span className="relative grid size-7 place-items-center rounded-xl" style={activo ? { background: 'rgba(255,255,255,0.18)' } : { background: `${s.color}14`, color: s.color }}>
                  <s.icono className="size-4" />
                </span>
                <span className="relative whitespace-nowrap">{s.texto}</span>
                <span className={cx('relative min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-bold tabular-nums', activo ? 'bg-white/20' : 'bg-canvas text-muted')}>
                  {n ?? '·'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <Tarjeta className="!p-0">
        {/* Buscador, filtros y vistas guardadas */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 md:px-5">
          <label className="relative block min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, DNI, teléfono o historia…" aria-label="Buscar paciente"
              className="h-10 w-full rounded-xl border border-line bg-white pl-9 pr-8 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10" />
            {q && <button onClick={() => setQ('')} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-subtle hover:text-ink"><X className="size-3.5" /></button>}
          </label>
          <button onClick={() => setVerFiltros((v) => !v)} aria-expanded={verFiltros}
            className={cx('flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition',
              verFiltros || activos.length ? 'bg-brand-soft text-brand' : 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-canvas')}>
            <SlidersHorizontal className="size-4" /> Filtros
            {activos.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-brand text-[11px] text-white">{activos.length}</span>}
          </button>
          {activos.map((a) => (
            <span key={a.texto} className="flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white">
              {a.texto}
              <button onClick={a.quitar} aria-label={`Quitar filtro ${a.texto}`} className="-mr-1 rounded-full p-0.5 hover:bg-white/20"><X className="size-3" /></button>
            </span>
          ))}
          {vistas.length > 0 && <span className="mx-1 hidden h-6 w-px bg-line md:block" />}
          {vistas.map((v) => (
            <span key={v.nombre} className="group flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold ring-1 ring-inset ring-line">
              <button onClick={() => abrirVista(v)} className="flex items-center gap-1 hover:text-brand"><Bookmark className="size-3.5 text-brand" /> {v.nombre}</button>
              <button onClick={() => quitarVista(v.nombre)} aria-label={`Borrar vista ${v.nombre}`} className="-mr-1 rounded-full p-0.5 text-subtle opacity-60 hover:bg-canvas hover:text-danger group-hover:opacity-100"><X className="size-3" /></button>
            </span>
          ))}
        </div>

        <AnimatePresence initial={false}>
          {verFiltros && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="grid gap-5 border-b border-line bg-canvas/60 px-4 py-4 md:grid-cols-2 md:px-5 xl:grid-cols-4">
                <Grupo titulo="Doctor">
                  <Opcion activo={!doctorId} onClick={() => cambiar({ doctorId: 'todos' })}>Todos</Opcion>
                  {d?.doctores.map((x) => (
                    <Opcion key={x.id} activo={doctorId === x.id} onClick={() => cambiar({ doctorId: String(x.id) })}>
                      <span className="size-2 rounded-full" style={{ background: x.color }} />{x.id === usuario?.id ? 'Yo' : x.nombre.replace(/^Dra?\.\s*/, '')}
                    </Opcion>
                  ))}
                </Grupo>
                <Grupo titulo="Edad">
                  {EDADES.map((e) => (
                    <Opcion key={e.texto} activo={edadMin === String(e.min) && edadMax === String(e.max)}
                      onClick={() => cambiar(edadMin === String(e.min) && edadMax === String(e.max) ? { edadMin: null, edadMax: null } : { edadMin: String(e.min), edadMax: String(e.max) })}>
                      {e.texto}
                    </Opcion>
                  ))}
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <input type="number" min={0} max={120} value={edadMin ?? ''} onChange={(e) => cambiar({ edadMin: e.target.value || null })} aria-label="Edad mínima" placeholder="de"
                      className="h-8 w-14 rounded-lg border border-line bg-white px-2 text-center text-xs outline-none focus:border-brand" />
                    a
                    <input type="number" min={0} max={120} value={edadMax ?? ''} onChange={(e) => cambiar({ edadMax: e.target.value || null })} aria-label="Edad máxima" placeholder="a"
                      className="h-8 w-14 rounded-lg border border-line bg-white px-2 text-center text-xs outline-none focus:border-brand" />
                    años
                  </span>
                </Grupo>
                <Grupo titulo="Sexo y documentos">
                  <Opcion activo={params.get('sexo') === 'F'} onClick={() => cambiar({ sexo: params.get('sexo') === 'F' ? null : 'F' })}>Mujeres</Opcion>
                  <Opcion activo={params.get('sexo') === 'M'} onClick={() => cambiar({ sexo: params.get('sexo') === 'M' ? null : 'M' })}>Hombres</Opcion>
                  <Opcion activo={params.get('consentimiento') === '1'} onClick={() => cambiar({ consentimiento: params.get('consentimiento') === '1' ? null : '1' })}>
                    <FileSignature className="size-3.5" /> Consentimiento por firmar
                  </Opcion>
                </Grupo>
                <Grupo titulo="Tiene el tratamiento">
                  <input list="tratamientos-catalogo" defaultValue={params.get('tratamiento') ?? ''} key={params.get('tratamiento') ?? ''}
                    onKeyDown={(e) => { if (e.key === 'Enter') cambiar({ tratamiento: e.currentTarget.value.trim() || null }); }}
                    onBlur={(e) => cambiar({ tratamiento: e.target.value.trim() || null })}
                    placeholder="Ej.: ortodoncia, endodoncia…" aria-label="Tratamiento"
                    className="h-9 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand" />
                  <datalist id="tratamientos-catalogo">
                    {catalogo.data?.map((p) => <option key={p.id} value={p.nombre} />)}
                  </datalist>
                </Grupo>
                <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-4">
                  <Boton variante="secundario" chico onClick={guardarVista}><Bookmark className="size-3.5" /> Guardar esta vista</Boton>
                  {activos.length > 0 && <button onClick={() => cambiar({ doctorId: 'todos', sexo: null, edadMin: null, edadMax: null, tratamiento: null, consentimiento: null })}
                    className="text-xs font-semibold text-muted hover:text-danger">Quitar todos los filtros</button>}
                  <span className="text-xs text-subtle">Las vistas guardadas quedan en esta computadora.</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Qué significa la pestaña y qué hacer con ella */}
        {seg.ayuda && (
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 md:px-5" style={{ background: `${seg.color}0d` }}>
            <seg.icono className="size-4 shrink-0" style={{ color: seg.color }} />
            <p className="min-w-0 flex-1 text-[13px] text-muted">{seg.ayuda}</p>
            {seg.mensaje && d && d.total > 0 && (
              <Boton variante="whatsapp" chico onClick={async () => setMensajes({ lista: elegidos.size ? [...elegidos.values()] : await traerTodos(), plantilla: seg.mensaje! })}>
                <MessageCircle className="size-3.5" /> Escribir a {elegidos.size ? `los ${elegidos.size} elegidos` : d.total === 1 ? '1 paciente' : `los ${d.total}`}
              </Boton>
            )}
          </div>
        )}

        {panel.isLoading ? <Cargando /> : !filas.length ? (
          <Vacio>{params.toString() ? 'Ningún paciente coincide con estos filtros.' : 'Aún no hay pacientes registrados.'}</Vacio>
        ) : (
          <div className={cx('transition-opacity', panel.isPlaceholderData && 'opacity-60')}>
            {/* Celular: tarjetas */}
            <ul className="divide-y divide-line md:hidden">
              {filas.map((p) => (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <Casilla marcada={elegidos.has(p.id)} alCambiar={() => alternar(p)} etiqueta={`Elegir a ${p.nombres}`} />
                  <Link to={`/pacientes/${p.id}`} className="min-w-0 flex-1">
                    <NombrePaciente p={p} />
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {(Math.abs(p.saldo) > 0.5 || p.totalPlan > 0) && <Saldo p={p} />}
                      {p.tratamientos.total > 0 && <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">{p.tratamientos.hechos}/{p.tratamientos.total} hechos</span>}
                      {p.proximaCita
                        ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">Cita {fechaCita(p.proximaCita.inicio)}</span>
                        : p.ultimaVisita && <span className="text-[11px] text-muted">Vino {haceCuanto(p.ultimaVisita)}</span>}
                    </div>
                  </Link>
                  <ChevronRight className="mt-1 size-4 shrink-0 text-subtle" />
                </li>
              ))}
            </ul>

            {/* Computadora: tabla */}
            <table className="hidden w-full text-left text-[13px] md:table">
              <thead className="text-[11px] font-bold tracking-wide text-subtle">
                <tr className="[&>th]:px-3 [&>th]:py-2.5">
                  <th className="w-10 !pl-5"><Casilla marcada={todosEnPagina} alCambiar={alternarPagina} etiqueta="Elegir toda la página" /></th>
                  <Columna orden="nombre" actual={orden} dir={dir} alOrdenar={ordenarPor}>PACIENTE</Columna>
                  <Columna orden="ultima" actual={orden} dir={dir} alOrdenar={ordenarPor}>ÚLTIMA VISITA</Columna>
                  <Columna orden="proxima" actual={orden} dir={dir} alOrdenar={ordenarPor}>PRÓXIMA CITA</Columna>
                  <Columna orden="avance" actual={orden} dir={dir} alOrdenar={ordenarPor}>TRATAMIENTO</Columna>
                  <Columna orden="saldo" actual={orden} dir={dir} alOrdenar={ordenarPor}>CUENTA</Columna>
                  <th>DOCTOR</th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {filas.map((p, i) => {
                  const wa = enlaceWhatsApp(p.telefono, `Hola ${p.nombres.split(' ')[0]}, `);
                  return (
                    <tr key={p.id} onMouseEnter={() => precargar(p.id)} onClick={() => navegar(`/pacientes/${p.id}`)}
                      style={{ animationDelay: `${Math.min(i, 15) * 25}ms` }}
                      className={cx('aparecer group cursor-pointer border-t border-line transition [&>td]:px-3 [&>td]:py-3', elegidos.has(p.id) ? 'bg-brand-soft/60' : 'hover:bg-canvas')}>
                      <td className="!pl-5" onClick={(e) => e.stopPropagation()}><Casilla marcada={elegidos.has(p.id)} alCambiar={() => alternar(p)} etiqueta={`Elegir a ${p.nombres}`} /></td>
                      <td><NombrePaciente p={p} /></td>
                      <td>
                        {p.ultimaVisita ? (
                          <span className={cx('block', Date.now() - Date.parse(p.ultimaVisita) > 182 * 86_400_000 && 'text-warn')}>
                            <span className="font-semibold">{haceCuanto(p.ultimaVisita)}</span>
                            <span className="block text-xs text-muted">{fechaBreve(p.ultimaVisita)} · {p.visitas} visita{p.visitas === 1 ? '' : 's'}</span>
                          </span>
                        ) : <span className="text-subtle">Aún no viene</span>}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {p.proximaCita ? (
                          <Link to={`/agenda?fecha=${diaDe(p.proximaCita.inicio)}&cita=${p.proximaCita.id}`} title="Ver en la agenda"
                            className="inline-flex flex-col rounded-xl bg-brand-soft px-2.5 py-1 text-brand transition hover:bg-brand/15">
                            <span className="font-semibold">{fechaCita(p.proximaCita.inicio)}</span>
                            <span className="text-[11px] opacity-80">{p.proximaCita.doctor}</span>
                          </Link>
                        ) : p.tratamientos.pendientes > 0
                          ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-warn"><CalendarX className="size-3.5" /> Sin cita</span>
                          : <span className="text-subtle">—</span>}
                      </td>
                      <td><Avance p={p} /></td>
                      <td><Saldo p={p} /></td>
                      <td>
                        {p.doctor ? (
                          <span className="flex items-center gap-1.5 text-xs font-medium">
                            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.doctor.color }} />
                            <span className="truncate">{p.doctor.nombre.replace(/^Dra?\.\s*/, '').split(' ')[0]}</span>
                          </span>
                        ) : <span className="text-subtle">—</span>}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <span className="flex items-center justify-end gap-1">
                          {wa && <a href={wa} target="_blank" rel="noreferrer" title={`WhatsApp a ${p.nombres}`}
                            className="grid size-8 place-items-center rounded-full text-wa opacity-0 transition hover:bg-wa/10 group-hover:opacity-100 focus:opacity-100"><MessageCircle className="size-4" /></a>}
                          <Link to={`/pacientes/${p.id}`} aria-label={`Abrir ficha de ${p.nombres}`} className="grid size-8 place-items-center rounded-full text-subtle transition group-hover:text-brand"><ChevronRight className="size-4" /></Link>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Páginas */}
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3 text-xs text-muted md:px-5">
              <span className="flex-1">Mostrando <b className="text-ink">{desde}–{hasta}</b> de <b className="text-ink">{d!.total}</b></span>
              {paginas > 1 && (
                <span className="flex items-center gap-1">
                  <button disabled={d!.pagina <= 1} onClick={() => cambiar({ pagina: String(d!.pagina - 1) })} aria-label="Página anterior"
                    className="grid size-8 place-items-center rounded-full ring-1 ring-line hover:bg-canvas disabled:opacity-40"><ChevronLeft className="size-4" /></button>
                  <span className="px-2 font-semibold text-ink">{d!.pagina} / {paginas}</span>
                  <button disabled={d!.pagina >= paginas} onClick={() => cambiar({ pagina: String(d!.pagina + 1) })} aria-label="Página siguiente"
                    className="grid size-8 place-items-center rounded-full ring-1 ring-line hover:bg-canvas disabled:opacity-40"><ChevronRight className="size-4" /></button>
                </span>
              )}
            </div>
          </div>
        )}
      </Tarjeta>

      {/* Barra de los pacientes elegidos */}
      <AnimatePresence>
        {elegidos.size > 0 && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className="fixed inset-x-3 bottom-[84px] z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-white shadow-2xl md:bottom-6">
            <span className="text-sm font-semibold">{elegidos.size} elegido{elegidos.size === 1 ? '' : 's'}</span>
            {d && elegidos.size < d.total && <button onClick={elegirTodos} className="text-xs font-semibold text-white/70 underline-offset-2 hover:text-white hover:underline">Elegir los {d.total}</button>}
            <span className="flex-1" />
            <button onClick={() => setMensajes({ lista: [...elegidos.values()], plantilla: seg.mensaje ?? MENSAJE_GENERAL })}
              className="flex items-center gap-1.5 rounded-full bg-wa px-3.5 py-1.5 text-xs font-semibold hover:brightness-95"><MessageCircle className="size-3.5" /> WhatsApp</button>
            <button onClick={exportar} className="flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold hover:bg-white/25"><Download className="size-3.5" /> Exportar</button>
            <button onClick={() => setElegidos(new Map())} aria-label="Quitar selección" className="rounded-full p-1.5 hover:bg-white/15"><X className="size-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>

      {mensajes && <EnviarMensajes lista={mensajes.lista} plantilla={mensajes.plantilla} cerrar={() => setMensajes(null)} />}
      {creando && <NuevoPaciente cerrar={() => setCreando(false)} />}
    </Pagina>
  );
}

// ── Piezas de la tabla ──
function NombrePaciente({ p }: { p: FilaPaciente }) {
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-1.5">
        <span className="truncate text-[14px] font-semibold group-hover:text-brand">{p.nombres} {p.apellidos}</span>
        {p.dniVerificado && <BadgeCheck className="size-3.5 shrink-0 text-ok" aria-label="DNI verificado" />}
        {p.alergias && <span title={`Alergia: ${p.alergias}`} className="shrink-0"><AlertTriangle className="size-3.5 text-danger" aria-label={`Alergia: ${p.alergias}`} /></span>}
        {p.consentimientosPendientes > 0 && <span title="Consentimiento por firmar"><FileSignature className="size-3.5 shrink-0 text-warn" aria-label="Consentimiento por firmar" /></span>}
      </span>
      <span className="mt-0.5 block text-xs text-muted">
        {p.hc} · {p.edad != null ? `${p.edad} años` : 'Edad —'}{p.telefono ? ` · ${p.telefono}` : ''}
      </span>
    </span>
  );
}

function Avance({ p }: { p: FilaPaciente }) {
  const { hechos, total } = p.tratamientos;
  if (!total) return <span className="text-subtle">Sin plan</span>;
  const pct = Math.round((hechos / total) * 100);
  return (
    <span className="block w-32">
      <span className="mb-1 flex justify-between text-xs"><span className="font-semibold">{hechos} de {total}</span><span className="text-muted">{pct}%</span></span>
      <span className="block h-1.5 overflow-hidden rounded-full bg-line">
        <motion.span className={cx('block h-full rounded-full', pct === 100 ? 'bg-ok' : 'bg-brand')} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.5 }} />
      </span>
    </span>
  );
}

/** El semáforo de la cuenta, igual que en la ficha. */
function Saldo({ p }: { p: FilaPaciente }) {
  if (p.saldo > 0.5) return <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-bold text-danger"><span className="size-1.5 rounded-full bg-current" />Debe {soles(p.saldo)}</span>;
  if (p.saldo < -0.5) return <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-2.5 py-1 text-xs font-bold text-info"><span className="size-1.5 rounded-full bg-current" />A favor {soles(-p.saldo)}</span>;
  if (p.totalPlan > 0) return <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-2.5 py-1 text-xs font-bold text-ok"><span className="size-1.5 rounded-full bg-current" />Al día</span>;
  return <span className="text-subtle">—</span>;
}

function Columna({ orden, actual, dir, alOrdenar, children }: { orden: OrdenPacientes; actual: OrdenPacientes; dir: 'asc' | 'desc'; alOrdenar: (o: OrdenPacientes) => void; children: ReactNode }) {
  const activo = orden === actual;
  const Flecha = dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th aria-sort={activo ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => alOrdenar(orden)} className={cx('inline-flex items-center gap-1 rounded-md transition hover:text-ink', activo && 'text-brand')}>
        {children}{activo ? <Flecha className="size-3" /> : <ArrowDown className="size-3 opacity-0" />}
      </button>
    </th>
  );
}

function Casilla({ marcada, alCambiar, etiqueta }: { marcada: boolean; alCambiar: () => void; etiqueta: string }) {
  return (
    <input type="checkbox" checked={marcada} onChange={alCambiar} aria-label={etiqueta} onClick={(e) => e.stopPropagation()}
      className="mt-0.5 size-4 cursor-pointer rounded accent-[var(--color-brand)]" />
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold tracking-wide text-subtle">{titulo.toUpperCase()}</p>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}
function Opcion({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={activo}
      className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
        activo ? 'bg-ink text-white' : 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-canvas')}>
      {children}
    </button>
  );
}

// Se sigue importando desde aquí en Inicio
export { NuevoPaciente };

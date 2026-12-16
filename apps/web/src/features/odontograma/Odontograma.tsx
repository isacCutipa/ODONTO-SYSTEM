import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Eraser, Loader2, MousePointer2 } from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Cargando, Tarjeta } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useConfirmar } from '../../lib/confirmar';
import { consultas as cq } from '../../lib/consultas';
import { useAuth } from '../../lib/auth';
import { cx, fechaCorta } from '../../lib/formato';
import { Diente } from './Diente';
import {
  AZUL, COLOR_PROTESIS, HERRAMIENTAS, NOMBRE_SIGLA, PERMANENTES, ROJO, TEMPORALES, aplicar, contar, esTemporal, piezaVacia, protesisDe, recuadrosDe, siglasDe, tramo,
  type Cara, type EstadoProtesis, type Herramienta, type Instantanea, type Pieza, type Protesis,
} from './modelo';
import { PanelPieza } from './PanelPieza';

type Guardado = 'reposo' | 'guardando' | 'guardado' | 'error';

interface Props {
  pacienteId: number;
  /** Si se edita dentro de una atención, cada cambio queda vinculado a ella. */
  atencionId?: number;
  /** Por ejemplo, una atención ya cerrada. */
  soloLectura?: boolean;
}

export function Odontograma({ pacienteId, atencionId, soloLectura }: Props) {
  const { usuario } = useAuth();
  const sufijo = atencionId ? `?atencion=${atencionId}` : '';

  // Qué se muestra: el odontograma actual o una copia guardada (inicial / antes de la sesión)
  const copias = useQuery(cq.instantaneas(pacienteId));
  const [vista, setVista] = useState<'actual' | number>('actual');
  const opcionesVista = useMemo(() => opcionesDeVista(copias.data ?? [], atencionId), [copias.data, atencionId]);
  const copia = vista === 'actual' ? null : copias.data?.find((c) => c.id === vista) ?? null;
  // Recepción solo mira; las copias nunca se editan. El servidor también lo valida.
  const editable = usuario!.rol !== 'recepcion' && !soloLectura && !copia;
  const consultas = useQueryClient();
  const clave = useMemo(() => ['odontograma', pacienteId], [pacienteId]);

  const [herramienta, setHerramienta] = useState<Herramienta>('seleccionar');
  const [seleccion, setSeleccion] = useState<number | null>(null);
  const [verTemporales, setVerTemporales] = useState<boolean | null>(null);
  const [guardado, setGuardado] = useState<Guardado>('reposo');
  const [mensajeError, setMensajeError] = useState('');
  // Prótesis fija: primer extremo elegido y estado con el que se va a crear
  const [inicioPuente, setInicioPuente] = useState<number | null>(null);
  const [estadoPuente, setEstadoPuente] = useState<EstadoProtesis>('bueno');
  const [avisoPuente, setAvisoPuente] = useState<string | null>(null);
  useEffect(() => { setInicioPuente(null); setAvisoPuente(null); }, [herramienta]);

  const consulta = useQuery(cq.odontograma(pacienteId));
  const consultaProtesis = useQuery(cq.protesis(pacienteId));
  const protesis = useMemo(() => (copia ? copia.protesis : consultaProtesis.data ?? []), [copia, consultaProtesis.data]);
  const piezasBase = copia ? copia.piezas : consulta.data;
  // Cambios hechos en pantalla que aún no confirma el servidor: se muestran al instante
  const [pendientes, setPendientes] = useState<ReadonlyMap<number, Pieza>>(new Map());
  const mapa = useMemo(() => {
    const m = new Map((piezasBase ?? []).map((p) => [p.pieza, p]));
    if (!copia) pendientes.forEach((p, n) => m.set(n, p));
    return m;
  }, [piezasBase, copia, pendientes]);
  const quitarPendiente = useCallback((enviada: Pieza) => setPendientes((prev) => {
    if (prev.get(enviada.pieza) !== enviada) return prev; // ya hubo otro cambio más nuevo en esa pieza
    const m = new Map(prev); m.delete(enviada.pieza); return m;
  }), []);
  const dato = useCallback((n: number) => mapa.get(n) ?? piezaVacia(n), [mapa]);

  // Los dientes de leche se muestran solos si el paciente ya tiene marcas en ellos
  const hayTemporales = useMemo(() => (piezasBase ?? []).some((p) => esTemporal(p.pieza)), [piezasBase]);
  const temporales = verTemporales ?? hayTemporales;

  // Guardado en segundo plano: la pieza ya se ve cambiada; si el servidor falla, vuelve a como estaba
  const guardar = useMutation({
    mutationFn: (p: Pieza) =>
      api<Pieza>(`/pacientes/${pacienteId}/odontograma/${p.pieza}${sufijo}`, { method: 'PUT', body: { caras: p.caras, estado: p.estado, nota: p.nota, siglas: p.siglas ?? [] } }),
    onMutate: () => setGuardado('guardando'),
    onError: (e, enviada) => {
      quitarPendiente(enviada);
      setMensajeError(e instanceof ApiError ? e.message : 'No se pudo guardar');
      setGuardado('error');
    },
    onSuccess: (guardada, enviada) => {
      consultas.setQueryData<Pieza[]>(clave, (lista = []) =>
        lista.some((p) => p.pieza === guardada.pieza) ? lista.map((p) => (p.pieza === guardada.pieza ? guardada : p)) : [...lista, guardada]);
      quitarPendiente(enviada);
      setGuardado('guardado');
      consultas.invalidateQueries({ queryKey: ['odontograma-historial', pacienteId, enviada.pieza] });
      if (atencionId) consultas.invalidateQueries({ queryKey: ['atencion', atencionId] });
    },
  });
  const { mutate } = guardar;
  const aplicarCambio = useCallback((nueva: Pieza) => {
    setPendientes((prev) => new Map(prev).set(nueva.pieza, nueva));
    mutate(nueva);
  }, [mutate]);

  // ── Prótesis: crear, cambiar estado y quitar ──
  const claveProtesis = cq.protesis(pacienteId).queryKey;
  const alTerminarProtesis = (piezas: number[]) => {
    consultas.invalidateQueries({ queryKey: claveProtesis });
    piezas.forEach((n) => consultas.invalidateQueries({ queryKey: ['odontograma-historial', pacienteId, n] }));
    if (atencionId) consultas.invalidateQueries({ queryKey: ['atencion', atencionId] });
  };
  const alFallarProtesis = (e: Error) => {
    consultas.invalidateQueries({ queryKey: claveProtesis });
    setMensajeError(e instanceof ApiError ? e.message : 'No se pudo guardar');
    setGuardado('error');
  };
  const crearProtesis = useMutation({
    mutationFn: (p: Omit<Protesis, 'id'>) => api<Protesis>(`/pacientes/${pacienteId}/odontograma/protesis${sufijo}`, { body: p }),
    onMutate: (p) => {
      setGuardado('guardando');
      // Se dibuja al instante con un id provisional
      consultas.setQueryData<Protesis[]>(claveProtesis, (l = []) => [...l, { ...p, id: -Date.now() }]);
    },
    onSuccess: (p) => { setGuardado('guardado'); alTerminarProtesis(tramo(p.inicio, p.fin) ?? []); },
    onError: alFallarProtesis,
  });
  const estadoProtesis = useMutation({
    mutationFn: (p: Protesis) => api<Protesis>(`/pacientes/${pacienteId}/odontograma/protesis/${p.id}${sufijo}`, { method: 'PATCH', body: { estado: p.estado } }),
    onMutate: (p) => {
      setGuardado('guardando');
      consultas.setQueryData<Protesis[]>(claveProtesis, (l = []) => l.map((x) => (x.id === p.id ? p : x)));
    },
    onSuccess: (p) => { setGuardado('guardado'); alTerminarProtesis(tramo(p.inicio, p.fin) ?? []); },
    onError: alFallarProtesis,
  });
  const quitarProtesis = useMutation({
    mutationFn: (p: Protesis) => api(`/pacientes/${pacienteId}/odontograma/protesis/${p.id}${sufijo}`, { method: 'DELETE' }),
    onMutate: (p) => {
      setGuardado('guardando');
      consultas.setQueryData<Protesis[]>(claveProtesis, (l = []) => l.filter((x) => x.id !== p.id));
    },
    onSuccess: (_r, p) => { setGuardado('guardado'); alTerminarProtesis(tramo(p.inicio, p.fin) ?? []); },
    onError: alFallarProtesis,
  });
  const confirmar = useConfirmar();
  const crearP = crearProtesis.mutate, cambiarP = estadoProtesis.mutate;
  const quitarP = async (p: Protesis) => {
    if (await confirmar({ tono: 'peligro', titulo: '¿Quitar esta prótesis del odontograma?', textoBoton: 'Sí, quitar', detalle: [['Piezas', `${p.inicio} a ${p.fin}`]] })) quitarProtesis.mutate(p);
  };

  useEffect(() => {
    if (!avisoPuente) return;
    const t = setTimeout(() => setAvisoPuente(null), 3500);
    return () => clearTimeout(t);
  }, [avisoPuente]);

  useEffect(() => {
    if (guardado !== 'guardado') return;
    const t = setTimeout(() => setGuardado('reposo'), 1800);
    return () => clearTimeout(t);
  }, [guardado]);

  // La función de clic es siempre la misma (lee el estado actual desde una ref).
  // Así cada diente solo se redibuja cuando cambian SUS datos.
  const actual = useRef({ editable, herramienta, mapa, protesis, inicioPuente, estadoPuente });
  actual.current = { editable, herramienta, mapa, protesis, inicioPuente, estadoPuente };
  const alPulsar = useCallback((n: number, cara: Cara | null) => {
    const { editable, herramienta, mapa, protesis, inicioPuente, estadoPuente } = actual.current;
    setSeleccion(n);
    if (!editable || herramienta === 'seleccionar') return;

    if (herramienta === 'protesis') {
      const existente = protesisDe(protesis, n);
      if (existente) { quitarP(existente); setInicioPuente(null); return; } // pulsar sobre un puente lo quita
      if (inicioPuente === null || inicioPuente === n) { setInicioPuente(inicioPuente === n ? null : n); return; }
      const piezas = tramo(inicioPuente, n);
      if (!piezas) { setAvisoPuente('La pieza final debe estar en la misma arcada que la primera'); return; }
      if (piezas.some((x) => protesisDe(protesis, x))) { setAvisoPuente('Ese tramo se cruza con otra prótesis'); return; }
      crearP({ inicio: inicioPuente, fin: n, estado: estadoPuente });
      setInicioPuente(null);
      return;
    }

    const nueva = aplicar(mapa.get(n) ?? piezaVacia(n), herramienta, cara);
    if (nueva) aplicarCambio(nueva);
    else if (herramienta === 'borrar') {
      const existente = protesisDe(protesis, n); // sin marcas en la pieza: Borrar quita el puente
      if (existente) quitarP(existente);
    }
  }, [aplicarCambio, crearP, quitarP]);

  // Atajos: teclas 1–9 eligen herramienta, Esc vuelve a "Seleccionar"
  useEffect(() => {
    if (!editable) return;
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'Escape') setHerramienta('seleccionar');
      const i = e.key === '0' ? 9 : Number(e.key) - 1;
      if (HERRAMIENTAS[i]) setHerramienta(HERRAMIENTAS[i].id);
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [editable]);

  if (consulta.isLoading) return <Tarjeta><Cargando texto="Cargando odontograma…" /></Tarjeta>;
  if (consulta.error) return <Tarjeta><p className="text-sm text-danger">{(consulta.error as ApiError).message}</p></Tarjeta>;

  const totales = contar(piezasBase ?? []);
  const fila = (piezas: number[]) => (
    <Fila piezas={piezas} dato={dato} herramienta={herramienta} seleccion={seleccion} editable={editable} alPulsar={alPulsar}
      protesis={protesis} inicioPuente={inicioPuente} colorPuente={COLOR_PROTESIS[estadoPuente]} />
  );
  const puenteElegido = seleccion ? protesisDe(protesis, seleccion) : undefined;
  const recuadros = (piezas: number[], casilla: number) => (
    <Recuadros piezas={piezas} casilla={casilla} dato={dato} seleccion={seleccion} alElegir={setSeleccion} />
  );

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Tarjeta className="min-w-0">
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold">Odontograma</h2>
          <button onClick={() => setVerTemporales(!temporales)} aria-pressed={temporales}
            className={cx('rounded-full px-3 py-1 text-xs font-semibold transition', temporales ? 'bg-brand text-white' : 'bg-canvas text-muted hover:bg-brand-soft hover:text-brand')}>
            Dientes de leche
          </button>
          <span className="ml-auto"><EstadoGuardado estado={guardado} mensaje={mensajeError} /></span>
          {opcionesVista.length > 0 && (
            <div className="flex gap-0.5 rounded-xl bg-canvas p-1" role="tablist" aria-label="Versión del odontograma">
              {[{ id: 'actual' as const, texto: 'Actual' }, ...opcionesVista].map((o) => (
                <button key={o.id} role="tab" aria-selected={vista === o.id} onClick={() => setVista(o.id)}
                  className={cx('rounded-[7px] px-3 py-1 text-xs transition', vista === o.id ? 'bg-white font-bold text-ink shadow-sm' : 'font-medium text-muted hover:text-ink')}>
                  {o.texto}
                </button>
              ))}
            </div>
          )}
        </header>

        {copia ? (
          <p className="mb-2 rounded-xl bg-info-soft px-3.5 py-2.5 text-[13px] font-medium text-info">
            Estás viendo la copia {copia.tipo === 'inicial' ? 'inicial' : 'guardada al empezar la atención'} del {fechaCorta(copia.creadoEn)}. Es solo de lectura.
          </p>
        ) : soloLectura ? (
          <p className="mb-2 rounded-xl bg-canvas px-3.5 py-2.5 text-[13px] text-muted">Atención cerrada: el odontograma ya no se edita desde aquí.</p>
        ) : editable ? (
          <BarraHerramientas activa={herramienta} elegir={setHerramienta}
            estadoPuente={estadoPuente} elegirEstadoPuente={setEstadoPuente} inicioPuente={inicioPuente} avisoPuente={avisoPuente} />
        ) : (
          <p className="mb-2 rounded-xl bg-canvas px-3.5 py-2.5 text-[13px] text-muted">
            Vista de solo lectura: el odontograma lo edita el personal clínico.
          </p>
        )}

        {/* Las arcadas: si no caben (celular o tablet), se achican para verse completas */}
        <Ajustar className="pb-1 pt-4">
          <LayoutGroup id={`odontograma-${pacienteId}`}>
            {/* Molde del MINSA (NTS 188): recuadros de siglas, piezas permanentes, temporales y otra vez recuadros */}
            <motion.div initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.007 } } }}
              className="relative mx-auto flex w-max flex-col items-center gap-1">
              {/* Línea media vertical que cruza todo el odontograma */}
              <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line" />
              <Rotulos />
              <div className="flex flex-col items-center gap-[3px]">
                {recuadros(PERMANENTES.superior, 1)}
                {recuadros(PERMANENTES.superior, 0)}
                {temporales && recuadros(TEMPORALES.superior, 0)}
              </div>
              {fila(PERMANENTES.superior)}
              <AnimatePresence initial={false}>
                {temporales && (
                  <motion.div key="temporales" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex flex-col items-center gap-1 overflow-hidden">
                    <motion.div initial="oculto" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.01, delayChildren: 0.05 } } }}
                      className="flex flex-col items-center gap-1 px-1 py-1">
                      {fila(TEMPORALES.superior)}
                      <div className="h-[1.5px] w-full bg-[#94A3B3]" />
                      {fila(TEMPORALES.inferior)}
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
              {!temporales && <div className="my-1 h-[1.5px] w-full bg-[#94A3B3]" />}
              {fila(PERMANENTES.inferior)}
              <div className="flex flex-col items-center gap-[3px]">
                {temporales && recuadros(TEMPORALES.inferior, 0)}
                {recuadros(PERMANENTES.inferior, 0)}
                {recuadros(PERMANENTES.inferior, 1)}
              </div>
            </motion.div>
          </LayoutGroup>
        </Ajustar>

        <Especificaciones pacienteId={pacienteId} editable={editable} oculto={!!copia} />

        <footer className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-4 text-xs text-muted">
          <Contador color={ROJO} n={totales.caries} texto="caras con caries" />
          <Contador color={AZUL} n={totales.restauraciones} texto="restauraciones" />
          <Contador color={ROJO} n={totales.porExtraer} texto="por extraer" />
          <Contador color={AZUL} n={totales.ausentes} texto="ausentes" />
          <Contador color={ROJO} n={protesis.filter((p) => p.estado === 'malo').length} texto="prótesis en mal estado" />
          <span className="ml-auto">Rojo: pendiente · Azul: realizado o existente</span>
        </footer>
      </Tarjeta>

      <PanelPieza pacienteId={pacienteId} dato={seleccion ? dato(seleccion) : null} herramienta={herramienta}
        editable={editable} alPulsar={alPulsar} guardar={aplicarCambio}
        puente={puenteElegido} cambiarPuente={cambiarP} quitarPuente={quitarP} />
    </div>
  );
}

interface FilaProps {
  piezas: number[]; dato: (n: number) => Pieza; herramienta: Herramienta; seleccion: number | null;
  editable: boolean; alPulsar: (n: number, cara: Cara | null) => void;
  protesis: Protesis[]; inicioPuente: number | null; colorPuente: string;
}
type Caja = { x: number; y: number; w: number; h: number };

const Fila = memo(function Fila({ piezas, dato, herramienta, seleccion, editable, alPulsar, protesis, inicioPuente, colorPuente }: FilaProps) {
  const mitad = piezas.length / 2;
  const ref = useRef<HTMLDivElement>(null);
  const propias = useMemo(() => protesis.filter((p) => piezas.includes(p.inicio)), [protesis, piezas]);
  const enPuente = useMemo(() => new Set(propias.flatMap((p) => tramo(p.inicio, p.fin) ?? [])), [propias]);
  const marcando = inicioPuente !== null && piezas.includes(inicioPuente);
  const [cajas, setCajas] = useState<Record<number, Caja>>({});

  // Posición de cada dibujo dentro de la fila. Se usan medidas de diseño (offset),
  // no getBoundingClientRect, para que la animación de entrada de los dientes no las altere.
  const medir = useCallback(() => {
    const fila = ref.current;
    if (!fila) return;
    const r: Record<number, Caja> = {};
    fila.querySelectorAll<HTMLElement>('[data-dibujo]').forEach((el) => {
      let x = 0, y = 0;
      for (let e: HTMLElement | null = el; e && e !== fila; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop; }
      r[Number(el.dataset.dibujo)] = { x, y, w: el.offsetWidth, h: el.offsetHeight };
    });
    setCajas(r);
  }, []);
  const hayDibujo = propias.length > 0 || marcando;
  useLayoutEffect(() => { if (hayDibujo) medir(); }, [hayDibujo, medir]);
  useEffect(() => {
    if (!hayDibujo || !ref.current) return;
    const ro = new ResizeObserver(medir);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [hayDibujo, medir]);

  return (
    <div ref={ref} className="relative flex items-center">
      {piezas.map((n, i) => (
        <div key={n} className="flex items-center">
          {/* Línea media entre el lado derecho y el izquierdo */}
          {i === mitad && <span className="mx-2 w-px self-stretch" />}
          <Diente dato={dato(n)} herramienta={herramienta} seleccionada={seleccion === n} editable={editable} alPulsar={alPulsar} fijo={enPuente.has(n)} />
        </div>
      ))}

      {/* Prótesis parcial fija: un marco que une las piezas y un círculo en cada una */}
      <AnimatePresence>
        {propias.map((p) => {
          const t = tramo(p.inicio, p.fin)!;
          const a = cajas[t[0]], b = cajas[t[t.length - 1]];
          if (!a || !b) return null;
          const color = COLOR_PROTESIS[p.estado];
          const m = 4;
          return (
            <Fragment key={p.id > 0 ? `${p.inicio}-${p.fin}` : p.id}>
              <motion.div
                className="pointer-events-none absolute rounded-[14px] border-[2.5px]"
                style={{ left: a.x - m, top: a.y - m, width: b.x + b.w - a.x + 2 * m, height: a.h + 2 * m, originX: 0 }}
                initial={{ scaleX: 0, opacity: 0, borderColor: color }} animate={{ scaleX: 1, opacity: 1, borderColor: color }}
                exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              />
              {t.map((n, i) => {
                const c = cajas[n];
                return c && (
                  <motion.span key={n} className="pointer-events-none absolute rounded-full border-2"
                    style={{ left: c.x + 2, top: c.y + 2, width: c.w - 4, height: c.h - 4 }}
                    initial={{ scale: 0, opacity: 0, borderColor: color }} animate={{ scale: 1, opacity: 1, borderColor: color }}
                    exit={{ scale: 0.6, opacity: 0 }} transition={{ delay: 0.12 + i * 0.05, type: 'spring', stiffness: 420, damping: 22 }} />
                );
              })}
            </Fragment>
          );
        })}
      </AnimatePresence>

      {/* Primer extremo elegido: espera a que pulses el otro */}
      <AnimatePresence>
        {marcando && cajas[inicioPuente!] && (
          <motion.span key="inicio-puente" className="pointer-events-none absolute rounded-[12px] border-2 border-dashed"
            style={{ left: cajas[inicioPuente!].x - 5, top: cajas[inicioPuente!].y - 5, width: cajas[inicioPuente!].w + 10, height: cajas[inicioPuente!].h + 10, borderColor: colorPuente }}
            initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: [1, 1.08, 1] }} exit={{ opacity: 0 }}
            transition={{ scale: { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } }} />
        )}
      </AnimatePresence>
    </div>
  );
});

/**
 * Achica su contenido (sin pasarse de su tamaño real) para que quepa a lo ancho.
 * Usa transform: las posiciones de los puentes se calculan con offsetLeft y no se alteran.
 */
function Ajustar({ className, children }: { className?: string; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState({ escala: 1, alto: 0 });
  useLayoutEffect(() => {
    const c = caja.current, d = contenido.current;
    if (!c || !d) return;
    const medir = () => {
      const escala = Math.min(1, c.clientWidth / Math.max(1, d.offsetWidth));
      setMedida({ escala, alto: d.offsetHeight * escala });
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(c); ro.observe(d);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className={cx('relative overflow-hidden', className)}>
      <div style={{ height: medida.escala < 1 ? medida.alto : undefined }}>
        <div ref={contenido} className="mx-auto w-max origin-top-left" style={{ transform: medida.escala < 1 ? `scale(${medida.escala})` : undefined, marginLeft: medida.escala < 1 ? 0 : undefined }}>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Una fila de recuadros de siglas (NTS 188-MINSA), alineada con las piezas. */
const Recuadros = memo(function Recuadros({ piezas, casilla, dato, seleccion, alElegir }: {
  piezas: number[]; casilla: number; dato: (n: number) => Pieza; seleccion: number | null; alElegir: (n: number) => void;
}) {
  const mitad = piezas.length / 2;
  return (
    <div className="flex">
      {piezas.map((n, i) => {
        if (casilla >= recuadrosDe(n)) return null;
        const { siglas, deducidas } = siglasDe(dato(n));
        const s = siglas[casilla];
        return (
          <div key={n} className="flex">
            {i === mitad && <span className="mx-2 w-px" />}
            <button type="button" onClick={() => alElegir(n)}
              title={s ? `${n} · ${NOMBRE_SIGLA.get(s.texto) ?? s.texto}${deducidas ? ' (según el estado de la pieza)' : ''}` : `Recuadro de la pieza ${n}`}
              className={cx('mx-[2px] grid h-[19px] w-[38px] place-items-center rounded-[4px] border bg-white text-[10px] font-extrabold leading-none tracking-wide transition hover:border-brand',
                seleccion === n ? 'border-brand ring-1 ring-brand' : 'border-[#B5BFCC]')}
              style={{ color: s ? (s.color === 'rojo' ? ROJO : AZUL) : undefined }}>
              {s?.texto ?? ''}
            </button>
          </div>
        );
      })}
    </div>
  );
});

/** "Especificaciones" al pie del odontograma: observaciones generales que no caben en una pieza. */
function Especificaciones({ pacienteId, editable, oculto }: { pacienteId: number; editable: boolean; oculto: boolean }) {
  const cliente = useQueryClient();
  const consulta = useQuery(cq.especificaciones(pacienteId));
  const clave = cq.especificaciones(pacienteId).queryKey;
  const [texto, setTexto] = useState<string | null>(null);
  const guardar = useMutation({
    mutationFn: (t: string) => api<{ texto: string }>(`/pacientes/${pacienteId}/odontograma/especificaciones`, { method: 'PUT', body: { texto: t } }),
    onSuccess: (r) => { cliente.setQueryData(clave, r); setTexto(null); },
  });
  if (oculto) return null;
  const valor = texto ?? consulta.data?.texto ?? '';
  const alSalir = () => { if (texto !== null && texto.trim() !== (consulta.data?.texto ?? '')) guardar.mutate(texto); else setTexto(null); };
  return (
    <label className="mt-5 block">
      <span className="mb-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-subtle">
        Especificaciones
        {guardar.isPending && <Loader2 className="size-3 animate-spin" />}
        {guardar.isSuccess && texto === null && <Check className="size-3 text-ok" strokeWidth={3} />}
      </span>
      <textarea value={valor} onChange={(e) => setTexto(e.target.value)} onBlur={alSalir} disabled={!editable} rows={3} maxLength={2000}
        placeholder={editable ? 'Observaciones generales del odontograma (hábitos, oclusión, higiene…)' : 'Sin especificaciones'}
        className="w-full resize-none rounded-xl border border-line bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_23px,#E5E8F0_23px,#E5E8F0_24px)] bg-white px-3 py-[3px] text-[13px] leading-6 outline-none focus:border-brand disabled:bg-canvas" />
    </label>
  );
}

function Rotulos() {
  return (
    <div className="flex w-full justify-between px-2 text-[11px] font-semibold uppercase tracking-wide text-subtle">
      <span>Derecha</span><span>Izquierda</span>
    </div>
  );
}

interface BarraProps {
  activa: Herramienta; elegir: (h: Herramienta) => void;
  estadoPuente: EstadoProtesis; elegirEstadoPuente: (e: EstadoProtesis) => void;
  inicioPuente: number | null; avisoPuente: string | null;
}
function BarraHerramientas({ activa, elegir, estadoPuente, elegirEstadoPuente, inicioPuente, avisoPuente }: BarraProps) {
  const actual = HERRAMIENTAS.find((h) => h.id === activa)!;
  const ayuda = activa === 'protesis'
    ? (inicioPuente === null ? 'Pulsa la pieza de un extremo de la prótesis.' : `Extremo: pieza ${inicioPuente}. Ahora pulsa la pieza del otro extremo (o la misma para cancelar).`)
    : `${actual.ayuda}. ${activa !== 'seleccionar' ? 'Vuelve a pulsar sobre una marca para quitarla.' : ''}`;
  return (
    <div>
      <div role="toolbar" aria-label="Herramientas del odontograma" className="flex flex-wrap gap-1 rounded-xl bg-canvas p-1">
        {HERRAMIENTAS.map((h, i) => {
          const on = h.id === activa;
          return (
            <button key={h.id} onClick={() => elegir(h.id)} aria-pressed={on} title={`${h.ayuda} (tecla ${(i + 1) % 10})`}
              className="relative rounded-[9px] px-3 py-1.5 text-[13px]">
              {on && (
                <motion.span layoutId="herramienta-activa" className="absolute inset-0 rounded-[9px] bg-white shadow-sm ring-1 ring-line"
                  transition={{ type: 'spring', stiffness: 520, damping: 36 }} />
              )}
              <span className={cx('relative flex items-center gap-1.5', on ? 'font-bold text-ink' : 'font-medium text-muted')}>
                <IconoHerramienta id={h.id} color={h.color} /> {h.texto}
              </span>
            </button>
          );
        })}
      </div>
      <AnimatePresence initial={false}>
        {activa === 'protesis' && (
          <motion.div key="opciones-puente" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden">
            <div className="mt-2 flex items-center gap-2 text-xs">
              <span className="font-semibold">Estado:</span>
              {(['bueno', 'malo'] as const).map((e) => (
                <button key={e} onClick={() => elegirEstadoPuente(e)} aria-pressed={estadoPuente === e}
                  className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition',
                    estadoPuente === e ? 'bg-white shadow-sm ring-1 ring-line' : 'text-muted hover:bg-canvas')}>
                  <span className="size-2.5 rounded-full" style={{ background: COLOR_PROTESIS[e] }} />
                  {e === 'bueno' ? 'Buen estado' : 'Mal estado'}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={avisoPuente ?? ayuda} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          className={cx('mt-2 text-xs', avisoPuente ? 'font-semibold text-danger' : 'text-muted')}>
          {avisoPuente ?? ayuda}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

function IconoHerramienta({ id, color }: { id: Herramienta; color: string }) {
  if (id === 'seleccionar') return <MousePointer2 className="size-3.5" />;
  if (id === 'borrar') return <Eraser className="size-3.5" />;
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" aria-hidden>
      {(id === 'caries' || id === 'restauracion') && <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" fill={color} stroke="none" />}
      {(id === 'extraccion' || id === 'ausente') && <path d="M3 3l10 10M13 3L3 13" />}
      {id === 'corona' && <circle cx="8" cy="8" r="5.5" />}
      {id === 'endodoncia' && <path d="M8 1.5v13" />}
      {id === 'implante' && <rect x="3" y="3" width="10" height="10" rx="2" strokeDasharray="3 2.2" strokeWidth={1.8} />}
      {id === 'protesis' && <><rect x="0.8" y="4" width="14.4" height="8" rx="4" strokeWidth={1.6} /><circle cx="4.8" cy="8" r="2" strokeWidth={1.3} /><circle cx="11.2" cy="8" r="2" strokeWidth={1.3} /></>}
    </svg>
  );
}

function Contador({ color, n, texto }: { color: string; n: number; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-[3px]" style={{ background: color }} />
      <span className="relative inline-block h-4 min-w-[1ch] overflow-hidden text-[13px] font-bold tabular-nums text-ink">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={n} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }}
            transition={{ duration: 0.2 }} className="block leading-4">{n}</motion.span>
        </AnimatePresence>
      </span>
      {texto}
    </span>
  );
}

function EstadoGuardado({ estado, mensaje }: { estado: Guardado; mensaje: string }) {
  return (
    <AnimatePresence mode="wait">
      {estado !== 'reposo' && (
        <motion.span key={estado} role="status" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
          className={cx('inline-flex items-center gap-1.5 text-xs font-semibold',
            estado === 'error' ? 'text-danger' : estado === 'guardado' ? 'text-ok' : 'text-muted')}>
          {estado === 'guardando' && <><Loader2 className="size-3.5 animate-spin" /> Guardando…</>}
          {estado === 'guardado' && <><Check className="size-3.5" strokeWidth={3} /> Guardado</>}
          {estado === 'error' && <><CircleAlert className="size-3.5" /> {mensaje}. Se deshizo el cambio.</>}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** Copias que vale la pena ofrecer: la inicial y la del inicio de esta (o de la última) atención. */
function opcionesDeVista(copias: Instantanea[], atencionId?: number): { id: number; texto: string }[] {
  const op: { id: number; texto: string }[] = [];
  const inicial = copias.find((c) => c.tipo === 'inicial');
  if (inicial) op.push({ id: inicial.id, texto: 'Inicial' });
  const inicios = copias.filter((c) => c.tipo === 'inicio_sesion');
  const antes = atencionId ? inicios.find((c) => c.atencionId === atencionId) : inicios[inicios.length - 1];
  if (antes) op.push({ id: antes.id, texto: atencionId ? 'Al empezar esta atención' : 'Antes de la última atención' });
  return op;
}

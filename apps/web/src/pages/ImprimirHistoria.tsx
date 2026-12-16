import { useQueries } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Simbolo } from '../components/Logo';
import { Boton, Cargando } from '../components/ui';
import { ANTECEDENTES, type Anamnesis } from '../features/historia/HistoriaClinica';
import { Diente } from '../features/odontograma/Diente';
import {
  AZUL, NOMBRE_ESTADO, PERMANENTES, ROJO, TEMPORALES, esTemporal, nombrePieza, piezaVacia, recuadrosDe, siglasDe, type Pieza,
} from '../features/odontograma/modelo';
import { posologia } from '../features/recetas/HojaReceta';
import { consultas } from '../lib/consultas';
import { cx, edad, fechaCorta, fechaLarga, soles, documento } from '../lib/formato';

const nada = () => {};

/** La historia clínica completa en hojas A4, lista para imprimir o "Guardar como PDF". */
export function ImprimirHistoria() {
  const id = Number(useParams().id);
  const [params] = useSearchParams();
  const [pac, odo, pro, plan, evo, recs, clin, esp] = useQueries({
    queries: [consultas.paciente(id), consultas.odontograma(id), consultas.protesis(id), consultas.plan(id),
      consultas.evoluciones(id), consultas.recetas(id), consultas.clinica(), consultas.especificaciones(id)],
  });
  const listo = [pac, odo, pro, plan, evo, recs, clin, esp].every((q) => q.data);

  useEffect(() => {
    if (!listo) return;
    document.title = `Historia clínica · ${pac.data!.nombres} ${pac.data!.apellidos}`;
    if (params.get('imprimir')) setTimeout(() => window.print(), 800);
  }, [listo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!listo) return <div className="grid h-full place-items-center"><Cargando texto="Preparando la historia clínica…" /></div>;
  const p = pac.data!;
  const a = (p.anamnesis ?? {}) as Anamnesis;
  const c = clin.data!;
  const piezas = new Map(odo.data!.map((x) => [x.pieza, x]));
  const dato = (n: number): Pieza => piezas.get(n) ?? piezaVacia(n);
  const conTemporales = odo.data!.some((x) => x.pieza >= 50);
  const notas = odo.data!.filter((x) => x.estado || x.nota);
  const { tratamientos, cuenta } = plan.data!;

  return (
    <div className="min-h-full py-8 print:py-0">
      <style>{'@page { size: A4 portrait; margin: 12mm 10mm; }'}</style>
      <div className="no-imprimir mx-auto mb-5 flex max-w-[210mm] items-center gap-2">
        <Boton variante="secundario" chico onClick={() => window.close()}><ArrowLeft className="size-3.5" /> Cerrar</Boton>
        <span className="flex-1 text-center text-xs text-muted">En la ventana de impresión elige «Guardar como PDF» para descargarla.</span>
        <Boton chico onClick={() => window.print()}><Printer className="size-3.5" /> Imprimir o guardar PDF</Boton>
      </div>

      <article className="hoja-historia mx-auto w-[210mm] space-y-5 rounded-[22px] bg-white px-[12mm] py-[12mm] text-[11.5px] text-ink shadow-[0_30px_60px_-30px_rgba(20,30,80,0.35)] print:w-auto print:p-0">
        {/* Cabecera */}
        <header className="flex items-start gap-3 border-b-2 border-ink pb-4">
          <Simbolo tamano={46} />
          <div className="flex-1">
            <p className="text-lg font-bold tracking-[-0.02em]">{c.nombre}</p>
            <p className="text-muted">{c.direccion}{c.telefono && ` · ${c.telefono}`}{c.whatsapp && ` · WhatsApp ${c.whatsapp}`}</p>
          </div>
          <div className="text-right">
            <p className="text-xl font-semibold tracking-[-0.02em]">Historia clínica</p>
            <p className="font-bold text-brand">{p.hc}</p>
            <p className="text-[10px] text-muted">Impresa el {fechaLarga(new Date())}</p>
          </div>
        </header>

        <Seccion titulo="1. Datos del paciente">
          <div className="grid grid-cols-3 gap-x-6 gap-y-1.5">
            <Dato e="Nombres y apellidos" v={`${p.nombres} ${p.apellidos}`} ancho />
            <Dato e={p.tipoDocumento === 'CE' ? 'C.E.' : p.tipoDocumento === 'PASAPORTE' ? 'Pasaporte' : 'DNI'} v={p.dni ?? '—'} />
            <Dato e="Fecha de nacimiento" v={p.fechaNacimiento ? `${fechaCorta(p.fechaNacimiento)} (${edad(p.fechaNacimiento)})` : '—'} />
            <Dato e="Sexo" v={p.sexo} />
            <Dato e="Estado civil" v={a.estadoCivil} />
            <Dato e="Ocupación" v={a.ocupacion} />
            <Dato e="Celular" v={p.telefono} />
            <Dato e="Correo" v={p.email} />
            <Dato e="Dirección" v={p.direccion} />
            <Dato e="Seguro" v={a.seguro} />
            <Dato e="Contacto de emergencia" v={a.contactoEmergencia} />
            <Dato e="Apoderado" v={a.apoderado} />
          </div>
          {p.alergias && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-1.5 font-bold text-danger">Alergias: {p.alergias}</p>}
        </Seccion>

        <Seccion titulo="2. Anamnesis">
          <Dato e="Motivo de consulta" v={a.motivoConsulta} ancho />
          <Dato e="Enfermedad actual" v={a.enfermedadActual} ancho />
          <table className="mt-2 w-full border-collapse">
            <tbody>
              {chunk(ANTECEDENTES, 2).map((fila, i) => (
                <tr key={i} className="border-b border-line">
                  {fila.map(([k, nombre]) => {
                    const x = a.antecedentes?.[k];
                    return [
                      <td key={`${k}n`} className="w-[26%] py-1 pr-2">{nombre}</td>,
                      <td key={`${k}r`} className={cx('w-[6%] py-1 font-bold', x?.si ? 'text-danger' : 'text-muted')}>{x?.si === true ? 'Sí' : x?.si === false ? 'No' : '—'}</td>,
                      <td key={`${k}d`} className="w-[18%] py-1 pr-3 text-muted">{x?.si ? x.detalle : ''}</td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 grid grid-cols-4 gap-x-6">
            <Dato e="Tratamientos previos" v={a.antOdontologicos} />
            <Dato e="Cepillado" v={a.cepillado} />
            <Dato e="Hilo dental" v={a.hiloDental} />
            <Dato e="Higiene oral" v={a.higieneOral} />
          </div>
          <div className="mt-2 grid grid-cols-6 gap-x-4">
            <Dato e="Presión" v={a.vitales?.presion} /><Dato e="F. cardiaca" v={a.vitales?.fc} /><Dato e="F. resp." v={a.vitales?.fr} />
            <Dato e="Temperatura" v={a.vitales?.temperatura} /><Dato e="Peso" v={a.vitales?.peso} /><Dato e="Talla" v={a.vitales?.talla} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-x-6">
            <Dato e="Examen extraoral" v={a.examenExtraoral} />
            <Dato e="Examen intraoral" v={a.examenIntraoral} />
          </div>
        </Seccion>

        <Seccion titulo="3. Odontograma">
          {/* Mismo molde del MINSA que en pantalla: recuadros, piezas permanentes y temporales, recuadros */}
          <div className="flex flex-col items-center gap-[2px]">
            <FilaImpresa piezas={PERMANENTES.superior} celda={(n) => <Recuadro dato={dato(n)} k={1} />} />
            <FilaImpresa piezas={PERMANENTES.superior} celda={(n) => <Recuadro dato={dato(n)} k={0} />} />
            {conTemporales && <FilaImpresa piezas={TEMPORALES.superior} celda={(n) => <Recuadro dato={dato(n)} k={0} />} />}
            <FilaImpresa piezas={PERMANENTES.superior} celda={(n) => <PiezaImpresa dato={dato(n)} />} />
            {conTemporales && <FilaImpresa piezas={TEMPORALES.superior} celda={(n) => <PiezaImpresa dato={dato(n)} />} />}
            <div className="my-0.5 h-px w-[520px] bg-ink/50" />
            {conTemporales && <FilaImpresa piezas={TEMPORALES.inferior} celda={(n) => <PiezaImpresa dato={dato(n)} />} />}
            <FilaImpresa piezas={PERMANENTES.inferior} celda={(n) => <PiezaImpresa dato={dato(n)} />} />
            {conTemporales && <FilaImpresa piezas={TEMPORALES.inferior} celda={(n) => <Recuadro dato={dato(n)} k={0} />} />}
            <FilaImpresa piezas={PERMANENTES.inferior} celda={(n) => <Recuadro dato={dato(n)} k={0} />} />
            <FilaImpresa piezas={PERMANENTES.inferior} celda={(n) => <Recuadro dato={dato(n)} k={1} />} />
          </div>
          <p className="mt-2 text-[10px]"><b>Especificaciones:</b> {esp.data!.texto || '—'}</p>
          <p className="mt-2 text-center text-[9.5px] text-muted">Rojo: pendiente · Azul: realizado o existente</p>
          {(notas.length > 0 || pro.data!.length > 0) && (
            <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-0.5">
              {notas.map((x) => (
                <li key={x.pieza}><b>{x.pieza}</b> {nombrePieza(x.pieza)}: {[x.estado && NOMBRE_ESTADO[x.estado], x.nota].filter(Boolean).join(' · ')}</li>
              ))}
              {pro.data!.map((b) => <li key={`p${b.id}`}><b>{b.inicio}–{b.fin}</b> Prótesis fija en {b.estado === 'malo' ? 'mal' : 'buen'} estado</li>)}
            </ul>
          )}
        </Seccion>

        <Seccion titulo="4. Plan de tratamiento">
          {!tratamientos.length ? <p className="text-muted">Sin tratamientos registrados.</p> : (
            <table className="w-full border-collapse">
              <thead><tr className="border-b border-ink/40 text-left text-[10px] uppercase text-muted">
                <th className="py-1">Pieza</th><th>Tratamiento</th><th>Sesión</th><th>Estado</th><th className="text-right">Precio</th>
              </tr></thead>
              <tbody>
                {tratamientos.map((t) => (
                  <tr key={t.id} className="border-b border-line">
                    <td className="py-1">{t.pieza ?? '—'}</td><td>{t.descripcion}</td><td>{t.sesion ?? '—'}</td>
                    <td>{t.estado === 'completado' ? `Realizado ${t.realizadoEn ? fechaCorta(t.realizadoEn) : ''}` : t.cita ? `Agendado ${fechaCorta(t.cita.inicio)}` : 'Pendiente'}</td>
                    <td className="text-right">{soles(t.precio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="ml-auto mt-2 w-64 space-y-0.5">
            <Fila e="Total del tratamiento" v={soles(cuenta.totalPlan)} />
            {cuenta.descuentoPlan + cuenta.descuentoCobros > 0 && <Fila e="Descuentos" v={`− ${soles(cuenta.descuentoPlan + cuenta.descuentoCobros)}`} />}
            <Fila e="Pagado" v={soles(cuenta.totalPagado)} />
            <Fila e="Falta pagar" v={soles(cuenta.pendientePlan)} fuerte />
          </div>
        </Seccion>

        <Seccion titulo="5. Notas de evolución">
          {!evo.data!.length ? <p className="text-muted">Sin notas de evolución.</p> : (
            <ul className="space-y-2">
              {evo.data!.map((e) => (
                <li key={e.id} className="break-inside-avoid border-l-2 border-brand pl-3">
                  <p className="font-bold">{fechaCorta(e.fecha)} · {e.doctor}{e.pieza && ` · pieza ${e.pieza}`}</p>
                  <p className="whitespace-pre-line">{e.descripcion}</p>
                </li>
              ))}
            </ul>
          )}
        </Seccion>

        {recs.data!.length > 0 && (
          <Seccion titulo="6. Recetas emitidas">
            <ul className="space-y-1.5">
              {recs.data!.map((r) => (
                <li key={r.id} className="break-inside-avoid">
                  <b>{fechaCorta(r.creadoEn)} · {r.doctor.nombre}</b>{r.diagnostico && ` · ${r.diagnostico}`}
                  <ul className="ml-4 list-disc text-muted">{r.items.map((i, n) => <li key={n}>{i.nombre} {i.concentracion}: {posologia(i)}</li>)}</ul>
                </li>
              ))}
            </ul>
          </Seccion>
        )}

        <div className="grid break-inside-avoid grid-cols-2 gap-16 pt-14">
          <Firma texto="Firma del paciente o apoderado" detalle={`${p.nombres} ${p.apellidos} · ${documento(p)}`} />
          <Firma texto="Firma y sello del odontólogo tratante" detalle="Nombre y N.º COP" />
        </div>
      </article>
    </div>
  );
}

function chunk<T>(l: readonly T[], n: number): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < l.length; i += n) r.push(l.slice(i, i + n) as T[]);
  return r;
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-2 rounded-md bg-canvas px-2.5 py-1 text-[12px] font-bold uppercase tracking-wide text-brand">{titulo}</h2>
      {children}
    </section>
  );
}
function Dato({ e, v, ancho }: { e: string; v?: string | null; ancho?: boolean }) {
  return (
    <p className={cx(ancho && 'col-span-full')}>
      <span className="text-muted">{e}: </span><span className="font-semibold">{v || '—'}</span>
    </p>
  );
}
function Fila({ e, v, fuerte }: { e: string; v: string; fuerte?: boolean }) {
  return <p className={cx('flex justify-between', fuerte && 'border-t border-ink/40 pt-0.5 font-bold')}><span>{e}</span><span>{v}</span></p>;
}
function Firma({ texto, detalle }: { texto: string; detalle: string }) {
  return <div className="border-t border-ink/60 pt-1 text-center"><p className="font-bold">{texto}</p><p className="text-[10px] text-muted">{detalle}</p></div>;
}

/** Fila del odontograma impreso, con la separación de la línea media. */
function FilaImpresa({ piezas, celda }: { piezas: number[]; celda: (n: number) => ReactNode }) {
  return (
    <div className="flex gap-[3px]">
      {piezas.map((n, j) => <div key={n} className={cx('flex w-[26px] justify-center', j === piezas.length / 2 && 'ml-3')}>{celda(n)}</div>)}
    </div>
  );
}

function Recuadro({ dato, k }: { dato: Pieza; k: number }) {
  const s = siglasDe(dato).siglas[k];
  return (
    <span className="grid h-[13px] w-[26px] place-items-center border border-ink/40 text-[7.5px] font-extrabold leading-none"
      style={{ color: s ? (s.color === 'rojo' ? ROJO : AZUL) : undefined }}>{k < recuadrosDe(dato.pieza) ? s?.texto : null}</span>
  );
}

function PiezaImpresa({ dato }: { dato: Pieza }) {
  const n = dato.pieza;
  const sup = n < 30 || (n > 50 && n < 70);
  const num = <span className="text-[8.5px] leading-none text-muted">{n}</span>;
  return (
    <div className={cx('flex flex-col items-center gap-[2px]', !sup && 'flex-col-reverse')}>
      {!esTemporal(n) && num}
      <Diente dato={dato} herramienta="seleccionar" seleccionada={false} editable={false} tamano={24} alPulsar={nada} soloDibujo />
      {esTemporal(n) && num}
    </div>
  );
}

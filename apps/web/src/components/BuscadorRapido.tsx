import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Loader2, Search, Stethoscope, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAbrirAtencion } from '../lib/atenciones';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import { cx, edad, documento } from '../lib/formato';
import type { PacienteResumen } from '../lib/tipos';
import { Avatar, Boton, Insignia } from './ui';

/**
 * Buscador grande de Inicio: escribe nombre, DNI o historia y elige con el mouse o con
 * las flechas + Enter. La tecla "/" lo enfoca desde cualquier parte de la pantalla.
 */
export function BuscadorRapido({ alCrear }: { alCrear: (dni?: string) => void }) {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const cliente = useQueryClient();
  const abrir = useAbrirAtencion();
  const campo = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      const escribiendo = e.target instanceof HTMLElement && e.target.closest('input, textarea, select');
      if (e.key === '/' && !escribiendo) { e.preventDefault(); campo.current?.focus(); }
    };
    window.addEventListener('keydown', atajo);
    return () => window.removeEventListener('keydown', atajo);
  }, []);

  const resultados = useQuery({ ...consultas.pacientes(busqueda), enabled: busqueda.length >= 2 });
  const lista = (resultados.data ?? []).slice(0, 6);
  useEffect(() => setActivo(0), [busqueda]);

  const verHistoria = (p: PacienteResumen) => navegar(`/pacientes/${p.id}`);
  const atender = (p: PacienteResumen) => abrir.mutate({ pacienteId: p.id });
  const precargar = (p: PacienteResumen) => {
    cliente.prefetchQuery(consultas.paciente(p.id));
    cliente.prefetchQuery(consultas.odontograma(p.id));
  };
  const esDni = /^\d{8}$/.test(busqueda);
  const mostrar = abierto && busqueda.length >= 2;

  function teclas(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setAbierto(false); campo.current?.blur(); return; }
    if (!lista.length) { if (e.key === 'Enter' && esDni) alCrear(busqueda); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((i) => (i + 1) % lista.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((i) => (i - 1 + lista.length) % lista.length); }
    if (e.key === 'Enter') { e.preventDefault(); verHistoria(lista[activo]); }
  }

  return (
    <div className="relative flex-1">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-6 top-1/2 z-10 size-5 -translate-y-1/2 text-ink" />
        <input ref={campo} value={q} onChange={(e) => { setQ(e.target.value); setAbierto(true); }}
          onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 150)} onKeyDown={teclas}
          placeholder="Buscar paciente por nombre, DNI o historia…" aria-label="Buscar paciente"
          className="h-[72px] w-full rounded-full border border-transparent bg-canvas pl-14 pr-16 text-lg font-medium outline-none transition placeholder:font-normal placeholder:text-subtle focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10" />
        {resultados.isFetching
          ? <Loader2 className="absolute z-10 right-5 top-1/2 size-5 -translate-y-1/2 animate-spin text-subtle" />
          : !q && <kbd className="absolute z-10 right-5 top-1/2 -translate-y-1/2 rounded-md border border-line bg-canvas px-2 py-0.5 text-xs font-semibold text-muted">/</kbd>}
      </label>

      <AnimatePresence>
        {mostrar && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}
            className="absolute inset-x-0 top-[80px] z-30 overflow-hidden rounded-2xl border border-line bg-white p-2 shadow-xl">
            {resultados.isLoading ? (
              <p className="px-4 py-6 text-center text-sm text-muted">Buscando…</p>
            ) : !lista.length ? (
              <div className="flex items-center gap-3 px-4 py-4">
                <p className="flex-1 text-sm text-muted">No hay pacientes que coincidan con “{busqueda}”.</p>
                <Boton chico onMouseDown={(e) => e.preventDefault()} onClick={() => alCrear(esDni ? busqueda : undefined)}>
                  <UserPlus className="size-3.5" /> {esDni ? `Crear con DNI ${busqueda}` : 'Crear paciente'}
                </Boton>
              </div>
            ) : (
              <ul role="listbox">
                {lista.map((p, i) => (
                  <li key={p.id} role="option" aria-selected={i === activo}
                    onMouseEnter={() => { setActivo(i); precargar(p); }} onMouseDown={(e) => e.preventDefault()}
                    onClick={() => verHistoria(p)}
                    className={cx('flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5', i === activo && 'bg-canvas')}>
                    <Avatar nombre={`${p.nombres} ${p.apellidos}`} color="#2B59D9" tamano={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-bold">{p.nombres} {p.apellidos}</p>
                      <p className="text-xs text-muted">{documento(p)} · {p.hc} · {edad(p.fechaNacimiento)}</p>
                    </div>
                    {p.alergias && <Insignia tono="danger">Alergia: {p.alergias}</Insignia>}
                    {usuario!.esDoctor && (
                      <Boton chico variante="suave" cargando={abrir.isPending && abrir.variables?.pacienteId === p.id}
                        onClick={(e) => { e.stopPropagation(); atender(p); }}>
                        <Stethoscope className="size-3.5" /> Atender
                      </Boton>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">Historia <ArrowRight className="size-3.5" /></span>
                  </li>
                ))}
              </ul>
            )}
            {abrir.error && <p className="px-4 pb-2 text-xs font-medium text-danger">{abrir.error.message}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

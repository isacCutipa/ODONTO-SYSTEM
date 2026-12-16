import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { Clock, KeyRound, Plus, X } from 'lucide-react';
import { EditorHorario } from '../../components/EditorHorario';
import { useState } from 'react';
import { Aviso, Avatar, Boton, Campo, Cargando, Insignia, Portal, Tarjeta } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { consultas } from '../../lib/consultas';
import { cx } from '../../lib/formato';
import type { UsuarioClinica } from '../../lib/tipos';
import { CampoClave, ElegirColor, NOMBRE_ROL } from './campos';

type Rol = UsuarioClinica['rol'];
type Borrador = Omit<UsuarioClinica, 'id' | 'creadoEn'> & { id?: number; clave: string };
const NUEVO: Borrador = { nombre: '', email: '', telefono: '', rol: 'doctor', esDoctor: true, especialidad: '', cop: '', color: '#2B59D9', activo: true, clave: '', turnos: [], enWeb: true };
const mensaje = (e: unknown) => { const x = e as ApiError | null; return x ? x.errores?.map((m) => m.mensaje).join('. ') || x.message : null; };

/** Usuarios de la clínica: crear, editar datos y rol, desactivar y restablecer contraseña. */
export function AdminUsuarios() {
  const lista = useQuery(consultas.usuarios());
  const [editando, setEditando] = useState<Borrador | null>(null);

  return (
    <Tarjeta titulo="Usuarios de la clínica" accion={<Boton chico onClick={() => setEditando({ ...NUEVO })}><Plus className="size-3.5" /> Nuevo usuario</Boton>}>
      {lista.isLoading ? <Cargando /> : (
        <ul className="divide-y divide-line">
          {lista.data?.map((u) => (
            <li key={u.id}>
              <button onClick={() => setEditando({ ...u, clave: '' })}
                className={cx('flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left transition hover:bg-white/70', !u.activo && 'opacity-50')}>
                <Avatar nombre={u.nombre} color={u.color} tamano={38} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{u.nombre}</p>
                  <p className="truncate text-xs text-muted">{u.email}{u.especialidad && ` · ${u.especialidad}`}</p>
                </div>
                <Insignia tono={u.rol === 'admin' ? 'brand' : u.rol === 'doctor' ? 'info' : 'neutro'}>{NOMBRE_ROL[u.rol]}</Insignia>
                {u.esDoctor && u.rol !== 'doctor' && <Insignia tono="info">Atiende</Insignia>}
                {!u.activo && <Insignia tono="danger">Desactivado</Insignia>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <AnimatePresence>{editando && <Editor key={editando.id ?? 'nuevo'} inicial={editando} cerrar={() => setEditando(null)} />}</AnimatePresence>
    </Tarjeta>
  );
}

function Editor({ inicial, cerrar }: { inicial: Borrador; cerrar: () => void }) {
  const { usuario } = useAuth();
  const cliente = useQueryClient();
  const [u, setU] = useState<Borrador>(inicial);
  const [nuevaClave, setNuevaClave] = useState('');
  const esNuevo = !u.id;
  const yo = u.id === usuario!.id;
  const set = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setU((x) => ({ ...x, [k]: v }));
  const clinica = useQuery(consultas.clinica());
  const elegirRol = (rol: Rol) => setU((x) => ({ ...x, rol, esDoctor: rol === 'doctor' ? true : rol === 'recepcion' ? false : x.esDoctor }));

  const guardar = useMutation({
    mutationFn: () => {
      const datos = {
        nombre: u.nombre, email: u.email, telefono: u.telefono, rol: u.rol, esDoctor: u.esDoctor,
        especialidad: u.esDoctor ? u.especialidad : null, cop: u.esDoctor ? u.cop : null, color: u.color, activo: u.activo,
        turnos: u.esDoctor ? u.turnos : [], enWeb: u.enWeb,
      };
      return esNuevo ? api('/usuarios', { body: { ...datos, clave: u.clave } }) : api(`/usuarios/${u.id}`, { method: 'PATCH', body: datos });
    },
    onSuccess: () => { cliente.invalidateQueries({ queryKey: ['usuarios'] }); cliente.invalidateQueries({ queryKey: ['doctores'] }); cerrar(); },
  });
  const restablecer = useMutation({
    mutationFn: () => api(`/usuarios/${u.id}/clave`, { body: { nueva: nuevaClave } }),
    onSuccess: () => setNuevaClave(''),
  });

  return (
    <Portal>
      <motion.div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/35 p-4 backdrop-blur-[3px]"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}>
        <motion.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 380, damping: 32 }} onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-3xl overflow-hidden rounded-[32px] bg-white shadow-[0_40px_80px_-30px_rgba(20,30,80,0.45)]">

          {/* Portada con el color de la persona */}
          <div className="relative h-28 overflow-hidden" style={{ background: `linear-gradient(120deg, ${u.color}33, ${u.color}14 55%, #f3f4f8)` }}>
            <span aria-hidden className="absolute -right-10 -top-16 size-56 rounded-full blur-3xl" style={{ background: `${u.color}55` }} />
            <span aria-hidden className="absolute -left-10 top-6 size-40 rounded-full bg-white/60 blur-2xl" />
            <button onClick={cerrar} aria-label="Cerrar" className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-white/80 text-muted backdrop-blur transition hover:bg-white hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          <div className="-mt-12 flex items-end gap-4 px-8">
            <motion.div key={u.color} initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="rounded-full bg-white p-1.5 shadow-lg">
              <Avatar nombre={u.nombre || '?'} color={u.color} tamano={88} />
            </motion.div>
            <div className="min-w-0 flex-1 pb-2">
              <h2 className="truncate text-2xl font-semibold tracking-[-0.03em]">{u.nombre || (esNuevo ? 'Nuevo usuario' : '')}</h2>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Insignia tono="brand">{NOMBRE_ROL[u.rol]}</Insignia>
                {u.esDoctor && <Insignia tono="info">Atiende pacientes</Insignia>}
                {!esNuevo && !u.activo && <Insignia tono="danger">Desactivado</Insignia>}
                {yo && <Insignia>Eres tú</Insignia>}
              </div>
            </div>
          </div>

          <div className="grid gap-6 px-8 pb-6 pt-6 md:grid-cols-[minmax(0,1fr)_280px]">
            {/* Datos */}
            <div className="space-y-4">
              <Seccion titulo="Datos personales">
                <Campo etiqueta="Nombre completo" value={u.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Dra. Ana Pérez" />
                <div className="grid grid-cols-2 gap-3">
                  <Campo etiqueta="Correo para iniciar sesión" type="email" value={u.email} onChange={(e) => set('email', e.target.value)} placeholder="ana@odontofamily.pe" />
                  <Campo etiqueta="Celular" value={u.telefono ?? ''} onChange={(e) => set('telefono', e.target.value)} inputMode="tel" placeholder="987 654 321" />
                </div>
                <AnimatePresence initial={false}>
                  {u.esDoctor && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <div className="grid grid-cols-2 gap-3">
                        <Campo etiqueta="Especialidad" value={u.especialidad ?? ''} onChange={(e) => set('especialidad', e.target.value)} placeholder="Odontología general" />
                        <Campo etiqueta="N.º COP" value={u.cop ?? ''} onChange={(e) => set('cop', e.target.value)} placeholder="12345" />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </Seccion>

              {u.esDoctor && (
                <Seccion titulo="Horario del doctor" icono={<Clock className="size-4" />}>
                  <Interruptor activo={!u.turnos.length} texto="Atiende en todo el horario de la clínica"
                    detalle={u.turnos.length ? 'Tiene su propio horario: la agenda no deja citarlo fuera de él' : 'Apágalo si viene solo algunos días u horas'}
                    onChange={(v) => set('turnos', v ? [] : (clinica.data?.turnos?.length ? clinica.data.turnos : [1, 2, 3, 4, 5].map((dia) => ({ dia, desde: '09:00', hasta: '13:00' }))))} />
                  {u.turnos.length > 0 && <EditorHorario valor={u.turnos} onChange={(t) => set('turnos', t)} />}
                  <Interruptor activo={u.enWeb} onChange={(v) => set('enWeb', v)} texto="Aparece en la página web" detalle="Con su nombre, especialidad y COP" />
                </Seccion>
              )}

              <Seccion titulo="Color en la agenda">
                <ElegirColor valor={u.color} onChange={(c) => set('color', c)} />
              </Seccion>

              <Seccion titulo={esNuevo ? 'Contraseña inicial' : 'Restablecer contraseña'} icono={<KeyRound className="size-4" />}>
                {esNuevo ? (
                  <CampoClave etiqueta="Contraseña" valor={u.clave} onChange={(v) => set('clave', v)} medidor autoComplete="new-password" />
                ) : (
                  <>
                    <p className="-mt-1 text-xs text-muted">Por si olvidó la suya. Pásale la nueva en persona; luego puede cambiarla desde su perfil.</p>
                    <div className="flex items-end gap-2">
                      <div className="flex-1"><CampoClave etiqueta="Nueva contraseña" valor={nuevaClave} onChange={setNuevaClave} medidor autoComplete="new-password" /></div>
                      <Boton variante="secundario" className="mb-[1px]" disabled={nuevaClave.length < 8} cargando={restablecer.isPending} onClick={() => restablecer.mutate()}>Restablecer</Boton>
                    </div>
                    {restablecer.error && <Aviso>{mensaje(restablecer.error)}</Aviso>}
                    {restablecer.isSuccess && <p className="text-xs font-semibold text-ok">Contraseña restablecida</p>}
                  </>
                )}
              </Seccion>
            </div>

            {/* Rol y acceso */}
            <div className="space-y-4">
              <Seccion titulo="Rol">
                <div className="space-y-2">
                  {(['doctor', 'recepcion', 'admin'] as Rol[]).map((r) => {
                    const activo = u.rol === r;
                    return (
                      <button key={r} type="button" onClick={() => elegirRol(r)} disabled={yo && r !== 'admin'}
                        className={cx('flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left ring-1 ring-inset transition disabled:opacity-40',
                          activo ? 'bg-ink text-white ring-ink' : 'bg-white ring-line hover:ring-subtle')}>
                        <span className={cx('grid size-5 shrink-0 place-items-center rounded-full border-2', activo ? 'border-white' : 'border-subtle')}>
                          {activo && <span className="size-2 rounded-full bg-white" />}
                        </span>
                        <span>
                          <span className="block text-[13px] font-bold">{NOMBRE_ROL[r]}</span>
                          <span className={cx('block text-[11px]', activo ? 'text-white/70' : 'text-muted')}>
                            {r === 'doctor' ? 'Atiende y ve la historia' : r === 'recepcion' ? 'Agenda, pacientes y cobros' : 'Todo, incluida la configuración'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {u.rol === 'admin' && (
                  <Interruptor activo={u.esDoctor} onChange={(v) => set('esDoctor', v)} texto="También atiende pacientes" detalle="Aparece en la agenda" />
                )}
              </Seccion>

              {!esNuevo && !yo && (
                <Seccion titulo="Acceso">
                  <Interruptor activo={u.activo} onChange={(v) => set('activo', v)}
                    texto={u.activo ? 'Puede iniciar sesión' : 'Desactivado'} detalle={u.activo ? 'Desactívalo si deja la clínica' : 'Su historial se conserva'} />
                </Seccion>
              )}
            </div>
          </div>

          {guardar.error && <div className="px-8 pb-2"><Aviso>{mensaje(guardar.error)}</Aviso></div>}
          <footer className="flex items-center justify-end gap-2 border-t border-line bg-canvas/60 px-8 py-4">
            <Boton variante="secundario" onClick={cerrar}>Cancelar</Boton>
            <Boton cargando={guardar.isPending} disabled={u.nombre.trim().length < 3 || !u.email || (esNuevo && u.clave.length < 8)} onClick={() => guardar.mutate()}>
              {esNuevo ? 'Crear usuario' : 'Guardar cambios'}
            </Boton>
          </footer>
        </motion.div>
      </motion.div>
    </Portal>
  );
}

function Seccion({ titulo, icono, children }: { titulo: string; icono?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-3xl bg-canvas/70 p-4">
      <h3 className="flex items-center gap-2 text-[13px] font-bold text-muted">{icono}{titulo}</h3>
      {children}
    </section>
  );
}

function Interruptor({ activo, onChange, texto, detalle }: { activo: boolean; onChange: (v: boolean) => void; texto: string; detalle?: string }) {
  return (
    <button type="button" role="switch" aria-checked={activo} onClick={() => onChange(!activo)}
      className="flex w-full items-center gap-3 rounded-2xl bg-white px-3.5 py-3 text-left ring-1 ring-inset ring-line">
      <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition', activo ? 'bg-ok' : 'bg-line')}>
        <motion.span layout className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow', activo ? 'right-0.5' : 'left-0.5')} />
      </span>
      <span>
        <span className="block text-[13px] font-bold">{texto}</span>
        {detalle && <span className="block text-[11px] text-muted">{detalle}</span>}
      </span>
    </button>
  );
}

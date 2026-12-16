import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, KeyRound, Mail, Phone, Save, UserRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Pagina } from '../components/Layout';
import { Aviso, Avatar, Boton, Campo, Cargando, Insignia, Tarjeta } from '../components/ui';
import { CampoClave, ElegirColor, NOMBRE_ROL, fuerza } from '../features/usuarios/campos';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { consultas } from '../lib/consultas';
import type { UsuarioClinica } from '../lib/tipos';

const mensajeError = (e: unknown) => {
  const err = e as ApiError | null;
  return err ? err.errores?.map((x) => x.mensaje).join('. ') || err.message : null;
};

/** Mi perfil: cada usuario edita sus datos y cambia su contraseña. */
export function Perfil() {
  const { usuario, actualizarUsuario } = useAuth();
  const cliente = useQueryClient();
  const perfil = useQuery(consultas.perfil());
  const [f, setF] = useState({ nombre: '', email: '', telefono: '', especialidad: '', cop: '', color: '#2B59D9' });
  useEffect(() => {
    const p = perfil.data;
    if (p) setF({ nombre: p.nombre, email: p.email, telefono: p.telefono ?? '', especialidad: p.especialidad ?? '', cop: p.cop ?? '', color: p.color });
  }, [perfil.data]);
  const cambiar = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const guardar = useMutation({
    mutationFn: () => api<UsuarioClinica>('/perfil', { method: 'PATCH', body: f }),
    onSuccess: (p) => {
      cliente.setQueryData(consultas.perfil().queryKey, p);
      cliente.invalidateQueries({ queryKey: ['doctores'] });
      actualizarUsuario({ nombre: p.nombre, email: p.email, color: p.color, especialidad: p.especialidad, telefono: p.telefono, cop: p.cop });
    },
  });

  const [clave, setClave] = useState({ actual: '', nueva: '', repetir: '' });
  const noCoinciden = !!clave.repetir && clave.nueva !== clave.repetir;
  const cambiarClave = useMutation({
    mutationFn: () => api('/perfil/clave', { body: { actual: clave.actual, nueva: clave.nueva } }),
    onSuccess: () => setClave({ actual: '', nueva: '', repetir: '' }),
  });
  const enviarClave = (e: FormEvent) => { e.preventDefault(); if (!noCoinciden) cambiarClave.mutate(); };

  if (perfil.isLoading || !perfil.data) return <Pagina titulo="Mi perfil"><Cargando /></Pagina>;
  const p = perfil.data;

  return (
    <Pagina titulo="Mi perfil" subtitulo="Tus datos y tu contraseña">
      <div className="grid items-start gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* Tarjeta de presentación */}
        <Tarjeta className="text-center">
          <div className="flex flex-col items-center">
            <motion.div key={f.color} initial={{ scale: 0.9 }} animate={{ scale: 1 }}>
              <Avatar nombre={f.nombre || p.nombre} color={f.color} tamano={88} />
            </motion.div>
            <p className="mt-4 text-lg font-bold">{f.nombre || p.nombre}</p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-1.5">
              <Insignia tono="brand">{NOMBRE_ROL[p.rol]}</Insignia>
              {p.esDoctor && p.rol !== 'doctor' && <Insignia tono="info">Atiende pacientes</Insignia>}
            </div>
            {p.especialidad && <p className="mt-2 text-sm text-muted">{p.especialidad}{p.cop && ` · COP ${p.cop}`}</p>}
            <div className="mt-5 w-full space-y-2 border-t border-line pt-4 text-left text-[13px]">
              <p className="flex items-center gap-2 text-muted"><Mail className="size-4" /> {p.email}</p>
              {p.telefono && <p className="flex items-center gap-2 text-muted"><Phone className="size-4" /> {p.telefono}</p>}
              <p className="flex items-center gap-2 text-muted"><UserRound className="size-4" /> En el equipo desde {new Date(p.creadoEn).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })}</p>
            </div>
          </div>
        </Tarjeta>

        <div className="space-y-6">
          <Tarjeta titulo="Mis datos">
            <form onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Campo etiqueta="Nombre completo" value={f.nombre} onChange={cambiar('nombre')} required />
                <Campo etiqueta="Celular" value={f.telefono} onChange={cambiar('telefono')} placeholder="987 654 321" inputMode="tel" />
                <div className="md:col-span-2">
                  <Campo etiqueta="Correo (con este inicias sesión)" type="email" value={f.email} onChange={cambiar('email')} required />
                </div>
                {usuario!.esDoctor && <>
                  <Campo etiqueta="Especialidad" value={f.especialidad} onChange={cambiar('especialidad')} placeholder="Odontología general" />
                  <Campo etiqueta="N.º de colegiatura (COP)" value={f.cop} onChange={cambiar('cop')} placeholder="12345" />
                </>}
              </div>
              <div>
                <span className="mb-2 block text-[13px] font-semibold">{usuario!.esDoctor ? 'Tu color en la agenda' : 'Color de tu avatar'}</span>
                <ElegirColor valor={f.color} onChange={(c) => setF((x) => ({ ...x, color: c }))} />
              </div>
              {guardar.error && <Aviso>{mensajeError(guardar.error)}</Aviso>}
              <div className="flex items-center justify-end gap-3">
                <AnimatePresence>
                  {guardar.isSuccess && !guardar.isPending && (
                    <motion.span initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-sm font-semibold text-ok">
                      <CheckCircle2 className="size-4" /> Guardado
                    </motion.span>
                  )}
                </AnimatePresence>
                <Boton type="submit" cargando={guardar.isPending}><Save className="size-4" /> Guardar cambios</Boton>
              </div>
            </form>
          </Tarjeta>

          <Tarjeta titulo="Cambiar contraseña">
            <form onSubmit={enviarClave} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <CampoClave etiqueta="Contraseña actual" valor={clave.actual} onChange={(v) => setClave({ ...clave, actual: v })} autoComplete="current-password" />
                <CampoClave etiqueta="Nueva contraseña" valor={clave.nueva} onChange={(v) => setClave({ ...clave, nueva: v })} medidor autoComplete="new-password" />
                <div>
                  <CampoClave etiqueta="Repite la nueva" valor={clave.repetir} onChange={(v) => setClave({ ...clave, repetir: v })} autoComplete="new-password" />
                  {noCoinciden && <p className="mt-1 text-xs font-medium text-danger">No coincide con la nueva</p>}
                </div>
              </div>
              <p className="text-xs text-muted">Mínimo 8 caracteres. Mejor si mezclas letras, números y algún símbolo.</p>
              {cambiarClave.error && <Aviso>{mensajeError(cambiarClave.error)}</Aviso>}
              <div className="flex items-center justify-end gap-3">
                {cambiarClave.isSuccess && <span className="flex items-center gap-1.5 text-sm font-semibold text-ok"><CheckCircle2 className="size-4" /> Contraseña actualizada</span>}
                <Boton type="submit" cargando={cambiarClave.isPending}
                  disabled={!clave.actual || clave.nueva.length < 8 || clave.nueva !== clave.repetir || fuerza(clave.nueva) < 1}>
                  <KeyRound className="size-4" /> Cambiar contraseña
                </Boton>
              </div>
            </form>
          </Tarjeta>
        </div>
      </div>
    </Pagina>
  );
}

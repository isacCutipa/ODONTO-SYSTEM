import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, CalendarPlus, Check, ClipboardList, Stethoscope, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { cx, edad } from '../lib/formato';
import type { Paciente, ResultadoDni, TipoDocumento } from '../lib/tipos';
import { FUENTES } from '../lib/fuentes';
import { NuevaCita } from './NuevaCita';
import { Aviso, Boton, Campo, Insignia, Portal } from './ui';

/**
 * Registrar un paciente y seguir con lo que toca: agendarle una cita (llamó por teléfono) o llenar su historia
 * (llegó a la clínica). El doctor, en vez de "llenar historia", lo atiende de frente.
 */
export function NuevoPaciente({ cerrar, dniInicial = '', alCrear }: {
  cerrar: () => void; dniInicial?: string;
  /** Si viene (desde "Agendar cita"), solo registra y devuelve el paciente. */
  alCrear?: (p: Paciente) => void;
}) {
  const { usuario } = useAuth();
  const [luego, setLuego] = useState<'agendar' | 'ficha'>('ficha');
  const [agendarA, setAgendarA] = useState<number | null>(null);
  const [error2, setError2] = useState('');
  const navegar = useNavigate();
  const consultas = useQueryClient();
  const [f, setF] = useState({ dni: dniInicial, nombres: '', apellidos: '', fechaNacimiento: '', telefono: '', alergias: '' });
  const [tipo, setTipo] = useState<TipoDocumento>('DNI');
  const [sexo, setSexo] = useState('');
  const [fuente, setFuente] = useState('');
  const [verificado, setVerificado] = useState<ResultadoDni | null>(null);
  const campoFecha = useRef<HTMLInputElement>(null);
  const [avisoDni, setAvisoDni] = useState<string | null>(null);
  const cambiar = (campo: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [campo]: e.target.value });
    if (campo !== 'telefono' && campo !== 'alergias') setVerificado(null);
  };

  const consultarDni = useMutation({
    mutationFn: () => api<ResultadoDni>(`/dni/${f.dni}`),
    onSuccess: (d) => {
      setF((x) => ({ ...x, nombres: d.nombres, apellidos: d.apellidos }));
      setVerificado(d); setAvisoDni(null);
      // RENIEC no da la fecha de nacimiento: el cursor salta ahí para escribirla de frente
      setTimeout(() => campoFecha.current?.focus(), 60);
      consultas.invalidateQueries({ queryKey: ['dni-estado'] });
    },
    onError: (e: ApiError) => setAvisoDni(e.message),
  });
  const guardar = useMutation({
    mutationFn: () => api<Paciente>('/pacientes', {
      body: {
        ...f, tipoDocumento: tipo, dni: tipo === 'NINGUNO' ? null : f.dni.trim(), sexo: sexo || null, fuente: fuente || null,
        fechaNacimiento: f.fechaNacimiento || null, telefono: f.telefono || null, alergias: f.alergias || null, dniVerificado: tipo === 'DNI' && !!verificado,
      },
    }),
    onSuccess: (p) => {
      consultas.invalidateQueries({ queryKey: ['pacientes'] });
      if (alCrear) return alCrear(p);
      if (luego === 'agendar') setAgendarA(p.id);
      else navegar(`/pacientes/${p.id}`);
    },
  });
  const registrar = (como: 'agendar' | 'ficha') => {
    // Sin celular no le llega el recordatorio de la cita
    if (como === 'agendar' && f.telefono.replace(/\D/g, '').length < 9) return setError2('Pon su celular: ahí le llega el recordatorio de la cita.');
    setError2(''); setLuego(como); guardar.mutate();
  };
  const enviar = (e: FormEvent) => { e.preventDefault(); if (alCrear) guardar.mutate(); else registrar('ficha'); };

  // Ya registrado: se abre la agenda con el paciente elegido
  if (agendarA) return <NuevaCita pacienteId={agendarA} cerrar={cerrar} />;
  const error = guardar.error as ApiError | null;

  return (
    <Portal>
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-ink/40 p-3 sm:p-6" onClick={cerrar}>
      <form onSubmit={enviar} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg space-y-4 rounded-[28px] bg-white/95 p-5 shadow-xl backdrop-blur-2xl sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Nuevo paciente</h2>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-lg p-1 text-muted hover:bg-canvas"><X className="size-5" /></button>
        </div>
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de documento">
            {TIPOS_DOC.map(([t, texto]) => (
              <Chip key={t} activo={tipo === t} onClick={() => { setTipo(t); setVerificado(null); setAvisoDni(null); }}>{texto}</Chip>
            ))}
          </div>
          {tipo !== 'NINGUNO' ? (
            <div className="flex items-end gap-2">
              <Campo etiqueta={tipo === 'DNI' ? 'DNI' : tipo === 'CE' ? 'Carné de extranjería' : 'Pasaporte'} value={f.dni} required className="flex-1"
                onChange={(e) => cambiar('dni')({ target: { value: tipo === 'PASAPORTE' ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : e.target.value.replace(/\D/g, '') } })}
                inputMode={tipo === 'PASAPORTE' ? 'text' : 'numeric'} maxLength={tipo === 'DNI' ? 8 : tipo === 'CE' ? 12 : 15} />
              {tipo === 'DNI' && (
                <Boton type="button" variante="suave" disabled={f.dni.length !== 8} cargando={consultarDni.isPending} onClick={() => consultarDni.mutate()}>
                  Verificar DNI
                </Boton>
              )}
            </div>
          ) : <p className="rounded-xl bg-canvas px-3 py-2 text-xs text-muted">Para bebés o quien aún no tiene documento. Se le puede agregar después.</p>}
        </div>
        {verificado && (
          <Insignia tono="ok"><BadgeCheck className="size-3.5" /> Verificado con {verificado.proveedor}{verificado.desdeCache && ' (consulta guardada, no gastó cupo)'}</Insignia>
        )}
        {avisoDni && <Aviso tono="warn">{avisoDni}. Puedes llenar los datos a mano.</Aviso>}
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Nombres" value={f.nombres} onChange={cambiar('nombres')} required />
          <Campo etiqueta="Apellidos" value={f.apellidos} onChange={cambiar('apellidos')} required />
          <Campo ref={campoFecha} etiqueta={f.fechaNacimiento && /^\d{4}-/.test(f.fechaNacimiento) ? `Fecha de nacimiento · ${edad(f.fechaNacimiento)}` : 'Fecha de nacimiento'}
            type="date" value={f.fechaNacimiento} onChange={cambiar('fechaNacimiento')} max={new Date().toISOString().slice(0, 10)} />
          <Campo etiqueta="Celular" value={f.telefono} onChange={cambiar('telefono')} inputMode="tel" />
        </div>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold">Sexo</p>
            <div className="flex gap-1.5">
              {['Femenino', 'Masculino'].map((x) => <Chip key={x} activo={sexo === x} onClick={() => setSexo(sexo === x ? '' : x)}>{x}</Chip>)}
            </div>
          </div>
          <Campo etiqueta="Alergias (si tiene)" value={f.alergias} onChange={cambiar('alergias')} />
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold">¿Cómo nos conoció? <span className="font-normal text-muted">(opcional)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {FUENTES.map((x) => <Chip key={x} activo={fuente === x} onClick={() => setFuente(fuente === x ? '' : x)}>{x}</Chip>)}
          </div>
        </div>
        {error && <Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso>}
        {error2 && <Aviso tono="warn">{error2}</Aviso>}
        {alCrear ? (
          <div className="flex justify-end gap-2 pt-1">
            <Boton type="button" variante="secundario" onClick={cerrar}>Cancelar</Boton>
            <Boton type="submit" cargando={guardar.isPending}><Check className="size-4" /> Registrar y seguir con la cita</Boton>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <p className="text-[12px] font-semibold text-muted">¿Y ahora?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => registrar('agendar')} disabled={guardar.isPending}
                className="flex items-center gap-3 rounded-2xl bg-white p-3 text-left ring-1 ring-line transition hover:shadow-md hover:ring-brand/40 disabled:opacity-60">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><CalendarPlus className="size-5" /></span>
                <span><span className="block text-[14px] font-bold">Registrar y agendar</span><span className="block text-[11.5px] text-muted">Llamó para sacar cita</span></span>
              </button>
              <button type="submit" disabled={guardar.isPending}
                className="flex items-center gap-3 rounded-2xl bg-ink p-3 text-left text-white transition hover:shadow-md disabled:opacity-60">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15">{usuario!.esDoctor ? <Stethoscope className="size-5" /> : <ClipboardList className="size-5" />}</span>
                <span><span className="block text-[14px] font-bold">{usuario!.esDoctor ? 'Registrar y atender' : 'Registrar y llenar historia'}</span>
                  <span className="block text-[11.5px] text-white/60">{usuario!.esDoctor ? 'Está aquí y lo atiendo ahora' : 'Está en la clínica'}</span></span>
              </button>
            </div>
            {guardar.isPending && <p className="text-center text-xs text-muted">Registrando…</p>}
          </div>
        )}
      </form>
    </div>
    </Portal>
  );
}

const TIPOS_DOC: [TipoDocumento, string][] = [['DNI', 'DNI'], ['CE', 'Carné de extranjería'], ['PASAPORTE', 'Pasaporte'], ['NINGUNO', 'Sin documento']];

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={activo}
      className={cx('rounded-full px-3 py-1.5 text-xs font-semibold transition', activo ? 'bg-ink text-white' : 'bg-white text-ink ring-1 ring-inset ring-line hover:bg-canvas')}>
      {children}
    </button>
  );
}

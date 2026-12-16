import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { Pagina } from '../components/Layout';
import { AdminUsuarios } from '../features/usuarios/AdminUsuarios';
import { DatosClinica } from '../features/usuarios/DatosClinica';
import { MarcaClinica } from '../features/usuarios/MarcaClinica';
import { Aviso, Cargando, Insignia, Tarjeta } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { consultas } from '../lib/consultas';
import { cx } from '../lib/formato';
import type { EstadoDni } from '../lib/tipos';

export function Configuracion() {
  const cliente = useQueryClient();
  const estado = useQuery(consultas.estadoDni());
  const guardar = useMutation({
    mutationFn: (cambio: Partial<Pick<EstadoDni, 'principal' | 'respaldo'>>) => {
      const actual = estado.data!;
      return api<EstadoDni>('/dni/ajustes', { method: 'PUT', body: { principal: actual.principal, respaldo: actual.respaldo, ...cambio } });
    },
    onSuccess: (d) => cliente.setQueryData(consultas.estadoDni().queryKey, d),
  });
  const e = estado.data;

  return (
    <Pagina titulo="Configuración" subtitulo="Datos de la clínica, marca, usuarios y servicios">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <DatosClinica />
        <AdminUsuarios />
      </div>
      <MarcaClinica />
      <Tarjeta titulo="Consulta de DNI (RENIEC)">
        {estado.isLoading ? <Cargando /> : estado.error ? <Aviso>{(estado.error as ApiError).message}</Aviso> : e && (
          <>
            <p className="-mt-2 mb-5 text-sm text-muted">
              Elige qué servicio se usa primero al verificar un DNI. Los DNI ya consultados se reutilizan sin gastar consultas
              ({e.dniGuardados} guardados).
            </p>

            <div className="grid gap-4 md:grid-cols-2" role="radiogroup" aria-label="Proveedor principal">
              {e.proveedores.map((p) => {
                const elegido = e.principal === p.id;
                const uso = Math.min(1, p.usadasMes / p.limiteMensual);
                const agotado = p.usadasMes >= p.limiteMensual;
                return (
                  <button key={p.id} role="radio" aria-checked={elegido} disabled={guardar.isPending}
                    onClick={() => !elegido && guardar.mutate({ principal: p.id })}
                    className={cx('relative rounded-2xl border-2 p-5 text-left transition',
                      elegido ? 'border-brand bg-brand-soft/40' : 'border-line bg-white hover:border-brand/40')}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-bold">{p.nombre}</p>
                        <a href={p.web} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-brand">
                          {p.web.replace('https://', '')} <ExternalLink className="size-3" />
                        </a>
                      </div>
                      {elegido
                        ? <motion.span layoutId="dni-principal"><Insignia tono="brand"><CheckCircle2 className="size-3.5" /> Principal</Insignia></motion.span>
                        : <span className="text-xs font-semibold text-muted">Usar como principal</span>}
                    </div>

                    <div className="mt-4">
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="font-semibold">Consultas este mes</span>
                        <span className={cx('font-bold tabular-nums', agotado ? 'text-danger' : 'text-ink')}>{p.usadasMes} / {p.limiteMensual}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-canvas">
                        <motion.div className={cx('h-full rounded-full', agotado ? 'bg-danger' : uso > 0.8 ? 'bg-warn' : 'bg-brand')}
                          initial={{ width: 0 }} animate={{ width: `${uso * 100}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} />
                      </div>
                    </div>

                    <p className="mt-3 text-xs">
                      {p.configurado
                        ? <span className="inline-flex items-center gap-1 font-semibold text-ok"><KeyRound className="size-3.5" /> Token configurado</span>
                        : <span className="font-semibold text-warn">Falta el token: agrega <code className="rounded bg-warn-soft px-1">{p.variableToken}</code> en apps/api/.env</span>}
                    </p>
                  </button>
                );
              })}
            </div>

            <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl bg-canvas p-4">
              <input type="checkbox" checked={e.respaldo} disabled={guardar.isPending}
                onChange={(ev) => guardar.mutate({ respaldo: ev.target.checked })} className="mt-0.5 size-4 accent-brand" />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-bold"><ShieldCheck className="size-4 text-brand" /> Respaldo automático</span>
                <span className="block text-[13px] text-muted">
                  Si el principal no responde o ya usó todas sus consultas del mes, se usa el otro sin que tengas que hacer nada.
                </span>
              </span>
            </label>

            {guardar.error && <div className="mt-3"><Aviso>{(guardar.error as ApiError).message}</Aviso></div>}
          </>
        )}
      </Tarjeta>
    </Pagina>
  );
}

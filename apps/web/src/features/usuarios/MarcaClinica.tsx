import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, Palette, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Logo } from '../../components/Logo';
import { Aviso, Boton, Tarjeta } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { cx } from '../../lib/formato';
import { consultaMarca, MARCA_BASE, MarcaDePrueba, paleta, type Marca } from '../../lib/marca';

const COLORES = [
  { nombre: 'Azul', color: '#4a6cd8' }, { nombre: 'Turquesa', color: '#0e8a96' }, { nombre: 'Verde', color: '#15803d' },
  { nombre: 'Morado', color: '#7c3aed' }, { nombre: 'Fucsia', color: '#c0267a' }, { nombre: 'Coral', color: '#d9573b' },
  { nombre: 'Dorado', color: '#a16207' }, { nombre: 'Grafito', color: '#334155' },
];
const MAX_BYTES = 400 * 1024;

/**
 * Marca de la clínica: logo, color, letra y lema. Cambia todo el sistema (menú, botones, login,
 * página pública y documentos impresos) sin tocar el código: así el mismo sistema sirve para otra clínica.
 */
export function MarcaClinica() {
  const cliente = useQueryClient();
  const actual = useQuery(consultaMarca);
  const [m, setM] = useState<Marca>(MARCA_BASE);
  const [aviso, setAviso] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  useEffect(() => { if (actual.data) setM(actual.data); }, [actual.data]);

  // Vista previa en vivo: mientras eliges, todo el sistema cambia de color; si no guardas, vuelve al de antes
  useEffect(() => {
    const raiz = document.documentElement;
    for (const [k, v] of Object.entries(paleta(m.color))) raiz.style.setProperty(k, v);
    return () => { if (actual.data) for (const [k, v] of Object.entries(paleta(actual.data.color))) raiz.style.setProperty(k, v); };
  }, [m.color, actual.data]);

  const guardar = useMutation({
    mutationFn: () => api<Marca>('/clinica/marca', {
      method: 'PATCH', body: { color: m.color, logo: m.logo, logoMonocromo: m.logoMonocromo, letra: m.letra, lema: m.lema },
    }),
    onSuccess: (d) => cliente.setQueryData(consultaMarca.queryKey, d),
  });
  const error = guardar.error as ApiError | null;
  const cambios = !!actual.data && JSON.stringify({ ...actual.data }) !== JSON.stringify({ ...actual.data, ...m });

  const subir = (f: File | undefined) => {
    setAviso(null);
    if (!f) return;
    if (!/^image\/(svg\+xml|png|jpeg|webp)$/.test(f.type)) return setAviso('Usa un logo en SVG, PNG, JPG o WebP.');
    if (f.size > MAX_BYTES) return setAviso('El logo pesa más de 400 KB. Usa una versión más liviana (mejor en SVG o PNG).');
    const lector = new FileReader();
    lector.onload = () => setM((x) => ({ ...x, logo: String(lector.result), logoMonocromo: f.type === 'image/svg+xml' ? x.logoMonocromo : false }));
    lector.readAsDataURL(f);
  };

  return (
    <Tarjeta titulo="Marca de la clínica" accion={<span className="flex items-center gap-1.5 text-xs text-muted"><Palette className="size-4" /> Logo y colores</span>}>
      <p className="-mt-2 mb-5 text-sm text-muted">Cambia el logo y el color de todo el sistema: menú, botones, inicio de sesión, página web e impresiones.</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          {/* Logo */}
          <section>
            <p className="mb-2 text-[13px] font-semibold">Logo</p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid h-20 w-32 place-items-center rounded-2xl bg-canvas ring-1 ring-line">
                {m.logo ? <img src={m.logo} alt="Logo de la clínica" className="max-h-16 max-w-28 object-contain" /> : <span className="text-xs text-subtle">Sin logo</span>}
              </div>
              <div className="flex flex-col gap-2">
                <input ref={archivo} type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ''; }} />
                <Boton variante="secundario" chico onClick={() => archivo.current?.click()}><ImagePlus className="size-4" /> {m.logo ? 'Cambiar logo' : 'Subir logo'}</Boton>
                {m.logo && <button onClick={() => setM((x) => ({ ...x, logo: null }))} className="flex items-center gap-1 text-xs font-semibold text-muted hover:text-danger"><Trash2 className="size-3.5" /> Quitar (usar el diente)</button>}
              </div>
            </div>
            <p className="mt-2 text-xs text-muted">Mejor en SVG (se ve nítido en cualquier tamaño) o PNG con fondo transparente. Máximo 400 KB.</p>
            {m.logo && (
              <label className="mt-3 flex items-start gap-2.5 text-[13px]">
                <input type="checkbox" checked={m.logoMonocromo} onChange={(e) => setM((x) => ({ ...x, logoMonocromo: e.target.checked }))} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
                <span><b>Pintar el logo con el color de la marca</b><span className="block text-xs text-muted">Para logos de un solo color (como un dibujo de líneas). Desactívalo si tu logo tiene varios colores.</span></span>
              </label>
            )}
            {aviso && <Aviso tono="warn">{aviso}</Aviso>}
          </section>

          {/* Color */}
          <section>
            <p className="mb-2 text-[13px] font-semibold">Color principal</p>
            <div className="flex flex-wrap items-center gap-2">
              {COLORES.map((c) => (
                <button key={c.color} onClick={() => setM((x) => ({ ...x, color: c.color }))} title={c.nombre} aria-label={c.nombre} aria-pressed={m.color === c.color}
                  className={cx('grid size-9 place-items-center rounded-full ring-offset-2 transition', m.color === c.color && 'ring-2 ring-ink')} style={{ background: c.color }}>
                  {m.color === c.color && <Check className="size-4 text-white" strokeWidth={3} />}
                </button>
              ))}
              <label className={cx('relative flex h-9 cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-semibold ring-1 ring-inset ring-line hover:bg-canvas',
                !COLORES.some((c) => c.color === m.color) && 'ring-2 ring-ink')}>
                <span className="size-5 rounded-full" style={{ background: m.color }} /> Otro
                <input type="color" value={m.color} onChange={(e) => setM((x) => ({ ...x, color: e.target.value }))} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Elegir otro color" />
              </label>
            </div>
            <p className="mt-2 text-xs text-muted">Los tonos claros y suaves se arman solos a partir de este color. Si eliges uno muy claro, se oscurece un poco para que se lea.</p>
          </section>

          {/* Letra y lema */}
          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-[13px] font-semibold">Letra del nombre</p>
              <div className="flex gap-2">
                {(['cursiva', 'moderna'] as const).map((l) => (
                  <button key={l} onClick={() => setM((x) => ({ ...x, letra: l }))} aria-pressed={m.letra === l}
                    className={cx('flex-1 rounded-xl px-3 py-2 text-center ring-1 ring-inset transition', m.letra === l ? 'bg-brand-soft text-brand ring-brand' : 'ring-line hover:bg-canvas')}>
                    <span className={cx('block text-lg', l === 'cursiva' ? 'font-logo' : 'font-extrabold tracking-[-0.03em]')}>{actual.data?.nombre || 'Mi clínica'}</span>
                    <span className="text-[11px] text-muted">{l === 'cursiva' ? 'Cursiva' : 'Moderna'}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-2 block text-[13px] font-semibold">Frase debajo del nombre</span>
              <input value={m.lema} onChange={(e) => setM((x) => ({ ...x, lema: e.target.value }))} maxLength={60} placeholder="Consultorio odontológico"
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/10" />
              <span className="mt-1 block text-xs text-muted">El nombre se cambia arriba, en Datos de la clínica.</span>
            </label>
          </section>
        </div>

        {/* Vista previa */}
        <div>
          <p className="mb-2 text-[13px] font-semibold">Así se ve</p>
          <div className="space-y-3 rounded-3xl bg-canvas p-4">
            <div className="rounded-2xl bg-white p-3"><VistaLogo m={{ ...m, nombre: actual.data?.nombre ?? '' }} /></div>
            <div className="rounded-2xl p-3" style={{ background: paleta(m.color)['--color-brand'] }}><VistaLogo m={{ ...m, nombre: actual.data?.nombre ?? '' }} invertido /></div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full px-3 py-1.5 text-xs font-semibold text-white" style={{ background: paleta(m.color)['--color-brand'] }}>Botón principal</span>
              <span className="rounded-full px-3 py-1.5 text-xs font-semibold" style={{ background: paleta(m.color)['--color-brand-soft'], color: paleta(m.color)['--color-brand'] }}>Etiqueta</span>
            </div>
          </div>
        </div>
      </div>

      {error && <div className="mt-4"><Aviso>{error.errores?.map((x) => x.mensaje).join('. ') || error.message}</Aviso></div>}
      <div className="mt-5 flex items-center justify-end gap-3">
        {guardar.isSuccess && !cambios && <span className="flex items-center gap-1 text-sm font-semibold text-ok"><Check className="size-4" /> Guardado</span>}
        {cambios && <button onClick={() => actual.data && setM(actual.data)} className="text-sm font-semibold text-muted hover:text-ink">Deshacer</button>}
        <Boton disabled={!cambios} cargando={guardar.isPending} onClick={() => guardar.mutate()}>Guardar marca</Boton>
      </div>
    </Tarjeta>
  );
}

/** El logo tal como saldrá, con lo elegido (sin guardar todavía). */
function VistaLogo({ m, invertido = false }: { m: Marca; invertido?: boolean }) {
  return (
    <MarcaDePrueba m={m}>
      <Logo invertido={invertido} />
    </MarcaDePrueba>
  );
}

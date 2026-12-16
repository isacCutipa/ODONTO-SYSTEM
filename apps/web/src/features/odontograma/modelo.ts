// Modelo del odontograma: tipos, numeración FDI y reglas de las herramientas.

export type Cara = 'v' | 'l' | 'm' | 'd' | 'o';
export type MarcaCara = 'caries' | 'restauracion';
export type EstadoPieza = 'extraccion' | 'ausente' | 'corona' | 'endodoncia' | 'implante';
export type Caras = Partial<Record<Cara, MarcaCara>>;

/** Sigla del recuadro (NTS 188-MINSA): rojo = mal estado o pendiente, azul = buen estado. */
export interface Sigla { texto: string; color: 'rojo' | 'azul' }
export interface Pieza { pieza: number; caras: Caras; estado: EstadoPieza | null; nota: string | null; siglas?: Sigla[] }
// Las piezas sin marcas se reutilizan (mismo objeto) para que React no las redibuje sin motivo
const VACIAS = new Map<number, Pieza>();
export function piezaVacia(pieza: number): Pieza {
  let p = VACIAS.get(pieza);
  if (!p) VACIAS.set(pieza, (p = Object.freeze({ pieza, caras: Object.freeze({}), estado: null, nota: null, siglas: Object.freeze([]) as unknown as Sigla[] }) as Pieza));
  return p;
}

export type Herramienta = 'seleccionar' | MarcaCara | EstadoPieza | 'protesis' | 'borrar';

export const ROJO = '#E5484D'; // pendiente: caries, extracción indicada
export const AZUL = '#2563EB'; // realizado o existente: restauración, corona, etc.

export const HERRAMIENTAS: { id: Herramienta; texto: string; color: string; ayuda: string }[] = [
  { id: 'seleccionar', texto: 'Seleccionar', color: '#5E6E7E', ayuda: 'Ver el detalle de una pieza' },
  { id: 'caries', texto: 'Caries', color: ROJO, ayuda: 'Marca una cara con caries' },
  { id: 'restauracion', texto: 'Restauración', color: AZUL, ayuda: 'Marca una cara restaurada' },
  { id: 'extraccion', texto: 'Extracción', color: ROJO, ayuda: 'Pieza con extracción indicada' },
  { id: 'ausente', texto: 'Ausente', color: AZUL, ayuda: 'Pieza que falta' },
  { id: 'corona', texto: 'Corona', color: AZUL, ayuda: 'Pieza con corona' },
  { id: 'endodoncia', texto: 'Endodoncia', color: AZUL, ayuda: 'Tratamiento de conductos' },
  { id: 'implante', texto: 'Implante', color: AZUL, ayuda: 'Implante dental' },
  { id: 'protesis', texto: 'Prótesis fija', color: AZUL, ayuda: 'Prótesis parcial fija: pulsa la pieza de un extremo y luego la del otro' },
  { id: 'borrar', texto: 'Borrar', color: '#5E6E7E', ayuda: 'Quita una marca' },
];

export const NOMBRE_ESTADO: Record<EstadoPieza, string> = {
  extraccion: 'Extracción indicada', ausente: 'Pieza ausente', corona: 'Corona',
  endodoncia: 'Endodoncia', implante: 'Implante',
};
export const esMarcaCara = (h: Herramienta): h is MarcaCara => h === 'caries' || h === 'restauracion';
export const esEstado = (h: Herramienta): h is EstadoPieza => h in NOMBRE_ESTADO;

// ── Numeración FDI, en el orden en que se dibuja (derecha del paciente a la izquierda de la pantalla) ──
export const PERMANENTES = {
  superior: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  inferior: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
};
export const TEMPORALES = {
  superior: [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  inferior: [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
};

// ── Prótesis parcial fija (puente) ──
export type EstadoProtesis = 'bueno' | 'malo';
export interface Protesis { id: number; inicio: number; fin: number; estado: EstadoProtesis }
export const COLOR_PROTESIS: Record<EstadoProtesis, string> = { bueno: AZUL, malo: ROJO };

/** Copia guardada del odontograma: la inicial, o la del inicio/cierre de una atención. */
export interface Instantanea {
  id: number; atencionId: number | null; tipo: 'inicial' | 'inicio_sesion' | 'cierre_sesion';
  piezas: Pieza[]; protesis: Protesis[]; creadoEn: string;
}

/** Filas en el orden en que se dibujan. Un puente solo puede unir piezas de una misma fila. */
export const FILAS = [PERMANENTES.superior, TEMPORALES.superior, TEMPORALES.inferior, PERMANENTES.inferior];

/** Piezas entre dos extremos (ambos incluidos), o null si no están en la misma arcada. */
export function tramo(a: number, b: number): number[] | null {
  const fila = FILAS.find((f) => f.includes(a) && f.includes(b));
  if (!fila) return null;
  const [i, j] = [fila.indexOf(a), fila.indexOf(b)].sort((x, y) => x - y);
  return fila.slice(i, j + 1);
}
export const protesisDe = (lista: Protesis[], n: number) => lista.find((p) => tramo(p.inicio, p.fin)?.includes(n));

const cuadrante = (n: number) => Math.floor(n / 10);
export const esSuperior = (n: number) => [1, 2, 5, 6].includes(cuadrante(n));
export const esTemporal = (n: number) => cuadrante(n) >= 5;
/** Lado derecho del paciente (se dibuja a la izquierda de la pantalla). */
export const esDerecha = (n: number) => [1, 4, 5, 8].includes(cuadrante(n));
/** Incisivos y caninos: su cara central es el borde incisal, más angosto. */
export const esAnterior = (n: number) => n % 10 <= 3;

/** Caras que se dibujan: incisivos y caninos no tienen recuadro central (molde MINSA). */
export const carasDePieza = (n: number): Cara[] => (esAnterior(n) ? ['v', 'l', 'm', 'd'] : ['o', 'v', 'l', 'm', 'd']);

/** Qué cara corresponde a cada zona del dibujo, según el cuadrante. */
export function carasDe(n: number): Record<'arriba' | 'abajo' | 'izquierda' | 'derecha' | 'centro', Cara> {
  const sup = esSuperior(n);
  const der = esDerecha(n);
  return {
    arriba: sup ? 'v' : 'l',
    abajo: sup ? 'l' : 'v',
    izquierda: der ? 'd' : 'm', // la mesial siempre mira hacia la línea media
    derecha: der ? 'm' : 'd',
    centro: 'o',
  };
}

export function nombreCara(cara: Cara, pieza: number): string {
  switch (cara) {
    case 'v': return 'Vestibular';
    case 'l': return esSuperior(pieza) ? 'Palatina' : 'Lingual';
    case 'm': return 'Mesial';
    case 'd': return 'Distal';
    case 'o': return esAnterior(pieza) ? 'Incisal' : 'Oclusal';
  }
}

export function nombrePieza(n: number): string {
  const pos = n % 10;
  const tipo = esTemporal(n)
    ? ['Incisivo central', 'Incisivo lateral', 'Canino', 'Primer molar', 'Segundo molar'][pos - 1]
    : ['Incisivo central', 'Incisivo lateral', 'Canino', 'Primer premolar', 'Segundo premolar', 'Primer molar', 'Segundo molar', 'Tercer molar'][pos - 1];
  return `${tipo} ${esSuperior(n) ? 'superior' : 'inferior'} ${esDerecha(n) ? 'derecho' : 'izquierdo'}${esTemporal(n) ? ' (temporal)' : ''}`;
}

/**
 * Aplica una herramienta sobre una pieza y devuelve su nuevo estado,
 * o null si el clic no cambia nada. Volver a aplicar la misma marca la quita.
 */
export function aplicar(p: Pieza, herramienta: Herramienta, cara: Cara | null): Pieza | null {
  if (esMarcaCara(herramienta)) {
    if (!cara) return null; // se pulsó el dibujo lateral, no una cara
    const caras = { ...p.caras };
    if (caras[cara] === herramienta) delete caras[cara];
    else caras[cara] = herramienta;
    return { ...p, caras };
  }
  if (esEstado(herramienta)) {
    return { ...p, estado: p.estado === herramienta ? null : herramienta };
  }
  if (herramienta === 'borrar') {
    if (cara && p.caras[cara]) {
      const caras = { ...p.caras };
      delete caras[cara];
      return { ...p, caras };
    }
    if (p.estado) return { ...p, estado: null };
  }
  return null;
}

export function contar(piezas: Pieza[]) {
  let caries = 0, restauraciones = 0, ausentes = 0, porExtraer = 0;
  for (const p of piezas) {
    for (const m of Object.values(p.caras)) m === 'caries' ? caries++ : restauraciones++;
    if (p.estado === 'ausente') ausentes++;
    if (p.estado === 'extraccion') porExtraer++;
  }
  return { caries, restauraciones, ausentes, porExtraer };
}

// ── Recuadros de siglas (NTS N° 188-MINSA/DGIESP-2022) ──
/** Recuadros por pieza: dos en la dentición permanente, uno en la temporal. */
export const recuadrosDe = (n: number) => (esTemporal(n) ? 1 : 2);

export const GRUPOS_SIGLAS: { titulo: string; color: Sigla['color']; siglas: [string, string][] }[] = [
  { titulo: 'Caries', color: 'rojo', siglas: [['MB', 'Mancha blanca'], ['CE', 'Caries de esmalte'], ['CD', 'Caries de dentina'], ['CDP', 'Caries con compromiso pulpar']] },
  { titulo: 'Restauración', color: 'azul', siglas: [['AM', 'Amalgama'], ['R', 'Resina'], ['IV', 'Ionómero de vidrio'], ['IM', 'Incrustación metálica'], ['IE', 'Incrustación estética']] },
  { titulo: 'Corona', color: 'azul', siglas: [['CM', 'Corona metálica'], ['CF', 'Corona fenestrada'], ['CMC', 'Corona metal cerámica'], ['CV', 'Corona veneer'], ['CLM', 'Corona libre de metal']] },
  { titulo: 'Tratamiento pulpar', color: 'azul', siglas: [['TC', 'Tratamiento de conductos'], ['PC', 'Pulpectomía'], ['PP', 'Pulpotomía']] },
  { titulo: 'Otros', color: 'azul', siglas: [['IMP', 'Implante'], ['FFP', 'Fosas y fisuras profundas']] },
];
export const NOMBRE_SIGLA = new Map(GRUPOS_SIGLAS.flatMap((g) => g.siglas));

/** Siglas que se muestran: las elegidas o, si no hay, las que se deducen del estado. */
export function siglasDe(p: Pieza): { siglas: Sigla[]; deducidas: boolean } {
  if (p.siglas?.length) return { siglas: p.siglas, deducidas: false };
  if (p.estado === 'endodoncia') return { siglas: [{ texto: esTemporal(p.pieza) ? 'PC' : 'TC', color: 'azul' }], deducidas: true };
  if (p.estado === 'implante') return { siglas: [{ texto: 'IMP', color: 'azul' }], deducidas: true };
  return { siglas: [], deducidas: false };
}

import type { EfectoProcedimiento, RiesgoConsentimiento, TipoConsentimiento } from '../db/schema';

/** Párrafos legales comunes (basados en el formato de la clínica). Se separan con una línea en blanco. */
export const TEXTO_BASE = [
  'Me han informado de las molestias o consecuencias, de los riesgos y complicaciones del procedimiento a realizarse; de igual modo, de las ventajas y beneficios de dicho procedimiento, y también se me ha referido a las consecuencias del no tratamiento.',
  'He realizado las preguntas que consideré oportunas, todas las cuales han sido absueltas y con respuestas que considero suficientes y aceptables.',
  'Por ello otorgo mi consentimiento en forma libre y voluntaria para que se me realice el procedimiento propuesto, sin haber sido objeto de coacción, persuasión ni manipulación alguna.',
  'Declaro además estar de acuerdo en recibir la anestesia y el tratamiento que derive de la intervención, y que se efectúen los estudios necesarios para lograr el diagnóstico definitivo. A su vez, admito los cambios del procedimiento y de la anestesia que los odontólogos (cirujanos dentistas) consideren indispensables en mi beneficio, los cuales me han sido explicados.',
  'Y por ende acepto el riesgo del acto quirúrgico o procedimiento y de la anestesia, así como de las alteraciones previsibles de mi integridad física provocadas por las acciones efectuadas para tratar mi enfermedad.',
].join('\n\n');

export interface PlantillaBasica {
  nombre: string; tipo: TipoConsentimiento; riesgo: RiesgoConsentimiento; procedimiento: string; riesgos: string[]; texto: string;
  /** Se vincula a los tratamientos del catálogo con este nombre o con este efecto en el odontograma. */
  tratamientos: string[]; efectos: EfectoProcedimiento[];
}

export const PLANTILLAS_BASICAS: PlantillaBasica[] = [
  {
    nombre: 'General', tipo: 'general', riesgo: 'bajo',
    procedimiento: 'tratamientos odontológicos de rutina según mi plan de tratamiento',
    riesgos: [
      'Sensibilidad o molestias temporales después de la atención',
      'Reacción a la anestesia local (adormecimiento prolongado, hematoma o mareo)',
      'Pequeñas lesiones de labios, lengua o encías durante la atención',
      'Necesidad de tratamientos adicionales si cambia el diagnóstico',
    ],
    texto: `${TEXTO_BASE}\n\nEste consentimiento cubre los procedimientos odontológicos de rutina (evaluación, limpieza, restauraciones y controles). Para los tratamientos de mayor riesgo se firmará un consentimiento específico.`,
    tratamientos: [], efectos: [],
  },
  {
    nombre: 'Exodoncia / tercera molar', tipo: 'especifico', riesgo: 'alto',
    procedimiento: 'exodoncia (extracción dental)',
    riesgos: [
      'Sangrado, hinchazón, dolor y moretones después de la cirugía',
      'Alveolitis seca (dolor o infección del alveolo)',
      'Adormecimiento temporal o, rara vez, permanente del labio, mentón o lengua',
      'Fractura de la raíz, del hueso o de dientes vecinos',
      'Dificultad para abrir la boca durante algunos días',
      'Comunicación con el seno maxilar (en piezas superiores)',
    ],
    texto: TEXTO_BASE,
    tratamientos: ['Exodoncia simple', 'Exodoncia de tercera molar', 'Exodoncia de diente temporal'], efectos: ['exodoncia'],
  },
  {
    nombre: 'Endodoncia', tipo: 'especifico', riesgo: 'medio',
    procedimiento: 'endodoncia (tratamiento de conductos)',
    riesgos: [
      'Dolor o inflamación después de la cita',
      'Fractura de un instrumento dentro del conducto',
      'Perforación de la raíz',
      'Fractura del diente si no se restaura a tiempo',
      'Posible fracaso y necesidad de retratamiento, cirugía o extracción',
      'Cambio de color del diente',
    ],
    texto: TEXTO_BASE,
    tratamientos: ['Endodoncia'], efectos: ['endodoncia'],
  },
  {
    nombre: 'Implante dental', tipo: 'especifico', riesgo: 'alto',
    procedimiento: 'colocación de implante dental',
    riesgos: [
      'Dolor, hinchazón y moretones después de la cirugía',
      'Infección de la zona del implante',
      'Falta de integración o pérdida del implante',
      'Lesión de nervios con adormecimiento del labio o mentón',
      'Comunicación con el seno maxilar o las fosas nasales',
      'Necesidad de injerto de hueso u otras cirugías adicionales',
    ],
    texto: TEXTO_BASE,
    tratamientos: ['Implante dental'], efectos: ['implante'],
  },
  {
    nombre: 'Blanqueamiento', tipo: 'especifico', riesgo: 'bajo',
    procedimiento: 'blanqueamiento dental',
    riesgos: [
      'Sensibilidad dental temporal',
      'Irritación temporal de las encías',
      'Resultado variable según cada diente; resinas y coronas no cambian de color',
      'El color puede volver a oscurecerse con el tiempo (café, té, tabaco)',
    ],
    texto: TEXTO_BASE,
    tratamientos: ['Blanqueamiento'], efectos: [],
  },
];

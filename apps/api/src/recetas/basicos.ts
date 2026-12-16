/**
 * Medicamentos de uso común en odontología con su posología habitual (valores de referencia:
 * cada doctor los revisa y ajusta). Los usa el seed y el botón "Cargar medicamentos comunes".
 */
export const MEDICAMENTOS_BASICOS = [
    { nombre: 'Amoxicilina', concentracion: '500 mg', forma: 'Cápsula', via: 'Oral', dosis: '1 cápsula', frecuencia: 'cada 8 horas', duracion: '7 días', cantidad: '21 cápsulas', indicaciones: 'Completar todo el tratamiento aunque ya no haya molestias.', grupo: 'Antibiótico', alergeno: 'penicilina' },
    { nombre: 'Clindamicina', concentracion: '300 mg', forma: 'Cápsula', via: 'Oral', dosis: '1 cápsula', frecuencia: 'cada 8 horas', duracion: '7 días', cantidad: '21 cápsulas', indicaciones: 'Alternativa en alérgicos a la penicilina. Tomar con un vaso de agua.', grupo: 'Antibiótico' },
    { nombre: 'Metronidazol', concentracion: '500 mg', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 8 horas', duracion: '7 días', cantidad: '21 tabletas', indicaciones: 'No consumir alcohol durante el tratamiento.', grupo: 'Antibiótico' },
    { nombre: 'Ibuprofeno', concentracion: '400 mg', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 8 horas', duracion: '3 días', cantidad: '9 tabletas', indicaciones: 'Tomar después de las comidas.', grupo: 'Analgésico / antiinflamatorio', alergeno: 'aine' },
    { nombre: 'Naproxeno', concentracion: '550 mg', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 12 horas', duracion: '3 días', cantidad: '6 tabletas', indicaciones: 'Tomar después de las comidas.', grupo: 'Analgésico / antiinflamatorio', alergeno: 'aine' },
    { nombre: 'Paracetamol', concentracion: '500 mg', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 8 horas', duracion: '3 días', cantidad: '9 tabletas', indicaciones: 'Si hay dolor.', grupo: 'Analgésico / antiinflamatorio' },
    { nombre: 'Ketorolaco', concentracion: '10 mg', forma: 'Tableta sublingual', via: 'Sublingual', dosis: '1 tableta', frecuencia: 'cada 8 horas', duracion: '2 días', cantidad: '6 tabletas', indicaciones: 'Solo si el dolor es intenso. No más de 2 días.', grupo: 'Analgésico / antiinflamatorio', alergeno: 'aine' },
    { nombre: 'Dexametasona', concentracion: '4 mg', forma: 'Tableta', via: 'Oral', dosis: '1 tableta', frecuencia: 'cada 24 horas', duracion: '3 días', cantidad: '3 tabletas', indicaciones: 'Tomar en la mañana. Para la inflamación después de la cirugía.', grupo: 'Corticoide' },
    { nombre: 'Clorhexidina', concentracion: '0.12 %', forma: 'Enjuague bucal', via: 'Bucal', dosis: '15 ml', frecuencia: 'cada 12 horas', duracion: '7 días', cantidad: '1 frasco', indicaciones: 'Enjuagar 30 segundos y no comer ni beber en 30 minutos. Empezar al día siguiente.', grupo: 'Antiséptico' },
  ];

/** Qué se suele recetar después de cada tratamiento (por nombre). */
export const SUGERIDOS_POR_TRATAMIENTO: Record<string, string[]> = {
  'Profilaxis y destartraje': ['Clorhexidina'],
  'Exodoncia simple': ['Amoxicilina', 'Ibuprofeno', 'Clorhexidina'],
  'Exodoncia de tercera molar': ['Amoxicilina', 'Ibuprofeno', 'Dexametasona', 'Clorhexidina'],
  'Exodoncia de diente temporal': ['Paracetamol'],
  Endodoncia: ['Ibuprofeno'],
  'Implante dental': ['Amoxicilina', 'Ibuprofeno', 'Clorhexidina'],
  'Corona metal-porcelana': ['Paracetamol'],
};

import { z } from 'zod';

/**
 * La marca de cada clínica: color, logo, letra y lema. Se guarda en la base de datos (tabla configuracion),
 * así el mismo sistema sirve para cualquier clínica sin tocar el código.
 */
export const COLOR_POR_DEFECTO = '#4a6cd8';
export const LEMA_POR_DEFECTO = 'Consultorio odontológico';

// Logo como data URL: SVG, PNG, JPG o WebP de hasta ~400 KB
const LOGO = /^data:image\/(svg\+xml|png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export const marcaDto = z.object({
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido'),
  logo: z.string().max(560_000, 'El logo es muy pesado: usa uno de menos de 400 KB').regex(LOGO, 'Formato de logo no válido').nullable(),
  // true: el logo es de un solo color y se pinta con el color de la marca (y blanco sobre fondos oscuros)
  logoMonocromo: z.boolean(),
  letra: z.enum(['cursiva', 'moderna']),
  lema: z.string().trim().max(60),
});
export type Marca = z.infer<typeof marcaDto>;

export const MARCA_POR_DEFECTO: Marca = {
  color: COLOR_POR_DEFECTO, logo: null, logoMonocromo: true, letra: 'cursiva', lema: LEMA_POR_DEFECTO,
};

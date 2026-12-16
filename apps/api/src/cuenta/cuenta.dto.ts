import { z } from 'zod';

/** Un cobro: monto, método y, si se da, su descuento. */
export const pagoDto = z.object({
  monto: z.number().min(0).max(99999),
  metodo: z.enum(['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia']),
  concepto: z.string().trim().max(200).nullish(),
  descuento: z.object({
    monto: z.number().min(0).max(99999),
    porcentaje: z.number().min(0).max(100).nullish(),
    motivo: z.string().trim().max(200).nullish(),
  }).nullish(),
});

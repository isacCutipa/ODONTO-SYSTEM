import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { CatalogoService } from './catalogo.service';

const regla = z.object({
  hallazgo: z.enum(['caries', 'extraccion', 'ausente', 'endodoncia', 'protesis_mala']),
  piezas: z.enum(['todas', 'anteriores', 'premolares', 'molares', 'terceras_molares', 'temporales']),
  carasMin: z.number().int().min(1).max(5).nullish(),
  carasMax: z.number().int().min(1).max(5).nullish(),
});
const procedimientoDto = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre').max(100),
  categoria: z.string().trim().min(2).max(40).default('Otros'),
  precio: z.number().min(0).max(99999),
  precioPorPieza: z.boolean().default(false),
  duracionMin: z.number().int().min(5).max(480).default(30),
  efecto: z.enum(['restauracion', 'exodoncia', 'endodoncia', 'corona', 'implante', 'protesis']).nullable().default(null),
  reglas: z.array(regla).max(10).default([]),
  medicamentoIds: z.array(z.number().int().positive()).max(20).default([]),
  activo: z.boolean().default(true),
});

/** Módulo de tratamientos: lo administran los doctores y la administración. */
@Roles('admin', 'doctor')
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogo: CatalogoService) {}

  @Get()
  todos() {
    return this.catalogo.todos();
  }

  @Post()
  crear(@Body(new ZodPipe(procedimientoDto)) dto: z.infer<typeof procedimientoDto>) {
    return this.catalogo.crear(dto);
  }

  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(procedimientoDto.partial())) dto: Partial<z.infer<typeof procedimientoDto>>) {
    return this.catalogo.actualizar(id, dto);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.catalogo.eliminar(id);
  }
}

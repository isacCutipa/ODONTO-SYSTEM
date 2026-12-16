import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { RecetasService } from './recetas.service';

const t = (max: number) => z.string().trim().max(max).default('');
const medicamentoDto = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre').max(100),
  concentracion: t(40), forma: t(40), via: t(40), dosis: t(60), frecuencia: t(60), duracion: t(40), cantidad: t(60),
  indicaciones: t(300), grupo: z.string().trim().min(2).max(40).default('Otro'),
  alergeno: z.string().trim().max(40).nullish().transform((v) => v || null),
  activo: z.boolean().default(true),
});
const itemDto = z.object({
  medicamentoId: z.number().int().positive().nullable(),
  nombre: z.string().trim().min(2, 'Cada medicamento necesita un nombre').max(100),
  concentracion: t(40), forma: t(40), via: t(40), dosis: t(60), frecuencia: t(60), duracion: t(40), cantidad: t(60), indicaciones: t(300),
});
const recetaDto = z.object({
  pacienteId: z.number().int().positive(),
  atencionId: z.number().int().positive().nullish(),
  diagnostico: t(300),
  items: z.array(itemDto).min(1, 'Agrega al menos un medicamento').max(15),
  indicaciones: t(1000),
});

@Controller()
export class RecetasController {
  constructor(private readonly recetas: RecetasService) {}

  @Get('medicamentos')
  medicamentos() {
    return this.recetas.medicamentos();
  }

  @Roles('admin', 'doctor')
  @Post('medicamentos/basicos')
  cargarBasicos() {
    return this.recetas.cargarBasicos();
  }

  @Roles('admin', 'doctor')
  @Post('medicamentos')
  crearMedicamento(@Body(new ZodPipe(medicamentoDto)) dto: z.infer<typeof medicamentoDto>) {
    return this.recetas.crearMedicamento(dto);
  }

  @Roles('admin', 'doctor')
  @Patch('medicamentos/:id')
  editarMedicamento(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(medicamentoDto.partial())) dto: Partial<z.infer<typeof medicamentoDto>>) {
    return this.recetas.editarMedicamento(id, dto);
  }

  @Get('pacientes/:id/recetas')
  dePaciente(@Param('id', ParseIntPipe) id: number) {
    return this.recetas.dePaciente(id);
  }

  @Get('recetas/:id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.recetas.obtener(id);
  }

  // Solo quien puede recetar: doctores (y la administración si también atiende)
  @Roles('admin', 'doctor')
  @Post('recetas')
  crear(@Body(new ZodPipe(recetaDto)) dto: z.infer<typeof recetaDto>, @Usuario() u: UsuarioSesion) {
    return this.recetas.crear(dto, u.id, u.sedeId);
  }

  @Roles('admin', 'doctor')
  @Patch('recetas/:id')
  editar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(recetaDto.partial())) dto: Partial<z.infer<typeof recetaDto>>) {
    return this.recetas.editar(id, dto);
  }
}

import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { ConsentimientosService } from './consentimientos.service';

const tipo = z.enum(['general', 'especifico']);
const riesgo = z.enum(['bajo', 'medio', 'alto']);
const listaRiesgos = z.array(z.string().trim().min(2).max(200)).max(20);
const plantillaDto = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre').max(80),
  tipo: tipo.default('especifico'), riesgo: riesgo.default('medio'),
  procedimiento: z.string().trim().max(200).default(''),
  riesgos: listaRiesgos.default([]),
  texto: z.string().trim().max(8000).default(''),
  procedimientoIds: z.array(z.number().int().positive()).max(50).default([]),
  activo: z.boolean().default(true),
});
// Imágenes en base64 (firma PNG ~20 KB; foto JPEG comprimida en el navegador, máx. ~2 MB)
const imagen = (max: number, tipos: string) => z.string().max(max).regex(new RegExp(`^data:image/(${tipos});base64,`), 'Imagen no válida');
const consentimientoDto = z.object({
  pacienteId: z.number().int().positive(),
  plantillaId: z.number().int().positive().nullish(),
  doctorId: z.number().int().positive().nullish(),
  titulo: z.string().trim().min(2).max(120),
  tipo, riesgo,
  diagnostico: z.string().trim().max(300).default(''),
  procedimiento: z.string().trim().min(2, 'Escribe el procedimiento propuesto').max(300),
  riesgos: listaRiesgos,
  texto: z.string().trim().max(8000),
  representante: z.object({
    nombre: z.string().trim().min(3, 'Escribe el nombre del familiar').max(120),
    dni: z.string().trim().max(15).default(''),
    parentesco: z.string().trim().max(40).default(''),
  }).nullish(),
  firma: imagen(400_000, 'png').nullish(),
});
const firmaDto = z.object({
  firma: imagen(400_000, 'png').nullable().optional(),
  foto: imagen(3_000_000, 'jpeg|png|webp').nullable().optional(),
  enPapel: z.boolean().optional(),
});

@Controller()
export class ConsentimientosController {
  constructor(private readonly servicio: ConsentimientosService) {}

  @Get('consentimientos/plantillas')
  plantillas() {
    return this.servicio.plantillas();
  }

  @Roles('admin', 'doctor')
  @Post('consentimientos/plantillas/basicas')
  cargarBasicas() {
    return this.servicio.cargarBasicas();
  }

  @Roles('admin', 'doctor')
  @Post('consentimientos/plantillas')
  crearPlantilla(@Body(new ZodPipe(plantillaDto)) dto: z.infer<typeof plantillaDto>) {
    return this.servicio.crearPlantilla(dto);
  }

  @Roles('admin', 'doctor')
  @Patch('consentimientos/plantillas/:id')
  editarPlantilla(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(plantillaDto.partial())) dto: Partial<z.infer<typeof plantillaDto>>) {
    return this.servicio.editarPlantilla(id, dto);
  }

  @Get('pacientes/:id/consentimientos')
  dePaciente(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.dePaciente(id);
  }

  @Get('consentimientos/:id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.obtener(id);
  }

  // Recepción también puede prepararlo e imprimirlo; el documento lleva al doctor que informa
  @Post('consentimientos')
  crear(@Body(new ZodPipe(consentimientoDto)) dto: z.infer<typeof consentimientoDto>, @Usuario() u: UsuarioSesion) {
    return this.servicio.crear(dto, u);
  }

  @Patch('consentimientos/:id/firma')
  firmar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(firmaDto)) dto: z.infer<typeof firmaDto>) {
    return this.servicio.firmar(id, dto);
  }

  @Post('consentimientos/:id/revocar')
  revocar(@Param('id', ParseIntPipe) id: number, @Body(new ZodPipe(z.object({ nombre: z.string().trim().min(3, 'Escribe quién revoca').max(120) }))) dto: { nombre: string }) {
    return this.servicio.revocar(id, dto.nombre);
  }
}

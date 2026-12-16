import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Roles, Usuario, UsuarioSesion } from '../auth/auth.decorators';
import { ZodPipe } from '../common/zod.pipe';
import { DniService } from './dni.service';
import { PROVEEDORES } from './proveedores';

const ajustesDto = z.object({
  principal: z.enum(PROVEEDORES.map((p) => p.id) as [string, ...string[]], 'Proveedor desconocido'),
  respaldo: z.boolean(),
});

@Controller('dni')
export class DniController {
  constructor(private readonly dni: DniService) {}

  // Va antes de ':numero' para que "estado" no se tome como un DNI
  @Get('estado')
  estado() {
    return this.dni.estado();
  }

  @Roles('admin')
  @Put('ajustes')
  async guardar(@Body(new ZodPipe(ajustesDto)) dto: z.infer<typeof ajustesDto>) {
    await this.dni.guardarAjustes(dto);
    return this.dni.estado();
  }

  @Get(':numero')
  consultar(
    @Param('numero', new ZodPipe(z.string().regex(/^\d{8}$/, 'El DNI debe tener 8 dígitos'))) numero: string,
    @Usuario() u: UsuarioSesion,
  ) {
    return this.dni.consultar(numero, u.id);
  }
}

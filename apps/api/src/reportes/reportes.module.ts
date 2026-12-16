import { Module } from '@nestjs/common';
import { CuentaModule } from '../cuenta/cuenta.module';
import { PacientesModule } from '../pacientes/pacientes.module';
import { ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';

@Module({ imports: [PacientesModule, CuentaModule], controllers: [ReportesController], providers: [ReportesService] })
export class ReportesModule {}

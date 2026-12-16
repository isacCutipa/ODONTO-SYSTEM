import { Module } from '@nestjs/common';
import { PacientesModule } from '../pacientes/pacientes.module';
import { ClinicaController } from './clinica.controller';
import { ClinicaService } from './clinica.service';
import { PendientesService } from './pendientes.service';

@Module({ imports: [PacientesModule], controllers: [ClinicaController], providers: [ClinicaService, PendientesService] })
export class ClinicaModule {}

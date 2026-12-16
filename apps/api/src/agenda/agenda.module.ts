import { Module } from '@nestjs/common';
import { AtencionesModule } from '../atenciones/atenciones.module';
import { PlanModule } from '../plan/plan.module';
import { AgendaController } from './agenda.controller';
import { AgendaService } from './agenda.service';

@Module({ imports: [AtencionesModule, PlanModule], controllers: [AgendaController], providers: [AgendaService] })
export class AgendaModule {}

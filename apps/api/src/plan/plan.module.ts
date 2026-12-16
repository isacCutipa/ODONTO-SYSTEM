import { Module } from '@nestjs/common';
import { CuentaModule } from '../cuenta/cuenta.module';
import { HistoriaModule } from '../historia/historia.module';
import { PlanController } from './plan.controller';
import { PlanService } from './plan.service';

@Module({ imports: [HistoriaModule, CuentaModule], controllers: [PlanController], providers: [PlanService], exports: [PlanService] })
export class PlanModule {}

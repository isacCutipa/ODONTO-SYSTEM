import { Module } from '@nestjs/common';
import { CuentaModule } from '../cuenta/cuenta.module';
import { HistoriaModule } from '../historia/historia.module';
import { AtencionesController } from './atenciones.controller';
import { AtencionesService } from './atenciones.service';

@Module({ imports: [HistoriaModule, CuentaModule], controllers: [AtencionesController], providers: [AtencionesService], exports: [AtencionesService] })
export class AtencionesModule {}

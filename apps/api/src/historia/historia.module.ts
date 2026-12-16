import { Module } from '@nestjs/common';
import { HistoriaController } from './historia.controller';
import { HistoriaService } from './historia.service';
import { OdontogramaService } from './odontograma.service';

@Module({ controllers: [HistoriaController], providers: [HistoriaService, OdontogramaService], exports: [OdontogramaService] })
export class HistoriaModule {}

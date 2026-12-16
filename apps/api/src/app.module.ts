import { Module } from '@nestjs/common';
import { AgendaModule } from './agenda/agenda.module';
import { AtencionesModule } from './atenciones/atenciones.module';
import { AuthModule } from './auth/auth.module';
import { CajaModule } from './caja/caja.module';
import { CatalogoModule } from './catalogo/catalogo.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { RecetasModule } from './recetas/recetas.module';
import { ConsentimientosModule } from './consentimientos/consentimientos.module';
import { ClinicaModule } from './clinica/clinica.module';
import { CuentaModule } from './cuenta/cuenta.module';
import { DbModule } from './db/db.module';
import { DniModule } from './dni/dni.module';
import { HistoriaModule } from './historia/historia.module';
import { PacientesModule } from './pacientes/pacientes.module';
import { PlanModule } from './plan/plan.module';
import { ReportesModule } from './reportes/reportes.module';

@Module({
  imports: [DbModule, AuthModule, ClinicaModule, PacientesModule, DniModule, HistoriaModule, CuentaModule, PlanModule, AtencionesModule, AgendaModule, CajaModule, CatalogoModule, UsuariosModule, RecetasModule, ConsentimientosModule, ReportesModule],
})
export class AppModule {}

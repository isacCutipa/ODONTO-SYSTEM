import { HttpException, HttpStatus } from '@nestjs/common';

const VENTANA = 15 * 60_000;      // se cuentan los fallos de los últimos 15 minutos
const MAX_POR_CORREO = 5;          // 5 contraseñas mal seguidas para una misma cuenta…
const MAX_POR_IP = 20;             // …o 20 desde la misma conexión (probando muchas cuentas)
const BLOQUEO = 15 * 60_000;       // y se espera 15 minutos

interface Registro { fallos: number[]; hasta: number }

/**
 * Freno contra quien prueba contraseñas sin parar. Vive en memoria: con un solo servidor basta,
 * y si se reinicia solo se olvidan los intentos (nadie queda bloqueado para siempre).
 */
export class LimiteIntentos {
  private readonly registros = new Map<string, Registro>();

  /** Lanza 429 si la cuenta o la conexión están en espera. */
  revisar(correo: string, ip: string) {
    const ahora = Date.now();
    for (const clave of [`c:${correo}`, `i:${ip}`]) {
      const r = this.registros.get(clave);
      if (r && r.hasta > ahora) {
        const min = Math.ceil((r.hasta - ahora) / 60_000);
        throw new HttpException(
          `Demasiados intentos fallidos. Por seguridad espera ${min} minuto${min === 1 ? '' : 's'} y vuelve a intentar, o pide a administración que te cambie la contraseña.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  /** Anota un fallo; devuelve cuántos intentos le quedan a esa cuenta antes de la espera. */
  fallo(correo: string, ip: string) {
    const ahora = Date.now();
    let quedan = MAX_POR_CORREO;
    for (const [clave, max] of [[`c:${correo}`, MAX_POR_CORREO], [`i:${ip}`, MAX_POR_IP]] as const) {
      const r = this.registros.get(clave) ?? { fallos: [], hasta: 0 };
      r.fallos = [...r.fallos.filter((t) => ahora - t < VENTANA), ahora];
      if (r.fallos.length >= max) { r.hasta = ahora + BLOQUEO; r.fallos = []; }
      this.registros.set(clave, r);
      if (clave.startsWith('c:')) quedan = r.hasta > ahora ? 0 : max - r.fallos.length;
    }
    this.limpiar(ahora);
    return quedan;
  }

  exito(correo: string) {
    this.registros.delete(`c:${correo}`);
  }

  private limpiar(ahora: number) {
    if (this.registros.size < 5000) return;
    for (const [k, r] of this.registros) if (r.hasta < ahora && !r.fallos.some((t) => ahora - t < VENTANA)) this.registros.delete(k);
  }
}

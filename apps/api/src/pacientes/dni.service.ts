import { BadGatewayException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

/**
 * Consulta de DNI en un proveedor externo (apis.net.pe / decolecta).
 * La URL y el token se configuran en .env. Revisa en la documentación del
 * proveedor el formato exacto de la respuesta: aquí se aceptan los nombres
 * de campo más comunes.
 */
@Injectable()
export class DniService {
  async consultar(numero: string) {
    const url = process.env.DNI_API_URL;
    const token = process.env.DNI_API_TOKEN;
    if (!url || !token) {
      throw new ServiceUnavailableException('La verificación de DNI no está configurada (falta DNI_API_TOKEN)');
    }

    let res: Response;
    try {
      res = await fetch(`${url}?numero=${numero}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new BadGatewayException('No se pudo conectar con el servicio de DNI');
    }
    if (res.status === 404 || res.status === 422) throw new NotFoundException('DNI no encontrado');
    if (!res.ok) throw new BadGatewayException(`El servicio de DNI respondió ${res.status}`);

    const d = (await res.json()) as Record<string, string>;
    const apellidos = [d.first_last_name ?? d.apellidoPaterno, d.second_last_name ?? d.apellidoMaterno]
      .filter(Boolean).join(' ');
    return {
      dni: numero,
      nombres: titulo(d.first_name ?? d.nombres ?? ''),
      apellidos: titulo(apellidos),
    };
  }
}

const titulo = (s: string) => s.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

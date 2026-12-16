import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from './api';

/** Abre (o continúa) la atención de un paciente y lleva a su página. */
export function useAbrirAtencion() {
  const navegar = useNavigate();
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (datos: { pacienteId: number; citaId?: number }) => api<{ id: number; existente: boolean }>('/atenciones', { body: datos }),
    onSuccess: (r, datos) => {
      cliente.invalidateQueries({ queryKey: ['atenciones', datos.pacienteId] });
      cliente.invalidateQueries({ queryKey: ['citas'] });
      cliente.invalidateQueries({ queryKey: ['atencion', 'en-curso'] });
      cliente.invalidateQueries({ queryKey: ['instantaneas', datos.pacienteId] });
      navegar(`/pacientes/${datos.pacienteId}?atencion=${r.id}`);
    },
    // Sin historia clínica básica no se puede atender: se lleva a llenarla
    onError: (e, datos) => {
      if (e instanceof ApiError && e.status === 428) navegar(`/pacientes/${datos.pacienteId}`);
    },
  });
}

export const NOMBRE_METODO = { efectivo: 'Efectivo', yape: 'Yape', plin: 'Plin', tarjeta: 'Tarjeta', transferencia: 'Transferencia' } as const;

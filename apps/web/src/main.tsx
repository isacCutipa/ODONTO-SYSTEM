import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './index.css';
import { ProveedorAuth } from './lib/auth';
import { ProveedorConfirmar } from './lib/confirmar';
import { ProveedorMarca } from './lib/marca';

const consultas = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
    <QueryClientProvider client={consultas}>
      <ProveedorMarca>
        <ProveedorAuth>
          <BrowserRouter>
            <ProveedorConfirmar>
              <App />
            </ProveedorConfirmar>
          </BrowserRouter>
        </ProveedorAuth>
      </ProveedorMarca>
    </QueryClientProvider>
    </MotionConfig>
  </StrictMode>,
);

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  consultarArmazenamentoPersistente,
  solicitarArmazenamentoPersistente,
  temArmazenamentoPersistente,
  type EstadoArmazenamentoPersistente,
} from '../lib/armazenamentoPersistente';

interface Contexto {
  estado: EstadoArmazenamentoPersistente;
  solicitando: boolean;
  solicitar: () => void;
}

const ContextoArmazenamento = createContext<Contexto | null>(null);

/**
 * Faz o pedido de persistência uma vez ao abrir o app e mantém o estado
 * disponível para a seção Dados.
 */
export function ArmazenamentoPersistenteProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoArmazenamentoPersistente>(() =>
    temArmazenamentoPersistente() ? 'verificando' : 'indisponivel',
  );
  const [solicitando, setSolicitando] = useState(false);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    if (!temArmazenamentoPersistente()) {
      setEstado('indisponivel');
      return;
    }
    void consultarArmazenamentoPersistente().then((resultado) => {
      if (montado.current) setEstado(resultado);
    });
    return () => {
      montado.current = false;
    };
  }, []);

  const solicitar = useCallback(() => {
    setSolicitando(true);
    setEstado('verificando');
    void solicitarArmazenamentoPersistente()
      .then((resultado) => {
        if (montado.current) setEstado(resultado);
      })
      .finally(() => {
        if (montado.current) setSolicitando(false);
      });
  }, []);

  const valor = useMemo(() => ({ estado, solicitando, solicitar }), [estado, solicitando, solicitar]);

  return <ContextoArmazenamento.Provider value={valor}>{children}</ContextoArmazenamento.Provider>;
}

export function useArmazenamentoPersistente(): Contexto {
  const contexto = useContext(ContextoArmazenamento);
  if (!contexto) throw new Error('useArmazenamentoPersistente precisa estar dentro de ArmazenamentoPersistenteProvider');
  return contexto;
}

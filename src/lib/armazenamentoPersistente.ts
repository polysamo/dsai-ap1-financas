export type EstadoArmazenamentoPersistente = 'verificando' | 'concedido' | 'negado' | 'indisponivel';
export type ResultadoPersistencia = Exclude<EstadoArmazenamentoPersistente, 'verificando'>;

type Gerenciador = Pick<StorageManager, 'persisted' | 'persist'>;

function navegadorAtual(nav?: Navigator | null): Navigator | null {
  if (nav) return nav;
  return typeof navigator === 'undefined' ? null : navigator;
}

function gerenciador(nav?: Navigator | null): Gerenciador | null {
  const armazenamento = navegadorAtual(nav)?.storage;
  if (typeof armazenamento?.persisted !== 'function' || typeof armazenamento?.persist !== 'function') return null;
  return armazenamento as Gerenciador;
}

/** `navigator.storage` só serve se expuser tanto a consulta quanto o pedido de persistência. */
export function temArmazenamentoPersistente(nav?: Navigator | null): boolean {
  return gerenciador(nav) !== null;
}

/**
 * Consulta o estado e, se ainda não persistente, faz o pedido ao navegador.
 * Falhas e recusas viram `negado`; ausência da API vira `indisponivel`.
 */
export async function consultarArmazenamentoPersistente(nav?: Navigator | null): Promise<ResultadoPersistencia> {
  const storage = gerenciador(nav);
  if (!storage) return 'indisponivel';
  try {
    if (await storage.persisted()) return 'concedido';
    return (await storage.persist()) ? 'concedido' : 'negado';
  } catch {
    return 'negado';
  }
}

/** Novo pedido de persistência, usado pelo botão de nova tentativa. */
export async function solicitarArmazenamentoPersistente(nav?: Navigator | null): Promise<ResultadoPersistencia> {
  const storage = gerenciador(nav);
  if (!storage) return 'indisponivel';
  try {
    return (await storage.persist()) ? 'concedido' : 'negado';
  } catch {
    return 'negado';
  }
}

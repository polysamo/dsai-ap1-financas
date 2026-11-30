import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gerarExemplo } from '../data/exemplo';
import { hojeISO } from '../domain/date';
import { consultarArmazenamentoPersistente, solicitarArmazenamentoPersistente } from '../lib/armazenamentoPersistente';
import { marcarTourConcluido } from '../lib/onboarding';
import { CHAVE_ESTADO } from '../storage/storage';
import { renderizarApp } from './helpers';

interface GerenciadorFalso {
  persisted: ReturnType<typeof vi.fn>;
  persist: ReturnType<typeof vi.fn>;
}

const storageOriginal = Object.getOwnPropertyDescriptor(window.navigator, 'storage');

function definirStorage(valor: GerenciadorFalso | undefined) {
  Object.defineProperty(window.navigator, 'storage', { configurable: true, value: valor });
}

function gerenciador(opcoes: { persistente?: boolean; resultado?: boolean; rejeitar?: 'persisted' | 'persist' } = {}): GerenciadorFalso {
  const persisted = vi.fn(async () => {
    if (opcoes.rejeitar === 'persisted') throw new DOMException('sem permissão', 'SecurityError');
    return opcoes.persistente ?? false;
  });
  const persist = vi.fn(async () => {
    if (opcoes.rejeitar === 'persist') throw new DOMException('sem permissão', 'SecurityError');
    return opcoes.resultado ?? true;
  });
  definirStorage({ persisted, persist });
  return { persisted, persist };
}

function cartaoPersistencia() {
  return screen.getByRole('heading', { name: 'Armazenamento persistente' }).closest('section') as HTMLElement;
}

afterEach(() => {
  if (storageOriginal) Object.defineProperty(window.navigator, 'storage', storageOriginal);
  else Reflect.deleteProperty(window.navigator, 'storage');
  vi.restoreAllMocks();
});

describe('armazenamento persistente: leitura segura da API', () => {
  it('trata API ausente ou incompleta como indisponível', async () => {
    const semApi = { storage: undefined } as unknown as Navigator;
    const parcial = { storage: { persisted: vi.fn() } } as unknown as Navigator;
    expect(await consultarArmazenamentoPersistente(semApi)).toBe('indisponivel');
    expect(await solicitarArmazenamentoPersistente(semApi)).toBe('indisponivel');
    expect(await consultarArmazenamentoPersistente(parcial)).toBe('indisponivel');
  });
});

describe('armazenamento persistente: Configurações > Dados', () => {
  it('mostra Verificando sem bloquear a página e não pede de novo quando já persistente', async () => {
    let resolver!: (valor: boolean) => void;
    const persisted = vi.fn(() => new Promise<boolean>((resolverPromise) => (resolver = resolverPromise)));
    const persist = vi.fn(async () => true);
    definirStorage({ persisted, persist });

    renderizarApp('/configuracoes');
    expect(cartaoPersistencia()).toHaveTextContent('Verificando…');
    expect(screen.getByRole('button', { name: 'Exportar dados' })).toBeInTheDocument();

    resolver(true);

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Concedido'));
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).not.toHaveBeenCalled();
    expect(within(cartaoPersistencia()).queryByRole('button', { name: 'Solicitar proteção' })).not.toBeInTheDocument();
  });

  it('solicita persistência automaticamente quando ainda não concedida', async () => {
    const { persisted, persist } = gerenciador({ persistente: false, resultado: true });

    renderizarApp('/configuracoes');

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Concedido'));
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('em Não concedido, a nova tentativa desabilita o botão e atualiza o status', async () => {
    const usuario = userEvent.setup();
    let resolver!: (valor: boolean) => void;
    const persisted = vi.fn(async () => false);
    const persist = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockImplementationOnce(() => new Promise<boolean>((resolverPromise) => (resolver = resolverPromise)));
    definirStorage({ persisted, persist });

    renderizarApp('/configuracoes');
    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Não concedido'));

    await usuario.click(within(cartaoPersistencia()).getByRole('button', { name: 'Solicitar proteção' }));

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Verificando…'));
    expect(within(cartaoPersistencia()).getByRole('button', { name: 'Solicitar proteção' })).toBeDisabled();

    resolver(true);

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Concedido'));
    expect(persist).toHaveBeenCalledTimes(2);
    expect(within(cartaoPersistencia()).queryByRole('button', { name: 'Solicitar proteção' })).not.toBeInTheDocument();
  });

  it('pedido rejeitado vira Não concedido e mantém o botão de nova tentativa', async () => {
    gerenciador({ persistente: false, rejeitar: 'persist' });

    renderizarApp('/configuracoes');

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Não concedido'));
    expect(within(cartaoPersistencia()).getByRole('button', { name: 'Solicitar proteção' })).toBeInTheDocument();
  });

  it('sem a API completa informa indisponibilidade e não oferece o botão', () => {
    definirStorage({ persisted: vi.fn(async () => true) } as unknown as GerenciadorFalso);

    renderizarApp('/configuracoes');

    expect(cartaoPersistencia()).toHaveTextContent('Não disponível neste navegador');
    expect(within(cartaoPersistencia()).queryByRole('button', { name: 'Solicitar proteção' })).not.toBeInTheDocument();
  });

  it('não grava no localStorage nem altera o estado financeiro', async () => {
    gerenciador({ persistente: false, resultado: true });
    marcarTourConcluido(localStorage);
    const { store } = renderizarApp('/configuracoes', gerarExemplo(hojeISO()));
    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);
    const chavesAntes = Object.keys(localStorage).sort();
    const historicoAntes = store.getSnapshot().historico;

    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Concedido'));

    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);
    expect(Object.keys(localStorage).sort()).toEqual(chavesAntes);
    expect(store.getSnapshot().historico).toBe(historicoAntes);
  });

  it('Apagar todos os dados não revoga a permissão concedida', async () => {
    const usuario = userEvent.setup();
    gerenciador({ persistente: true });
    renderizarApp('/configuracoes', gerarExemplo(hojeISO()));
    await waitFor(() => expect(cartaoPersistencia()).toHaveTextContent('Concedido'));

    await usuario.click(screen.getByRole('button', { name: 'Apagar todos os dados' }));
    const dialogo = screen.getByRole('dialog');
    await usuario.type(within(dialogo).getByLabelText(/Digite APAGAR/), 'APAGAR');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Apagar tudo' }));

    expect(cartaoPersistencia()).toHaveTextContent('Concedido');
  });
});

import { useCallback, useState } from 'react';
import { gravarFechamento, lerFechamento, revisaoDoMes, type PreferenciasFechamento, type RevisaoFechamento } from '../lib/fechamento';

/** Escolhas locais do roteiro de fechamento, por mês. */
export function useFechamento() {
  const [prefs, setPrefs] = useState<PreferenciasFechamento>(() => lerFechamento(window.localStorage));

  const atualizar = useCallback((f: (atual: PreferenciasFechamento) => PreferenciasFechamento) => {
    setPrefs((atual) => {
      const novo = f(atual);
      gravarFechamento(novo, window.localStorage);
      return novo;
    });
  }, []);

  const alternarConta = useCallback((mes: string, contaId: string) => {
    atualizar((atual) => {
      const revisao = revisaoDoMes(atual, mes);
      const excluidas = revisao.contasExcluidas.includes(contaId)
        ? revisao.contasExcluidas.filter((id) => id !== contaId)
        : [...revisao.contasExcluidas, contaId];
      return { ...atual, meses: { ...atual.meses, [mes]: { ...revisao, contasExcluidas: excluidas } } };
    });
  }, [atualizar]);

  const marcarOrcamentoRevisado = useCallback((mes: string, assinatura: string) => {
    atualizar((atual) => {
      const revisao: RevisaoFechamento = {
        ...revisaoDoMes(atual, mes),
        orcamentoRevisado: { assinatura, em: Date.now() },
      };
      return { ...atual, meses: { ...atual.meses, [mes]: revisao } };
    });
  }, [atualizar]);

  return { prefs, alternarConta, marcarOrcamentoRevisado };
}

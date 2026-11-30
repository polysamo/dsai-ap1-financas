import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  associarLancamentosDoExtrato,
  importarEConciliar,
  type CriarLoteImportacao,
  type LinhaParaConciliar,
} from '../domain/conciliacaoImportacao';
import type { SaldoOfx } from '../domain/ofx';
import { useEstado, useStore } from '../state/store';
import { Alerta, Botao } from './ui';

interface Props {
  contaId: string;
  linhas: LinhaParaConciliar[];
  criarLote: CriarLoteImportacao;
  saldoFinal?: SaldoOfx | null;
  informarErro: (erro: string) => void;
  className: string;
  children: ReactNode;
}

export function AcoesImportacaoExtrato({ contaId, linhas, criarLote, saldoFinal = null, informarErro, className, children }: Props) {
  const estado = useEstado();
  const store = useStore();
  const navigate = useNavigate();
  const podeConciliar = estado.contas.some((c) => c.id === contaId && !c.arquivada && c.tipo !== 'cartao');
  const ambiguas = useMemo(
    () => new Set(podeConciliar ? associarLancamentosDoExtrato(estado, contaId, linhas).ambiguas : []),
    [estado, contaId, linhas, podeConciliar],
  );
  const temRascunho = estado.conciliacoes?.rascunhos[contaId] !== undefined;

  const continuar = () => {
    const r = store.aplicar((s) => importarEConciliar(s, contaId, linhas, criarLote, saldoFinal));
    if (!r.ok) return informarErro(r.erro);
    navigate(`/conciliacao?${new URLSearchParams({ conta: contaId })}`);
  };

  return (
    <>
      {podeConciliar && temRascunho ? (
        <Alerta tipo="aviso">Os dados e as marcações do rascunho desta conta serão preservados ao importar e conciliar.</Alerta>
      ) : null}
      {ambiguas.size > 0 ? (
        <Alerta tipo="aviso">
          <details>
            <summary>Correspondências ambíguas ({ambiguas.size})</summary>
            <p>Confira manualmente os lançamentos a seguir. O app só marca correspondências inequívocas.</p>
            <ul>
              {linhas.filter((l) => ambiguas.has(l.indice)).map((l) => <li key={l.indice}>Linha {l.indice} — {l.descricao}</li>)}
            </ul>
          </details>
        </Alerta>
      ) : null}
      <div className={className}>
        {podeConciliar ? <Botao variante="secundario" onClick={continuar}>Importar e conciliar</Botao> : null}
        {children}
      </div>
    </>
  );
}

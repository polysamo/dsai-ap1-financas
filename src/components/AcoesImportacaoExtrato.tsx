import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  associarLancamentosDoExtrato,
  type CriarLoteImportacao,
  type LinhaParaConciliar,
} from '../domain/conciliacaoImportacao';
import {
  confirmarImportacaoExtrato,
  sugerirVinculosExtrato,
  vinculoExtratoElegivel,
  type VinculoExtrato,
} from '../domain/importacaoExtrato';
import type { SaldoOfx } from '../domain/ofx';
import type { Importacao } from '../domain/types';
import { useEstado, useStore } from '../state/store';
import { useFeedback } from '../state/useFeedback';
import { VinculosAgendaPrevia } from './VinculosAgendaPrevia';
import { Alerta, Botao } from './ui';

interface Props {
  contaId: string;
  linhas: LinhaParaConciliar[];
  /** Muda quando uma correção é aplicada ou desfeita na prévia de CSV. */
  revisaoLinhas?: object;
  criarLote: CriarLoteImportacao;
  saldoFinal?: SaldoOfx | null;
  informarErro: (erro: string | null) => void;
  onImportado: (importacao: Importacao) => void;
  onCancelar: () => void;
  className: string;
}

export function AcoesImportacaoExtrato({
  contaId, linhas, revisaoLinhas, criarLote, saldoFinal = null, informarErro, onImportado, onCancelar, className,
}: Props) {
  const estado = useEstado();
  const store = useStore();
  const navigate = useNavigate();
  const { sucesso } = useFeedback();
  const [vinculos, setVinculos] = useState(new Map<number, VinculoExtrato>());
  const podeConciliar = estado.contas.some((c) => c.id === contaId && !c.arquivada && c.tipo !== 'cartao');
  const ambiguas = useMemo(
    () => new Set(podeConciliar ? associarLancamentosDoExtrato(estado, contaId, linhas).ambiguas : []),
    [estado, contaId, linhas, podeConciliar],
  );
  const sugestoes = useMemo(() => sugerirVinculosExtrato(estado, contaId, linhas), [estado, contaId, linhas]);
  const [revisaoAnterior, setRevisaoAnterior] = useState(revisaoLinhas);
  if (revisaoAnterior !== revisaoLinhas) {
    setRevisaoAnterior(revisaoLinhas);
    if (vinculos.size > 0) {
      const porIndice = new Map(sugestoes.map((sugestao) => [sugestao.indice, sugestao]));
      const elegiveis = new Map([...vinculos].filter(([indice, vinculo]) => vinculoExtratoElegivel(porIndice.get(indice), vinculo)));
      if (elegiveis.size !== vinculos.size) setVinculos(elegiveis);
    }
  }
  const aImportar = linhas.filter((l) => l.selecionada).length;
  const temRascunho = estado.conciliacoes?.rascunhos[contaId] !== undefined;

  const selecionarVinculo = (indice: number, vinculo?: VinculoExtrato) => {
    setVinculos((anteriores) => {
      const novos = new Map(anteriores);
      if (vinculo) novos.set(indice, vinculo);
      else novos.delete(indice);
      return novos;
    });
  };

  const confirmar = (conciliar: boolean) => {
    let importacao: Importacao | undefined;
    const r = store.aplicar((s) => {
      const resultado = confirmarImportacaoExtrato(s, contaId, linhas, criarLote, { conciliar, saldoFinal, vinculos });
      if (!resultado.ok) return resultado;
      importacao = resultado.valor.importacao;
      return { ok: true, valor: resultado.valor.estado };
    });
    if (!r.ok) return informarErro(r.erro);
    informarErro(null);
    if (vinculos.size > 0) {
      sucesso(vinculos.size === 1 ? '1 agendamento quitado.' : `${vinculos.size} agendamentos quitados.`);
      setVinculos(new Map());
    }
    if (conciliar) navigate(`/conciliacao?${new URLSearchParams({ conta: contaId })}`);
    else if (importacao) onImportado(importacao);
  };

  return (
    <>
      <VinculosAgendaPrevia estado={estado} sugestoes={sugestoes} vinculos={vinculos} onSelecionar={selecionarVinculo} />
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
        {podeConciliar ? <Botao variante="secundario" onClick={() => confirmar(true)}>Importar e conciliar</Botao> : null}
        {aImportar === 0 && (sugestoes.length > 0 || vinculos.size > 0) ? (
          <Botao disabled={vinculos.size === 0} onClick={() => confirmar(false)}>Confirmar vínculos com a Agenda</Botao>
        ) : (
          <Botao disabled={aImportar === 0} onClick={() => confirmar(false)}>
            {aImportar === 1 ? 'Importar 1 transação' : `Importar ${aImportar} transações`}
          </Botao>
        )}
        <Botao variante="secundario" onClick={onCancelar}>Cancelar</Botao>
      </div>
    </>
  );
}

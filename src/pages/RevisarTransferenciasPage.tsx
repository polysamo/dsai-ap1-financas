import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alerta, Botao, Cartao, EstadoVazio, TituloPagina } from '../components/ui';
import { Badge } from '../ds';
import { formatarData } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import {
  converterParesEmTransferencias,
  paresTransferenciasImportadas,
  type ParTransferenciaImportada,
} from '../domain/transferenciasImportadas';
import type { AppState, Transacao } from '../domain/types';
import { ok } from '../domain/types';
import { useFeedback } from '../state/useFeedback';
import { useEstado, useStore } from '../state/store';
import './RevisarTransferenciasPage.css';

function compartilhaLinha(a: ParTransferenciaImportada, b: ParTransferenciaImportada): boolean {
  return (
    a.despesa.id === b.despesa.id ||
    a.despesa.id === b.receita.id ||
    a.receita.id === b.despesa.id ||
    a.receita.id === b.receita.id
  );
}

function LadoDoPar({
  transacao,
  estado,
  nomeConta,
}: {
  transacao: Transacao;
  estado: AppState;
  nomeConta: (id: string) => string;
}) {
  const importacao = transacao.importacaoId ? estado.importacoes.find((item) => item.id === transacao.importacaoId) : undefined;
  return (
    <li className="rev-transf__lado" data-testid={`lado-${transacao.id}`}>
      <div className="rev-transf__lado-topo">
        <Badge tom={transacao.tipo === 'despesa' ? 'perigo' : 'sucesso'}>{transacao.tipo === 'despesa' ? 'Despesa' : 'Receita'}</Badge>
        <strong className="rev-transf__descricao">{transacao.descricao || 'Sem descrição'}</strong>
      </div>
      <p className="rev-transf__detalhe">
        {formatarData(transacao.data)} · {formatarMoeda(transacao.valor)} · {nomeConta(transacao.contaId)}
      </p>
      <p className="rev-transf__origem">
        Origem: {importacao ? `importação de ${formatarData(importacao.data)}` : 'importação não encontrada'}
      </p>
    </li>
  );
}

export function RevisarTransferenciasPage() {
  const store = useStore();
  const estado = useEstado();
  const { sucesso } = useFeedback();
  const [selecao, setSelecao] = useState<Record<string, boolean>>({});
  const [erro, setErro] = useState<string | null>(null);

  const pares = useMemo(() => paresTransferenciasImportadas(estado), [estado]);
  const nomes = useMemo(() => new Map(estado.contas.map((conta) => [conta.id, conta.nome])), [estado.contas]);
  const nomeConta = (id: string) => nomes.get(id) ?? 'Conta removida';
  const marcado = (par: ParTransferenciaImportada) => selecao[par.chave] ?? !par.ambigua;
  const selecionados = pares.filter(marcado);
  const conflita = (par: ParTransferenciaImportada) =>
    selecionados.some((outro) => outro.chave !== par.chave && compartilhaLinha(outro, par));

  const alternar = (par: ParTransferenciaImportada, valor: boolean) => {
    setSelecao((atual) => ({ ...atual, [par.chave]: valor }));
    setErro(null);
  };

  const confirmar = () => {
    if (selecionados.length === 0) return;
    const escolhidos = selecionados.map(({ despesa, receita }) => ({ despesaId: despesa.id, receitaId: receita.id }));
    let quantidade = 0;
    const r = store.aplicar((s) => {
      const resultado = converterParesEmTransferencias(s, escolhidos);
      if (!resultado.ok) return resultado;
      quantidade = resultado.valor.criadas.length;
      return ok(resultado.valor.estado);
    });
    if (!r.ok) {
      setErro(r.erro);
      return;
    }
    setErro(null);
    setSelecao({});
    sucesso(`${quantidade} ${quantidade === 1 ? 'transferência reconhecida' : 'transferências reconhecidas'}.`, true);
  };

  return (
    <div>
      <TituloPagina descricao="Encontre despesas e receitas importadas em contas diferentes que representam o mesmo dinheiro movido entre elas.">
        Revisar transferências importadas
      </TituloPagina>
      <div className="rev-transf">
        <Link to="/transferencias" className="rev-transf__voltar">
          Voltar para Transferências
        </Link>

        {erro ? <Alerta tipo="erro">{erro}</Alerta> : null}

        {pares.length === 0 ? (
          <EstadoVazio
            titulo="Nenhum par de transferências importadas"
            acao={<Link to="/transferencias" className="rev-transf__voltar">Ir para Transferências</Link>}
          >
            Só aparecem pares de despesa e receita importadas, com a mesma data e o mesmo valor, em contas próprias distintas e fora de períodos conciliados.
          </EstadoVazio>
        ) : (
          <Cartao titulo={`Pares encontrados (${pares.length})`}>
            <p className="rev-transf__instrucao">
              Selecione os pares que representam a mesma transferência. Pares com mais de uma contraparte possível não vêm marcados e precisam de escolha explícita.
            </p>
            <ul className="rev-transf__lista" aria-label="Pares de transferências importadas">
              {pares.map((par) => {
                const marcadoAgora = marcado(par);
                const emConflito = !marcadoAgora && conflita(par);
                return (
                  <li key={par.chave} className={`rev-transf__par${marcadoAgora ? ' rev-transf__par--marcado' : ''}`}>
                    <div className="rev-transf__cabecalho">
                      <label className="rev-transf__marcar">
                        <input
                          type="checkbox"
                          checked={marcadoAgora}
                          disabled={emConflito}
                          aria-label={`Reconhecer transferência de ${formatarMoeda(par.valor)} em ${formatarData(par.data)} entre ${nomeConta(par.despesa.contaId)} e ${nomeConta(par.receita.contaId)}: ${par.despesa.descricao || 'sem descrição'} / ${par.receita.descricao || 'sem descrição'}`}
                          onChange={(e) => alternar(par, e.target.checked)}
                        />
                        <span>Reconhecer este par</span>
                      </label>
                      {par.ambigua ? <Badge tom="aviso">Ambígua</Badge> : <Badge tom="sucesso">Par único</Badge>}
                    </div>
                    {par.ambigua ? (
                      <p className="rev-transf__aviso">
                        Mais de uma contraparte possível nesta data e valor. Escolha o par explicitamente; as linhas escolhidas não podem entrar em outro par.
                      </p>
                    ) : null}
                    {emConflito ? (
                      <p className="rev-transf__aviso">Uma das linhas deste par já foi escolhida em outro par.</p>
                    ) : null}
                    <ul className="rev-transf__lados">
                      <LadoDoPar transacao={par.despesa} estado={estado} nomeConta={nomeConta} />
                      <LadoDoPar transacao={par.receita} estado={estado} nomeConta={nomeConta} />
                    </ul>
                  </li>
                );
              })}
            </ul>
            <div className="rev-transf__acoes">
              <Botao disabled={selecionados.length === 0} onClick={confirmar}>
                {selecionados.length === 1 ? 'Reconhecer 1 transferência' : `Reconhecer ${selecionados.length} transferências`}
              </Botao>
              <span className="rev-transf__resumo">
                {selecionados.length} {selecionados.length === 1 ? 'par selecionado' : 'pares selecionados'}. Somente as linhas marcadas serão substituídas.
              </span>
            </div>
          </Cartao>
        )}
      </div>
    </div>
  );
}

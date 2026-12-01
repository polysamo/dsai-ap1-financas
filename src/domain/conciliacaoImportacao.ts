import { marcarSugestoes, rascunhoVazio, salvarRascunho } from './conciliacao';
import { efeitoTransacao } from './contas';
import { chaveDuplicata, type LinhaInterpretada } from './csv';
import { dataCorte } from './periodosConciliados';
import { dataValida } from './date';
import type { SaldoOfx } from './ofx';
import { falha, type AppState, type Importacao, type Resultado, type Transacao } from './types';

export type LinhaParaConciliar = LinhaInterpretada & {
  selecionada: boolean;
  duplicata?: boolean | 'fitid' | 'dados' | 'transferencia';
  /** Já convertida em transferência; fica fora da associação de conciliação. */
  representadaPorTransferencia?: boolean;
  fitid?: string;
  tipoOfx?: string;
  categoriaId?: string;
};

export type CriarLoteImportacao = (estado: AppState) => Resultado<{ estado: AppState; importacao: Importacao }>;

function agruparTransacoes(transacoes: Transacao[], chave: (t: Transacao) => string) {
  const grupos = new Map<string, Transacao[]>();
  for (const t of transacoes) {
    const id = chave(t);
    const grupo = grupos.get(id);
    if (grupo) grupo.push(t);
    else grupos.set(id, [t]);
  }
  return grupos;
}

/** Identifica os pares antes de aplicar as restrições de cada fluxo. */
export function associarDuplicatasDoExtrato(estado: AppState, contaId: string, linhas: LinhaParaConciliar[]) {
  const pares = new Map<number, Transacao>();
  const ambiguas: number[] = [];
  const candidatas = linhas.filter((l): l is LinhaParaConciliar & { data: string } => !l.erro && l.data !== null);
  if (candidatas.length === 0) return { pares, ambiguas };
  const transacoes = estado.transacoes.filter((t) => t.contaId === contaId);
  const porFitid = agruparTransacoes(transacoes, (t) => t.fitid ?? '');
  const fitidsNoExtrato = new Set(candidatas.map((l) => l.fitid));
  // Um FITID conhecido prevalece sobre qualquer aproximação pelos demais campos.
  const semParPorFitid = transacoes.filter((t) => !t.fitid || !fitidsNoExtrato.has(t.fitid));
  const chavePorDados = (t: Pick<Transacao, 'data' | 'tipo' | 'valor' | 'descricao'>) => chaveDuplicata(t.data, efeitoTransacao(t), t.descricao);
  const porDados = agruparTransacoes(semParPorFitid, chavePorDados);
  const porDadosSemFitid = agruparTransacoes(semParPorFitid.filter((t) => !t.fitid), chavePorDados);
  const correspondencias = candidatas.map((linha) => {
    const chave = chavePorDados(linha);
    const opcoes = linha.fitid
      ? porFitid.get(linha.fitid) ?? porDadosSemFitid.get(chave)
      : porDados.get(chave);
    return { indice: linha.indice, opcoes: opcoes ?? [] };
  });
  const usos = new Map<string, number>();
  for (const { opcoes } of correspondencias) {
    for (const { id } of opcoes) usos.set(id, (usos.get(id) ?? 0) + 1);
  }
  for (const { indice, opcoes } of correspondencias) {
    if (opcoes.length === 1 && usos.get(opcoes[0].id) === 1) pares.set(indice, opcoes[0]);
    else ambiguas.push(indice);
  }
  return { pares, ambiguas };
}

export function associarLancamentosDoExtrato(estado: AppState, contaId: string, linhas: LinhaParaConciliar[]) {
  const candidatas = linhas.filter((l) =>
    !l.selecionada && l.duplicata && !l.representadaPorTransferencia && l.duplicata !== 'transferencia',
  );
  const { pares, ambiguas } = associarDuplicatasDoExtrato(estado, contaId, candidatas);
  const jaConciliadas = new Set(estado.conciliacoes?.fechadas.flatMap((c) => c.transacaoIds) ?? []);
  const corte = dataCorte(estado, contaId);
  const ids = [...pares.values()].filter((t) => !jaConciliadas.has(t.id) && (!corte || t.data > corte)).map((t) => t.id);
  return { ids, ambiguas };
}

export function conciliarLancamentosImportados(
  antes: AppState,
  atualizado: AppState,
  contaId: string,
  linhas: LinhaParaConciliar[],
  idsImportados: string[],
  saldoFinal: SaldoOfx | null,
): Resultado<AppState> {
  const conta = antes.contas.find((c) => c.id === contaId);
  if (!conta || conta.arquivada || conta.tipo === 'cartao') return falha('Escolha uma conta ativa que aceite conciliação.');
  const { ids } = associarLancamentosDoExtrato(antes, contaId, linhas);
  const marcadas = ids.concat(idsImportados);
  if (marcadas.length === 0) {
    return falha('Não há lançamentos novos selecionados nem correspondências disponíveis para conciliar.');
  }

  const dadosDoExtrato = saldoFinal?.data && dataValida(saldoFinal.data)
    ? { data: saldoFinal.data, saldoExtrato: saldoFinal.valor }
    : {};
  const rascunho = antes.conciliacoes?.rascunhos[contaId] ?? { ...rascunhoVazio(), ...dadosDoExtrato };
  return salvarRascunho(atualizado, contaId, marcarSugestoes(rascunho, marcadas));
}

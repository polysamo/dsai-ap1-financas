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

export function associarLancamentosDoExtrato(estado: AppState, contaId: string, linhas: LinhaParaConciliar[]) {
  const candidatas = linhas.filter(
    (l): l is LinhaParaConciliar & { data: string } =>
      !l.selecionada &&
      !l.representadaPorTransferencia &&
      l.duplicata !== 'transferencia' &&
      Boolean(l.duplicata && !l.erro && l.data),
  );
  if (candidatas.length === 0) return { ids: [], ambiguas: [] };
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
    return { indice: linha.indice, id: opcoes?.length === 1 ? opcoes[0].id : undefined };
  });
  const usos = new Map<string, number>();
  for (const { id } of correspondencias) {
    if (id) usos.set(id, (usos.get(id) ?? 0) + 1);
  }
  const jaConciliadas = new Set(estado.conciliacoes?.fechadas.flatMap((c) => c.transacaoIds) ?? []);
  const corte = dataCorte(estado, contaId);
  const protegidas = new Set(transacoes.filter((t) => corte && t.data <= corte).map((t) => t.id));
  const ids: string[] = [];
  const ambiguas: number[] = [];
  for (const { indice, id } of correspondencias) {
    if (!id || usos.get(id) !== 1) ambiguas.push(indice);
    else if (!jaConciliadas.has(id) && !protegidas.has(id)) ids.push(id);
  }
  return { ids, ambiguas };
}

export function importarEConciliar(
  estado: AppState,
  contaId: string,
  linhas: LinhaParaConciliar[],
  criarLote: CriarLoteImportacao,
  saldoFinal: SaldoOfx | null,
): Resultado<AppState> {
  const conta = estado.contas.find((c) => c.id === contaId);
  if (!conta || conta.arquivada || conta.tipo === 'cartao') return falha('Escolha uma conta ativa que aceite conciliação.');

  const { ids } = associarLancamentosDoExtrato(estado, contaId, linhas);
  let atualizado = estado;
  let marcadas = ids;
  if (linhas.some((l) => l.selecionada)) {
    const lote = criarLote(estado);
    if (!lote.ok) return lote;
    atualizado = lote.valor.estado;
    marcadas = ids.concat(lote.valor.importacao.transacaoIds);
  } else if (ids.length === 0) {
    return falha('Não há lançamentos novos selecionados nem correspondências disponíveis para conciliar.');
  }

  const dadosDoExtrato = saldoFinal?.data && dataValida(saldoFinal.data)
    ? { data: saldoFinal.data, saldoExtrato: saldoFinal.valor }
    : {};
  const rascunho = estado.conciliacoes?.rascunhos[contaId] ?? { ...rascunhoVazio(), ...dadosDoExtrato };
  return salvarRascunho(atualizado, contaId, marcarSugestoes(rascunho, marcadas));
}

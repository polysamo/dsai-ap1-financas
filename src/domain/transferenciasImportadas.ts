import { DESCRICAO_AJUSTE } from './conciliacao';
import { bloqueioPeriodo } from './periodosConciliados';
import { novoId, proximoTempo } from './id';
import { listaTransferencias, type OrigemTransferencia, type Transferencia } from './transferencias';
import { normalizarTexto } from './transacoes';
import {
  falha,
  ok,
  type AppState,
  type Centavos,
  type DataISO,
  type Resultado,
  type Transacao,
} from './types';

export interface ParTransferenciaImportada {
  /** Identidade estável do par na interface. */
  chave: string;
  despesa: Transacao;
  receita: Transacao;
  data: DataISO;
  valor: Centavos;
  /** Uma das linhas tem mais de uma contraparte possível na mesma data e valor. */
  ambigua: boolean;
}

export interface ParParaConverter {
  despesaId: string;
  receitaId: string;
}

export interface ConversaoTransferencias {
  estado: AppState;
  criadas: Transferencia[];
}

const chaveDoPar = (despesaId: string, receitaId: string) => `${despesaId}|${receitaId}`;

function contaAceitaTransferencia(estado: AppState, contaId: string): boolean {
  const conta = estado.contas.find((item) => item.id === contaId);
  return Boolean(conta && !conta.arquivada && conta.tipo !== 'cartao');
}

function transacaoElegivel(estado: AppState, transacao: Transacao): boolean {
  if (!transacao.importacaoId) return false;
  if (!estado.importacoes.some((importacao) => importacao.id === transacao.importacaoId)) return false;
  if (!contaAceitaTransferencia(estado, transacao.contaId)) return false;
  if (transacao.parcela) return false;
  if (normalizarTexto(transacao.descricao) === normalizarTexto(DESCRICAO_AJUSTE)) return false;
  if (estado.conciliacoes?.fechadas.some((conciliacao) => conciliacao.ajusteId === transacao.id)) return false;
  if (estado.conciliacoes?.fechadas.some((conciliacao) => conciliacao.transacaoIds.includes(transacao.id))) return false;
  if (listaTransferencias(estado).some((transferencia) => transferencia.origens?.some((origem) => origem.transacaoId === transacao.id))) return false;
  if (bloqueioPeriodo(estado, transacao.contaId, transacao.data)) return false;
  return true;
}

/**
 * Pares possíveis entre uma despesa e uma receita importadas, na mesma data e no mesmo valor,
 * em contas próprias distintas. Não altera nada.
 */
export function paresTransferenciasImportadas(estado: AppState): ParTransferenciaImportada[] {
  const elegiveis = estado.transacoes.filter((transacao) => transacaoElegivel(estado, transacao));
  const porDataValor = new Map<string, { despesas: Transacao[]; receitas: Transacao[] }>();
  for (const transacao of elegiveis) {
    const chave = `${transacao.data}|${transacao.valor}`;
    const grupo = porDataValor.get(chave) ?? { despesas: [], receitas: [] };
    if (transacao.tipo === 'despesa') grupo.despesas.push(transacao);
    else grupo.receitas.push(transacao);
    porDataValor.set(chave, grupo);
  }

  const contrapartes = new Map<string, number>();
  const pares: ParTransferenciaImportada[] = [];
  for (const { despesas, receitas } of porDataValor.values()) {
    for (const despesa of despesas) {
      for (const receita of receitas) {
        if (despesa.contaId === receita.contaId) continue;
        contrapartes.set(despesa.id, (contrapartes.get(despesa.id) ?? 0) + 1);
        contrapartes.set(receita.id, (contrapartes.get(receita.id) ?? 0) + 1);
        pares.push({
          chave: chaveDoPar(despesa.id, receita.id),
          despesa,
          receita,
          data: despesa.data,
          valor: despesa.valor,
          ambigua: false,
        });
      }
    }
  }
  for (const par of pares) {
    par.ambigua = (contrapartes.get(par.despesa.id) ?? 0) > 1 || (contrapartes.get(par.receita.id) ?? 0) > 1;
  }
  return pares.sort(
    (a, b) =>
      b.data.localeCompare(a.data) ||
      b.valor - a.valor ||
      a.despesa.contaId.localeCompare(b.despesa.contaId) ||
      a.receita.contaId.localeCompare(b.receita.contaId) ||
      a.chave.localeCompare(b.chave),
  );
}

function validarLinha(estado: AppState, transacao: Transacao | undefined, rotulo: string): Resultado<Transacao> {
  if (!transacao) return falha(`A linha de ${rotulo} não existe mais.`);
  if (!transacaoElegivel(estado, transacao)) {
    const bloqueio = bloqueioPeriodo(estado, transacao.contaId, transacao.data);
    if (bloqueio) return falha(bloqueio);
    return falha(`A linha de ${rotulo} não está mais elegível para virar transferência.`);
  }
  return ok(transacao);
}

function origemDe(transacao: Transacao): OrigemTransferencia {
  return {
    transacaoId: transacao.id,
    importacaoId: transacao.importacaoId!,
    contaId: transacao.contaId,
    data: transacao.data,
    tipo: transacao.tipo,
    valor: transacao.valor,
    descricao: transacao.descricao,
    ...(transacao.fitid ? { fitid: transacao.fitid } : {}),
  };
}

/**
 * Substitui os pares por transferências equivalentes. Valida todos os pares antes de montar o novo estado:
 * qualquer linha removida, período fechado, conta arquivada/cartão ou vínculo rompido cancela tudo.
 */
export function converterParesEmTransferencias(
  estado: AppState,
  pares: readonly ParParaConverter[],
): Resultado<ConversaoTransferencias> {
  if (pares.length === 0) return falha('Selecione ao menos um par para reconhecer como transferência.');

  const paresVistos = new Set<string>();
  const linhasUsadas = new Set<string>();
  const validos: { despesa: Transacao; receita: Transacao }[] = [];
  for (const par of pares) {
    const chave = chaveDoPar(par.despesaId, par.receitaId);
    if (paresVistos.has(chave)) return falha('O mesmo par foi selecionado mais de uma vez.');
    paresVistos.add(chave);

    const despesa = validarLinha(estado, estado.transacoes.find((t) => t.id === par.despesaId), 'despesa');
    if (!despesa.ok) return despesa;
    const receita = validarLinha(estado, estado.transacoes.find((t) => t.id === par.receitaId), 'receita');
    if (!receita.ok) return receita;

    if (despesa.valor.tipo !== 'despesa' || receita.valor.tipo !== 'receita') {
      return falha('O par precisa ser formado por uma despesa e uma receita.');
    }
    if (despesa.valor.valor !== receita.valor.valor || despesa.valor.data !== receita.valor.data) {
      return falha('O par mudou: os lançamentos precisam ter a mesma data e o mesmo valor.');
    }
    if (despesa.valor.contaId === receita.valor.contaId) {
      return falha('Os dois lançamentos precisam estar em contas diferentes.');
    }
    if (!contaAceitaTransferencia(estado, despesa.valor.contaId) || !contaAceitaTransferencia(estado, receita.valor.contaId)) {
      return falha('As duas contas precisam continuar ativas e não podem ser cartões.');
    }
    if (linhasUsadas.has(despesa.valor.id) || linhasUsadas.has(receita.valor.id)) {
      return falha('Nenhuma linha pode participar de dois pares.');
    }
    linhasUsadas.add(despesa.valor.id);
    linhasUsadas.add(receita.valor.id);
    validos.push({ despesa: despesa.valor, receita: receita.valor });
  }

  const criadas = validos.map(({ despesa, receita }): Transferencia => ({
    id: novoId(),
    contaOrigemId: despesa.contaId,
    contaDestinoId: receita.contaId,
    valor: despesa.valor,
    data: despesa.data,
    descricao: 'Transferência entre contas',
    criadaEm: proximoTempo(),
    origens: [origemDe(despesa), origemDe(receita)],
  }));

  const removidos = new Set(validos.flatMap(({ despesa, receita }) => [despesa.id, receita.id]));
  const importacoes = estado.importacoes.map((importacao) => {
    const transacaoIds = importacao.transacaoIds.filter((id) => !removidos.has(id));
    return transacaoIds.length === importacao.transacaoIds.length ? importacao : { ...importacao, transacaoIds };
  });
  const conciliacoes = estado.conciliacoes
    ? {
        ...estado.conciliacoes,
        rascunhos: Object.fromEntries(
          Object.entries(estado.conciliacoes.rascunhos).map(([contaId, rascunho]) => [
            contaId,
            { ...rascunho, marcadas: rascunho.marcadas.filter((id) => !removidos.has(id)) },
          ]),
        ),
      }
    : undefined;

  return ok({
    criadas,
    estado: {
      ...estado,
      transacoes: estado.transacoes.filter((transacao) => !removidos.has(transacao.id)),
      transferencias: [...listaTransferencias(estado), ...criadas],
      importacoes,
      ...(conciliacoes ? { conciliacoes } : {}),
    },
  });
}

export function converterParEmTransferencia(
  estado: AppState,
  despesaId: string,
  receitaId: string,
): Resultado<ConversaoTransferencias> {
  return converterParesEmTransferencias(estado, [{ despesaId, receitaId }]);
}

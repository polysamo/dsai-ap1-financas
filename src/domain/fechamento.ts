import { cartoesAtivos, mesFaturaDaTransacao, resumoFatura, vencimentoFatura, type ResumoFatura } from './cartoes';
import { contasConciliaveis, historicoConta } from './conciliacao';
import { saldoContaAte } from './contas';
import { hojeISO, mesDe, primeiroDia, ultimoDia } from './date';
import { linhasOrcamento, totaisOrcamento, type LinhaOrcamento, type TotaisOrcamento } from './orcamento';
import type { AppState, Conta, DataISO, Mes } from './types';

export type StatusContaFechamento =
  | { tipo: 'em-dia'; data: DataISO }
  | { tipo: 'sem-extrato' }
  | { tipo: 'cobertura-insuficiente'; ultima: DataISO | null }
  | { tipo: 'divergencia'; data: DataISO };

/** Uma conta está coberta no mês quando há fechamento no último dia ou depois e o saldo confere. */
export function statusContaNoMes(estado: AppState, conta: Conta, mes: Mes): StatusContaFechamento {
  const historico = historicoConta(estado, conta.id);
  if (historico.length === 0) return { tipo: 'sem-extrato' };
  const cobertura = historico.filter((fechamento) => fechamento.data >= ultimoDia(mes));
  if (cobertura.length === 0) return { tipo: 'cobertura-insuficiente', ultima: historico[0].data };
  const conferido = cobertura.find((fechamento) => saldoContaAte(estado, conta.id, fechamento.data) === fechamento.saldoExtrato);
  if (conferido) return { tipo: 'em-dia', data: conferido.data };
  return { tipo: 'divergencia', data: cobertura[0].data };
}

export interface FaturaFechamento {
  conta: Conta;
  mesFatura: Mes;
  resumo: ResumoFatura;
  atrasada: boolean;
}

function mesesDeFatura(estado: AppState, conta: Conta): Set<Mes> {
  const meses = new Set<Mes>();
  if (!conta.cartao) return meses;
  for (const transacao of estado.transacoes) {
    if (transacao.contaId === conta.id) meses.add(mesFaturaDaTransacao(conta.cartao, transacao.data));
  }
  for (const pagamento of estado.pagamentosFatura) {
    if (pagamento.contaCartaoId === conta.id) meses.add(pagamento.mesFatura);
  }
  return meses;
}

/**
 * Faturas com vencimento no mês ou anteriores ainda em aberto. Inclui faturas
 * pagas do mês para confirmar a quitação e usa o vencimento real calculado.
 */
export function faturasDoFechamento(estado: AppState, mes: Mes, hoje: DataISO = hojeISO()): FaturaFechamento[] {
  const inicio = primeiroDia(mes);
  const faturas: FaturaFechamento[] = [];
  for (const conta of cartoesAtivos(estado.contas)) {
    if (!conta.cartao) continue;
    for (const mesFatura of mesesDeFatura(estado, conta)) {
      const resumo = resumoFatura(estado, conta, mesFatura, hoje);
      if (!resumo) continue;
      const vencimento = vencimentoFatura(conta.cartao, mesFatura);
      const venceNoMes = mesDe(vencimento) === mes;
      const atrasada = vencimento < inicio && resumo.restante > 0;
      if ((venceNoMes && (resumo.restante > 0 || resumo.pago > 0)) || atrasada) {
        faturas.push({ conta, mesFatura, resumo, atrasada });
      }
    }
  }
  return faturas.sort((a, b) => {
    const porVencimento = a.resumo.vencimento.localeCompare(b.resumo.vencimento);
    if (porVencimento !== 0) return porVencimento;
    return a.conta.nome.localeCompare(b.conta.nome, 'pt-BR', { sensitivity: 'base' });
  });
}

export interface StatusOrcamentoFechamento {
  linhas: LinhaOrcamento[];
  totais: TotaisOrcamento;
  semLimites: boolean;
  acimaDoLimite: LinhaOrcamento[];
  assinatura: string;
}

/** Assinatura dos valores exibidos na etapa de orçamento. */
export function assinaturaOrcamento(linhas: LinhaOrcamento[]): string {
  return JSON.stringify(
    linhas
      .filter((linha) => linha.limite !== null)
      .sort((a, b) => a.categoria.id.localeCompare(b.categoria.id))
      .map((linha) => [linha.categoria.id, linha.limite, linha.gasto]),
  );
}

export function statusOrcamentoFechamento(estado: AppState, mes: Mes): StatusOrcamentoFechamento {
  const linhas = linhasOrcamento(estado, mes);
  return {
    linhas,
    totais: totaisOrcamento(linhas),
    semLimites: !linhas.some((linha) => linha.limite !== null),
    acimaDoLimite: linhas.filter((linha) => linha.estado === 'estourado'),
    assinatura: assinaturaOrcamento(linhas),
  };
}

export interface ContaFechamento {
  conta: Conta;
  incluida: boolean;
  status: StatusContaFechamento;
}

export interface ResumoFechamento {
  mes: Mes;
  contas: ContaFechamento[];
  contasExcluidas: number;
  faturas: FaturaFechamento[];
  orcamento: StatusOrcamentoFechamento;
  orcamentoRevisado: boolean;
  pendentes: { contas: number; faturas: number; orcamento: boolean };
  pendencias: number;
  concluido: boolean;
}

export function resumoFechamento(
  estado: AppState,
  mes: Mes,
  contasExcluidas: string[] = [],
  assinaturaRevisada: string | null = null,
): ResumoFechamento {
  const contas = contasConciliaveis(estado.contas).map((conta) => ({
    conta,
    incluida: !contasExcluidas.includes(conta.id),
    status: statusContaNoMes(estado, conta, mes),
  }));
  const faturas = faturasDoFechamento(estado, mes);
  const orcamento = statusOrcamentoFechamento(estado, mes);
  const orcamentoRevisado = assinaturaRevisada === orcamento.assinatura;
  const pendentesContas = contas.filter((item) => item.incluida && item.status.tipo !== 'em-dia').length;
  const pendentesFaturas = faturas.filter((fatura) => fatura.resumo.restante > 0).length;
  const pendencias = pendentesContas + pendentesFaturas + (orcamentoRevisado ? 0 : 1);
  return {
    mes,
    contas,
    contasExcluidas: contas.filter((item) => !item.incluida).length,
    faturas,
    orcamento,
    orcamentoRevisado,
    pendentes: { contas: pendentesContas, faturas: pendentesFaturas, orcamento: !orcamentoRevisado },
    pendencias,
    concluido: pendencias === 0,
  };
}

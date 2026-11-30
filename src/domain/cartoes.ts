import { saldoConta } from './contas';
import { dataValida, diasNoMes, mesDe, somarMeses } from './date';
import { novoId, proximoTempo } from './id';
import { bloqueioPeriodo } from './periodosConciliados';
import { bloqueioVinculoAgenda } from './vinculosAgenda';
import { DESCRICAO_MAX } from './transacoes';
import {
  falha,
  ok,
  type AppState,
  type CartaoConfig,
  type Centavos,
  type Conta,
  type DataISO,
  type Mes,
  type PagamentoFatura,
  type Resultado,
  type Transacao,
} from './types';

export const PARCELAS_MIN = 2;
export const PARCELAS_MAX = 48;

const dia2 = (n: number) => String(n).padStart(2, '0');

export function cartoesAtivos(contas: Conta[]): Conta[] {
  return contas.filter((c) => c.tipo === 'cartao' && !c.arquivada);
}

/** Último dia do ciclo da fatura de `mes` (o dia de fechamento, inclusive). */
export function fechamentoFatura(config: CartaoConfig, mes: Mes): DataISO {
  return `${mes}-${dia2(config.diaFechamento)}`;
}

/** Ciclo da fatura de `mes`: do dia seguinte ao fechamento anterior até o fechamento de `mes`. */
export function cicloFatura(config: CartaoConfig, mes: Mes): { inicio: DataISO; fim: DataISO } {
  const anterior = fechamentoFatura(config, somarMeses(mes, -1));
  const [a, m, d] = anterior.split('-').map(Number);
  const proximo = new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
  return { inicio: proximo, fim: fechamentoFatura(config, mes) };
}

/** Vence no mês do fechamento se o vencimento é depois do fechamento; senão, no mês seguinte. */
export function vencimentoFatura(config: CartaoConfig, mes: Mes): DataISO {
  const mesVenc = config.diaVencimento > config.diaFechamento ? mes : somarMeses(mes, 1);
  return `${mesVenc}-${dia2(config.diaVencimento)}`;
}

/** Fatura aberta hoje: a que fecha no mês corrente, ou no seguinte se o fechamento já passou. */
export function mesFaturaAberta(config: CartaoConfig, hoje: DataISO): Mes {
  const dia = Number(hoje.slice(8, 10));
  return dia <= config.diaFechamento ? mesDe(hoje) : somarMeses(mesDe(hoje), 1);
}

export function transacoesDaFatura(estado: AppState, conta: Conta, mes: Mes): Transacao[] {
  if (!conta.cartao) return [];
  const { inicio, fim } = cicloFatura(conta.cartao, mes);
  return estado.transacoes
    .filter((t) => t.contaId === conta.id && t.data >= inicio && t.data <= fim)
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : b.criadaEm - a.criadaEm));
}

/** Compras menos estornos (receitas) no ciclo. */
export function totalFatura(transacoes: Transacao[]): Centavos {
  return transacoes.reduce((s, t) => s + (t.tipo === 'despesa' ? t.valor : -t.valor), 0);
}

export function pagamentosDaFatura(estado: AppState, contaId: string, mes: Mes): PagamentoFatura[] {
  return estado.pagamentosFatura.filter((p) => p.contaCartaoId === contaId && p.mesFatura === mes);
}

export type SituacaoFatura = 'aberta' | 'fechada' | 'paga';

export interface ResumoFatura {
  transacoes: Transacao[];
  total: Centavos;
  pago: Centavos;
  restante: Centavos;
  vencimento: DataISO;
  situacao: SituacaoFatura;
}

export function resumoFatura(estado: AppState, conta: Conta, mes: Mes, hoje: DataISO): ResumoFatura | null {
  if (!conta.cartao) return null;
  const transacoes = transacoesDaFatura(estado, conta, mes);
  const total = totalFatura(transacoes);
  const pago = pagamentosDaFatura(estado, conta.id, mes).reduce((s, p) => s + p.valor, 0);
  const restante = Math.max(total - pago, 0);
  const { fim } = cicloFatura(conta.cartao, mes);
  const situacao: SituacaoFatura = hoje <= fim ? 'aberta' : restante > 0 ? 'fechada' : 'paga';
  return { transacoes, total, pago, restante, vencimento: vencimentoFatura(conta.cartao, mes), situacao };
}

/** Mês da fatura em que uma transação cai, considerando o dia de fechamento. */
export function mesFaturaDaTransacao(config: CartaoConfig, data: DataISO): Mes {
  const dia = Number(data.slice(8, 10));
  return dia <= config.diaFechamento ? mesDe(data) : somarMeses(mesDe(data), 1);
}

export interface FaturaEmAberto {
  conta: Conta;
  mes: Mes;
  resumo: ResumoFatura;
}

/**
 * Fatura em aberto de cada cartão: a de menor vencimento com restante maior que zero
 * entre os ciclos iniciados até o ciclo aberto atual. Ordena pelo vencimento e, no
 * empate, pelo nome do cartão.
 */
export function faturasEmAberto(estado: AppState, hoje: DataISO): FaturaEmAberto[] {
  const contasPorId = new Map(estado.contas.map((conta) => [conta.id, conta]));
  const mesesPorConta = new Map<string, Set<Mes>>();
  for (const transacao of estado.transacoes) {
    const conta = contasPorId.get(transacao.contaId);
    if (!conta?.cartao) continue;
    const meses = mesesPorConta.get(conta.id) ?? new Set<Mes>();
    meses.add(mesFaturaDaTransacao(conta.cartao, transacao.data));
    mesesPorConta.set(conta.id, meses);
  }

  const faturas: FaturaEmAberto[] = [];
  for (const conta of cartoesAtivos(estado.contas)) {
    if (!conta.cartao) continue;
    const limite = mesFaturaAberta(conta.cartao, hoje);
    const meses = new Set<Mes>(mesesPorConta.get(conta.id) ?? []);
    meses.add(limite);

    for (const mes of [...meses].filter((item) => item <= limite).sort()) {
      const resumo = resumoFatura(estado, conta, mes, hoje);
      if (resumo && resumo.restante > 0) {
        faturas.push({ conta, mes, resumo });
        break;
      }
    }
  }

  return faturas.sort((a, b) => {
    if (a.resumo.vencimento !== b.resumo.vencimento) return a.resumo.vencimento < b.resumo.vencimento ? -1 : 1;
    return a.conta.nome.localeCompare(b.conta.nome, 'pt-BR', { sensitivity: 'base' });
  });
}

export interface LimiteCartao {
  usado: Centavos;
  disponivel: Centavos;
  excedido: boolean;
}

/** Usado = dívida atual (saldo negativo do cartão); nunca negativo. */
export function limiteCartao(estado: AppState, conta: Conta): LimiteCartao | null {
  if (!conta.cartao) return null;
  const usado = Math.max(-saldoConta(estado, conta.id), 0);
  const disponivel = conta.cartao.limite - usado;
  return { usado, disponivel, excedido: disponivel < 0 };
}

// ------------------------------------------------------------- parcelamento

export interface DadosCompraParcelada {
  contaId: string;
  descricao: string;
  valorTotal: Centavos;
  parcelas: number;
  /** Data da primeira parcela. */
  data: DataISO;
  categoriaId: string;
}

/** Divide em centavos exatos: o resto da divisão fica na primeira parcela. */
export function dividirParcelas(total: Centavos, parcelas: number): Centavos[] {
  const base = Math.floor(total / parcelas);
  const resto = total - base * parcelas;
  return Array.from({ length: parcelas }, (_, i) => (i === 0 ? base + resto : base));
}

/** Mesmo dia nos meses seguintes, limitado ao último dia de cada mês. */
export function dataDaParcela(primeira: DataISO, indice: number): DataISO {
  const mes = somarMeses(mesDe(primeira), indice);
  const [ano, m] = mes.split('-').map(Number);
  const dia = Math.min(Number(primeira.slice(8, 10)), diasNoMes(ano, m));
  return `${mes}-${dia2(dia)}`;
}

type DadosSimulacao = Pick<DadosCompraParcelada, 'contaId' | 'valorTotal' | 'parcelas' | 'data'>;

interface ParcelaPlanejada {
  numero: number;
  data: DataISO;
  valor: Centavos;
}

export interface FaturaSimulada {
  mes: Mes;
  vencimento: DataISO;
  parcelas: ParcelaPlanejada[];
  totalLancado: Centavos;
  acrescimo: Centavos;
  totalProjetado: Centavos;
}

export interface SimulacaoCompraParcelada {
  diaFechamento: number;
  diaVencimento: number;
  faturas: FaturaSimulada[];
}

function planejarParcelas(dados: DadosSimulacao): Resultado<ParcelaPlanejada[]> {
  if (!Number.isInteger(dados.parcelas) || dados.parcelas < PARCELAS_MIN || dados.parcelas > PARCELAS_MAX) {
    return falha(`O número de parcelas deve ficar entre ${PARCELAS_MIN} e ${PARCELAS_MAX}.`, 'parcelas');
  }
  if (!Number.isInteger(dados.valorTotal) || dados.valorTotal < dados.parcelas) {
    return falha('O valor total deve ser de ao menos 1 centavo por parcela.', 'valorTotal');
  }
  if (!dataValida(dados.data)) return falha('Informe uma data válida.', 'data');

  return ok(dividirParcelas(dados.valorTotal, dados.parcelas).map((valor, indice) => ({
    numero: indice + 1,
    data: dataDaParcela(dados.data, indice),
    valor,
  })));
}

export function simularCompraParcelada(estado: AppState, dados: DadosSimulacao): Resultado<SimulacaoCompraParcelada> {
  const conta = estado.contas.find((c) => c.id === dados.contaId);
  if (!conta || conta.tipo !== 'cartao' || conta.arquivada) return falha('O cartão selecionado não está mais disponível.');
  const config = conta.cartao;
  if (!config) return falha('Configure o ciclo do cartão em Contas para simular a compra.');
  const plano = planejarParcelas(dados);
  if (!plano.ok) return plano;

  const faturas = new Map<Mes, FaturaSimulada>();
  for (const parcela of plano.valor) {
    const mes = mesFaturaAberta(config, parcela.data);
    let fatura = faturas.get(mes);
    if (!fatura) {
      const totalLancado = totalFatura(transacoesDaFatura(estado, conta, mes));
      fatura = { mes, vencimento: vencimentoFatura(config, mes), parcelas: [], totalLancado, acrescimo: 0, totalProjetado: totalLancado };
      faturas.set(mes, fatura);
    }
    fatura.parcelas.push(parcela);
    fatura.acrescimo += parcela.valor;
    fatura.totalProjetado += parcela.valor;
  }

  return ok({ diaFechamento: config.diaFechamento, diaVencimento: config.diaVencimento, faturas: [...faturas.values()] });
}

export function criarCompraParcelada(estado: AppState, dados: DadosCompraParcelada): Resultado<AppState> {
  const conta = estado.contas.find((c) => c.id === dados.contaId);
  if (!conta || conta.tipo !== 'cartao' || conta.arquivada) return falha('Escolha um cartão ativo.', 'contaId');
  const descricao = dados.descricao.trim();
  if (!descricao) return falha('Informe a descrição da compra.', 'descricao');
  const plano = planejarParcelas(dados);
  if (!plano.ok) return plano;
  const categoria = estado.categorias.find((c) => c.id === dados.categoriaId);
  if (!categoria || categoria.tipo !== 'despesa' || categoria.arquivada) return falha('Escolha uma categoria de despesa ativa.', 'categoriaId');

  const bloqueio = bloqueioPeriodo(estado, conta.id, dados.data);
  if (bloqueio) return falha(bloqueio);
  const grupoId = novoId();
  const novas: Transacao[] = plano.valor.map(({ valor, data, numero }) => {
    const sufixo = ` (${numero}/${dados.parcelas})`;
    return {
      id: novoId(),
      contaId: conta.id,
      categoriaId: categoria.id,
      tipo: 'despesa',
      valor,
      data,
      descricao: descricao.slice(0, DESCRICAO_MAX - sufixo.length) + sufixo,
      criadaEm: proximoTempo(),
      parcela: { grupoId, numero, total: dados.parcelas },
    };
  });
  return ok({ ...estado, transacoes: [...estado.transacoes, ...novas] });
}

export type EscopoExclusao = 'uma' | 'todas';

/** Exclui só a parcela ou todas as parcelas do mesmo grupo. */
export function excluirParcela(estado: AppState, transacaoId: string, escopo: EscopoExclusao): Resultado<AppState> {
  const alvo = estado.transacoes.find((t) => t.id === transacaoId);
  if (!alvo) return falha('Transação não encontrada.');
  const grupo = alvo.parcela?.grupoId;
  const remover = (t: Transacao) => (escopo === 'todas' && grupo ? t.parcela?.grupoId === grupo : t.id === transacaoId);
  for (const t of estado.transacoes.filter(remover)) {
    const bloqueio = bloqueioVinculoAgenda(estado, t.id) ?? bloqueioPeriodo(estado, t.contaId, t.data);
    if (bloqueio) return falha(bloqueio);
  }
  return ok({ ...estado, transacoes: estado.transacoes.filter((t) => !remover(t)) });
}

// ---------------------------------------------------------------- pagamentos

export interface DadosPagamento {
  contaCartaoId: string;
  mesFatura: Mes;
  valor: Centavos;
  data: DataISO;
  contaOrigemId: string;
}

export function registrarPagamento(estado: AppState, dados: DadosPagamento, hoje: DataISO): Resultado<AppState> {
  const cartao = estado.contas.find((c) => c.id === dados.contaCartaoId);
  if (!cartao || cartao.tipo !== 'cartao' || !cartao.cartao) return falha('Cartão não configurado.');
  const origem = estado.contas.find((c) => c.id === dados.contaOrigemId);
  if (!origem || origem.arquivada || origem.tipo === 'cartao') return falha('Escolha uma conta de origem ativa que não seja cartão.', 'contaOrigemId');
  if (!Number.isInteger(dados.valor) || dados.valor <= 0) return falha('O valor deve ser maior que zero.', 'valor');
  if (!dataValida(dados.data)) return falha('Informe uma data válida.', 'data');
  const resumo = resumoFatura(estado, cartao, dados.mesFatura, hoje);
  if (!resumo) return falha('Cartão não configurado.');
  if (dados.valor > resumo.restante) return falha('O valor é maior que o restante da fatura.', 'valor');
  const bloqueio = bloqueioPeriodo(estado, dados.contaOrigemId, dados.data) ?? bloqueioPeriodo(estado, dados.contaCartaoId, dados.data);
  if (bloqueio) return falha(bloqueio);
  const pagamento: PagamentoFatura = { id: novoId(), ...dados };
  return ok({ ...estado, pagamentosFatura: [...estado.pagamentosFatura, pagamento] });
}

export function excluirPagamento(estado: AppState, id: string): Resultado<AppState> {
  const pagamento = estado.pagamentosFatura.find((p) => p.id === id);
  if (!pagamento) return falha('Pagamento não encontrado.');
  const bloqueio = bloqueioPeriodo(estado, pagamento.contaOrigemId, pagamento.data)
    ?? bloqueioPeriodo(estado, pagamento.contaCartaoId, pagamento.data);
  if (bloqueio) return falha(bloqueio);
  return ok({ ...estado, pagamentosFatura: estado.pagamentosFatura.filter((p) => p.id !== id) });
}

import { efeitoTransacao, saldoContaAte } from './contas';
import { somarDias } from './date';
import type { AppState, Centavos, DataISO, TipoMovimento } from './types';

type Movimento = {
  chave: string;
  data: DataISO;
  tipo: TipoMovimento | 'transferencia' | 'pagamento-fatura';
  descricao?: string;
  outraContaId?: string;
  valor: Centavos;
  criadaEm?: number;
};

export type MovimentoExtrato = Movimento & { saldo: Centavos };

export function calcularExtratoConta(estado: AppState, contaId: string, inicio: DataISO, fim: DataISO) {
  const saldoInicial = saldoContaAte(estado, contaId, somarDias(inicio, -1));
  const noPeriodo = ({ data }: { data: DataISO }) => data >= inicio && data <= fim;

  const transacoes = estado.transacoes.filter((t) => t.contaId === contaId && noPeriodo(t));
  const transferencias = (estado.transferencias ?? []).filter(
    (t) => (t.contaOrigemId === contaId || t.contaDestinoId === contaId) && noPeriodo(t),
  );
  const pagamentos = estado.pagamentosFatura.filter(
    (p) => (p.contaOrigemId === contaId || p.contaCartaoId === contaId) && noPeriodo(p),
  );

  const movimentos = [
    ...transacoes.map((t): Movimento => ({
      chave: `transacao:${t.id}`,
      data: t.data,
      tipo: t.tipo,
      descricao: t.descricao,
      valor: efeitoTransacao(t),
      criadaEm: t.criadaEm,
    })),
    ...transferencias.map((t): Movimento => {
      const enviada = t.contaOrigemId === contaId;
      return {
        chave: `transferencia:${t.id}`,
        data: t.data,
        tipo: 'transferencia',
        descricao: t.descricao,
        outraContaId: enviada ? t.contaDestinoId : t.contaOrigemId,
        valor: enviada ? -t.valor : t.valor,
        criadaEm: t.criadaEm,
      };
    }),
    ...pagamentos.map((p): Movimento => {
      const pago = p.contaOrigemId === contaId;
      return {
        chave: `pagamento-fatura:${p.id}`,
        data: p.data,
        tipo: 'pagamento-fatura',
        outraContaId: pago ? p.contaCartaoId : p.contaOrigemId,
        valor: pago ? -p.valor : p.valor,
      };
    }),
  ].sort((a, b) => {
    const porDataEFatura = a.data.localeCompare(b.data)
      || Number(a.tipo === 'pagamento-fatura') - Number(b.tipo === 'pagamento-fatura');
    // Pagamentos do mesmo dia mantêm a ordem em que foram salvos.
    if (porDataEFatura !== 0 || a.tipo === 'pagamento-fatura') return porDataEFatura;
    return (a.criadaEm ?? Number.MAX_SAFE_INTEGER) - (b.criadaEm ?? Number.MAX_SAFE_INTEGER)
      || a.chave.localeCompare(b.chave);
  });

  let saldo = saldoInicial;
  const linhas = movimentos.map((movimento): MovimentoExtrato => {
    saldo += movimento.valor;
    return { ...movimento, saldo };
  });
  return { saldoInicial, linhas };
}

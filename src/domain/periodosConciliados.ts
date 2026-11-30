import { formatarData } from './date';
import type { AppState, DataISO, Transacao } from './types';

export function dataCorte(estado: AppState, contaId: string): DataISO | undefined {
  let corte: DataISO | undefined;
  for (const fechamento of estado.conciliacoes?.fechadas ?? []) {
    if (fechamento.contaId === contaId && (!corte || fechamento.data > corte)) corte = fechamento.data;
  }
  return corte;
}

function mensagemPeriodoProtegido(estado: AppState, contaId: string, corte: DataISO): string {
  const nome = estado.contas.find((conta) => conta.id === contaId)?.nome ?? 'Conta';
  return `${nome}: período protegido até ${formatarData(corte)}. Para corrigir, reabra a conciliação pela tela Conciliação.`;
}

export function bloqueioPeriodo(estado: AppState, contaId: string, data?: DataISO): string | undefined {
  const corte = dataCorte(estado, contaId);
  if (corte && (data === undefined || data <= corte)) return mensagemPeriodoProtegido(estado, contaId, corte);
}

type Movimento = Pick<Transacao, 'contaId' | 'data' | 'tipo' | 'valor'>;

export function bloqueioEdicaoTransacao(estado: AppState, antes: Movimento, depois: Movimento): string | undefined {
  if (antes.contaId === depois.contaId && antes.data === depois.data && antes.tipo === depois.tipo && antes.valor === depois.valor) {
    return undefined;
  }
  return bloqueioPeriodo(estado, antes.contaId, antes.data) ?? bloqueioPeriodo(estado, depois.contaId, depois.data);
}

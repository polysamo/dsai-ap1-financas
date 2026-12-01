import { mudouMovimentoFinanceiro, type MovimentoFinanceiro } from './periodosConciliados';
import type { AppState, Transacao } from './types';

export function bloqueioVinculoAgenda(estado: AppState, transacaoId: string | ReadonlySet<string>): string | undefined {
  const vinculada = estado.agenda.some((item) =>
    item.baixaPorExtrato && item.pagoEm && item.transacaoId !== undefined
    && (typeof transacaoId === 'string' ? item.transacaoId === transacaoId : transacaoId.has(item.transacaoId)),
  );
  if (vinculada) return 'Desfaça o vínculo com a transação pela Agenda (Calendário) antes de continuar.';
}

export function bloqueioEdicaoVinculoAgenda(estado: AppState, antes: Transacao, depois: MovimentoFinanceiro): string | undefined {
  if (mudouMovimentoFinanceiro(antes, depois)) return bloqueioVinculoAgenda(estado, antes.id);
}

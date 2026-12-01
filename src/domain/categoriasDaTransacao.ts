import type { AppState, ParteCategoria, TipoMovimento, Transacao } from './types';

export function partesPorCategoria(transacao: Pick<Transacao, 'categoriaId' | 'valor' | 'partesCategoria'>): readonly ParteCategoria[] {
  return transacao.partesCategoria ?? [{ categoriaId: transacao.categoriaId, valor: transacao.valor }];
}

export function podeDividirDespesa(estado: AppState, tipo: TipoMovimento, existente?: Transacao): boolean {
  return tipo === 'despesa' && (!existente || (
    !existente.parcela && !estado.conciliacoes?.fechadas.some((fechamento) => fechamento.ajusteId === existente.id)
  ));
}

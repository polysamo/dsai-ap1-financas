import { mesValido } from '../domain/date';
import type { Mes } from '../domain/types';
import { PREFIXO } from '../storage/storage';

export const CHAVE_FECHAMENTO = `${PREFIXO}fechamento`;

export interface RevisaoFechamento {
  contasExcluidas: string[];
  orcamentoRevisado?: { assinatura: string; em: number };
}

export interface PreferenciasFechamento {
  meses: Record<string, RevisaoFechamento>;
}

export const FECHAMENTO_PADRAO: PreferenciasFechamento = { meses: {} };
export const REVISAO_PADRAO: RevisaoFechamento = { contasExcluidas: [] };

function listaDeIds(bruto: unknown): string[] {
  if (!Array.isArray(bruto)) return [];
  const ids: string[] = [];
  for (const item of bruto) {
    if (typeof item === 'string' && !ids.includes(item)) ids.push(item);
  }
  return ids;
}

function lerRevisao(bruto: unknown): RevisaoFechamento {
  if (typeof bruto !== 'object' || bruto === null) return { ...REVISAO_PADRAO };
  const dados = bruto as { contasExcluidas?: unknown; orcamentoRevisado?: unknown };
  const revisado = dados.orcamentoRevisado;
  const orcamentoRevisado =
    typeof revisado === 'object'
    && revisado !== null
    && typeof (revisado as { assinatura?: unknown }).assinatura === 'string'
    && typeof (revisado as { em?: unknown }).em === 'number'
    && Number.isFinite((revisado as { em: number }).em)
      ? { assinatura: (revisado as { assinatura: string }).assinatura, em: (revisado as { em: number }).em }
      : undefined;
  return { contasExcluidas: listaDeIds(dados.contasExcluidas), ...(orcamentoRevisado ? { orcamentoRevisado } : {}) };
}

/** Lê as escolhas locais do fechamento; dados inválidos viram o padrão. */
export function lerFechamento(storage: Storage): PreferenciasFechamento {
  try {
    const bruto: unknown = JSON.parse(storage.getItem(CHAVE_FECHAMENTO) ?? 'null');
    if (typeof bruto !== 'object' || bruto === null) return { ...FECHAMENTO_PADRAO, meses: {} };
    const meses = (bruto as { meses?: unknown }).meses;
    if (typeof meses !== 'object' || meses === null) return { meses: {} };
    const lidos: Record<string, RevisaoFechamento> = {};
    for (const [mes, valor] of Object.entries(meses)) {
      if (mesValido(mes)) lidos[mes] = lerRevisao(valor);
    }
    return { meses: lidos };
  } catch {
    return { meses: {} };
  }
}

/** Grava as escolhas locais; sem armazenamento disponível elas valem só até recarregar. */
export function gravarFechamento(prefs: PreferenciasFechamento, storage: Storage): void {
  try {
    storage.setItem(CHAVE_FECHAMENTO, JSON.stringify(prefs));
  } catch {
    // A revisão continua funcionando sem persistir as escolhas.
  }
}

export function revisaoDoMes(prefs: PreferenciasFechamento, mes: Mes): RevisaoFechamento {
  return prefs.meses[mes] ?? { ...REVISAO_PADRAO, contasExcluidas: [] };
}

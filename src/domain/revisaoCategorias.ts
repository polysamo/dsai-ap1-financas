import { mesDe } from './date';
import { bloqueioEdicaoTransacao } from './periodosConciliados';
import { ehOutros, primeiraRegra } from './regras';
import { normalizarTexto } from './transacoes';
import {
  falha,
  ok,
  type AppState,
  type Categoria,
  type Mes,
  type Resultado,
  type TipoMovimento,
  type Transacao,
} from './types';

export interface FiltrosRevisaoCategorias {
  lote?: string;
  contaId?: string;
  mes?: Mes;
}

export interface SugestaoCategoria {
  categoriaId: string | null;
  origem: 'regra' | 'historico' | null;
  regraPadrao?: string;
  quantidadeHistorico?: number;
  conflitante: boolean;
}

export interface GrupoRevisaoCategorias {
  chave: string;
  tipo: TipoMovimento;
  /** Descrição original usada no título; vazia em lançamentos sem descrição. */
  descricao: string;
  semDescricao: boolean;
  transacoes: Transacao[];
  sugestao: SugestaoCategoria;
}

export interface PuladaRevisao {
  id: string;
  motivo: string;
}

export interface ResultadoRevisaoCategorias {
  estado: AppState;
  alteradas: number;
  puladas: PuladaRevisao[];
}

function categoriaDe(estado: AppState, categoriaId: string): Categoria | undefined {
  return estado.categorias.find((categoria) => categoria.id === categoriaId);
}

export function importacaoTemElegiveis(estado: AppState, importacaoId: string): boolean {
  return transacoesParaRevisao(estado, { lote: importacaoId }).length > 0;
}

/** Lançamentos importados que continuam em Outros, já filtrados. */
export function transacoesParaRevisao(estado: AppState, filtros: FiltrosRevisaoCategorias = {}): Transacao[] {
  const categorias = new Map(estado.categorias.map((categoria) => [categoria.id, categoria]));
  return estado.transacoes
    .filter((transacao) => {
      if (!transacao.importacaoId || transacao.partesCategoria) return false;
      if (filtros.lote && transacao.importacaoId !== filtros.lote) return false;
      if (filtros.contaId && transacao.contaId !== filtros.contaId) return false;
      if (filtros.mes && mesDe(transacao.data) !== filtros.mes) return false;
      return ehOutros(categorias.get(transacao.categoriaId));
    })
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadaEm - b.criadaEm || a.id.localeCompare(b.id));
}

export function sugerirCategoria(estado: AppState, tipo: TipoMovimento, descricao: string): SugestaoCategoria {
  const largura = normalizarTexto(descricao);
  if (!largura) return { categoriaId: null, origem: null, conflitante: false };

  const regra = primeiraRegra(estado, descricao, tipo);
  if (regra) {
    const categoria = categoriaDe(estado, regra.categoriaId);
    if (categoria && !categoria.arquivada && !ehOutros(categoria)) {
      return { categoriaId: categoria.id, origem: 'regra', regraPadrao: regra.padrao, conflitante: false };
    }
  }

  const porCategoria = new Map<string, number>();
  for (const transacao of estado.transacoes) {
    if (transacao.partesCategoria || transacao.tipo !== tipo || normalizarTexto(transacao.descricao) !== largura) continue;
    const categoria = categoriaDe(estado, transacao.categoriaId);
    if (!categoria || categoria.arquivada || categoria.tipo !== tipo || ehOutros(categoria)) continue;
    porCategoria.set(categoria.id, (porCategoria.get(categoria.id) ?? 0) + 1);
  }
  if (porCategoria.size > 1) return { categoriaId: null, origem: null, conflitante: true };
  if (porCategoria.size === 1) {
    const [categoriaId, quantidade] = [...porCategoria.entries()][0];
    return { categoriaId, origem: 'historico', quantidadeHistorico: quantidade, conflitante: false };
  }
  return { categoriaId: null, origem: null, conflitante: false };
}

export function agruparRevisao(estado: AppState, transacoes: Transacao[]): GrupoRevisaoCategorias[] {
  const grupos = new Map<string, GrupoRevisaoCategorias>();
  for (const transacao of transacoes) {
    const descricao = transacao.descricao.trim();
    const chave = descricao
      ? `${transacao.tipo}:${normalizarTexto(descricao)}`
      : `${transacao.tipo}:individual:${transacao.id}`;
    const existente = grupos.get(chave);
    if (existente) {
      existente.transacoes.push(transacao);
      continue;
    }
    grupos.set(chave, {
      chave,
      tipo: transacao.tipo,
      descricao,
      semDescricao: !descricao,
      transacoes: [transacao],
      sugestao: sugerirCategoria(estado, transacao.tipo, descricao),
    });
  }
  return [...grupos.values()].sort((a, b) => {
    if (a.tipo !== b.tipo) return a.tipo === 'despesa' ? -1 : 1;
    if (a.descricao === '' && b.descricao !== '') return 1;
    if (b.descricao === '' && a.descricao !== '') return -1;
    return a.descricao.localeCompare(b.descricao, 'pt-BR', { sensitivity: 'base' });
  });
}

export function gruposRevisao(estado: AppState, filtros: FiltrosRevisaoCategorias = {}): GrupoRevisaoCategorias[] {
  return agruparRevisao(estado, transacoesParaRevisao(estado, filtros));
}

/** Aplica apenas a categoria, pulando linhas que saíram de Outros, foram removidas ou são de outro tipo. */
export function aplicarRevisaoCategorias(
  estado: AppState,
  ids: ReadonlySet<string>,
  categoriaId: string,
  tipo: TipoMovimento,
): Resultado<ResultadoRevisaoCategorias> {
  if (ids.size === 0) return falha('Selecione ao menos um lançamento.');
  const categoria = categoriaDe(estado, categoriaId);
  if (!categoria) return falha('Selecione uma categoria.', 'categoriaId');
  if (categoria.arquivada) return falha('Esta categoria está arquivada.', 'categoriaId');
  if (categoria.tipo !== tipo) return falha(`A categoria deve ser de ${tipo}.`, 'categoriaId');
  if (ehOutros(categoria)) return falha('Escolha uma categoria diferente de Outros.', 'categoriaId');

  const existentes = new Map(estado.transacoes.map((transacao) => [transacao.id, transacao]));
  const categorias = new Map(estado.categorias.map((item) => [item.id, item]));
  const puladas: PuladaRevisao[] = [];
  for (const id of ids) {
    if (!existentes.has(id)) puladas.push({ id, motivo: 'lançamento removido' });
  }

  let alteradas = 0;
  const transacoes = estado.transacoes.map((transacao) => {
    if (!ids.has(transacao.id)) return transacao;
    if (transacao.tipo !== tipo) {
      puladas.push({ id: transacao.id, motivo: 'linha de outro tipo' });
      return transacao;
    }
    if (transacao.partesCategoria || !ehOutros(categorias.get(transacao.categoriaId))) {
      puladas.push({ id: transacao.id, motivo: 'já categorizada por outro fluxo' });
      return transacao;
    }
    const depois = { ...transacao, categoriaId: categoria.id };
    const bloqueio = bloqueioEdicaoTransacao(estado, transacao, depois);
    if (bloqueio) {
      puladas.push({ id: transacao.id, motivo: bloqueio });
      return transacao;
    }
    alteradas++;
    return depois;
  });

  if (alteradas === 0) {
    const motivo = puladas[0]?.motivo ?? 'lançamentos não encontrados';
    return falha(`Nenhum lançamento pôde ser alterado: ${motivo}.`);
  }
  return ok({ estado: { ...estado, transacoes }, alteradas, puladas });
}

export function mensagemRevisao(resultado: Pick<ResultadoRevisaoCategorias, 'alteradas' | 'puladas'>): string {
  const base = `${resultado.alteradas} ${resultado.alteradas === 1 ? 'lançamento categorizado' : 'lançamentos categorizados'}.`;
  if (resultado.puladas.length === 0) return base;
  const motivos = [...new Set(resultado.puladas.map((pulada) => pulada.motivo))].join('; ');
  return `${base} ${resultado.puladas.length} ${resultado.puladas.length === 1 ? 'pulado' : 'pulados'} (${motivos}).`;
}

import { dataValida, mesDe, primeiroDia, somarMeses, ultimoDia } from './date';
import { novoId } from './id';
import { normalizarTag } from './tags';
import { normalizarTexto, type FiltrosTransacoes } from './transacoes';
import { falha, ok, type AppState, type DataISO, type Resultado } from './types';

export const NOME_FAVORITO_MAX = 60;

export type PeriodoFavorito = 'mes-atual' | 'mes-anterior' | 'datas-fixas';

export const PERIODOS_FAVORITO: { valor: PeriodoFavorito; rotulo: string }[] = [
  { valor: 'mes-atual', rotulo: 'Mês atual' },
  { valor: 'mes-anterior', rotulo: 'Mês anterior' },
  { valor: 'datas-fixas', rotulo: 'Manter as datas atuais' },
];

export interface FavoritoFiltros {
  id: string;
  nome: string;
  periodo: PeriodoFavorito;
  filtros: FiltrosTransacoes;
}

export interface DadosFavorito {
  nome: string;
  periodo: PeriodoFavorito;
  filtros: FiltrosTransacoes;
}

export function periodoValido(valor: unknown): valor is PeriodoFavorito {
  return valor === 'mes-atual' || valor === 'mes-anterior' || valor === 'datas-fixas';
}

/** Mantém só os campos conhecidos dos filtros, descartando valores inválidos. */
export function sanitizarFiltros(valor: unknown): FiltrosTransacoes {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return {};
  const dados = valor as Record<string, unknown>;
  const filtros: FiltrosTransacoes = {};
  if (typeof dados.de === 'string' && dataValida(dados.de)) filtros.de = dados.de;
  if (typeof dados.ate === 'string' && dataValida(dados.ate)) filtros.ate = dados.ate;
  if (typeof dados.contaId === 'string' && dados.contaId.trim()) filtros.contaId = dados.contaId;
  if (typeof dados.categoriaId === 'string' && dados.categoriaId.trim()) filtros.categoriaId = dados.categoriaId;
  if (dados.tipo === 'receita' || dados.tipo === 'despesa') filtros.tipo = dados.tipo;
  if (typeof dados.tag === 'string' && dados.tag.trim()) filtros.tag = normalizarTag(dados.tag);
  if (typeof dados.texto === 'string' && dados.texto.trim()) filtros.texto = dados.texto.trim();
  return filtros;
}

function filtrosDoFavorito(filtros: FiltrosTransacoes, periodo: PeriodoFavorito): FiltrosTransacoes {
  const limpos = sanitizarFiltros(filtros);
  if (periodo !== 'datas-fixas') {
    // Períodos relativos guardam apenas a regra, nunca as datas do momento da gravação.
    delete limpos.de;
    delete limpos.ate;
  }
  return limpos;
}

export function validarNomeFavorito(favoritos: FavoritoFiltros[], nome: string, ignorarId?: string): Resultado<string> {
  const limpo = nome.trim();
  if (!limpo) return falha('Informe o nome do favorito.', 'nome');
  if (limpo.length > NOME_FAVORITO_MAX) return falha(`O nome do favorito deve ter no máximo ${NOME_FAVORITO_MAX} caracteres.`, 'nome');
  const alvo = normalizarTexto(limpo);
  if (favoritos.some((f) => f.id !== ignorarId && normalizarTexto(f.nome) === alvo)) {
    return falha('Já existe um favorito com esse nome.', 'nome');
  }
  return ok(limpo);
}

export function criarFavorito(favoritos: FavoritoFiltros[], dados: DadosFavorito): Resultado<FavoritoFiltros[]> {
  const nome = validarNomeFavorito(favoritos, dados.nome);
  if (!nome.ok) return nome;
  const favorito: FavoritoFiltros = {
    id: novoId(),
    nome: nome.valor,
    periodo: dados.periodo,
    filtros: filtrosDoFavorito(dados.filtros, dados.periodo),
  };
  return ok([...favoritos, favorito]);
}

export function renomearFavorito(favoritos: FavoritoFiltros[], id: string, nomeNovo: string): Resultado<FavoritoFiltros[]> {
  if (!favoritos.some((f) => f.id === id)) return falha('Favorito não encontrado.');
  const nome = validarNomeFavorito(favoritos, nomeNovo, id);
  if (!nome.ok) return nome;
  return ok(favoritos.map((f) => (f.id === id ? { ...f, nome: nome.valor } : f)));
}

export function excluirFavorito(favoritos: FavoritoFiltros[], id: string): Resultado<FavoritoFiltros[]> {
  if (!favoritos.some((f) => f.id === id)) return falha('Favorito não encontrado.');
  return ok(favoritos.filter((f) => f.id !== id));
}

/** Deduz a opção mais próxima para o período do favorito a partir das datas atuais. */
export function inferirPeriodo(filtros: FiltrosTransacoes, hoje: DataISO): PeriodoFavorito {
  const mesAtual = mesDe(hoje);
  const mesAnterior = somarMeses(mesAtual, -1);
  if (filtros.de === primeiroDia(mesAtual) && filtros.ate === ultimoDia(mesAtual)) return 'mes-atual';
  if (filtros.de === primeiroDia(mesAnterior) && filtros.ate === ultimoDia(mesAnterior)) return 'mes-anterior';
  return 'datas-fixas';
}

function datasDoPeriodo(periodo: PeriodoFavorito, hoje: DataISO): { de?: DataISO; ate?: DataISO } {
  if (periodo === 'datas-fixas') return {};
  const mes = periodo === 'mes-atual' ? mesDe(hoje) : somarMeses(mesDe(hoje), -1);
  return { de: primeiroDia(mes), ate: ultimoDia(mes) };
}

export interface FavoritoAplicado {
  filtros: FiltrosTransacoes;
  avisos: string[];
}

/** Resolve o favorito para os filtros da tela, recalculando períodos relativos e ignorando referências removidas. */
export function resolverFiltrosFavorito(favorito: FavoritoFiltros, estado: AppState, hoje: DataISO): FavoritoAplicado {
  const filtros: FiltrosTransacoes = { ...favorito.filtros };
  delete filtros.de;
  delete filtros.ate;
  const datas = favorito.periodo === 'datas-fixas'
    ? { de: favorito.filtros.de, ate: favorito.filtros.ate }
    : datasDoPeriodo(favorito.periodo, hoje);
  if (datas.de) filtros.de = datas.de;
  if (datas.ate) filtros.ate = datas.ate;

  const avisos: string[] = [];
  if (filtros.contaId && !estado.contas.some((c) => c.id === filtros.contaId)) {
    delete filtros.contaId;
    avisos.push('A conta deste favorito foi removida; o filtro de conta foi ignorado.');
  }
  if (filtros.categoriaId && !estado.categorias.some((c) => c.id === filtros.categoriaId)) {
    delete filtros.categoriaId;
    avisos.push('A categoria deste favorito foi removida; o filtro de categoria foi ignorado.');
  }
  return { filtros, avisos };
}

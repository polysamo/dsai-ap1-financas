import { normalizarTexto } from '../domain/transacoes';
import {
  periodoValido,
  sanitizarFiltros,
  type FavoritoFiltros,
} from '../domain/favoritosFiltros';
import { PREFIXO } from '../storage/storage';

/** Preferência local da tela de Transações; fica fora do estado financeiro e do backup. */
export const CHAVE_FAVORITOS_FILTROS = `${PREFIXO}favoritos-filtros`;

function lerItem(valor: unknown): FavoritoFiltros | null {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) return null;
  const dados = valor as Record<string, unknown>;
  if (typeof dados.id !== 'string' || !dados.id.trim()) return null;
  if (typeof dados.nome !== 'string' || !dados.nome.trim()) return null;
  if (!periodoValido(dados.periodo)) return null;
  const filtros = sanitizarFiltros(dados.filtros);
  if (dados.periodo !== 'datas-fixas') {
    delete filtros.de;
    delete filtros.ate;
  }
  return {
    id: dados.id,
    nome: dados.nome.trim(),
    periodo: dados.periodo,
    filtros,
  };
}

/** Lê os favoritos, ignorando registros inválidos, identificadores repetidos e nomes repetidos. */
export function lerFavoritosFiltros(armazenamento: Storage = localStorage): FavoritoFiltros[] {
  try {
    const bruto = armazenamento.getItem(CHAVE_FAVORITOS_FILTROS);
    if (bruto === null) return [];
    const analisado: unknown = JSON.parse(bruto);
    if (!Array.isArray(analisado)) return [];
    const favoritos: FavoritoFiltros[] = [];
    const ids = new Set<string>();
    const nomes = new Set<string>();
    for (const item of analisado) {
      const favorito = lerItem(item);
      if (!favorito || ids.has(favorito.id)) continue;
      const nomeNormalizado = normalizarTexto(favorito.nome);
      if (nomes.has(nomeNormalizado)) continue;
      ids.add(favorito.id);
      nomes.add(nomeNormalizado);
      favoritos.push(favorito);
    }
    return favoritos;
  } catch {
    return [];
  }
}

/** Grava a lista inteira; `false` quando o navegador recusa a escrita. */
export function gravarFavoritosFiltros(favoritos: FavoritoFiltros[], armazenamento: Storage = localStorage): boolean {
  try {
    armazenamento.setItem(CHAVE_FAVORITOS_FILTROS, JSON.stringify(favoritos));
    return true;
  } catch {
    return false;
  }
}

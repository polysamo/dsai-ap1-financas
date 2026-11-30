import { adivinharMapeamento, FORMATOS_DATA, interpretarLinhas, parseData } from './csv';
import { normalizarTexto, DESCRICAO_MAX } from './transacoes';
import type { Centavos, DataISO, MapeamentoCsv, TipoMovimento, Transacao } from './types';

interface Parcela {
  numero: number;
  total: number;
}

export interface MapeamentoFatura {
  csv: MapeamentoCsv;
  compraPositiva: boolean;
  colNumero: number | null;
  colTotal: number | null;
}

interface MovimentoFatura {
  data: DataISO | null;
  descricao: string;
  tipo: TipoMovimento;
  valor: Centavos;
  parcela?: Parcela;
}

export interface LinhaFaturaCsv extends MovimentoFatura {
  indice: number;
  erro?: string;
}

export interface LancamentoFatura extends MovimentoFatura {
  transacao: Transacao;
}

export type EscolhaConferencia =
  | { tipo: 'excluir' | 'ausente' | 'revisar' }
  | { tipo: 'vincular'; transacaoId: string };

export type LinhaComparada = { linha: LinhaFaturaCsv } & (
  | { situacao: 'conferida'; lancamento: LancamentoFatura; manual: boolean }
  | { situacao: 'ambigua'; candidatos: LancamentoFatura[]; repetida: boolean }
  | { situacao: 'ausente' | 'invalida' | 'excluida' }
);

export function sugerirMapeamentoFatura(linhas: string[][]): MapeamentoFatura {
  const csv = adivinharMapeamento(linhas);
  const dados = csv.temCabecalho ? linhas.slice(1) : linhas;
  const datas = dados.map((linha) => linha[csv.colData] ?? '');
  const contarDatasValidas = (formato: MapeamentoCsv['formatoData']) => datas.filter((data) => parseData(data, formato)).length;
  let validas = contarDatasValidas(csv.formatoData);
  for (const formato of FORMATOS_DATA) {
    if (formato === csv.formatoData || validas === datas.length) continue;
    const quantidade = contarDatasValidas(formato);
    if (quantidade > validas) {
      csv.formatoData = formato;
      validas = quantidade;
    }
  }
  return { csv, compraPositiva: true, colNumero: null, colTotal: null };
}

export function erroMapeamentoFatura({ csv, colNumero, colTotal }: MapeamentoFatura, totalColunas: number): string | null {
  const obrigatorias = [csv.colData, csv.colDescricao, ...(csv.colValor === null ? [csv.colCredito, csv.colDebito] : [csv.colValor])];
  const existe = (coluna: number | null) => coluna !== null && Number.isInteger(coluna) && coluna >= 0 && coluna < totalColunas;
  if (!obrigatorias.every(existe)) return 'Selecione todas as colunas obrigatórias da fatura.';
  if ((colNumero === null) !== (colTotal === null)) return 'Selecione as duas colunas de parcela ou deixe ambas sem seleção.';
  const usadas = colNumero === null ? obrigatorias : [...obrigatorias, colNumero, colTotal];
  if (!usadas.every(existe) || new Set(usadas).size !== usadas.length) return 'Use uma coluna diferente para cada campo da fatura.';
  return null;
}

function lerParcela(numero: string, total: string): Parcela | undefined {
  if (!/^\d+$/.test(numero) || !/^\d+$/.test(total)) return undefined;
  const n = Number(numero);
  const t = Number(total);
  if (!Number.isSafeInteger(t) || t < 2 || n < 1 || n > t) return undefined;
  return { numero: n, total: t };
}

function separarParcela(descricao: string) {
  const sufixo = /\s*\((\d+)\s*\/\s*(\d+)\)\s*$/.exec(descricao);
  const parcela = sufixo ? lerParcela(sufixo[1], sufixo[2]) : undefined;
  return { descricao: sufixo ? descricao.slice(0, sufixo.index).trim() : descricao.trim(), parcela, sufixoInvalido: Boolean(sufixo && !parcela) };
}

export function lerLinhasFatura(linhas: string[][], mapeamento: MapeamentoFatura): LinhaFaturaCsv[] {
  const { csv, compraPositiva, colNumero, colTotal } = mapeamento;
  return interpretarLinhas(linhas, csv).map(({ indice, data, tipo, valor, originais, erro }) => {
    const { descricao, parcela: parcelaDescricao, sufixoInvalido } = separarParcela(originais.descricao);
    const numero = colNumero === null ? '' : (linhas[indice - 1][colNumero] ?? '').trim();
    const total = colTotal === null ? '' : (linhas[indice - 1][colTotal] ?? '').trim();
    const temColunasDeParcela = numero !== '' || total !== '';
    const parcela = temColunasDeParcela ? lerParcela(numero, total) : parcelaDescricao;
    const erroParcela = (temColunasDeParcela ? !parcela : sufixoInvalido) ? 'Número ou total de parcelas inválido' : '';
    return {
      indice,
      data,
      descricao,
      tipo: csv.colValor !== null && compraPositiva ? (tipo === 'despesa' ? 'receita' : 'despesa') : tipo,
      valor,
      parcela,
      erro: [erro, erroParcela].filter(Boolean).join(' · ') || undefined,
    };
  });
}

export function dataNoCiclo(data: DataISO, ciclo: { inicio: DataISO; fim: DataISO }) {
  return data >= ciclo.inicio && data <= ciclo.fim;
}

export function descricaoCompraFatura(linha: LinhaFaturaCsv): string {
  const sufixo = linha.parcela ? ` (${linha.parcela.numero}/${linha.parcela.total})` : '';
  return (linha.descricao.slice(0, DESCRICAO_MAX - sufixo.length).trimEnd() + sufixo).trim();
}

function chaveValor({ tipo, valor }: MovimentoFatura) {
  return `${tipo}:${valor}`;
}

function chaveExata({ data, valor, tipo, descricao }: MovimentoFatura) {
  return JSON.stringify([data, valor, tipo, normalizarTexto(descricao)]);
}

function chaveParcela(chave: string, parcela?: Parcela) {
  return parcela ? `${chave}:${parcela.numero}/${parcela.total}` : chave;
}

function agrupar<T>(itens: T[], chave: (item: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const item of itens) {
    const id = chave(item);
    const grupo = grupos.get(id);
    if (grupo) grupo.push(item);
    else grupos.set(id, [item]);
  }
  return grupos;
}

export function compararFatura(linhas: LinhaFaturaCsv[], transacoes: Transacao[], escolhas: ReadonlyMap<number, EscolhaConferencia>) {
  const lancamentos = transacoes.map((transacao): LancamentoFatura => {
    const { descricao, parcela, sufixoInvalido } = separarParcela(transacao.descricao);
    return {
      ...transacao,
      transacao,
      descricao: sufixoInvalido ? transacao.descricao : descricao,
      parcela: transacao.parcela ?? parcela,
    };
  });
  const porId = new Map(lancamentos.map((l) => [l.transacao.id, l]));
  const validas = linhas.filter((l) => !l.erro && escolhas.get(l.indice)?.tipo !== 'excluir');
  const repetidas = agrupar(validas, (l) => chaveParcela(chaveExata(l), l.parcela));
  const usados = new Set<string>();
  const manuais = new Map<number, LancamentoFatura>();

  for (const linha of validas) {
    const escolha = escolhas.get(linha.indice);
    if (escolha?.tipo !== 'vincular') continue;
    const lancamento = porId.get(escolha.transacaoId);
    if (!lancamento || usados.has(escolha.transacaoId) || chaveValor(linha) !== chaveValor(lancamento)) continue;
    manuais.set(linha.indice, lancamento);
    usados.add(escolha.transacaoId);
  }

  const livres = lancamentos.filter((l) => !usados.has(l.transacao.id));
  const livresPorChave = agrupar(livres, chaveExata);
  const livresPorParcela = agrupar(livres.filter((l) => l.parcela), (l) => chaveParcela(chaveExata(l), l.parcela));
  const linhasLivres = validas.filter((l) => !manuais.has(l.indice) && escolhas.get(l.indice)?.tipo !== 'ausente');
  const linhasPorChave = agrupar(linhasLivres, (l) => chaveParcela(chaveExata(l), l.parcela));
  const automaticos = new Map<number, LancamentoFatura>();

  for (const linha of linhasLivres) {
    if (escolhas.get(linha.indice)?.tipo === 'revisar') continue;
    const chave = chaveExata(linha);
    const candidatos = linha.parcela ? livresPorParcela.get(chaveParcela(chave, linha.parcela)) : livresPorChave.get(chave);
    if (candidatos?.length !== 1 || (repetidas.get(chaveParcela(chave, linha.parcela))?.length ?? 0) > 1) continue;
    const [lancamento] = candidatos;
    const semParcela = linhasPorChave.get(chave)?.length ?? 0;
    const comParcela = lancamento.parcela ? linhasPorChave.get(chaveParcela(chave, lancamento.parcela))?.length ?? 0 : 0;
    if (semParcela + comParcela !== 1) continue;
    automaticos.set(linha.indice, lancamento);
    usados.add(lancamento.transacao.id);
  }

  const semVinculo = lancamentos.filter((l) => !usados.has(l.transacao.id));
  const disponiveis = agrupar(semVinculo, chaveValor);
  const valoresAmbiguos = new Set<string>();
  const grupos = { conferida: [], ausente: [], ambigua: [], invalida: [], excluida: [] } as Record<LinhaComparada['situacao'], LinhaComparada[]>;
  for (const linha of linhas) {
    const escolha = escolhas.get(linha.indice);
    const lancamento = manuais.get(linha.indice) ?? automaticos.get(linha.indice);
    const repetida = (repetidas.get(chaveParcela(chaveExata(linha), linha.parcela))?.length ?? 0) > 1;
    const candidatos = disponiveis.get(chaveValor(linha)) ?? [];

    if (escolha?.tipo === 'excluir') grupos.excluida.push({ linha, situacao: 'excluida' });
    else if (linha.erro) grupos.invalida.push({ linha, situacao: 'invalida' });
    else if (lancamento) grupos.conferida.push({ linha, situacao: 'conferida', lancamento, manual: manuais.has(linha.indice) });
    else if (escolha?.tipo === 'ausente' || (!repetida && candidatos.length === 0)) grupos.ausente.push({ linha, situacao: 'ausente' });
    else {
      grupos.ambigua.push({ linha, situacao: 'ambigua', candidatos, repetida });
      valoresAmbiguos.add(chaveValor(linha));
    }
  }

  return {
    grupos,
    total: validas.reduce((total, linha) => total + (linha.tipo === 'despesa' ? linha.valor : -linha.valor), 0),
    semVinculo: semVinculo.map((lancamento) => ({ lancamento, temCandidato: valoresAmbiguos.has(chaveValor(lancamento)) })),
    invalidos: [...escolhas].filter(([indice, escolha]) => escolha.tipo === 'vincular' && !manuais.has(indice)),
  };
}

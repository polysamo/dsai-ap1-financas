import { dataValida } from './date';
import type { AppState, DataISO } from './types';

export interface ResumoDados {
  contas: number;
  transacoes: number;
  primeiraData: DataISO | null;
  ultimaData: DataISO | null;
  fechamentos: number;
}

/** Resumo usado na prévia, tanto para o arquivo escolhido quanto para os dados atuais. */
export function resumirDados(estado: AppState): ResumoDados {
  const datas = estado.transacoes.map((t) => t.data).filter(dataValida).sort();
  return {
    contas: estado.contas.length,
    transacoes: estado.transacoes.length,
    primeiraData: datas[0] ?? null,
    ultimaData: datas[datas.length - 1] ?? null,
    fechamentos: estado.conciliacoes?.fechadas.length ?? 0,
  };
}

/** Metadados de data aceitos quando o próprio arquivo os traz; o backup atual não os inclui. */
const CHAVES_DATA_GERACAO = ['dataGeracao', 'geradoEm', 'geradaEm', 'exportadoEm', 'dataBackup'] as const;

function comoData(valor: unknown): DataISO | null {
  if (typeof valor !== 'string') return null;
  // Aceita a data pura ou um instante ISO, mantendo apenas o dia local registrado no texto.
  const dia = valor.slice(0, 10);
  return dataValida(dia) ? dia : null;
}

/** Lê a data de geração apenas quando ela existe no conteúdo do arquivo. */
export function lerDataGeracaoBackup(texto: string): DataISO | null {
  let analisado: unknown;
  try {
    analisado = JSON.parse(texto);
  } catch {
    return null;
  }
  if (typeof analisado !== 'object' || analisado === null || Array.isArray(analisado)) return null;
  const dados = analisado as Record<string, unknown>;
  for (const chave of CHAVES_DATA_GERACAO) {
    const data = comoData(dados[chave]);
    if (data) return data;
  }
  return null;
}

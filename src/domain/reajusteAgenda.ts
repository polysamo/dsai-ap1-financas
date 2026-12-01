import { situacaoAgendamento } from './agenda';
import { dataValida, diasNoMes, mesDe } from './date';
import { falha, ok, type Agendamento, type AppState, type Centavos, type DataISO, type Resultado } from './types';

export type DadosReajuste = { valor?: Centavos | null } & (
  | { escopo: 'ocorrencia'; vencimento?: DataISO }
  | { escopo: 'seguintes'; dia?: number }
);

interface CamposReajuste {
  valor: Centavos;
  vencimento: DataISO;
}

export interface OcorrenciaReajustada {
  id: string;
  numero: number;
  total: number;
  antes: CamposReajuste;
  depois: CamposReajuste;
}

function vencimentoNoMes(vencimento: DataISO, dia: number): DataISO {
  const mes = mesDe(vencimento);
  const [ano, mesNumero] = mes.split('-').map(Number);
  const diaLimitado = Math.min(dia, diasNoMes(ano, mesNumero));
  return `${mes}-${String(diaLimitado).padStart(2, '0')}`;
}

export function planejarReajuste(
  agenda: Agendamento[],
  id: string,
  hoje: DataISO,
  dados: DadosReajuste,
): Resultado<OcorrenciaReajustada[]> {
  const alvo = agenda.find((item) => item.id === id);
  if (!alvo) return falha('A ocorrência escolhida foi excluída.');
  const serie = alvo.serie;
  if (!serie) return falha('A ocorrência escolhida já não pertence a uma série.');
  const situacao = situacaoAgendamento(alvo, hoje);
  if (situacao === 'pago') return falha('A ocorrência escolhida já foi paga.');
  if (dados.escopo === 'seguintes' && situacao !== 'pendente') {
    return falha('A ocorrência escolhida está atrasada. Selecione Somente esta ocorrência para editá-la.');
  }

  const valor = dados.valor;
  if (valor !== undefined && (valor === null || !Number.isSafeInteger(valor) || valor <= 0)) {
    return falha('Informe um valor maior que zero, com até duas casas decimais.', 'valor');
  }

  const data = dados.escopo === 'ocorrencia' ? dados.vencimento : undefined;
  if (data !== undefined && !dataValida(data)) return falha('Informe um vencimento válido.', 'vencimento');

  const dia = dados.escopo === 'seguintes' ? dados.dia : undefined;
  if (dia !== undefined && (!Number.isInteger(dia) || dia < 1 || dia > 31)) {
    return falha('Informe um dia inteiro de 1 a 31.', 'vencimento');
  }

  const ocorrencias = dados.escopo === 'ocorrencia' ? [alvo] : agenda
    .filter((item) =>
      item.serie?.grupoId === serie.grupoId &&
      item.serie.numero >= serie.numero &&
      situacaoAgendamento(item, hoje) === 'pendente',
    );

  const previa: OcorrenciaReajustada[] = [];
  for (const item of ocorrencias) {
    if (!item.serie) continue;
    const novoValor = valor ?? item.valor;
    const novoVencimento = dia === undefined ? data ?? item.vencimento : vencimentoNoMes(item.vencimento, dia);
    if (novoValor === item.valor && novoVencimento === item.vencimento) continue;
    previa.push({
      id: item.id,
      numero: item.serie.numero,
      total: item.serie.total,
      antes: { valor: item.valor, vencimento: item.vencimento },
      depois: { valor: novoValor, vencimento: novoVencimento },
    });
  }
  return ok(previa.sort((a, b) => a.numero - b.numero));
}

export function confirmarReajuste(
  estado: AppState,
  id: string,
  hoje: DataISO,
  dados: DadosReajuste,
  previa: OcorrenciaReajustada[],
): Resultado<AppState> {
  const atual = planejarReajuste(estado.agenda, id, hoje, dados);
  if (!atual.ok) return atual;
  if (JSON.stringify(atual.valor) !== JSON.stringify(previa)) {
    return falha('As ocorrências ou os dados da prévia mudaram. Revise a lista atualizada antes de confirmar.');
  }
  if (atual.valor.length === 0) return falha('Nenhuma ocorrência será alterada.');

  const alteracoes = new Map(atual.valor.map(({ id, depois }) => [id, depois]));
  const agenda = estado.agenda.map((item) => {
    const mudanca = alteracoes.get(item.id);
    return mudanca ? { ...item, ...mudanca } : item;
  });
  return ok({ ...estado, agenda });
}

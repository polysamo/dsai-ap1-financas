import { associarDuplicatasDoExtrato, conciliarLancamentosImportados, type CriarLoteImportacao, type LinhaParaConciliar } from './conciliacaoImportacao';
import { dataValida, diasEntre } from './date';
import { marcarDuplicatasOfx, type SaldoOfx } from './ofx';
import { dataCorte } from './periodosConciliados';
import { falha, ok, type Agendamento, type AppState, type Importacao, type Resultado, type Transacao } from './types';

const DIAS_DO_VENCIMENTO = 7;

type Movimento = Pick<Transacao, 'contaId' | 'data' | 'descricao' | 'tipo' | 'valor'> & { categoriaId?: string };

export interface SugestaoVinculoExtrato {
  indice: number;
  movimento: Movimento;
  transacaoId?: string;
  opcoes: Agendamento[];
  ambigua: boolean;
}

export interface VinculoExtrato {
  agendamentoId: string;
  transacaoId?: string;
}

export function vinculoExtratoElegivel(sugestao: SugestaoVinculoExtrato | undefined, vinculo: VinculoExtrato): boolean {
  return Boolean(sugestao && sugestao.transacaoId === vinculo.transacaoId && sugestao.opcoes.some((a) => a.id === vinculo.agendamentoId));
}

export function sugerirVinculosExtrato(estado: AppState, contaId: string, linhas: LinhaParaConciliar[]): SugestaoVinculoExtrato[] {
  const agendamentos = estado.agenda.filter((a) => !a.pagoEm && (!a.contaId || a.contaId === contaId));
  if (agendamentos.length === 0 || !estado.contas.some((c) => c.id === contaId && !c.arquivada)) return [];

  const porTipoEValor = new Map<string, Agendamento[]>();
  for (const a of agendamentos) {
    const chave = `${a.tipo}:${a.valor}`;
    const grupo = porTipoEValor.get(chave);
    if (grupo) grupo.push(a);
    else porTipoEValor.set(chave, [a]);
  }

  const jaVinculadas = new Set(estado.agenda.filter((a) => a.pagoEm).map((a) => a.transacaoId));
  const ajustes = new Set(estado.conciliacoes?.fechadas.map((fechamento) => fechamento.ajusteId));
  const duplicatas = marcarDuplicatasOfx(linhas, estado, contaId);
  const candidatas = linhas.filter((l) => !l.representadaPorTransferencia && duplicatas.get(l.indice) !== 'transferencia');
  const { pares } = associarDuplicatasDoExtrato(estado, contaId, candidatas.filter((l) => duplicatas.has(l.indice)));
  const corte = dataCorte(estado, contaId);
  const sugestoes: SugestaoVinculoExtrato[] = [];
  const usos = new Map<string, number>();

  for (const linha of candidatas) {
    if (linha.erro || !linha.data || linha.tipoOfx === 'XFER') continue;
    let existente: Transacao | undefined;
    if (duplicatas.has(linha.indice)) {
      if (linha.selecionada) continue;
      existente = pares.get(linha.indice);
      if (!existente || jaVinculadas.has(existente.id) || ajustes.has(existente.id) || existente.tipoOfx === 'XFER') continue;
    } else if (!linha.selecionada || (corte && linha.data <= corte)) {
      continue;
    }
    const movimento = existente ?? { ...linha, contaId, data: linha.data };
    if (!dataValida(movimento.data)) continue;

    const distancia = (a: Agendamento) => Math.abs(diasEntre(movimento.data, a.vencimento));
    const opcoes = (porTipoEValor.get(`${movimento.tipo}:${movimento.valor}`) ?? [])
      .filter((a) => distancia(a) <= DIAS_DO_VENCIMENTO)
      .sort((a, b) => Number(Boolean(b.contaId)) - Number(Boolean(a.contaId)) || distancia(a) - distancia(b));
    if (opcoes.length === 0) continue;
    sugestoes.push({ indice: linha.indice, movimento, transacaoId: existente?.id, opcoes, ambigua: false });
    for (const a of opcoes) usos.set(a.id, (usos.get(a.id) ?? 0) + 1);
  }

  return sugestoes.map((s) => ({
    ...s,
    ambigua: s.opcoes.length > 1 || s.opcoes.some((a) => (usos.get(a.id) ?? 0) > 1),
  }));
}

interface OpcoesConfirmacao {
  conciliar: boolean;
  saldoFinal: SaldoOfx | null;
  vinculos: ReadonlyMap<number, VinculoExtrato>;
}

export function confirmarImportacaoExtrato(
  estado: AppState,
  contaId: string,
  linhas: LinhaParaConciliar[],
  criarLote: CriarLoteImportacao,
  { conciliar, saldoFinal, vinculos }: OpcoesConfirmacao,
): Resultado<{ estado: AppState; importacao?: Importacao }> {
  const selecionadas = linhas.filter((l) => l.selecionada);
  if (!selecionadas.length && !conciliar && !vinculos.size) return falha('Nenhuma linha selecionada para importar.');

  if (vinculos.size) {
    const sugestoes = new Map(sugerirVinculosExtrato(estado, contaId, linhas).map((s) => [s.indice, s]));
    const escolhidos = new Set<string>();
    for (const [indice, vinculo] of vinculos) {
      if (!vinculoExtratoElegivel(sugestoes.get(indice), vinculo)) {
        return falha(`O vínculo da linha ${indice} deixou de ser elegível. Revise a escolha na prévia.`);
      }
      if (escolhidos.has(vinculo.agendamentoId)) return falha('Escolha apenas um movimento para cada agendamento.');
      escolhidos.add(vinculo.agendamentoId);
    }
  }

  let atualizado = estado;
  let importacao: Importacao | undefined;
  if (selecionadas.length > 0) {
    const lote = criarLote(estado);
    if (!lote.ok) return lote;
    atualizado = lote.valor.estado;
    importacao = lote.valor.importacao;
  }
  if (conciliar) {
    const rascunho = conciliarLancamentosImportados(estado, atualizado, contaId, linhas, importacao?.transacaoIds ?? [], saldoFinal);
    if (!rascunho.ok) return rascunho;
    atualizado = rascunho.valor;
  }
  if (!vinculos.size) return ok({ estado: atualizado, importacao });

  // O lote devolve os ids na mesma ordem das linhas selecionadas que o originaram.
  const idsPorLinha = new Map(selecionadas.map((linha, posicao) => [linha.indice, importacao?.transacaoIds[posicao]]));
  const transacoes = new Map(atualizado.transacoes.map((t) => [t.id, t]));
  const baixas = new Map<string, Transacao>();
  for (const [indice, { agendamentoId, transacaoId }] of vinculos) {
    const id = transacaoId ?? idsPorLinha.get(indice);
    const transacao = id && transacoes.get(id);
    if (!transacao) return falha(`Não foi possível vincular o movimento da linha ${indice}. Revise a prévia.`);
    baixas.set(agendamentoId, transacao);
  }

  const agenda = atualizado.agenda.map((a): Agendamento => {
    const transacao = baixas.get(a.id);
    return transacao ? { ...a, pagoEm: transacao.data, transacaoId: transacao.id, baixaPorExtrato: true } : a;
  });
  return ok({ estado: { ...atualizado, agenda }, importacao });
}

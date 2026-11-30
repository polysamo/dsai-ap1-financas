import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { saldoConta, saldoContaAte, saldoTotal } from '../domain/contas';
import { calcularConciliacao, DESCRICAO_AJUSTE, type Rascunho } from '../domain/conciliacao';
import { associarLancamentosDoExtrato } from '../domain/conciliacaoImportacao';
import {
  desfazerImportacao,
  marcarDuplicatas,
  marcarRepresentadasPorTransferencia,
  type LinhaInterpretada,
} from '../domain/csv';
import { formatarData } from '../domain/date';
import { marcarDuplicatasOfx, type LinhaOfx } from '../domain/ofx';
import { resumoMes } from '../domain/projecao';
import { totaisTransacoes } from '../domain/transacoes';
import {
  converterParesEmTransferencias,
  paresTransferenciasImportadas,
} from '../domain/transferenciasImportadas';
import { excluirTransferencia, origensDaConta } from '../domain/transferencias';
import type { AppState, Conta, Importacao, Transacao } from '../domain/types';
import { salvar } from '../storage/storage';
import { Store } from '../state/store';
import { construirEstado, renderizarApp } from './helpers';

const conta = (id: string, nome: string, saldoInicial = 100000, parcial: Partial<Conta> = {}): Conta => ({
  id,
  nome,
  tipo: 'corrente',
  saldoInicial,
  arquivada: false,
  criadaEm: 1,
  ...parcial,
});

const A = conta('a', 'Corrente');
const B = conta('b', 'Poupança', 50000);
const C = conta('c', 'Conta fechada');
const D = conta('d', 'Cartão', 0, { tipo: 'cartao' });
const E = conta('e', 'Conta arquivada', 0, { arquivada: true });

const importacao = (id: string, contaId: string, transacaoIds: string[]): Importacao => ({
  id,
  data: '2026-11-01',
  contaId,
  transacaoIds,
});

let criadaEm = 1;
function transacao(id: string, parcial: Partial<Transacao> = {}): Transacao {
  return {
    id,
    contaId: 'a',
    categoriaId: 'cat-lazer',
    tipo: 'despesa',
    valor: 25000,
    data: '2026-11-10',
    descricao: 'Saida bancaria',
    criadaEm: criadaEm++,
    importacaoId: 'imp-a',
    ...parcial,
  };
}

const rascunho = (marcadas: string[]): Rascunho => ({ data: '', saldoExtrato: null, marcadas });

function basePar(parcial: Partial<AppState> = {}): AppState {
  return construirEstado({
    contas: [A, B],
    importacoes: [importacao('imp-a', 'a', ['a1']), importacao('imp-b', 'b', ['b1'])],
    transacoes: [
      transacao('a1', { contaId: 'a', tipo: 'despesa', descricao: 'Saida bancaria', fitid: 'FIT-A' }),
      transacao('b1', { contaId: 'b', tipo: 'receita', categoriaId: 'cat-outros-receita', descricao: 'Entrada bancaria', importacaoId: 'imp-b', fitid: 'FIT-B' }),
    ],
    conciliacoes: {
      fechadas: [],
      rascunhos: { a: rascunho(['a1', 'outra']), b: rascunho(['b1']) },
    },
    ...parcial,
  });
}

function converter(estado: AppState, pares = [{ despesaId: 'a1', receitaId: 'b1' }]) {
  const r = converterParesEmTransferencias(estado, pares);
  if (!r.ok) throw new Error(r.erro);
  return r.valor;
}

const linhaCsv = (indice: number, descricao: string, tipo: 'despesa' | 'receita', valor = 25000): LinhaInterpretada => ({
  indice,
  data: '2026-11-10',
  descricao,
  tipo,
  valor,
});

const linhaOfx = (indice: number, descricao: string, tipo: 'despesa' | 'receita', fitid?: string, data = '2026-11-10'): LinhaOfx => ({
  indice,
  data,
  descricao,
  tipo,
  valor: 25000,
  tipoOfx: tipo === 'despesa' ? 'DEBIT' : 'CREDIT',
  ...(fitid ? { fitid } : {}),
});

describe('transferências importadas: reconhecimento', () => {
  it('encontra só pares importados, de tipos opostos, mesma data/valor, em contas ativas fora de cartões e períodos fechados', () => {
    const estado = construirEstado({
      contas: [A, B, C, D, E],
      importacoes: [
        importacao('imp-a', 'a', [
          'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7',
        ]),
        importacao('imp-b', 'b', ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8']),
        importacao('imp-c', 'c', ['c1']),
        importacao('imp-d', 'd', ['d1']),
        importacao('imp-e', 'e', ['e1']),
      ],
      transacoes: [
        transacao('a1'),
        transacao('b1', { contaId: 'b', tipo: 'receita', descricao: 'Entrada', importacaoId: 'imp-b' }),
        // mesma conta
        transacao('a2', { valor: 26000, data: '2026-11-11' }),
        transacao('a3', { valor: 26000, data: '2026-11-11', tipo: 'receita' }),
        // cartão
        transacao('d1', { contaId: 'd', valor: 27000, data: '2026-11-12', importacaoId: 'imp-d' }),
        transacao('b2', { contaId: 'b', tipo: 'receita', valor: 27000, data: '2026-11-12', importacaoId: 'imp-b' }),
        // conta arquivada
        transacao('e1', { contaId: 'e', valor: 28000, data: '2026-11-13', importacaoId: 'imp-e' }),
        transacao('b3', { contaId: 'b', tipo: 'receita', valor: 28000, data: '2026-11-13', importacaoId: 'imp-b' }),
        // período fechado em uma das pontas
        transacao('c1', { contaId: 'c', valor: 29000, data: '2026-11-14', importacaoId: 'imp-c' }),
        transacao('b4', { contaId: 'b', tipo: 'receita', valor: 29000, data: '2026-11-14', importacaoId: 'imp-b' }),
        // ajuste de conciliação
        transacao('a4', { valor: 30000, data: '2026-11-15', descricao: DESCRICAO_AJUSTE }),
        transacao('b5', { contaId: 'b', tipo: 'receita', valor: 30000, data: '2026-11-15', importacaoId: 'imp-b' }),
        // parcela
        transacao('a5', { valor: 31000, data: '2026-11-16', parcela: { grupoId: 'g', numero: 1, total: 2 } }),
        transacao('b6', { contaId: 'b', tipo: 'receita', valor: 31000, data: '2026-11-16', importacaoId: 'imp-b' }),
        // sem importação
        transacao('a6', { valor: 32000, data: '2026-11-17', importacaoId: undefined }),
        transacao('b7', { contaId: 'b', tipo: 'receita', valor: 32000, data: '2026-11-17', importacaoId: 'imp-b' }),
        // importação inexistente
        transacao('a7', { valor: 33000, data: '2026-11-18', importacaoId: 'imp-inexistente' }),
        transacao('b8', { contaId: 'b', tipo: 'receita', valor: 33000, data: '2026-11-18', importacaoId: 'imp-b' }),
      ],
      conciliacoes: {
        fechadas: [{ id: 'fechamento-c', contaId: 'c', data: '2026-11-30', saldoExtrato: 0, transacaoIds: [], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });

    const pares = paresTransferenciasImportadas(estado);
    expect(pares).toHaveLength(1);
    expect(pares[0]).toMatchObject({ chave: 'a1|b1', ambigua: false });
    expect(pares[0].despesa).toMatchObject({ contaId: 'a', tipo: 'despesa', valor: 25000 });
    expect(pares[0].receita).toMatchObject({ contaId: 'b', tipo: 'receita', valor: 25000 });
  });

  it('marca como ambíguos os candidatos com mais de uma contraparte possível', () => {
    const estado = construirEstado({
      contas: [A, B],
      importacoes: [importacao('imp-a', 'a', ['a1']), importacao('imp-b', 'b', ['b1', 'b2'])],
      transacoes: [
        transacao('a1'),
        transacao('b1', { contaId: 'b', tipo: 'receita', descricao: 'Entrada 1', importacaoId: 'imp-b' }),
        transacao('b2', { contaId: 'b', tipo: 'receita', descricao: 'Entrada 2', importacaoId: 'imp-b' }),
      ],
    });
    const pares = paresTransferenciasImportadas(estado);
    expect(pares).toHaveLength(2);
    expect(pares.every((par) => par.ambigua)).toBe(true);
  });
});

describe('transferências importadas: conversão', () => {
  it('mantém os saldos em qualquer data, retira receitas/despesas e grava as origens e os vínculos juntos', () => {
    const antes = basePar();
    const { estado: depois, criadas } = converter(antes);
    expect(criadas).toHaveLength(1);
    expect(depois.transacoes).toEqual([]);
    expect(depois.transferencias).toHaveLength(1);
    expect(depois.transferencias![0]).toMatchObject({
      contaOrigemId: 'a',
      contaDestinoId: 'b',
      valor: 25000,
      data: '2026-11-10',
      origens: [
        { transacaoId: 'a1', importacaoId: 'imp-a', contaId: 'a', tipo: 'despesa', fitid: 'FIT-A' },
        { transacaoId: 'b1', importacaoId: 'imp-b', contaId: 'b', tipo: 'receita', fitid: 'FIT-B' },
      ],
    });
    expect(depois.importacoes.map((item) => item.transacaoIds)).toEqual([[], []]);
    expect(depois.conciliacoes?.rascunhos.a.marcadas).toEqual(['outra']);
    expect(depois.conciliacoes?.rascunhos.b.marcadas).toEqual([]);

    expect(saldoConta(depois, 'a')).toBe(saldoConta(antes, 'a'));
    expect(saldoConta(depois, 'b')).toBe(saldoConta(antes, 'b'));
    expect(saldoContaAte(depois, 'a', '2026-11-09')).toBe(saldoContaAte(antes, 'a', '2026-11-09'));
    expect(saldoContaAte(depois, 'a', '2026-11-10')).toBe(saldoContaAte(antes, 'a', '2026-11-10'));
    expect(saldoContaAte(depois, 'b', '2026-11-30')).toBe(saldoContaAte(antes, 'b', '2026-11-30'));
    expect(saldoTotal(depois).total).toBe(saldoTotal(antes).total);
    expect(totaisTransacoes(depois.transacoes)).toEqual({ receitas: 0, despesas: 0, resultado: 0 });
    expect(resumoMes(depois.transacoes, '2026-11')).toEqual({ receitas: 0, despesas: 0, resultado: 0 });
    expect(resumoMes(antes.transacoes, '2026-11')).toEqual({ receitas: 25000, despesas: 25000, resultado: 0 });

    const conferencia = calcularConciliacao(depois, 'a', { data: '2026-11-30', saldoExtrato: null, marcadas: [] });
    expect(conferencia.outrosMovimentos).toContainEqual({
      id: depois.transferencias![0].id,
      data: '2026-11-10',
      descricao: 'Transferência enviada',
      valor: -25000,
    });
    expect(conferencia.saldoConciliado).toBe(saldoContaAte(antes, 'a', '2026-11-30'));
  });

  it('recusa tudo quando uma linha sumiu, o par mudou ou um período fechou, sem gravar histórico', () => {
    const casos: { nome: string; estado: AppState; motivo: RegExp }[] = [
      {
        nome: 'linha removida',
        estado: { ...basePar(), transacoes: basePar().transacoes.filter((t) => t.id !== 'a1') },
        motivo: /não existe mais/,
      },
      {
        nome: 'par alterado',
        estado: { ...basePar(), transacoes: basePar().transacoes.map((t) => (t.id === 'b1' ? { ...t, valor: 26000 } : t)) },
        motivo: /mesma data e o mesmo valor/,
      },
      {
        nome: 'período fechado',
        estado: {
          ...basePar(),
          conciliacoes: {
            fechadas: [{ id: 'f', contaId: 'a', data: '2026-11-30', saldoExtrato: 0, transacaoIds: [], ajuste: 0, criadaEm: 1 }],
            rascunhos: { a: rascunho(['a1']), b: rascunho(['b1']) },
          },
        },
        motivo: /período protegido até 30\/11\/2026/,
      },
      {
        nome: 'conta arquivada',
        estado: { ...basePar(), contas: [A, { ...B, arquivada: true }] },
        motivo: /não está mais elegível/,
      },
    ];

    for (const caso of casos) {
      salvar(caso.estado, localStorage);
      const store = new Store(localStorage);
      const antes = store.getSnapshot();
      const r = store.aplicar((s) => {
        const conversao = converterParesEmTransferencias(s, [{ despesaId: 'a1', receitaId: 'b1' }]);
        return conversao.ok ? { ok: true, valor: conversao.valor.estado } : conversao;
      });
      expect(r.ok, caso.nome).toBe(false);
      if (!r.ok) expect(r.erro, caso.nome).toMatch(caso.motivo);
      expect(store.getSnapshot().estado, caso.nome).toBe(antes.estado);
      expect(store.getSnapshot().historico.passado, caso.nome).toHaveLength(0);
      expect(store.getSnapshot().estado.transacoes, caso.nome).toEqual(caso.estado.transacoes);
      expect(store.getSnapshot().estado.transferencias, caso.nome).toEqual([]);
      expect(store.getSnapshot().estado.conciliacoes?.rascunhos, caso.nome).toEqual(caso.estado.conciliacoes?.rascunhos);
    }
  });

  it('não deixa uma linha entrar em dois pares', () => {
    const estado = construirEstado({
      contas: [A, B],
      importacoes: [importacao('imp-a', 'a', ['a1', 'a2']), importacao('imp-b', 'b', ['b1'])],
      transacoes: [
        transacao('a1'),
        transacao('a2'),
        transacao('b1', { contaId: 'b', tipo: 'receita', importacaoId: 'imp-b' }),
      ],
    });
    const r = converterParesEmTransferencias(estado, [
      { despesaId: 'a1', receitaId: 'b1' },
      { despesaId: 'a2', receitaId: 'b1' },
    ]);
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/dois pares/) });
  });
});

describe('transferências importadas: deduplicação e vínculos', () => {
  it('sinaliza os dois lados reimportados por CSV e OFX e os exclui da sugestão da conciliação', () => {
    const { estado } = converter(basePar());
    const csvA = [linhaCsv(1, 'Saida bancaria', 'despesa')];
    const csvB = [linhaCsv(1, 'Entrada bancaria', 'receita')];
    expect([...marcarDuplicatas(csvA, estado, 'a')]).toEqual([1]);
    expect([...marcarDuplicatas(csvB, estado, 'b')]).toEqual([1]);
    expect([...marcarRepresentadasPorTransferencia(csvA, estado, 'a')]).toEqual([1]);
    expect([...marcarRepresentadasPorTransferencia(csvB, estado, 'b')]).toEqual([1]);

    const ofxA = [linhaOfx(1, 'Outra descrição', 'despesa', 'FIT-A')];
    expect(marcarDuplicatasOfx(ofxA, estado, 'a').get(1)).toBe('transferencia');
    const ofxB = [linhaOfx(1, 'Entrada bancaria', 'receita')];
    expect(marcarDuplicatasOfx(ofxB, estado, 'b').get(1)).toBe('transferencia');

    const linhas = [
      { ...linhaCsv(1, 'Saida bancaria', 'despesa'), selecionada: false, duplicata: true, representadaPorTransferencia: true },
      { ...linhaCsv(2, 'Entrada bancaria', 'receita'), selecionada: false, duplicata: 'transferencia' as const },
    ];
    expect(associarLancamentosDoExtrato(estado, 'a', linhas)).toEqual({ ids: [], ambiguas: [] });
  });

  it('recusa desfazer o lote enquanto houver conversão e, após excluir a transferência, retira os vínculos sem ressuscitar as linhas', () => {
    const { estado } = converter(basePar());
    expect(desfazerImportacao(estado, 'imp-a')).toMatchObject({ ok: false, erro: expect.stringMatching(/transferência/) });

    const semTransferencia = excluirTransferencia(estado, estado.transferencias![0].id);
    if (!semTransferencia.ok) throw new Error(semTransferencia.erro);
    expect(origensDaConta(semTransferencia.valor, 'a')).toEqual([]);
    expect(marcarDuplicatas([linhaCsv(1, 'Saida bancaria', 'despesa')], semTransferencia.valor, 'a').size).toBe(0);

    const desfeito = desfazerImportacao(semTransferencia.valor, 'imp-a');
    if (!desfeito.ok) throw new Error(desfeito.erro);
    expect(desfeito.valor.transacoes).toEqual([]);
    expect(desfeito.valor.importacoes.some((item) => item.id === 'imp-a')).toBe(false);
  });

  it('desfazer e refazer o histórico restaura transações, lotes e marcações, e reaplica a transferência', () => {
    const antes = basePar();
    salvar(antes, localStorage);
    const store = new Store(localStorage);
    store.aplicar((s) => {
      const conversao = converterParesEmTransferencias(s, [{ despesaId: 'a1', receitaId: 'b1' }]);
      return conversao.ok ? { ok: true, valor: conversao.valor.estado } : conversao;
    });
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
    expect(store.getSnapshot().estado.transferencias).toHaveLength(1);

    expect(store.desfazer().ok).toBe(true);
    expect(store.getSnapshot().estado).toEqual(antes);
    expect(store.refazer().ok).toBe(true);
    expect(store.getSnapshot().estado.transacoes).toEqual([]);
    expect(store.getSnapshot().estado.transferencias).toHaveLength(1);
    expect(store.getSnapshot().estado.conciliacoes?.rascunhos.a.marcadas).toEqual(['outra']);
  });

  it('mostra a linha como já representada na prévia da importação CSV', async () => {
    const usuario = userEvent.setup();
    const { estado } = converter(basePar());
    renderizarApp('/importar', estado);
    const arquivo = new File(['10/11/2026;Saida bancaria;-250,00\n'], 'extrato.csv', { type: 'text/csv' });
    await usuario.upload(screen.getByLabelText('Arquivo CSV'), arquivo);
    await screen.findByTestId('contadores');

    expect(screen.getByTestId('estado-linha-1')).toHaveTextContent('Já representada por transferência');
    expect(screen.getByLabelText('Importar linha 1')).not.toBeChecked();
    expect(screen.getByTestId('contadores')).toHaveTextContent('0 a importar');
  });
});

describe('transferências importadas: telas', () => {
  it('oferece a revisão na tela Transferências', () => {
    renderizarApp('/transferencias', basePar());
    expect(screen.getByRole('link', { name: 'Revisar transferências importadas' })).toHaveAttribute('href', '/revisar-transferencias');
  });

  it('não pré-seleciona pares ambíguos, permite escolher um e impede a mesma linha em dois pares', async () => {
    const usuario = userEvent.setup();
    const estado = construirEstado({
      contas: [A, B],
      importacoes: [importacao('imp-a', 'a', ['a1']), importacao('imp-b', 'b', ['b1', 'b2'])],
      transacoes: [
        transacao('a1', { descricao: 'Saida bancaria' }),
        transacao('b1', { contaId: 'b', tipo: 'receita', descricao: 'Entrada 1', importacaoId: 'imp-b' }),
        transacao('b2', { contaId: 'b', tipo: 'receita', descricao: 'Entrada 2', importacaoId: 'imp-b' }),
      ],
    });
    const { store } = renderizarApp('/revisar-transferencias', estado);
    const caixas = within(screen.getByRole('list', { name: 'Pares de transferências importadas' })).getAllByRole('checkbox');
    expect(caixas).toHaveLength(2);
    expect(caixas.every((caixa) => !(caixa as HTMLInputElement).checked)).toBe(true);
    expect(screen.getAllByText('Ambígua')).toHaveLength(2);
    expect(screen.getAllByText(/Origem: importação de 01\/11\/2026/)).toHaveLength(4);

    await usuario.click(screen.getByRole('checkbox', { name: /Saida bancaria \/ Entrada 1/ }));
    expect(screen.getByRole('checkbox', { name: /Saida bancaria \/ Entrada 2/ })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Reconhecer 1 transferência' }));

    expect(store.getSnapshot().estado.transacoes.map((t) => t.id)).toEqual(['b2']);
    expect(store.getSnapshot().estado.transferencias).toHaveLength(1);
    expect(store.getSnapshot().estado.transferencias![0].origens?.map((origem) => origem.transacaoId)).toEqual(['a1', 'b1']);
    expect(screen.getByText('1 transferência reconhecida.')).toBeVisible();
    expect(screen.getByText('Nenhum par de transferências importadas')).toBeVisible();
  });

  it('mostra os vínculos das origens no histórico de transferências', () => {
    const { estado } = converter(basePar());
    renderizarApp('/transferencias', estado);
    const historico = screen.getByRole('list', { name: 'Histórico de transferências' });
    expect(within(historico).getByText('Reconhecida do extrato')).toBeVisible();
    expect(within(historico).getAllByText(/Importação de 01\/11\/2026/)).toHaveLength(2);
    expect(within(historico).getByText(new RegExp(`Saida bancaria`))).toBeVisible();
    expect(within(historico).getByText(new RegExp(`Entrada bancaria`))).toBeVisible();
    expect(within(historico).getAllByText(new RegExp(formatarData('2026-11-10'))).length).toBeGreaterThanOrEqual(2);
  });
});

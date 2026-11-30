import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Conciliacao } from '../domain/conciliacao';
import { reabrirUltima } from '../domain/conciliacao';
import { definirLimite } from '../domain/orcamento';
import {
  assinaturaOrcamento,
  faturasDoFechamento,
  statusContaNoMes,
  statusOrcamentoFechamento,
} from '../domain/fechamento';
import type { CartaoConfig, Conta, Transacao } from '../domain/types';
import { lerFechamento } from '../lib/fechamento';
import { construirEstado, renderizarApp } from './helpers';

const MES = '2026-11';
const HOJE = '2026-11-15';
const CFG: CartaoConfig = { diaFechamento: 20, diaVencimento: 27, limite: 500000 };

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 100000, arquivada: false, criadaEm: 1 };
const poupanca: Conta = { id: 'poupanca', nome: 'Poupança', tipo: 'poupanca', saldoInicial: 0, arquivada: false, criadaEm: 2 };
const cartao = (id: string, nome: string, config: CartaoConfig = CFG): Conta => ({
  id, nome, tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 3, cartao: config,
});

function transacao(id: string, contaId: string, data: string, valor: number, categoriaId = 'cat-moradia'): Transacao {
  return { id, contaId, categoriaId, tipo: 'despesa', valor, data, descricao: id, criadaEm: 1 };
}

function fechamento(contaId: string, data: string, saldoExtrato: number): Conciliacao {
  return { id: `${contaId}-${data}`, contaId, data, saldoExtrato, transacaoIds: [], ajuste: 0, criadaEm: 1 };
}

function comFechamento(extra: Partial<ReturnType<typeof construirEstado>> = {}) {
  return construirEstado({
    contas: [banco],
    transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)],
    conciliacoes: { fechadas: [fechamento('banco', '2026-11-30', 90000)], rascunhos: {} },
    ...extra,
  });
}

describe('fechamento mensal: cobertura das contas', () => {
  it('aceita fechamento no último dia, em data posterior e usa o mais recente', () => {
    const estado = construirEstado({
      contas: [banco],
      transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)],
      conciliacoes: {
        fechadas: [
          fechamento('banco', '2026-11-30', 90000),
          fechamento('banco', '2026-12-02', 90000),
        ],
        rascunhos: {},
      },
    });

    expect(statusContaNoMes(estado, banco, MES)).toEqual({ tipo: 'em-dia', data: '2026-12-02' });
  });

  it('distingue sem extrato, cobertura insuficiente e divergência', () => {
    const semExtrato = construirEstado({ contas: [banco] });
    expect(statusContaNoMes(semExtrato, banco, MES)).toEqual({ tipo: 'sem-extrato' });

    const antesDoFim = construirEstado({
      contas: [banco],
      transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)],
      conciliacoes: { fechadas: [fechamento('banco', '2026-11-20', 90000)], rascunhos: {} },
    });
    expect(statusContaNoMes(antesDoFim, banco, MES)).toEqual({ tipo: 'cobertura-insuficiente', ultima: '2026-11-20' });

    const divergente = construirEstado({
      contas: [banco],
      transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)],
      conciliacoes: { fechadas: [fechamento('banco', '2026-11-30', 80000)], rascunhos: {} },
    });
    expect(statusContaNoMes(divergente, banco, MES)).toEqual({ tipo: 'divergencia', data: '2026-11-30' });
  });

  it('não torna pendente um mês coberto por movimento posterior e atualiza ao reabrir', () => {
    const coberto = comFechamento({
      transacoes: [
        transacao('gasto', 'banco', '2026-11-10', 10000),
        transacao('depois', 'banco', '2026-12-05', 5000),
      ],
    });
    expect(statusContaNoMes(coberto, banco, MES)).toEqual({ tipo: 'em-dia', data: '2026-11-30' });

    const reaberto = reabrirUltima(coberto, 'banco');
    if (!reaberto.ok) throw new Error(reaberto.erro);
    expect(statusContaNoMes(reaberto.valor, banco, MES)).toEqual({ tipo: 'sem-extrato' });
  });
});

describe('fechamento mensal: faturas do mês', () => {
  it('inclui vencimento no mês, pagamento parcial, fatura paga, atraso e ignora mês futuro', () => {
    const estado = construirEstado({
      contas: [cartao('a', 'Parcial'), cartao('b', 'Paga'), cartao('c', 'Aberta'), cartao('d', 'Futura', { diaFechamento: 28, diaVencimento: 5, limite: 500000 }), cartao('e', 'Atrasada')],
      transacoes: [
        transacao('a1', 'a', '2026-11-10', 10000),
        transacao('b1', 'b', '2026-11-10', 10000),
        transacao('c1', 'c', '2026-11-10', 3000),
        transacao('d1', 'd', '2026-11-10', 2000),
        transacao('e1', 'e', '2026-09-10', 7000),
      ],
      pagamentosFatura: [
        { id: 'pa', contaCartaoId: 'a', mesFatura: '2026-11', valor: 4000, data: '2026-11-15', contaOrigemId: 'banco' },
        { id: 'pb', contaCartaoId: 'b', mesFatura: '2026-11', valor: 10000, data: '2026-11-15', contaOrigemId: 'banco' },
      ],
    });

    const faturas = faturasDoFechamento(estado, MES, HOJE);
    expect(faturas.map((f) => f.conta.nome)).toEqual(['Atrasada', 'Aberta', 'Paga', 'Parcial']);
    expect(faturas.find((f) => f.conta.nome === 'Parcial')?.resumo.restante).toBe(6000);
    expect(faturas.find((f) => f.conta.nome === 'Paga')?.resumo.restante).toBe(0);
    expect(faturas.find((f) => f.conta.nome === 'Atrasada')?.atrasada).toBe(true);
    expect(faturas.find((f) => f.conta.nome === 'Parcial')?.atrasada).toBe(false);
    expect(faturas.some((f) => f.conta.nome === 'Futura')).toBe(false);
  });
});

describe('fechamento mensal: orçamento e assinatura', () => {
  it('assina os valores exibidos e invalida a revisão quando limite ou gasto muda', () => {
    const estado = construirEstado({
      contas: [banco],
      transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)],
      orcamentos: [{ categoriaId: 'cat-moradia', mes: MES, limite: 100000 }],
    });
    const antes = statusOrcamentoFechamento(estado, MES);
    expect(antes.semLimites).toBe(false);
    expect(antes.acimaDoLimite).toHaveLength(0);

    const mudouLimite = definirLimite(estado, 'cat-moradia', MES, 5000);
    if (!mudouLimite.ok) throw new Error(mudouLimite.erro);
    expect(assinaturaOrcamento(statusOrcamentoFechamento(mudouLimite.valor, MES).linhas)).not.toBe(antes.assinatura);

    const semLimites = construirEstado({ contas: [banco], transacoes: [transacao('gasto', 'banco', '2026-11-10', 10000)] });
    expect(statusOrcamentoFechamento(semLimites, MES)).toMatchObject({ semLimites: true, assinatura: '[]' });
  });
});

describe('fechamento mensal: página', () => {
  it('abre pelo Dashboard no mês selecionado', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/?mes=2026-10', construirEstado());

    const link = screen.getByRole('link', { name: 'Revisar mês' });
    expect(link).toHaveAttribute('href', '/fechamento?mes=2026-10');
    await usuario.click(link);

    expect(screen.getByRole('heading', { level: 1, name: 'Fechamento do mês' })).toBeVisible();
    expect(screen.getByText('outubro de 2026')).toBeVisible();
  });

  it('inclui todas as contas, persiste exclusões e mostra Sem contas selecionadas', async () => {
    const usuario = userEvent.setup();
    const estado = construirEstado({ contas: [banco, poupanca] });
    const primeira = renderizarApp('/fechamento?mes=2026-11', estado);

    expect(screen.getByRole('checkbox', { name: 'Incluir Banco' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Incluir Poupança' })).toBeChecked();
    await usuario.click(screen.getByRole('checkbox', { name: 'Incluir Banco' }));

    expect(screen.getByRole('checkbox', { name: 'Incluir Banco' })).not.toBeChecked();
    expect(screen.getByText(/1 excluída da revisão/)).toBeVisible();
    expect(lerFechamento(localStorage).meses[MES].contasExcluidas).toEqual(['banco']);

    primeira.unmount();
    renderizarApp('/fechamento?mes=2026-11', estado);
    expect(screen.getByRole('checkbox', { name: 'Incluir Banco' })).not.toBeChecked();
    await usuario.click(screen.getByRole('checkbox', { name: 'Incluir Poupança' }));
    expect(screen.getByText('Sem contas selecionadas')).toBeVisible();
  });

  it('mostra cobertura e leva à conciliação com retorno ao mês', () => {
    renderizarApp('/fechamento?mes=2026-11', comFechamento());

    expect(screen.getByText('Em dia')).toBeVisible();
    expect(screen.getByText('Conferida em 30/11/2026')).toBeVisible();
    const link = screen.getByRole('link', { name: 'Abrir conciliação de Banco' });
    expect(link.getAttribute('href')).toContain('/conciliacao?conta=banco');
    expect(link.getAttribute('href')).toContain('mesFechamento=2026-11');
    expect(link.getAttribute('href')).toContain('retorno=fechamento');
  });

  it('mostra faturas e preserva cartão, ciclo e mês no acesso', () => {
    renderizarApp(
      '/fechamento?mes=2026-11',
      construirEstado({
        contas: [banco, cartao('visa', 'Visa')],
        transacoes: [transacao('compra', 'visa', '2026-11-10', 12345)],
      }),
    );

    expect(screen.getByText('Visa')).toBeVisible();
    expect(screen.getByText(/Fatura de novembro de 2026/)).toBeVisible();
    const link = screen.getByRole('link', { name: 'Abrir fatura de Visa de novembro de 2026' });
    const href = link.getAttribute('href') ?? '';
    expect(href).toContain('/cartoes?');
    expect(href).toContain('cartao=visa');
    expect(href).toContain('mes=2026-11');
    expect(href).toContain('mesFechamento=2026-11');
    expect(href).toContain('retorno=fechamento');
  });

  it('registra a revisão do orçamento, conclui e volta a pedir após mudar o limite', async () => {
    const usuario = userEvent.setup();
    const estado = comFechamento({
      orcamentos: [{ categoriaId: 'cat-moradia', mes: MES, limite: 100000 }],
    });
    const { store } = renderizarApp('/fechamento?mes=2026-11', estado);

    expect(screen.getByText('1 pendência')).toBeVisible();
    await usuario.click(screen.getByRole('button', { name: 'Orçamento revisado' }));
    expect(screen.getByText('Revisão concluída')).toBeVisible();
    expect(screen.getByText('Orçamento revisado.')).toBeVisible();

    const alterado = store.aplicar((s) => definirLimite(s, 'cat-moradia', MES, 5000));
    if (!alterado.ok) throw new Error(alterado.erro);
    expect(await screen.findByRole('button', { name: 'Orçamento revisado' })).toBeVisible();
    expect(screen.getByText('1 pendência')).toBeVisible();
  });

  it('lida com mês sem contas, faturas ou limites e conclui revisando o orçamento', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/fechamento?mes=2026-11', construirEstado());

    expect(screen.getByText('Nenhuma conta para conciliar.')).toBeVisible();
    expect(screen.getByText('Nenhuma fatura com vencimento neste mês.')).toBeVisible();
    expect(screen.getByText('Nenhum limite definido para novembro de 2026.')).toBeVisible();
    expect(screen.getByText('1 pendência')).toBeVisible();

    await usuario.click(screen.getByRole('button', { name: 'Orçamento revisado' }));
    expect(screen.getByText('Revisão concluída')).toBeVisible();
  });

  it('volta ao mês correto pelo link das tarefas', () => {
    renderizarApp('/conciliacao?conta=banco&mesFechamento=2026-10&retorno=fechamento', construirEstado({ contas: [banco] }));
    expect(screen.getByRole('link', { name: 'Voltar ao fechamento de outubro de 2026' })).toHaveAttribute('href', '/fechamento?mes=2026-10');
  });
});

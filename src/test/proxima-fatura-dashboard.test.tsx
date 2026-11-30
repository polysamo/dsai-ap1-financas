import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  cicloFatura,
  faturasEmAberto,
  mesFaturaAberta,
  mesFaturaDaTransacao,
  registrarPagamento,
  vencimentoFatura,
} from '../domain/cartoes';
import { formatarData, hojeISO, somarMeses } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import type { CartaoConfig, Conta, PagamentoFatura, Transacao } from '../domain/types';
import { CARTOES_DASHBOARD, CHAVE_DASHBOARD, preferenciasDashboardPadrao } from '../lib/dashboard';
import { construirEstado, renderizarApp } from './helpers';

const HOJE = hojeISO();
const CFG: CartaoConfig = { diaFechamento: 28, diaVencimento: 5, limite: 100000 };

function cartao(id: string, nome: string, config: CartaoConfig = CFG, extra: Partial<Conta> = {}): Conta {
  return { id, nome, tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 1, cartao: config, ...extra };
}

function compra(id: string, contaId: string, data: string, valor: number): Transacao {
  return { id, contaId, categoriaId: 'cat-lazer', tipo: 'despesa', valor, data, descricao: id, criadaEm: 1 };
}

function pagamento(id: string, contaCartaoId: string, mesFatura: string, valor: number, contaOrigemId = 'cc'): PagamentoFatura {
  return { id, contaCartaoId, mesFatura, valor, data: HOJE, contaOrigemId };
}

const corrente: Conta = { id: 'cc', nome: 'Corrente', tipo: 'corrente', saldoInicial: 0, arquivada: false, criadaEm: 1 };

const cartaoNoDashboard = () => {
  const secao = screen.getByRole('heading', { name: 'Próxima fatura' }).closest('section');
  if (!secao) throw new Error('Cartão Próxima fatura sem seção');
  return within(secao as HTMLElement);
};

const listaFaturas = () => screen.getByRole('list', { name: 'Faturas em aberto por cartão' });

describe('próxima fatura: domínio', () => {
  it('mapeia a transação para o ciclo certo nas bordas do fechamento', () => {
    expect(mesFaturaDaTransacao(CFG, '2026-10-27')).toBe('2026-10');
    expect(mesFaturaDaTransacao(CFG, '2026-10-28')).toBe('2026-10');
    expect(mesFaturaDaTransacao(CFG, '2026-10-29')).toBe('2026-11');
    expect(mesFaturaDaTransacao({ ...CFG, diaFechamento: 5 }, '2026-12-06')).toBe('2027-01');
  });

  it('escolhe a fatura fechada mais antiga ainda em aberto e considera pagamento parcial', () => {
    const limite = mesFaturaAberta(CFG, HOJE);
    const anterior = somarMeses(limite, -1);
    const estado = construirEstado({
      contas: [corrente, cartao('visa', 'Visa')],
      transacoes: [
        compra('antiga', 'visa', cicloFatura(CFG, anterior).fim, 10000),
        compra('atual', 'visa', cicloFatura(CFG, limite).fim, 5000),
      ],
      pagamentosFatura: [pagamento('parcial', 'visa', anterior, 4000)],
    });

    const faturas = faturasEmAberto(estado, HOJE);
    expect(faturas).toHaveLength(1);
    expect(faturas[0].mes).toBe(anterior);
    expect(faturas[0].resumo.restante).toBe(6000);
    expect(faturas[0].resumo.vencimento).toBe(vencimentoFatura(CFG, anterior));
  });

  it('remove a fatura quando ela é paga por completo e ordena pelo vencimento com desempate pelo nome', () => {
    const limite = mesFaturaAberta(CFG, HOJE);
    const data = cicloFatura(CFG, limite).fim;
    const base = construirEstado({
      contas: [
        corrente,
        cartao('z', 'Zeta', { ...CFG, diaVencimento: 20 }),
        cartao('a', 'Alfa', { ...CFG, diaVencimento: 5 }),
        cartao('b', 'Beta', { ...CFG, diaVencimento: 5 }),
      ],
      transacoes: [
        compra('z1', 'z', data, 1000),
        compra('a1', 'a', data, 2000),
        compra('b1', 'b', data, 3000),
      ],
    });

    expect(faturasEmAberto(base, HOJE).map((f) => f.conta.nome)).toEqual(['Alfa', 'Beta', 'Zeta']);

    const pago = registrarPagamento(base, { contaCartaoId: 'a', mesFatura: limite, valor: 2000, data: HOJE, contaOrigemId: 'cc' }, HOJE);
    if (!pago.ok) throw new Error(pago.erro);
    expect(faturasEmAberto(pago.valor, HOJE).map((f) => f.conta.nome)).toEqual(['Beta', 'Zeta']);
  });
});

describe('próxima fatura no Dashboard', () => {
  it('mostra nome, valor em aberto, vencimento e link sem destaque quando há uma só fatura', () => {
    const mes = mesFaturaAberta(CFG, HOJE);
    const estado = construirEstado({
      contas: [corrente, cartao('visa', 'Visa')],
      transacoes: [compra('compra', 'visa', cicloFatura(CFG, mes).fim, 12345)],
    });

    renderizarApp('/?mes=2020-01', estado);
    const card = cartaoNoDashboard();

    expect(card.getByText('Visa')).toBeVisible();
    expect(card.getByText(formatarMoeda(12345))).toBeVisible();
    expect(card.getByText(formatarData(vencimentoFatura(CFG, mes)))).toBeVisible();
    expect(card.queryByText('Vencimento mais próximo')).not.toBeInTheDocument();
    expect(card.getByRole('link', { name: 'Conferir ou pagar fatura de Visa' })).toHaveAttribute(
      'href',
      `/cartoes?cartao=visa&mes=${mes}`,
    );
  });

  it('ordena as faturas e destaca a de vencimento mais próximo', () => {
    const mes = mesFaturaAberta(CFG, HOJE);
    const data = cicloFatura(CFG, mes).fim;
    const estado = construirEstado({
      contas: [
        corrente,
        cartao('depois', 'Cartão depois', { ...CFG, diaVencimento: 20 }),
        cartao('antes', 'Cartão antes', { ...CFG, diaVencimento: 5 }),
      ],
      transacoes: [compra('a', 'antes', data, 2000), compra('b', 'depois', data, 3000)],
    });

    renderizarApp('/', estado);
    const itens = within(listaFaturas()).getAllByRole('listitem');

    expect(within(itens[0]).getByText('Cartão antes')).toBeVisible();
    expect(within(itens[1]).getByText('Cartão depois')).toBeVisible();
    expect(within(itens[0]).getByText('Vencimento mais próximo')).toBeVisible();
    expect(within(itens[1]).queryByText('Vencimento mais próximo')).not.toBeInTheDocument();
  });

  it('mostra fatura fechada com restante parcial e ocupa o vazio quando não há cartões', () => {
    const mes = somarMeses(mesFaturaAberta(CFG, HOJE), -1);
    const estado = construirEstado({
      contas: [corrente, cartao('visa', 'Visa')],
      transacoes: [compra('compra', 'visa', cicloFatura(CFG, mes).fim, 10000)],
      pagamentosFatura: [pagamento('parcial', 'visa', mes, 2500)],
    });

    const primeiro = renderizarApp('/', estado);
    expect(cartaoNoDashboard().getByText(formatarMoeda(7500))).toBeVisible();
    primeiro.unmount();

    renderizarApp('/', construirEstado());
    expect(screen.getByText('Nenhum cartão de crédito cadastrado.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Criar cartão' })).toHaveAttribute('href', '/contas?novo=cartao');
  });

  it('omite cartões arquivados, sem ciclo, contas comuns e faturas pagas', () => {
    const mes = mesFaturaAberta(CFG, HOJE);
    const data = cicloFatura(CFG, mes).fim;
    const semCiclo: Conta = { id: 'sem-ciclo', nome: 'Sem ciclo', tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 1 };
    const estado = construirEstado({
      contas: [
        corrente,
        cartao('arquivado', 'Arquivado', CFG, { arquivada: true }),
        semCiclo,
        cartao('pago', 'Pago'),
      ],
      transacoes: [
        compra('arquivada', 'arquivado', data, 500),
        compra('corrente', 'cc', data, 900),
        compra('paga', 'pago', data, 1000),
      ],
      pagamentosFatura: [pagamento('total', 'pago', mes, 1000)],
    });

    renderizarApp('/', estado);
    expect(cartaoNoDashboard().getByText('Nenhuma fatura em aberto.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Abrir cartões' })).toHaveAttribute('href', '/cartoes');
    expect(cartaoNoDashboard().queryByText('Arquivado')).not.toBeInTheDocument();
    expect(cartaoNoDashboard().queryByText('Sem ciclo')).not.toBeInTheDocument();
    expect(cartaoNoDashboard().queryByText('Pago')).not.toBeInTheDocument();
  });

  it('entra visível nas preferências salvas antigas e pode ser ocultado', async () => {
    const usuario = userEvent.setup();
    const padrao = preferenciasDashboardPadrao();
    localStorage.setItem(
      CHAVE_DASHBOARD,
      JSON.stringify({ ordem: padrao.ordem.filter((id) => id !== 'proxima-fatura'), ocultos: [] }),
    );

    renderizarApp('/', construirEstado());
    expect(cartaoNoDashboard().getByText('Nenhum cartão de crédito cadastrado.')).toBeVisible();
    expect(CARTOES_DASHBOARD.at(-1)?.id).toBe('proxima-fatura');

    await usuario.click(screen.getByRole('button', { name: 'Personalizar' }));
    await usuario.click(screen.getByRole('button', { name: 'Ocultar Próxima fatura' }));
    expect(screen.queryByRole('heading', { name: 'Próxima fatura' })).not.toBeInTheDocument();
  });
});

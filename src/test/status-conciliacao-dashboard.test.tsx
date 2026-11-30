import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Conciliacao } from '../domain/conciliacao';
import type { Transferencia } from '../domain/transferencias';
import type { Conta, PagamentoFatura, Transacao } from '../domain/types';
import { CHAVE_DASHBOARD } from '../lib/dashboard';
import { CHAVE_ESTADO } from '../storage/storage';
import { construirEstado, renderizarApp } from './helpers';

const CORTE = '2026-09-30';
const DEPOIS = '2026-10-05';
const PENDENTES = 'Há movimentos posteriores pendentes';
const SEM_PENDENTES = 'Sem movimentos posteriores pendentes';
const SEM_EXTRATO = 'Nenhum extrato conciliado';
const CONFERE = 'Saldo confere na data do extrato';
const DIVERGENCIA = 'Saldo registrado diverge do extrato nesta data';
const DADOS_DO_EXTRATO = /Data do extrato|Saldo do extrato|Saldo confere|Saldo registrado diverge|movimentos posteriores/;
const TITULO = 'Status da conciliação';

function conta(id: string, nome: string, extra: Partial<Conta> = {}): Conta {
  return { id, nome, tipo: 'corrente', saldoInicial: 10000, criadaEm: 1, arquivada: false, ...extra };
}

function fechamento(contaId: string, extra: Partial<Conciliacao> = {}): Conciliacao {
  return { id: contaId, contaId, data: CORTE, saldoExtrato: 10000, transacaoIds: [], ajuste: 0, criadaEm: 1, ...extra };
}

function transacao(id: string, contaId: string, data: string, valor: number): Transacao {
  return {
    id, contaId, data, valor: Math.abs(valor), descricao: id, criadaEm: 1,
    tipo: valor < 0 ? 'despesa' : 'receita',
    categoriaId: valor < 0 ? 'cat-alimentacao' : 'cat-salario',
  };
}

function transferencia(id: string, contaOrigemId: string, contaDestinoId: string, data: string, valor: number): Transferencia {
  return { id, contaOrigemId, contaDestinoId, data, valor, descricao: id, criadaEm: 1 };
}

function pagamento(contaOrigemId: string, data: string, valor: number): PagamentoFatura {
  return { id: 'pagamento', contaOrigemId, contaCartaoId: 'visa', data, valor, mesFatura: '2026-09' };
}

const lista = () => screen.getByRole('list', { name: 'Status da conciliação por conta' });
const linha = (nome: string) => {
  const item = within(lista()).getByText(nome, { exact: true }).closest('li');
  if (!item) throw new Error('Conta sem linha no cartão: ' + nome);
  return within(item);
};
const linkDashboard = () => within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Dashboard' });
const titulo = () => screen.getByRole('heading', { name: TITULO });

describe('status da conciliação no Dashboard', () => {
  it('ordena as contas elegíveis e escolhe o extrato pela data, com empate pela ordem do histórico', () => {
    const banco = conta('banco', 'Banco', { saldoInicial: -2500 });
    const zero = conta('zero', 'Alfa', { saldoInicial: 0 });
    const poupanca = conta('poupanca', 'Aplicação', { tipo: 'poupanca' });
    const arquivada = conta('antiga', 'Conta antiga', { arquivada: true });
    const visa = conta('visa', 'Visa', { tipo: 'cartao' });
    renderizarApp('/', construirEstado({
      contas: [poupanca, banco, arquivada, visa, zero],
      conciliacoes: {
        fechadas: [
          fechamento(banco.id, { id: 'primeiro', data: '2026-10-15', saldoExtrato: -1000, criadaEm: 2 }),
          fechamento(banco.id, { id: 'mesma-data', data: '2026-10-15', saldoExtrato: -2500, criadaEm: 3 }),
          fechamento(banco.id, { id: 'data-anterior', saldoExtrato: 9900, criadaEm: 4 }),
          fechamento(zero.id, { data: '2026-08-31', saldoExtrato: 0 }),
          fechamento(arquivada.id),
          fechamento(visa.id),
        ],
        rascunhos: { poupanca: { data: '2026-10-20', saldoExtrato: 14000, marcadas: [] } },
      },
    }));

    expect(within(lista()).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual([
      'Abrir conciliação de Alfa', 'Abrir conciliação de Banco', 'Abrir conciliação de Aplicação',
    ]);
    expect(linha(banco.nome).getByText('15/10/2026')).toHaveAttribute('datetime', '2026-10-15');
    expect(linha(banco.nome).getByText('-R$ 25,00')).toBeVisible();
    expect(linha(zero.nome).getByText('31/08/2026')).toBeVisible();
    expect(linha(zero.nome).getByText('R$ 0,00')).toBeVisible();
    expect(linha(poupanca.nome).getByText(SEM_EXTRATO)).toBeVisible();
    expect(linha(poupanca.nome).queryByText(DADOS_DO_EXTRATO)).not.toBeInTheDocument();
  });

  it('mostra o estado vazio ao ter somente cartão de crédito ou conta arquivada', () => {
    renderizarApp('/', construirEstado({
      contas: [conta('visa', 'Visa', { tipo: 'cartao' }), conta('antiga', 'Conta antiga', { arquivada: true })],
    }));

    expect(titulo()).toBeVisible();
    expect(screen.getByText('Nenhuma conta para conciliar')).toBeVisible();
    expect(screen.queryByRole('link', { name: /^Abrir conciliação/ })).not.toBeInTheDocument();
  });

  it('carrega dados antigos sem histórico e deixa a conta disponível para iniciar uma conferência', () => {
    const estado = construirEstado({ contas: [conta('banco', 'Banco')] });
    delete estado.conciliacoes;
    renderizarApp('/', estado);

    const banco = linha('Banco');
    expect(banco.getByText(SEM_EXTRATO)).toBeVisible();
    expect(banco.getByRole('link', { name: 'Abrir conciliação de Banco' })).toHaveAttribute('href', '/conciliacao?conta=banco');
    expect(banco.queryByText(DADOS_DO_EXTRATO)).not.toBeInTheDocument();
  });

  it('reconstrói o saldo até o dia do extrato e preserva o valor histórico ao recusar uma despesa retroativa', async () => {
    const usuario = userEvent.setup();
    const banco = conta('banco', 'Banco');
    const outra = conta('outra', 'Outra');
    const visa = conta('visa', 'Visa', { tipo: 'cartao' });
    renderizarApp('/', construirEstado({
      contas: [banco, outra, visa],
      transacoes: [transacao('Receita antiga', banco.id, '2026-09-01', 3000)],
      transferencias: [
        transferencia('entrada', outra.id, banco.id, CORTE, 1750),
        transferencia('saída', banco.id, outra.id, CORTE, 500),
      ],
      pagamentosFatura: [pagamento(banco.id, CORTE, 2200)],
      conciliacoes: { fechadas: [fechamento(banco.id, { saldoExtrato: 12050 }), fechamento(outra.id, { saldoExtrato: 9000 })], rascunhos: {} },
    }));

    expect(linha(banco.nome).getByText(CONFERE)).toBeVisible();
    expect(linha(banco.nome).queryByText(DIVERGENCIA)).not.toBeInTheDocument();
    expect(linha(banco.nome).getByText(SEM_PENDENTES)).toBeVisible();
    expect(linha(outra.nome).getByText(DIVERGENCIA)).toBeVisible();
    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);

    await usuario.click(screen.getByRole('link', { name: 'Nova transação' }));
    await usuario.click(screen.getByRole('button', { name: 'Nova transação' }));
    const formulario = within(screen.getByRole('form', { name: 'Nova transação' }));
    await usuario.selectOptions(formulario.getByLabelText('Conta'), banco.id);
    await usuario.selectOptions(formulario.getByLabelText('Categoria'), 'Alimentação');
    fireEvent.change(formulario.getByLabelText('Data'), { target: { value: CORTE } });
    await usuario.type(formulario.getByLabelText('Valor'), '10,00');
    await usuario.type(formulario.getByLabelText('Descrição'), 'Despesa retroativa');
    await usuario.click(formulario.getByRole('button', { name: 'Adicionar transação' }));
    expect(formulario.getByRole('alert')).toHaveTextContent('Banco: período protegido até 30/09/2026');
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);
    await usuario.click(linkDashboard());

    expect(linha(banco.nome).getByText('30/09/2026')).toBeVisible();
    expect(linha(banco.nome).getByText('R$ 120,50')).toBeVisible();
    expect(linha(banco.nome).getByText(CONFERE)).toBeVisible();
    expect(linha(banco.nome).queryByText(DIVERGENCIA)).not.toBeInTheDocument();
    expect(linha(banco.nome).getByText(SEM_PENDENTES)).toBeVisible();
    expect(linha(outra.nome).getByText('R$ 90,00')).toBeVisible();
    expect(linha(outra.nome).getByText(DIVERGENCIA)).toBeVisible();
  });

  it('sinaliza cada tipo de movimento posterior por conta e ignora previsões e transações já fechadas', () => {
    const contas = [
      conta('lancamentos', 'Lançamentos'),
      conta('origem', 'Origem'),
      conta('destino', 'Destino'),
      conta('pagadora', 'Pagadora'),
      conta('previsao', 'Agenda'),
      conta('historico', 'Com transação já fechada'),
    ];
    renderizarApp('/', construirEstado({
      contas: [...contas, conta('visa', 'Visa', { tipo: 'cartao' })],
      transacoes: [
        transacao('Crédito', 'lancamentos', DEPOIS, 1500),
        transacao('Débito', 'lancamentos', DEPOIS, -1500),
        transacao('Já conciliada em histórico legado', 'historico', DEPOIS, 1500),
      ],
      transferencias: [transferencia('transferência', 'origem', 'destino', DEPOIS, 500)],
      pagamentosFatura: [pagamento('pagadora', DEPOIS, 400)],
      agenda: [{
        id: 'prevista', tipo: 'despesa', descricao: 'Conta a pagar', valor: 800,
        vencimento: DEPOIS, categoriaId: 'cat-alimentacao', contaId: 'previsao', criadoEm: 1,
      }],
      conciliacoes: {
        fechadas: contas.map(({ id }) => fechamento(id, id === 'historico' ? { transacaoIds: ['Já conciliada em histórico legado'] } : {})),
        rascunhos: { lancamentos: { data: DEPOIS, saldoExtrato: 10000, marcadas: ['Crédito', 'Débito'] } },
      },
    }));

    for (const nome of ['Lançamentos', 'Origem', 'Destino', 'Pagadora']) {
      expect(linha(nome).getByText(PENDENTES)).toBeVisible();
      expect(linha(nome).getByText(CONFERE)).toBeVisible();
      expect(linha(nome).queryByText(DIVERGENCIA)).not.toBeInTheDocument();
    }
    expect(linha('Agenda').getByText(SEM_PENDENTES)).toBeVisible();
    expect(linha('Com transação já fechada').getByText(SEM_PENDENTES)).toBeVisible();
  });

  it('abre a conta certa pelo teclado, conserva o rascunho e acompanha fechamento e reabertura', async () => {
    const usuario = userEvent.setup();
    const banco = conta('banco & reserva', 'Reserva', { tipo: 'poupanca' });
    const tela = renderizarApp('/?mes=2026-09', construirEstado({
      contas: [conta('corrente', 'Corrente'), banco],
      transacoes: [
        transacao('Aporte', banco.id, CORTE, 5000),
        transacao('Saque', banco.id, DEPOIS, -2500),
      ],
      conciliacoes: {
        fechadas: [fechamento(banco.id, { saldoExtrato: 15000, transacaoIds: ['Aporte'] })],
        rascunhos: { [banco.id]: { data: DEPOIS, saldoExtrato: 12500, marcadas: ['Saque'] } },
      },
    }));

    await usuario.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(screen.getByRole('group', { name: 'Mês' })).toHaveTextContent(/outubro de 2026/i);
    expect(linha(banco.nome).getByText('30/09/2026')).toBeVisible();
    expect(linha(banco.nome).getByText('R$ 150,00')).toBeVisible();
    expect(linha(banco.nome).getByText(PENDENTES)).toBeVisible();

    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);
    const abrir = linha(banco.nome).getByRole('link', { name: 'Abrir conciliação de Reserva' });
    expect(abrir).toHaveAttribute('href', '/conciliacao?conta=banco+%26+reserva');
    linha('Corrente').getByRole('link', { name: 'Abrir conciliação de Corrente' }).focus();
    await usuario.tab();
    expect(abrir).toHaveFocus();
    await usuario.keyboard('{Enter}');
    expect(screen.getByLabelText('Conta')).toHaveValue(banco.id);
    expect(screen.getByLabelText('Data do extrato')).toHaveValue(DEPOIS);
    expect(screen.getByRole('checkbox', { name: 'Conciliar Saque' })).toBeChecked();
    expect(screen.getByRole('list', { name: 'Histórico' })).toHaveTextContent('30/09/2026');
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);

    await usuario.click(screen.getByRole('button', { name: 'Fechar conciliação' }));
    await usuario.click(linkDashboard());
    expect(linha(banco.nome).getByText('05/10/2026')).toBeVisible();
    expect(linha(banco.nome).getByText('R$ 125,00')).toBeVisible();
    expect(linha(banco.nome).getByText(SEM_PENDENTES)).toBeVisible();

    tela.unmount();
    renderizarApp('/');
    expect(linha(banco.nome).getByText('05/10/2026')).toBeVisible();
    expect(linha(banco.nome).getByText(SEM_PENDENTES)).toBeVisible();

    await usuario.click(linha(banco.nome).getByRole('link'));
    await usuario.click(screen.getByRole('button', { name: 'Reabrir última conciliação' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reabrir' }));
    await usuario.click(linkDashboard());
    expect(linha(banco.nome).getByText('30/09/2026')).toBeVisible();
    expect(linha(banco.nome).getByText('R$ 150,00')).toBeVisible();
    expect(linha(banco.nome).getByText(PENDENTES)).toBeVisible();

    await usuario.click(linha(banco.nome).getByRole('link'));
    await usuario.click(screen.getByRole('button', { name: 'Descartar rascunho' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Descartar' }));
    await usuario.click(screen.getByRole('button', { name: 'Reabrir última conciliação' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reabrir' }));
    await usuario.click(linkDashboard());
    expect(linha(banco.nome).getByText(SEM_EXTRATO)).toBeVisible();
    expect(linha(banco.nome).queryByText(DADOS_DO_EXTRATO)).not.toBeInTheDocument();
  });

  it('acrescenta o cartão às preferências antigas e aplica mover, ocultar, mostrar e restaurar', async () => {
    const usuario = userEvent.setup();
    const ordemAntiga = [
      'metas', 'saldo', 'receitas', 'despesas', 'resultado', 'saude', 'despesas-categoria',
      'receitas-despesas', 'orcamento', 'projecao', 'recorrencias',
    ];
    localStorage.setItem(CHAVE_DASHBOARD, JSON.stringify({ ordem: ordemAntiga, ocultos: ['orcamento'] }));
    renderizarApp('/', construirEstado({ contas: [conta('banco', 'Banco')] }));

    const cartoes = () => screen.getByRole('group', { name: 'Cartões do dashboard' });
    expect(cartoes().firstElementChild).toHaveAttribute('data-cartao', 'metas');
    expect(cartoes().lastElementChild).toHaveAttribute('data-cartao', 'proxima-fatura');
    expect(titulo().closest('[data-cartao]')).toHaveAttribute('data-cartao', 'status-conciliacao');
    expect(screen.queryByRole('heading', { name: 'Orçamento do mês' })).not.toBeInTheDocument();

    await usuario.click(screen.getByRole('button', { name: 'Personalizar' }));
    await usuario.click(screen.getByRole('button', { name: 'Mover Status da conciliação para cima' }));
    expect(cartoes().lastElementChild).toHaveAttribute('data-cartao', 'proxima-fatura');
    await usuario.click(screen.getByRole('button', { name: 'Ocultar Status da conciliação' }));
    expect(screen.queryByRole('heading', { name: TITULO })).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Mostrar Status da conciliação' }));
    expect(titulo()).toBeVisible();
    expect(cartoes().lastElementChild).toHaveAttribute('data-cartao', 'proxima-fatura');

    await usuario.click(screen.getByRole('button', { name: 'Restaurar padrão' }));
    expect(cartoes().firstElementChild).toHaveAttribute('data-cartao', 'saldo');
    expect(cartoes().lastElementChild).toHaveAttribute('data-cartao', 'proxima-fatura');
    expect(titulo()).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Orçamento do mês' })).toBeVisible();
  });
});

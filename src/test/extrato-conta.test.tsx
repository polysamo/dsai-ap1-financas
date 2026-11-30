import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fecharConciliacao, reabrirUltima, salvarRascunho } from '../domain/conciliacao';
import type { Conta, Transacao } from '../domain/types';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

function conta(id: string, nome: string, dados: Partial<Conta> = {}): Conta {
  return { id, nome, tipo: 'corrente', saldoInicial: 0, arquivada: false, criadaEm: 1, ...dados };
}

function transacao(id: string, descricao: string, dados: Partial<Transacao> = {}): Transacao {
  return { id, descricao, contaId: 'banco', categoriaId: 'outros', tipo: 'despesa', valor: 100, data: '2026-11-10', criadaEm: 1, ...dados };
}

const filtroConta = () => screen.getByLabelText('Conta', { selector: 'select' });
const campoInicio = () => screen.getByLabelText('Início do período');
const campoFim = () => screen.getByLabelText('Fim do período');

function consultar(contaId: string, inicio = '2026-11-10', fim = '2026-11-12') {
  fireEvent.change(filtroConta(), { target: { value: contaId } });
  fireEvent.change(campoInicio(), { target: { value: inicio } });
  fireEvent.change(campoFim(), { target: { value: fim } });
}

const tabela = () => screen.getByRole('table', { name: 'Movimentos do extrato' });
const saldoInicial = () => screen.getByText('Saldo inicial do período').nextElementSibling;

function linhas() {
  return within(tabela()).getAllByRole('row').slice(1).map(
    (linha) => within(linha).getAllByRole('cell').map((celula) => celula.textContent),
  );
}

describe('extrato unificado em Contas', () => {
  it('calcula o exemplo da SPEC e inverte os sinais das contrapartes ao trocar de conta', () => {
    renderizarApp('/contas', construirEstado({
      contas: [
        conta('banco', 'Banco Azul', { saldoInicial: 100000 }),
        conta('reserva', 'Reserva', { tipo: 'poupanca', arquivada: true, saldoInicial: 30000 }),
        conta('cartao', 'Meu cartão', { tipo: 'cartao' }),
      ],
      transacoes: [
        transacao('compra', 'Compra no cartão', { contaId: 'cartao', valor: 22000, data: '2026-11-09' }),
        transacao('anterior', 'Receita anterior', { tipo: 'receita', valor: 10000, data: '2026-11-09' }),
        transacao('depois', 'Receita posterior', { tipo: 'receita', valor: 99000, data: '2026-11-13' }),
        transacao('despesa', 'Mercado', { valor: 5000, criadaEm: 3 }),
        transacao('receita', 'Salário', { tipo: 'receita', valor: 20000, criadaEm: 2 }),
      ],
      transferencias: [
        { id: 'entrada', contaOrigemId: 'reserva', contaDestinoId: 'banco', valor: 7000, data: '2026-11-12', descricao: 'Resgate', criadaEm: 1 },
        { id: 'saida', contaOrigemId: 'banco', contaDestinoId: 'reserva', valor: 12000, data: '2026-11-11', descricao: 'Guardar', criadaEm: 5 },
      ],
      pagamentosFatura: [
        { id: 'pagamento', contaOrigemId: 'banco', contaCartaoId: 'cartao', mesFatura: '2026-10', valor: 15000, data: '2026-11-12' },
      ],
    }));

    consultar('banco');
    expect(saldoInicial()).toHaveTextContent('R$ 1.100,00');
    expect(linhas()).toEqual([
      ['10/11/2026', 'Receita', 'Salário', '+R$ 200,00', 'R$ 1.300,00'],
      ['10/11/2026', 'Despesa', 'Mercado', '-R$ 50,00', 'R$ 1.250,00'],
      ['11/11/2026', 'Transferência', 'Para Reserva · Guardar', '-R$ 120,00', 'R$ 1.130,00'],
      ['12/11/2026', 'Transferência', 'De Reserva · Resgate', '+R$ 70,00', 'R$ 1.200,00'],
      ['12/11/2026', 'Pagamento de fatura', 'Para Meu cartão', '-R$ 150,00', 'R$ 1.050,00'],
    ]);

    fireEvent.change(filtroConta(), { target: { value: 'reserva' } });
    expect(filtroConta()).toHaveDisplayValue('Reserva (arquivada)');
    expect(saldoInicial()).toHaveTextContent('R$ 300,00');
    expect(linhas()).toEqual([
      ['11/11/2026', 'Transferência', 'De Banco Azul · Guardar', '+R$ 120,00', 'R$ 420,00'],
      ['12/11/2026', 'Transferência', 'Para Banco Azul · Resgate', '-R$ 70,00', 'R$ 350,00'],
    ]);

    fireEvent.change(filtroConta(), { target: { value: 'cartao' } });
    expect(saldoInicial()).toHaveTextContent('-R$ 220,00');
    expect(linhas()).toEqual([
      ['12/11/2026', 'Pagamento de fatura', 'De Banco Azul', '+R$ 150,00', '-R$ 70,00'],
    ]);
  });

  it('valida os filtros, aceita um dia sem movimentos e solicita outra conta após a exclusão', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/contas', construirEstado({
      contas: [
        conta('banco', 'Banco Azul', { saldoInicial: 345 }),
        conta('reserva', 'Reserva', { saldoInicial: 432 }),
      ],
    }));

    expect(screen.getByText(/informe as duas datas/)).toBeInTheDocument();
    expect(screen.queryByText('Saldo inicial do período')).not.toBeInTheDocument();

    consultar('banco', '1899-12-31', '2026-11-10');
    expect(campoInicio()).toHaveAccessibleDescription('Informe uma data inicial válida.');
    expect(screen.queryByText('Saldo inicial do período')).not.toBeInTheDocument();

    fireEvent.change(campoInicio(), { target: { value: '2026-11-11' } });
    expect(campoFim()).toHaveAccessibleDescription('O fim deve ser igual ou posterior ao início.');
    expect(screen.queryByText('Saldo inicial do período')).not.toBeInTheDocument();

    fireEvent.change(campoInicio(), { target: { value: '2026-11-10' } });
    expect(saldoInicial()).toHaveTextContent('R$ 3,45');
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum movimento neste período.');

    await usuario.click(screen.getByRole('button', { name: 'Excluir Banco Azul' }));
    await usuario.click(within(screen.getByRole('dialog', { name: 'Excluir conta?' })).getByRole('button', { name: 'Excluir' }));
    expect(filtroConta()).toHaveDisplayValue('Selecione uma conta');
    expect(filtroConta()).toHaveAccessibleDescription(/Escolha outra conta/);
    expect(screen.queryByText('Saldo inicial do período')).not.toBeInTheDocument();

    await usuario.selectOptions(filtroConta(), 'reserva');
    expect(saldoInicial()).toHaveTextContent('R$ 4,32');
  });

  it('mostra ajuste conciliado e transação importada vinculada à Agenda uma vez e reage à reabertura', () => {
    const importada = transacao('importada', 'Energia', { valor: 3333, importacaoId: 'lote' });
    const inicial = construirEstado({
      contas: [conta('banco', 'Banco Azul', { saldoInicial: 10000 })],
      transacoes: [importada],
      importacoes: [{ id: 'lote', data: '2026-11-10', contaId: 'banco', transacaoIds: [importada.id] }],
      agenda: [
        { id: 'vinculo', descricao: 'Conta de energia', tipo: 'despesa', valor: 3333, vencimento: '2026-11-10', categoriaId: 'outros', contaId: 'banco', criadoEm: 1, transacaoId: importada.id, pagoEm: '2026-11-10', baixaPorExtrato: true },
        { id: 'previsao', descricao: 'Conta a pagar', tipo: 'despesa', valor: 600, vencimento: '2026-11-10', categoriaId: 'outros', contaId: 'banco', criadoEm: 2 },
      ],
    });
    const rascunho = salvarRascunho(inicial, 'banco', { data: '2026-11-10', saldoExtrato: 6500, marcadas: [importada.id] });
    if (!rascunho.ok) throw new Error(rascunho.erro);
    const fechamento = fecharConciliacao(rascunho.valor, 'banco', { ajustar: true });
    if (!fechamento.ok) throw new Error(fechamento.erro);
    const { store } = renderizarApp('/contas', fechamento.valor);

    consultar('banco', '2026-11-10', '2026-11-10');
    expect(saldoInicial()).toHaveTextContent('R$ 100,00');
    expect(linhas()).toEqual([
      ['10/11/2026', 'Despesa', 'Energia', '-R$ 33,33', 'R$ 66,67'],
      ['10/11/2026', 'Despesa', 'Ajuste de conciliação', '-R$ 1,67', 'R$ 65,00'],
    ]);
    expect(lerEstadoSalvo()).toEqual(fechamento.valor);

    act(() => {
      expect(store.aplicar((estado) => reabrirUltima(estado, 'banco')).ok).toBe(true);
    });
    expect(linhas()).toEqual([['10/11/2026', 'Despesa', 'Energia', '-R$ 33,33', 'R$ 66,67']]);
  });

  it('inclui transferências e pagamentos anteriores na abertura e mantém a ordem intradiária de dados existentes', () => {
    const { unmount } = renderizarApp('/contas', construirEstado({
      contas: [
        conta('banco', 'Banco Azul', { saldoInicial: 100000 }),
        conta('reserva', 'Reserva'),
        conta('cartao', 'Meu cartão', { tipo: 'cartao' }),
      ],
      transacoes: [transacao('mensalidade', 'Mensalidade', { criadaEm: 5 })],
      transferencias: [
        { id: 'anterior', contaOrigemId: 'banco', contaDestinoId: 'reserva', valor: 1000, data: '2026-11-08', descricao: '', criadaEm: 1 },
        { id: 'no-dia', contaOrigemId: 'reserva', contaDestinoId: 'banco', valor: 345, data: '2026-11-10', descricao: '', criadaEm: 3 },
      ],
      pagamentosFatura: [
        { id: 'pag-z', contaOrigemId: 'banco', contaCartaoId: 'cartao', mesFatura: '2026-10', valor: 500, data: '2026-11-10' },
        { id: 'anterior', contaOrigemId: 'banco', contaCartaoId: 'cartao', mesFatura: '2026-10', valor: 4500, data: '2026-11-09' },
        { id: 'pag-a', contaOrigemId: 'banco', contaCartaoId: 'cartao', mesFatura: '2026-10', valor: 1200, data: '2026-11-10' },
      ],
    }));

    consultar('banco', '2026-11-10', '2026-11-10');
    expect(saldoInicial()).toHaveTextContent('R$ 945,00');
    expect(screen.getByText(/ordem dos movimentos dentro do dia/)).toBeInTheDocument();
    const dia = linhas();
    expect(dia).toEqual([
      ['10/11/2026', 'Transferência', 'De Reserva', '+R$ 3,45', 'R$ 948,45'],
      ['10/11/2026', 'Despesa', 'Mensalidade', '-R$ 1,00', 'R$ 947,45'],
      ['10/11/2026', 'Pagamento de fatura', 'Para Meu cartão', '-R$ 5,00', 'R$ 942,45'],
      ['10/11/2026', 'Pagamento de fatura', 'Para Meu cartão', '-R$ 12,00', 'R$ 930,45'],
    ]);

    fireEvent.change(campoInicio(), { target: { value: '2026-11-01' } });
    expect(saldoInicial()).toHaveTextContent('R$ 1.000,00');
    expect(linhas().slice(2)).toEqual(dia);

    unmount();
    renderizarApp('/contas');
    consultar('banco', '2026-11-10', '2026-11-10');
    expect(linhas()).toEqual(dia);
  });

  it('permite alcançar os filtros pelo teclado e aplica a preferência a todos os valores do extrato', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/contas', construirEstado({
      contas: [conta('banco', 'Banco Azul', { saldoInicial: 900 })],
      transacoes: [transacao('entrada', 'Crédito', { tipo: 'receita', valor: 20 })],
    }));

    filtroConta().focus();
    await usuario.tab();
    expect(campoInicio()).toHaveFocus();
    await usuario.tab();
    expect(campoFim()).toHaveFocus();

    consultar('banco');
    const chave = screen.getByRole('button', { name: 'Ocultar valores' });
    await usuario.click(chave);
    expect(document.documentElement).toHaveClass('ocultar-valores');
    expect(saldoInicial()?.querySelector('.tabular-nums')).toHaveTextContent('R$ 9,00');
    expect(within(tabela()).getByText('+R$ 0,20')).toHaveClass('tabular-nums');
    expect(within(tabela()).getByText('R$ 9,20')).toHaveClass('tabular-nums');
    expect(within(tabela()).getByText('10/11/2026')).not.toHaveClass('tabular-nums');

    await usuario.click(screen.getByRole('button', { name: 'Mostrar valores' }));
    expect(document.documentElement).not.toHaveClass('ocultar-valores');
  });
});

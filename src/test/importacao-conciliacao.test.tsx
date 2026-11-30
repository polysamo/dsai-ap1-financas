import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { historicoConta, rascunhoDaConta } from '../domain/conciliacao';
import type { Conta, Transacao } from '../domain/types';
import { CHAVE_ESTADO } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const conta: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 2 };
const outra: Conta = { ...conta, id: 'outra', nome: 'Outra conta', criadaEm: 1 };

function despesa(id: string, campos: Partial<Transacao> = {}): Transacao {
  return {
    id, contaId: conta.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 1000,
    data: '2026-11-02', descricao: 'Padaria', criadaEm: 1, ...campos,
  };
}

const importarEConciliar = () => screen.getByRole('button', { name: 'Importar e conciliar' });
const conciliar = (descricao: string) => screen.getByRole('checkbox', { name: `Conciliar ${descricao}` });

async function carregarCsv(usuario: ReturnType<typeof userEvent.setup>, linhas: string) {
  const arquivo = new File([`Data;Descrição;Valor\n${linhas}\n`], 'extrato.csv', { type: 'text/csv' });
  await usuario.upload(screen.getByLabelText('Arquivo CSV'), arquivo);
  await screen.findByRole('list', { name: 'Prévia da importação' });
}

function linhaOfx(data: string, fitid: string, descricao: string, valor: string) {
  return `<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>${data}<TRNAMT>${valor}<FITID>${fitid}<NAME>${descricao}</STMTTRN>`;
}

function extratoOfx(id: string, linhas: string, saldo = '', data = '20261105') {
  return `<STMTRS><BANKACCTFROM><BANKID>1<ACCTID>${id}</BANKACCTFROM><BANKTRANLIST>${linhas}</BANKTRANLIST>${saldo ? `<LEDGERBAL><BALAMT>${saldo}<DTASOF>${data}</LEDGERBAL>` : ''}</STMTRS>`;
}

async function carregarQfx(usuario: ReturnType<typeof userEvent.setup>, extratos: string) {
  const arquivo = new File([`<OFX>${extratos}</OFX>`], 'extrato.qfx');
  await usuario.upload(screen.getByLabelText('Arquivo OFX'), arquivo);
  await screen.findByRole('list', { name: 'Prévia da importação OFX' });
}

it.each([
  { formato: 'CSV', rota: '/importar', rotulo: 'linha 3' },
  { formato: 'QFX', rota: '/importar-ofx', rotulo: 'lançamento 2' },
])('recusa o lote de $formato na importação avulsa e integrada até desmarcar a linha protegida', async ({ formato, rota, rotulo }) => {
  const usuario = userEvent.setup();
  const protegida = despesa('padaria', { fitid: 'PAD1' });
  const fechamento = { id: 'legado', contaId: conta.id, data: '2026-11-02', saldoExtrato: 9000, transacaoIds: [], ajuste: 0, criadaEm: 1 };
  const { store } = renderizarApp(rota, construirEstado({
    contas: [conta], transacoes: [protegida], conciliacoes: { fechadas: [fechamento], rascunhos: {} },
  }));
  if (formato === 'CSV') {
    await carregarCsv(usuario, '02/11/2026;Padaria;-10,00\n02/11/2026;Nova retroativa;-1,00\n03/11/2026;Nova elegível;-2,00');
  } else {
    const linhas = linhaOfx('20261102', 'PAD1', 'Padaria', '-10.00')
      + linhaOfx('20261102', 'RET1', 'Nova retroativa', '-1.00')
      + linhaOfx('20261103', 'NOV1', 'Nova elegível', '-2.00');
    await carregarQfx(usuario, extratoOfx('banco', linhas, '88.00'));
  }
  const retroativa = screen.getByRole('checkbox', { name: `Importar ${rotulo}` });
  expect(within(retroativa.closest('li')!).getByText('Período protegido')).toBeVisible();

  const antes = store.getSnapshot();
  for (const botao of [screen.getByRole('button', { name: 'Importar 2 transações' }), importarEConciliar()]) {
    await usuario.click(botao);
    expect(screen.getByRole('alert')).toHaveTextContent(/Banco: período protegido até 02\/11\/2026/);
    expect(retroativa).toBeChecked();
    expect(store.getSnapshot()).toBe(antes);
    expect(lerEstadoSalvo().importacoes).toEqual([]);
  }

  await usuario.click(retroativa);
  await usuario.click(importarEConciliar());
  expect(conciliar('Nova elegível')).toBeChecked();
  expect(screen.queryByRole('checkbox', { name: /Conciliar Padaria|Conciliar Nova retroativa/ })).not.toBeInTheDocument();
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes.map((t) => t.descricao)).toEqual(['Padaria', 'Nova elegível']);
  expect(rascunhoDaConta(salvo, conta.id).marcadas).toEqual(salvo.importacoes[0].transacaoIds);
  expect(historicoConta(salvo, conta.id)).toEqual([fechamento]);
});

it('leva o CSV à conta escolhida com os lançamentos importados e o par exato marcados, e só fecha após confirmação', async () => {
  const usuario = userEvent.setup();
  const { unmount } = renderizarApp('/importar', construirEstado({ contas: [outra, conta], transacoes: [despesa('padaria'), despesa('em-outra-conta', { contaId: outra.id })] }));
  await usuario.selectOptions(screen.getByLabelText('Conta de destino'), conta.id);
  await carregarCsv(usuario, '02/11/2026;PADÁRIA;-10,00\n03/11/2026;Farmácia;-12,00\n04/11/2026;Ignorar;-2,00\n31/11/2026;Inválida;-1,00');
  await usuario.selectOptions(screen.getByLabelText('Categoria da linha 3'), 'cat-saude');
  await usuario.click(screen.getByLabelText('Importar linha 4'));
  await usuario.click(importarEConciliar());

  expect(screen.getByLabelText('Conta', { exact: true })).toHaveValue(conta.id);
  expect(screen.getByLabelText('Data do extrato')).toHaveValue('');
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue('');
  expect(conciliar('Padaria')).toBeChecked();
  expect(conciliar('Farmácia')).toBeChecked();
  const salvo = lerEstadoSalvo();
  expect(salvo.importacoes).toHaveLength(1);
  expect(salvo.transacoes.find((t) => t.descricao === 'Farmácia')).toMatchObject({ contaId: conta.id, categoriaId: 'cat-saude' });
  expect(salvo.transacoes).toHaveLength(3);
  expect(historicoConta(salvo, conta.id)).toHaveLength(0);

  unmount();
  renderizarApp('/conciliacao?conta=banco');
  expect(conciliar('Farmácia')).toBeChecked();
  fireEvent.change(screen.getByLabelText('Data do extrato'), { target: { value: '2026-11-05' } });
  await usuario.type(screen.getByLabelText('Saldo do extrato'), '78,00');
  expect(screen.getByTestId('diferenca')).toHaveTextContent('R$ 0,00 (confere)');
  await usuario.click(screen.getByRole('button', { name: 'Fechar conciliação' }));
  expect(historicoConta(lerEstadoSalvo(), conta.id)[0].transacaoIds).toEqual(expect.arrayContaining(['padaria', salvo.importacoes[0].transacaoIds[0]]));
});

it('usa o saldo da conta escolhida no QFX, dá prioridade ao FITID e mostra divergência até a data do extrato', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar-ofx', construirEstado({ contas: [conta], transacoes: [
    despesa('fitid', { descricao: 'Compra renomeada', fitid: 'PAD1' }),
    despesa('por-dados', { descricao: 'Padaria do arquivo' }),
  ] }));
  const primeiro = extratoOfx('primeira', linhaOfx('20261101', 'OUT1', 'Outra conta', '-1.00'), '99.00');
  const segundo = extratoOfx('segunda', linhaOfx('20261102', 'PAD1', 'Padaria do arquivo', '-10.00')
    + linhaOfx('20261103', 'MER1', 'Mercado', '-20.00') + linhaOfx('20261107', 'FUT1', 'Compra posterior', '-5.00'), '75.00');
  await carregarQfx(usuario, primeiro + segundo);
  await usuario.selectOptions(screen.getByLabelText('Conta do arquivo a importar'), '1');
  await usuario.click(importarEConciliar());

  expect(screen.getByLabelText('Data do extrato')).toHaveValue('2026-11-05');
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue('75,00');
  expect(conciliar('Compra renomeada')).toBeChecked();
  expect(conciliar('Padaria do arquivo')).not.toBeChecked();
  expect(conciliar('Mercado')).toBeChecked();
  expect(screen.queryByRole('checkbox', { name: 'Conciliar Compra posterior' })).not.toBeInTheDocument();
  expect(screen.getByTestId('saldo-conciliado')).toHaveTextContent('R$ 70,00');
  expect(screen.getByTestId('diferenca')).toHaveTextContent('R$ 5,00');
  expect(screen.getByRole('button', { name: 'Fechar conciliação' })).toBeDisabled();
  expect(historicoConta(lerEstadoSalvo(), conta.id)).toHaveLength(0);
  expect(lerEstadoSalvo().transacoes.find((t) => t.descricao === 'Mercado')?.fitid).toBe('MER1');
  fireEvent.change(screen.getByLabelText('Data do extrato'), { target: { value: '2026-11-07' } });
  expect(conciliar('Compra posterior')).toBeChecked();
});

it('preserva um rascunho existente e aceita um extrato sem lançamentos novos sem criar um lote vazio', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar-ofx', construirEstado({ contas: [conta], transacoes: [despesa('padaria'), despesa('taxa', { descricao: 'Taxa' })], conciliacoes: {
    fechadas: [], rascunhos: { banco: { data: '2026-11-20', saldoExtrato: 8000, marcadas: ['taxa'] } },
  } }));
  await carregarQfx(usuario, extratoOfx('c', linhaOfx('20261102', 'PAD1', 'Padaria', '-10.00'), '99.00'));
  expect(screen.getByText(/Os dados e as marcações do rascunho desta conta serão preservados/)).toBeVisible();
  await usuario.click(importarEConciliar());

  const salvo = lerEstadoSalvo();
  expect(salvo.importacoes).toEqual([]);
  expect(salvo.transacoes).toHaveLength(2);
  expect(rascunhoDaConta(salvo, conta.id)).toEqual({ data: '2026-11-20', saldoExtrato: 8000, marcadas: ['taxa', 'padaria'] });
  expect(screen.getByTestId('diferenca')).toHaveTextContent('R$ 0,00 (confere)');
});

it('sinaliza múltiplos candidatos e linhas que disputam o mesmo par, sem gravar se nada puder ser conciliado', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/importar', construirEstado({ contas: [conta], transacoes: [
    despesa('padaria'), despesa('padaria2'), despesa('taxa', { descricao: 'Taxa' }),
  ] }));
  const antes = localStorage.getItem(CHAVE_ESTADO);
  await carregarCsv(usuario, '02/11/2026;Padaria;-10,00\n02/11/2026;Taxa;-10,00\n02/11/2026;Taxa;-10,00');
  await usuario.click(screen.getByText('Correspondências ambíguas (3)'));
  expect(screen.getByText('Linha 2 — Padaria')).toBeVisible();
  expect(screen.getByText('Linha 3 — Taxa')).toBeVisible();
  expect(screen.getByText('Linha 4 — Taxa')).toBeVisible();
  await usuario.click(importarEConciliar());
  expect(screen.getByText(/Não há lançamentos novos selecionados nem correspondências/)).toBeVisible();
  expect(localStorage.getItem(CHAVE_ESTADO)).toBe(antes);
  expect(store.getSnapshot().historico.passado).toHaveLength(0);
});

it('mantém a prévia e o rascunho intactos se a gravação falhar, e desfaz e refaz o lote e o saldo juntos após tentar novamente', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/importar-ofx', construirEstado({ contas: [conta] }));
  await carregarQfx(usuario, extratoOfx('c', linhaOfx('20261102', 'PAD1', 'Padaria', '-10.00'), '90.00'));
  const erroDeGravacao = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Sem espaço'); });
  try {
    await usuario.click(importarEConciliar());
    expect(screen.getByText(/Não foi possível gravar no navegador/)).toBeVisible();
    expect(screen.getByRole('list', { name: 'Prévia da importação OFX' })).toBeVisible();
    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(lerEstadoSalvo().conciliacoes?.rascunhos).toEqual({});
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
  } finally {
    erroDeGravacao.mockRestore();
  }
  await usuario.click(importarEConciliar());
  expect(conciliar('Padaria')).toBeChecked();
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue('90,00');
  act(() => { expect(store.desfazer().ok).toBe(true); });
  expect(lerEstadoSalvo().importacoes).toEqual([]);
  expect(lerEstadoSalvo().transacoes).toEqual([]);
  expect(screen.getByLabelText('Data do extrato')).toHaveValue('');
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue('');
  act(() => { expect(store.refazer().ok).toBe(true); });
  expect(lerEstadoSalvo().importacoes).toHaveLength(1);
  expect(conciliar('Padaria')).toBeChecked();
  expect(screen.getByLabelText('Data do extrato')).toHaveValue('2026-11-05');
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue('90,00');
});

it('impede desfazer um lote fechado e limpa apenas as marcações do lote depois de reabrir a conciliação', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar-ofx', construirEstado({ contas: [conta], transacoes: [despesa('padaria')] }));
  await carregarQfx(usuario, extratoOfx('c', linhaOfx('20261102', 'PAD1', 'Padaria', '-10.00')
    + linhaOfx('20261103', 'MER1', 'Mercado', '-20.00'), '70.00'));
  await usuario.click(importarEConciliar());
  await usuario.click(screen.getByRole('button', { name: 'Fechar conciliação' }));
  await usuario.click(within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Importar OFX' }));
  await usuario.click(screen.getByRole('button', { name: 'Desfazer importação' }));
  expect(screen.getByText(/Banco: período protegido até 05\/11\/2026/)).toBeVisible();
  expect(lerEstadoSalvo().transacoes).toHaveLength(2);

  await usuario.click(within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Conciliação' }));
  await usuario.click(screen.getByRole('button', { name: 'Reabrir última conciliação' }));
  await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reabrir' }));
  await usuario.click(within(screen.getByRole('navigation', { name: 'Principal' })).getByRole('link', { name: 'Importar OFX' }));
  await usuario.click(screen.getByRole('button', { name: 'Desfazer importação' }));
  const salvo = lerEstadoSalvo();
  expect(salvo.importacoes).toEqual([]);
  expect(salvo.transacoes.map((t) => t.id)).toEqual(['padaria']);
  expect(rascunhoDaConta(salvo, conta.id).marcadas).toEqual(['padaria']);
});

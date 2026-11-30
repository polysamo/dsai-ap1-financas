import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { hojeISO, mesDe, nomeMes, somarMeses } from '../domain/date';
import type { Conta } from '../domain/types';
import { CARTOES_DASHBOARD, CHAVE_DASHBOARD } from '../lib/dashboard';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const outraConta: Conta = { ...banco, id: 'outra', nome: 'Outra conta' };
const cartao: Conta = { ...banco, id: 'cartao', nome: 'Cartão', tipo: 'cartao' };
const descricao = 'Padaria';
const conteudoCsv = 'Data;Descrição;Valor\n02/11/2026;Padaria;-10,00\n';
const conteudoOfx = '<OFX><STMTRS><BANKACCTFROM><BANKID>1<ACCTID>2</BANKACCTFROM>'
  + '<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102<TRNAMT>-10.00<FITID>PAD1<NAME>Padaria</STMTTRN></BANKTRANLIST>'
  + '<LEDGERBAL><BALAMT>90.00<DTASOF>20261105</LEDGERBAL></STMTRS></OFX>';

const formatos = [
  { opcao: 'CSV', tela: 'Importar CSV', campoArquivo: 'Arquivo CSV', previa: 'Prévia da importação', nomeArquivo: 'extrato.csv', conteudo: conteudoCsv, dataExtrato: '', saldoExtrato: '' },
  { opcao: 'OFX/QFX', tela: 'Importar OFX', campoArquivo: 'Arquivo OFX', previa: 'Prévia da importação OFX', nomeArquivo: 'extrato.qfx', conteudo: conteudoOfx, dataExtrato: '2026-11-05', saldoExtrato: '90,00' },
] as const;

const atalho = () => screen.getByRole('button', { name: 'Importar extrato' });
const formato = (name: string) => within(screen.getByRole('menu', { name: 'Formato do extrato' })).getByRole('menuitem', { name });

it.each(formatos)('vai do Dashboard à conferência de $opcao na conta escolhida, gravando só após a prévia', async (caso) => {
  const usuario = userEvent.setup();
  const estado = construirEstado({ contas: [outraConta, banco] });
  const { store } = renderizarApp('/', estado);
  const antes = store.getSnapshot();

  await usuario.click(atalho());
  await usuario.click(formato(caso.opcao));

  expect(screen.getByRole('heading', { level: 1, name: caso.tela })).toBeVisible();
  expect(store.getSnapshot()).toBe(antes);
  const destino = screen.getByLabelText('Conta de destino');
  expect(destino).toHaveValue(outraConta.id);
  await usuario.selectOptions(destino, banco.id);
  await usuario.upload(screen.getByLabelText(caso.campoArquivo), new File([caso.conteudo], caso.nomeArquivo));

  const previa = await screen.findByRole('list', { name: caso.previa });
  expect(within(previa).getByText(descricao)).toBeVisible();
  expect(store.getSnapshot()).toBe(antes);
  expect(screen.getByRole('button', { name: 'Importar 1 transação' })).toBeEnabled();
  await usuario.click(screen.getByRole('button', { name: 'Importar e conciliar' }));

  expect(screen.getByRole('heading', { level: 1, name: 'Conciliação' })).toBeVisible();
  expect(screen.getByLabelText('Conta', { exact: true })).toHaveValue(banco.id);
  expect(screen.getByLabelText('Data do extrato')).toHaveValue(caso.dataExtrato);
  expect(screen.getByLabelText('Saldo do extrato')).toHaveValue(caso.saldoExtrato);
  expect(screen.getByRole('checkbox', { name: 'Conciliar Padaria' })).toBeChecked();
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes).toMatchObject([{ contaId: banco.id, descricao, valor: 1000 }]);
  expect(salvo.conciliacoes?.rascunhos[banco.id]?.marcadas).toEqual([salvo.transacoes[0].id]);
  expect(salvo.conciliacoes?.fechadas).toEqual([]);
});

it.each([
  { opcao: 'CSV', tela: 'Importar CSV', contas: [], acao: 'button' },
  { opcao: 'OFX/QFX', tela: 'Importar OFX', contas: [{ ...banco, arquivada: true }], acao: 'link' },
] as const)('leva à orientação para criar uma conta em $opcao quando nenhuma está ativa', async ({ opcao, tela, contas, acao }) => {
  const usuario = userEvent.setup();
  renderizarApp('/', construirEstado({ contas: [...contas] }));

  await usuario.click(atalho());
  await usuario.click(formato(opcao));

  expect(screen.getByRole('heading', { level: 1, name: tela })).toBeVisible();
  expect(screen.getByText('Nenhuma conta para receber a importação')).toBeVisible();
  expect(screen.getByRole(acao, { name: 'Criar uma conta' })).toBeVisible();
  expect(screen.queryByLabelText('Conta de destino')).not.toBeInTheDocument();
});

it('permite escolher o formato por teclado e importar para cartão com todos os cartões do Dashboard ocultos', async () => {
  const usuario = userEvent.setup();
  const ids = CARTOES_DASHBOARD.map(({ id }) => id);
  const mesAnterior = somarMeses(mesDe(hojeISO()), -1);
  localStorage.setItem(CHAVE_DASHBOARD, JSON.stringify({ ordem: ids, ocultos: ids }));
  renderizarApp(`/?mes=${mesAnterior}`, construirEstado({ contas: [cartao] }));

  expect(screen.getByText(/Todos os cartões estão ocultos/)).toBeVisible();
  expect(within(screen.getByRole('group', { name: 'Mês' })).getByText(nomeMes(mesAnterior))).toBeVisible();
  atalho().focus();
  await usuario.keyboard('{Enter}');
  expect(formato('CSV')).toHaveFocus();
  await usuario.keyboard('{ArrowDown}');
  expect(formato('OFX/QFX')).toHaveFocus();
  await usuario.keyboard('{Escape}');
  expect(screen.queryByRole('menu', { name: 'Formato do extrato' })).not.toBeInTheDocument();
  expect(atalho()).toHaveFocus();
  await usuario.keyboard('{Enter}{Enter}');

  expect(screen.getByRole('heading', { level: 1, name: 'Importar CSV' })).toBeVisible();
  await usuario.upload(screen.getByLabelText('Arquivo CSV'), new File([conteudoCsv], 'extrato.csv'));
  await screen.findByRole('list', { name: 'Prévia da importação' });
  expect(screen.queryByRole('button', { name: 'Importar e conciliar' })).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));

  expect(screen.getByText(/Importação concluída/)).toBeVisible();
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes).toMatchObject([{ contaId: cartao.id, descricao, valor: 1000 }]);
  expect(salvo.conciliacoes).toEqual({ fechadas: [], rascunhos: {} });
});

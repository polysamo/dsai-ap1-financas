import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ok, type Conta, type Transacao } from '../domain/types';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const configuracao = { diaFechamento: 20, diaVencimento: 27, limite: 100_000 };
const cartao: Conta = { id: 'cartao', nome: 'Cartão da casa', tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 0, cartao: configuracao };
const outro: Conta = { ...cartao, id: 'outro', nome: 'Outro cartão' };
const corrente: Conta = { id: 'corrente', nome: 'Banco', tipo: 'corrente', saldoInicial: 100_000, arquivada: false, criadaEm: 0 };
const rota = '/cartoes?cartao=cartao&mes=2026-10';

function compra(id: string, data: string, valor: number, descricao: string, parcial: Partial<Transacao> = {}): Transacao {
  return { id, data, valor, descricao, contaId: cartao.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', criadaEm: 1, ...parcial };
}

const painel = () => within(screen.getByRole('region', { name: 'Conferência da fatura' }));
const grupo = (nome: string) => within(painel().getByRole('region', { name: nome }));
const linha = (nome: string, indice: number) => within(grupo(nome).getByRole('listitem', { name: `Linha ${indice}` }));

async function abrir(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: 'Conferir CSV' }));
}

async function carregar(usuario: ReturnType<typeof userEvent.setup>, corpo: string, cabecalho = 'Data;Descrição;Valor', esperaErro = false) {
  await usuario.upload(painel().getByLabelText('Arquivo CSV'), new File([`${cabecalho}\n${corpo}\n`], 'fatura.csv', { type: 'text/csv' }));
  if (esperaErro) await painel().findByRole('alert');
  else await painel().findByRole('group', { name: 'Totais da conferência' });
}

async function abrirCandidatos(usuario: ReturnType<typeof userEvent.setup>, indice: number) {
  const item = linha('Ambíguos', indice);
  await usuario.click(item.getByRole('button', { name: 'Vincular lançamento' }));
  return item.getByRole('combobox', { name: `Lançamento para a linha ${indice}` });
}

function esperarTotais(csv: string, app: string, diferenca: string) {
  const totais = within(painel().getByRole('group', { name: 'Totais da conferência' }));
  expect(totais.getAllByRole('definition')).toHaveLength(3);
  expect(totais.getAllByRole('definition').map((valor) => valor.textContent)).toEqual([csv, app, diferenca]);
}

it('usa os limites reais do ciclo e não vincula lançamentos de outro cartão ou mês', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [cartao, outro], transacoes: [
    compra('inicio', '2026-09-21', 1000, 'Café  da Casa'),
    compra('fim', '2026-10-20', 2000, 'Fechamento'),
    compra('anterior', '2026-09-20', 3000, 'Ciclo anterior'),
    compra('seguinte', '2026-10-21', 4000, 'Ciclo seguinte'),
    compra('outro', '2026-10-06', 5000, 'Outro cartão', { contaId: outro.id }),
    compra('app', '2026-10-10', 6000, 'Só no app'),
  ] }));
  const antes = store.getSnapshot();
  await abrir(usuario);
  await carregar(usuario, [
    '21/09/2026;CAFE da casa;10,00', '20/10/2026;Fechamento;20,00',
    '20/09/2026;Ciclo anterior;30,00', '21/10/2026;Ciclo seguinte;40,00',
    '06/10/2026;Outro cartão;50,00',
  ].join('\n'));

  expect(painel().getByText(/21\/09\/2026 a 20\/10\/2026/)).toBeVisible();
  expect(linha('Conferidos', 2).getByText(/Correspondência automática/)).toBeVisible();
  expect(linha('Conferidos', 3).getByText(/Correspondência automática/)).toBeVisible();
  expect(linha('Ausentes', 4).getByText(/Data fora do ciclo/)).toBeVisible();
  expect(linha('Ausentes', 5).getByText(/Data fora do ciclo/)).toBeVisible();
  expect(linha('Ausentes', 6).getByText('Outro cartão')).toBeVisible();
  const semVinculo = grupo('Lançamentos do app sem vínculo');
  expect(semVinculo.getAllByRole('listitem')).toHaveLength(1);
  expect(semVinculo.getByRole('listitem')).toHaveTextContent('Só no app');
  expect(semVinculo.getByText('Sem correspondência no CSV')).toBeVisible();
  expect(store.getSnapshot()).toBe(antes);
});

it('interpreta sinal invertido, mantém erros de leitura visíveis e exclui pagamentos e totalizadores dos totais', async () => {
  const usuario = userEvent.setup();
  renderizarApp(rota, construirEstado({ contas: [cartao], transacoes: [
    compra('c', '2026-10-03', 10000, 'Mercado'),
    compra('e', '2026-10-04', 1500, 'Crédito', { tipo: 'receita', categoriaId: 'cat-outros-receita' }),
  ] }));
  await abrir(usuario);
  await carregar(usuario, [
    '2026-10-03;Mercado;(100,00)', '2026-10-04;Crédito;+15,00', '2026-10-07;Pagamento;-85,00',
    '2026-02-30;Data inválida;32,00', ';Totalizador;85,00',
  ].join('\n'));

  expect(painel().getByLabelText('Formato da data')).toHaveValue('aaaa-mm-dd');
  await usuario.selectOptions(painel().getByLabelText('Sinal das compras'), 'negativo');
  expect(linha('Conferidos', 2).getByText(/Compra/)).toHaveTextContent('R$ 100,00');
  expect(linha('Conferidos', 3).getByText(/Estorno/)).toHaveTextContent('-R$ 15,00');
  expect(linha('Linhas inválidas', 5).getByText('Data inválida para o formato escolhido')).toBeVisible();
  await usuario.click(linha('Ausentes', 4).getByRole('button', { name: 'Excluir da conferência' }));
  await usuario.click(linha('Linhas inválidas', 6).getByRole('button', { name: 'Excluir da conferência' }));
  expect(grupo('Linhas excluídas').getAllByRole('listitem')).toHaveLength(2);
  esperarTotais('R$ 85,00', 'R$ 85,00', 'R$ 0,00');
  await usuario.click(linha('Linhas excluídas', 4).getByRole('button', { name: 'Reincluir linha' }));
  expect(linha('Ausentes', 4).getByText('Pagamento')).toBeVisible();
});

it('mapeia crédito e débito e exige número e total compatíveis para conferir uma parcela automaticamente', async () => {
  const usuario = userEvent.setup();
  renderizarApp(rota, construirEstado({ contas: [cartao], transacoes: [
    compra('parcela', '2026-10-06', 5000, 'Notebook (2/4)', { parcela: { grupoId: 'grupo', numero: 2, total: 4 } }),
    compra('estorno', '2026-10-08', 3000, 'Estorno', { tipo: 'receita', categoriaId: 'cat-outros-receita' }),
  ] }));
  await abrir(usuario);
  await carregar(usuario,
    '06/10/2026;Notebook;;50,00;2;4\n08/10/2026;Estorno;30,00;;;\n06/10/2026;Notebook;;50,00;3;4\n07/10/2026;Movimento incoerente;10,00;15,00;;',
    'Data;Descrição;Crédito;Débito;Número;Total',
  );

  expect(painel().queryByLabelText('Sinal das compras')).not.toBeInTheDocument();
  await usuario.selectOptions(painel().getByLabelText('Coluna do número da parcela'), '4');
  expect(painel().getByRole('alert')).toHaveTextContent('Selecione as duas colunas de parcela');
  await usuario.selectOptions(painel().getByLabelText('Coluna do total de parcelas'), '5');
  expect(linha('Conferidos', 2).getByText(/Correspondência automática.*Parcela 2\/4/)).toBeVisible();
  expect(linha('Conferidos', 3).getByText(/Correspondência automática/)).toBeVisible();
  expect(linha('Ausentes', 4).getByText(/Parcela 3\/4/)).toBeVisible();
  expect(linha('Linhas inválidas', 5).getByText('Crédito e débito preenchidos na mesma linha')).toBeVisible();
});

it('trata repetição dos dois lados, restringe a um vínculo por lançamento e invalida o vínculo se o valor mudar', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [cartao], transacoes: [
    compra('a', '2026-10-09', 2000, 'Mercado'), compra('b', '2026-10-09', 2000, 'Mercado', { categoriaId: 'cat-educacao' }),
  ] }));
  const antes = store.getSnapshot();
  await abrir(usuario);
  await carregar(usuario, [
    '09/10/2026;Mercado;20,00', '10/10/2026;Nome da administradora;20,00',
    '11/10/2026;Sem lançamento;30,00', '11/10/2026;Sem lançamento;30,00',
  ].join('\n'));

  expect(grupo('Conferidos').getByRole('heading')).toHaveTextContent('(0)');
  expect(linha('Ambíguos', 4).getByText('Há linhas idênticas no arquivo.')).toBeVisible();
  expect(linha('Ambíguos', 5).queryByRole('button', { name: 'Cadastrar compra' })).not.toBeInTheDocument();
  const candidatos = await abrirCandidatos(usuario, 2);
  expect(within(candidatos).getAllByRole('option')).toHaveLength(3);
  await usuario.selectOptions(candidatos, 'a');
  expect(linha('Conferidos', 2).getByText(/Vínculo manual/)).toBeVisible();
  const diferenca = await abrirCandidatos(usuario, 3);
  expect(within(diferenca).getAllByRole('option').map((opcao) => (opcao as HTMLOptionElement).value)).toEqual(['', 'b']);
  expect(within(diferenca).getByRole('option', { name: /Mercado.*09\/10\/2026/ })).toBeVisible();
  await usuario.click(linha('Conferidos', 2).getByRole('button', { name: 'Desfazer vínculo' }));
  await usuario.click(linha('Ambíguos', 4).getByRole('button', { name: 'Marcar como ausente no app' }));
  expect(linha('Ausentes', 4).getByRole('button', { name: 'Cadastrar compra' })).toBeVisible();
  expect(linha('Ambíguos', 5).getByText('Há linhas idênticas no arquivo.')).toBeVisible();
  await usuario.selectOptions(await abrirCandidatos(usuario, 3), 'a');
  expect(store.getSnapshot()).toBe(antes);

  const mudarValor = (valor: number) => act(() => {
    store.aplicar((estado) => ok({ ...estado, transacoes: estado.transacoes.map((t) => t.id === 'a' ? { ...t, valor } : t) }));
  });
  mudarValor(2100);
  expect(linha('Ambíguos', 3).getByText('Há lançamento com o mesmo tipo e valor.')).toBeVisible();
  mudarValor(2000);
  expect(linha('Ambíguos', 3).getByText('Há lançamento com o mesmo tipo e valor.')).toBeVisible();
});

it('valida a data de uma parcela fora do ciclo e preserva a revisão se a gravação falhar', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [cartao] }));
  const antes = store.getSnapshot();
  await abrir(usuario);
  await carregar(usuario, '12/08/2026;Notebook (3/6);50,00');
  expect(linha('Ausentes', 2).getByText(/12\/08\/2026.*Data fora do ciclo/)).toBeVisible();
  await usuario.click(linha('Ausentes', 2).getByRole('button', { name: 'Cadastrar compra' }));
  const formulario = within(painel().getByRole('form', { name: 'Cadastrar compra da linha 2' }));
  expect(formulario.getByText('Notebook (3/6)')).toBeVisible();
  expect(formulario.getByLabelText('Data do lançamento')).toHaveValue('');
  fireEvent.change(formulario.getByLabelText('Data do lançamento'), { target: { value: '2026-09-20' } });
  await usuario.click(formulario.getByRole('button', { name: 'Confirmar compra' }));
  expect(formulario.getByText('Informe uma data dentro do ciclo da fatura.')).toBeVisible();
  fireEvent.change(formulario.getByLabelText('Data do lançamento'), { target: { value: '2026-10-20' } });
  await usuario.click(formulario.getByRole('button', { name: 'Confirmar compra' }));
  expect(formulario.getByText('Selecione uma categoria.')).toBeVisible();

  await usuario.selectOptions(formulario.getByLabelText('Categoria da compra'), 'cat-educacao');
  const falhar = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Sem espaço'); });
  try {
    await usuario.click(formulario.getByRole('button', { name: 'Confirmar compra' }));
    expect(formulario.getByRole('alert')).toHaveTextContent('Não foi possível gravar');
    expect(store.getSnapshot()).toBe(antes);
    expect(lerEstadoSalvo().transacoes).toEqual([]);
  } finally {
    falhar.mockRestore();
  }

  await usuario.click(formulario.getByRole('button', { name: 'Confirmar compra' }));
  const transacoes = lerEstadoSalvo().transacoes;
  expect(transacoes).toHaveLength(1);
  expect(transacoes[0]).toMatchObject({ contaId: cartao.id, valor: 5000, descricao: 'Notebook (3/6)', data: '2026-10-20', categoriaId: 'cat-educacao' });
  expect(transacoes[0]).not.toHaveProperty('parcela');
  expect(linha('Conferidos', 2).getByText(/Vínculo manual/)).toBeVisible();

  await carregar(usuario, '12/08/2026;Notebook (3/6);50,00');
  expect(painel().getByText(/arquivo mudou e as escolhas manuais foram descartadas/)).toBeVisible();
  const candidatos = await abrirCandidatos(usuario, 2);
  expect(within(candidatos).getByRole('option', { name: /Notebook.*20\/10\/2026.*Parcela 3\/6/ })).toBeVisible();
  expect(lerEstadoSalvo().transacoes).toEqual(transacoes);
});

it('leva a fatura de R$ 220,00 ao pagamento explícito e conserva os totais conferidos após pagamento parcial', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [corrente, cartao], transacoes: [
    compra('compra', '2026-10-03', 20000, 'Mercado'),
    compra('estorno', '2026-10-04', 3000, 'Estorno', { tipo: 'receita', categoriaId: 'cat-outros-receita' }),
  ] }));
  await abrir(usuario);
  const corpo = '03/10/2026;Mercado;200,00\n04/10/2026;Estorno;-30,00\n05/10/2026;Notebook (2/4);50,00';
  await carregar(usuario, corpo);
  esperarTotais('R$ 220,00', 'R$ 170,00', 'R$ 50,00');
  await usuario.click(linha('Ausentes', 4).getByRole('button', { name: 'Cadastrar compra' }));
  await usuario.selectOptions(painel().getByLabelText('Categoria da compra'), 'cat-educacao');
  await usuario.click(painel().getByRole('button', { name: 'Confirmar compra' }));
  esperarTotais('R$ 220,00', 'R$ 220,00', 'R$ 0,00');

  await usuario.click(screen.getByRole('button', { name: 'Encerrar conferência' }));
  expect(screen.queryByRole('region', { name: 'Conferência da fatura' })).not.toBeInTheDocument();
  await abrir(usuario);
  await carregar(usuario, corpo);
  expect(linha('Conferidos', 4).getByText(/Correspondência automática.*Parcela 2\/4/)).toBeVisible();
  await usuario.click(painel().getByRole('button', { name: 'Pagar fatura' }));
  const dialogo = within(await screen.findByRole('dialog', { name: 'Pagar fatura' }));
  expect(dialogo.queryByText(/a conferência ainda tem pendências/i)).not.toBeInTheDocument();
  expect(store.getSnapshot().estado.pagamentosFatura).toEqual([]);
  const valor = dialogo.getByLabelText('Valor do pagamento');
  expect(valor).toHaveValue('220,00');
  await usuario.clear(valor);
  await usuario.type(valor, '221,00');
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar pagamento' }));
  expect(dialogo.getByText('O valor é maior que o restante da fatura.')).toBeVisible();
  expect(store.getSnapshot().estado.pagamentosFatura).toEqual([]);
  await usuario.clear(valor);
  await usuario.type(valor, '100,00');
  await usuario.click(dialogo.getByRole('button', { name: 'Registrar pagamento' }));

  expect(lerEstadoSalvo().pagamentosFatura).toEqual([expect.objectContaining({ contaCartaoId: cartao.id, mesFatura: '2026-10', valor: 10000, contaOrigemId: corrente.id })]);
  expect(lerEstadoSalvo().transacoes).toHaveLength(3);
  expect(screen.getByTestId('fatura-restante')).toHaveTextContent('R$ 120,00');
  esperarTotais('R$ 220,00', 'R$ 220,00', 'R$ 0,00');
});

it('avisa sobre pendências mesmo com totais iguais e reinicia escolhas ao mudar sinal, ciclo ou cartão', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [cartao, outro, corrente], transacoes: [
    compra('loja', '2026-10-09', 5000, 'Nome cadastrado'),
  ] }));
  const antes = store.getSnapshot();
  await abrir(usuario);
  await carregar(usuario, '08/10/2026;Nome na fatura;50,00');
  esperarTotais('R$ 50,00', 'R$ 50,00', 'R$ 0,00');
  await usuario.click(painel().getByRole('button', { name: 'Pagar fatura' }));
  const dialogo = within(await screen.findByRole('dialog', { name: 'Pagar fatura' }));
  expect(dialogo.getByText(/conferência ainda tem pendências/)).toBeVisible();
  await usuario.click(dialogo.getByRole('button', { name: 'Fechar' }));

  await usuario.selectOptions(await abrirCandidatos(usuario, 2), 'loja');
  await usuario.selectOptions(painel().getByLabelText('Sinal das compras'), 'negativo');
  expect(painel().getByText(/mapeamento mudou e as escolhas manuais foram descartadas/)).toBeVisible();
  expect(linha('Ausentes', 2).getByText(/Estorno/)).toBeVisible();
  await usuario.selectOptions(painel().getByLabelText('Sinal das compras'), 'positivo');
  await usuario.selectOptions(await abrirCandidatos(usuario, 2), 'loja');
  await usuario.click(screen.getByRole('button', { name: 'Próxima fatura' }));
  expect(painel().getByText(/cartão ou ciclo mudou/)).toBeVisible();
  expect(painel().queryByText(/Arquivo: fatura.csv/)).not.toBeInTheDocument();

  await carregar(usuario, '08/11/2026;Compra;50,00');
  await usuario.click(linha('Ausentes', 2).getByRole('button', { name: 'Excluir da conferência' }));
  await usuario.selectOptions(screen.getByLabelText('Cartão'), outro.id);
  expect(painel().getByText(/cartão ou ciclo mudou/)).toBeVisible();
  expect(painel().getByText(outro.nome)).toBeVisible();
  expect(painel().queryByText(/Arquivo: fatura.csv/)).not.toBeInTheDocument();
  expect(store.getSnapshot()).toBe(antes);
});

it('informa um erro de arquivo incompleto e permite carregar outro CSV sem registrar movimentos', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp(rota, construirEstado({ contas: [cartao] }));
  const antes = store.getSnapshot();
  await abrir(usuario);
  await carregar(usuario, '08/10/2026;"Descrição sem fechamento;50,00', undefined, true);
  expect(await painel().findByRole('alert')).toHaveTextContent('aspas sem fechamento');
  await carregar(usuario, '08/10/2026;50,00', 'Data;Valor', true);
  expect(await painel().findByRole('alert')).toHaveTextContent('coluna diferente para cada campo');
  await carregar(usuario, '08/10/2026,Loja,50.00', 'Data,Descrição,Valor');
  expect(linha('Ausentes', 2).getByText('Loja')).toBeVisible();
  expect(painel().queryByRole('alert')).not.toBeInTheDocument();
  expect(store.getSnapshot()).toBe(antes);
});

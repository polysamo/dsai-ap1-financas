import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Agendamento, Conta, Transacao } from '../domain/types';
import { CHAVE_ESTADO } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const conta: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const outraConta: Conta = { ...conta, id: 'outra', nome: 'Outra conta', criadaEm: 2 };
type Usuario = ReturnType<typeof userEvent.setup>;

function despesa(id: string, campos: Partial<Transacao> = {}): Transacao {
  return {
    id, contaId: conta.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 1000,
    data: '2026-11-03', descricao: 'Padaria', criadaEm: 1, ...campos,
  };
}

async function carregarCsv(usuario: Usuario, linhas: string, cabecalho = 'Data;Descrição;Valor') {
  const arquivo = new File([`${cabecalho}\n${linhas}\n`], 'extrato.csv', { type: 'text/csv' });
  await usuario.upload(screen.getByLabelText('Arquivo CSV'), arquivo);
  await screen.findByRole('list', { name: 'Prévia da importação' });
}

const selecao = (linha: number) => screen.getByRole('checkbox', { name: `Importar linha ${linha}` });
const estado = (linha: number) => screen.getByTestId(`estado-linha-${linha}`);
const categoria = (linha: number) => screen.getByLabelText(`Categoria da linha ${linha}`);
const agendamentoParaLinha = (linha: number) => screen.getByLabelText(`Agendamento para a linha ${linha}`);
const desfazer = (linha: number) => screen.getByRole('button', { name: `Desfazer correção da linha ${linha}` });

async function abrirEditor(usuario: Usuario, linha: number) {
  await usuario.click(screen.getByRole('button', { name: `Editar linha ${linha}` }));
  return within(screen.getByRole('form', { name: `Corrigir linha ${linha}` }));
}

async function corrigir(usuario: Usuario, linha: number, campos: Partial<Record<'Data' | 'Descrição' | 'Valor', string>>) {
  const editor = await abrirEditor(usuario, linha);
  for (const [nome, valor] of Object.entries(campos)) {
    const campo = editor.getByRole('textbox', { name: nome });
    await usuario.clear(campo);
    if (valor) await usuario.type(campo, valor);
  }
  await usuario.click(editor.getByRole('button', { name: 'Aplicar correção' }));
}

it('repara data e valor em etapas e grava somente a linha válida com os dados corrigidos', async () => {
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/importar', construirEstado({ contas: [conta] }));
  const antes = store.getSnapshot();
  await carregarCsv(usuario, ';Transferência recebida;valor quebrado');
  expect(estado(2)).toHaveTextContent(/Data ausente.*Valor inválido/);
  expect(selecao(2)).toBeDisabled();

  const editor = await abrirEditor(usuario, 2);
  expect(editor.getByText('Dados do arquivo')).toBeVisible();
  expect(editor.getByText('valor quebrado')).toBeVisible();
  expect(editor.getByRole('textbox', { name: 'Data' })).toHaveAccessibleDescription('Formato dd/mm/aaaa');
  await usuario.click(editor.getByRole('button', { name: 'Cancelar edição' }));

  await corrigir(usuario, 2, { Data: '31/11/2026' });
  expect(estado(2)).toHaveTextContent(/Data inválida.*Valor inválido/);
  await corrigir(usuario, 2, { Data: '03/11/2026' });
  expect(estado(2)).toHaveTextContent('Erro: Valor inválido');
  expect(screen.getByTestId('contadores')).toHaveTextContent('0 a importar · 0 ignoradas · 1 com erro');

  await corrigir(usuario, 2, { Valor: '0' });
  expect(estado(2)).toHaveTextContent('Erro: Valor zero');
  await corrigir(usuario, 2, { Valor: '1.234,56', Descrição: 'x'.repeat(101) });
  expect(estado(2)).toHaveTextContent('A descrição deve ter no máximo 100 caracteres');
  expect(selecao(2)).toBeDisabled();
  await corrigir(usuario, 2, { Descrição: '' });
  expect(estado(2)).toHaveTextContent('Pronta');
  expect(selecao(2)).toBeChecked();
  expect(categoria(2)).toHaveValue('cat-outros-receita');
  expect(screen.getByTestId('contadores')).toHaveTextContent('1 a importar · 0 ignoradas · 0 com erro');
  expect(store.getSnapshot()).toBe(antes);

  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes).toHaveLength(1);
  expect(salvo.transacoes[0]).toMatchObject({
    contaId: conta.id, data: '2026-11-03', descricao: '', tipo: 'receita', valor: 123456, categoriaId: 'cat-outros-receita',
  });
  expect(salvo.importacoes[0].transacaoIds).toEqual([salvo.transacoes[0].id]);
});

it('substitui crédito e débito conflitantes por um valor com sinal e atualiza a categoria e as tags', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar', construirEstado({ contas: [conta], regras: [
    { id: 'alimentacao', padrao: 'reembolso', modo: 'igual', tipo: 'despesa', categoriaId: 'cat-alimentacao', tags: ['compra'], ativa: true },
    { id: 'salario', padrao: 'reembolso', modo: 'igual', tipo: 'receita', categoriaId: 'cat-salario', tags: ['recebido'], ativa: true },
  ] }));
  await carregarCsv(usuario, '03/11/2026;Estorno;7,00;8,00', 'Data;Descrição;Crédito;Débito');
  expect(estado(2)).toHaveTextContent('Crédito e débito preenchidos na mesma linha');
  const editor = await abrirEditor(usuario, 2);
  expect(editor.getByText('7,00')).toBeVisible();
  expect(editor.getByText('8,00')).toBeVisible();
  await usuario.click(editor.getByRole('button', { name: 'Cancelar edição' }));
  await corrigir(usuario, 2, { Valor: '(5,25)' });
  expect(categoria(2)).toHaveValue('cat-outros-despesa');

  await usuario.selectOptions(categoria(2), 'cat-saude');
  await corrigir(usuario, 2, { Descrição: 'Reembolso' });
  expect(categoria(2)).toHaveValue('cat-saude');
  expect(screen.getByTestId('tags-linha-2')).toHaveTextContent('Tags: compra');
  await corrigir(usuario, 2, { Valor: '5.25' });
  expect(categoria(2)).toHaveValue('cat-salario');
  expect(screen.getByTestId('tags-linha-2')).toHaveTextContent('Tags: recebido');

  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  expect(lerEstadoSalvo().transacoes).toMatchObject([
    { descricao: 'Reembolso', valor: 525, tipo: 'receita', categoriaId: 'cat-salario', tags: ['recebido'] },
  ]);
});

it('restaura a linha original, inclusive erros de origem, e mantém a correção da outra linha', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar', construirEstado({ contas: [conta] }));
  await carregarCsv(usuario, '99/11/2026;Texto antigo;abc\n03/11/2026;Outro;-7,00');
  await corrigir(usuario, 2, { Data: '04/11/2026', Descrição: 'Corrigido', Valor: '-5,00' });
  await corrigir(usuario, 3, { Descrição: 'Mantém esta correção' });
  expect(screen.getByTestId('contadores')).toHaveTextContent('2 a importar');
  const editor = await abrirEditor(usuario, 3);
  await usuario.clear(editor.getByRole('textbox', { name: 'Descrição' }));
  await usuario.type(editor.getByRole('textbox', { name: 'Descrição' }), 'Abandonar esta edição');
  await usuario.click(editor.getByRole('button', { name: 'Cancelar edição' }));

  await usuario.click(desfazer(2));
  expect(estado(2)).toHaveTextContent(/Data inválida.*Valor inválido/);
  expect(selecao(2)).toBeDisabled();
  expect(screen.getByText('Texto antigo')).toBeVisible();
  expect(screen.queryByText('Corrigido')).not.toBeInTheDocument();
  const restaurado = await abrirEditor(usuario, 2);
  expect(restaurado.getByRole('textbox', { name: 'Data' })).toHaveValue('99/11/2026');
  expect(restaurado.getByRole('textbox', { name: 'Valor' })).toHaveValue('abc');
  expect(desfazer(3)).toBeVisible();
  expect(screen.getByTestId('contadores')).toHaveTextContent('1 a importar · 0 ignoradas · 1 com erro');

  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  expect(lerEstadoSalvo().transacoes).toMatchObject([{ descricao: 'Mantém esta correção', valor: 700 }]);
});

it('exige nova seleção quando a correção encontra outra duplicata e respeita a desmarcação explícita', async () => {
  const usuario = userEvent.setup();
  const transacoes = [despesa('padaria-10'), despesa('padaria-20', { valor: 2000 })];
  renderizarApp('/importar', construirEstado({ contas: [conta], transacoes }));
  await carregarCsv(usuario, '03/11/2026;Cupom;-10,00\n03/11/2026;Outro;-1,00');

  expect(selecao(2)).toBeChecked();
  await corrigir(usuario, 2, { Descrição: 'PADÁRIA' });
  expect(estado(2)).toHaveTextContent('Possível duplicata');
  expect(selecao(2)).not.toBeChecked();
  expect(screen.getByTestId('contadores')).toHaveTextContent('1 a importar · 1 ignoradas');
  await usuario.click(selecao(2));
  await corrigir(usuario, 2, { Valor: '-20,00' });
  expect(estado(2)).toHaveTextContent('Possível duplicata');
  expect(selecao(2)).not.toBeChecked();

  await corrigir(usuario, 2, { Valor: '-9,00' });
  expect(estado(2)).toHaveTextContent('Pronta');
  expect(selecao(2)).toBeChecked();
  await usuario.click(selecao(2));
  await usuario.click(desfazer(2));
  expect(estado(2)).toHaveTextContent('Pronta');
  expect(selecao(2)).not.toBeChecked();
  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  expect(lerEstadoSalvo().transacoes.map((t) => t.descricao)).toEqual(['Padaria', 'Padaria', 'Outro']);
});

it('reavalia o corte inclusivo, mantém as correções após recusa e usa os novos pares na conciliação', async () => {
  const usuario = userEvent.setup();
  const protegida = despesa('padaria', { data: '2026-11-02' });
  const jaRegistrada = despesa('farmacia', { data: '2026-11-04', descricao: 'Farmácia', valor: 500 });
  const fechamento = { id: 'fechado', contaId: conta.id, data: '2026-11-02', saldoExtrato: 9000, transacaoIds: [protegida.id], ajuste: 0, criadaEm: 1 };
  const { store } = renderizarApp('/importar', construirEstado({
    contas: [conta], transacoes: [protegida, jaRegistrada], conciliacoes: { fechadas: [fechamento], rascunhos: {} },
  }));
  const antes = store.getSnapshot();
  const salvoAntes = lerEstadoSalvo();
  const conciliar = () => screen.getByRole('button', { name: 'Importar e conciliar' });

  await carregarCsv(usuario, '03/11/2026;Padaria;-10,00\n01/11/2026;Mercad;5,00\n04/11/2026;Descrição errada;-5,00');
  expect(estado(3)).toHaveTextContent('Período protegido');
  await corrigir(usuario, 2, { Data: '02/11/2026' });
  expect(estado(2)).toHaveTextContent('Possível duplicata');
  expect(selecao(2)).not.toBeChecked();
  await usuario.click(selecao(2));
  expect(estado(2)).toHaveTextContent('Período protegido');
  expect(within(selecao(2).closest('li')!).getByText('Possível duplicata')).toBeVisible();

  await corrigir(usuario, 3, { Data: '03/11/2026', Descrição: 'Mercado', Valor: '-2,50' });
  expect(estado(3)).toHaveTextContent('Pronta');
  await corrigir(usuario, 4, { Descrição: 'Farmácia' });
  expect(selecao(4)).not.toBeChecked();
  await usuario.click(conciliar());
  expect(screen.getByRole('alert')).toHaveTextContent(/período protegido até 02\/11\/2026/);
  expect(store.getSnapshot()).toBe(antes);
  expect(lerEstadoSalvo()).toEqual(salvoAntes);

  await usuario.click(selecao(2));
  const setItem = Storage.prototype.setItem;
  const impedir = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave, valor) {
    if (chave === CHAVE_ESTADO) throw new Error('Sem espaço');
    setItem.call(this, chave, valor);
  });
  try {
    await usuario.click(conciliar());
    expect(screen.getByRole('alert')).toHaveTextContent(/Não foi possível gravar no navegador/);
    expect(desfazer(3)).toBeVisible();
    expect(estado(4)).toHaveTextContent('Possível duplicata');
    expect(store.getSnapshot()).toBe(antes);
    expect(lerEstadoSalvo()).toEqual(salvoAntes);
  } finally {
    impedir.mockRestore();
  }

  await usuario.click(conciliar());
  const salvo = lerEstadoSalvo();
  const mercado = salvo.transacoes[2];
  expect(salvo.transacoes).toHaveLength(3);
  expect(mercado).toMatchObject({ descricao: 'Mercado', tipo: 'despesa', data: '2026-11-03', valor: 250 });
  expect(salvo.importacoes[0].transacaoIds).toEqual([mercado.id]);
  expect(salvo.conciliacoes?.rascunhos.banco.marcadas).toEqual([jaRegistrada.id, mercado.id]);
  expect(salvo.conciliacoes?.fechadas).toEqual([fechamento]);
});

it('remove apenas o vínculo corrigido quando o par muda ou perde elegibilidade e não o restaura ao desfazer', async () => {
  const usuario = userEvent.setup();
  const primeira: Agendamento = {
    id: 'primeira', descricao: 'Primeira conta', contaId: conta.id, categoriaId: 'cat-alimentacao',
    tipo: 'despesa', valor: 1000, vencimento: '2026-11-03', criadoEm: 1,
  };
  const segunda: Agendamento = { ...primeira, id: 'segunda', descricao: 'Segunda conta' };
  renderizarApp('/importar', construirEstado({
    contas: [conta], agenda: [primeira, segunda],
    transacoes: [despesa('padaria'), despesa('farmacia', { descricao: 'Farmácia' })],
  }));
  await carregarCsv(usuario, '03/11/2026;Padaria;-10,00\n04/11/2026;Débito livre;-10,00');
  await usuario.selectOptions(agendamentoParaLinha(2), primeira.id);
  await usuario.selectOptions(agendamentoParaLinha(3), segunda.id);

  await corrigir(usuario, 2, { Descrição: 'Farmácia' });
  expect(agendamentoParaLinha(2)).toHaveValue('');
  expect(agendamentoParaLinha(3)).toHaveValue(segunda.id);
  await usuario.click(desfazer(2));
  expect(agendamentoParaLinha(2)).toHaveValue('');

  await usuario.selectOptions(agendamentoParaLinha(2), primeira.id);
  await corrigir(usuario, 2, { Valor: '-12,00' });
  expect(screen.queryByLabelText('Agendamento para a linha 2')).not.toBeInTheDocument();
  await usuario.click(desfazer(2));
  expect(agendamentoParaLinha(2)).toHaveValue('');
  expect(lerEstadoSalvo().agenda).toEqual([primeira, segunda]);

  await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
  const salvo = lerEstadoSalvo();
  expect(salvo.agenda).toEqual([
    primeira,
    { ...segunda, transacaoId: salvo.transacoes[2].id, pagoEm: '2026-11-04', baixaPorExtrato: true },
  ]);
});

it('mantém a correção ao trocar a conta e a descarta ao remapear, substituir o arquivo ou cancelar', async () => {
  const usuario = userEvent.setup();
  renderizarApp('/importar', construirEstado({
    contas: [conta, outraConta], transacoes: [despesa('em-outra-conta', { contaId: outraConta.id })],
  }));
  await carregarCsv(usuario, '03/11/2026;Cupom;-10,00;Histórico alternativo', 'Data;Descrição;Valor;Histórico');
  await corrigir(usuario, 2, { Descrição: 'Padaria' });
  expect(selecao(2)).toBeChecked();

  await usuario.selectOptions(screen.getByLabelText('Conta de destino'), outraConta.id);
  expect(desfazer(2)).toBeVisible();
  expect(screen.getByText('Padaria')).toBeVisible();
  expect(estado(2)).toHaveTextContent('Possível duplicata');
  expect(selecao(2)).not.toBeChecked();

  await usuario.selectOptions(screen.getByLabelText('Coluna da descrição'), '3');
  expect(screen.getByText(/as correções da prévia foram descartadas/)).toBeVisible();
  expect(screen.getByText('Histórico alternativo')).toBeVisible();
  expect(selecao(2)).toBeChecked();
  expect(screen.queryByRole('button', { name: /Desfazer correção/ })).not.toBeInTheDocument();

  await corrigir(usuario, 2, { Descrição: 'Editar novamente' });
  await carregarCsv(usuario, '03/11/2026;Arquivo novo;-10,00');
  expect(screen.getByText('Arquivo novo')).toBeVisible();
  expect(screen.queryByText('Editar novamente')).not.toBeInTheDocument();
  await corrigir(usuario, 2, { Descrição: 'Descartar ao cancelar' });
  await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('list', { name: 'Prévia da importação' })).not.toBeInTheDocument();
  await carregarCsv(usuario, '03/11/2026;Arquivo novo;-10,00');
  expect(screen.queryByRole('button', { name: /Desfazer correção/ })).not.toBeInTheDocument();
  expect(lerEstadoSalvo().importacoes).toEqual([]);
});

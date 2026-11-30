import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { formatarData, hojeISO, mesDe, nomeMes, somarMeses } from '../domain/date';
import type { Conta, Transacao } from '../domain/types';
import { CARTOES_DASHBOARD, CHAVE_DASHBOARD } from '../lib/dashboard';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const campo = () => screen.getByRole('textbox', { name: 'Lançamento rápido' });
const botaoLancar = () => screen.getByRole('button', { name: 'Lançar' });
const interpretacao = () => screen.getByRole('list', { name: 'Interpretação' });
const notificacoes = () => within(screen.getByRole('region', { name: 'Notificações' }));

describe('lançamento rápido no Dashboard', () => {
  it.each([
    { cenario: 'sem contas', contas: [] },
    { cenario: 'com conta arquivada', contas: [{ ...banco, arquivada: true }] },
  ])('preserva os primeiros passos e oculta o lançamento $cenario', ({ contas }) => {
    renderizarApp('/', construirEstado({ contas }));

    expect(screen.queryByRole('textbox', { name: 'Lançamento rápido' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar conta' })).toHaveAttribute('href', '/contas');
  });

  it('lança pelo botão com todos os cartões ocultos e permite consultar o registro em Transações', async () => {
    const usuario = userEvent.setup();
    const cartoes = CARTOES_DASHBOARD.map(({ id }) => id);
    localStorage.setItem(CHAVE_DASHBOARD, JSON.stringify({ ordem: cartoes, ocultos: cartoes }));
    renderizarApp('/', construirEstado({ contas: [banco] }));

    expect(screen.getByText(/Todos os cartões estão ocultos/)).toBeVisible();
    await usuario.type(campo(), 'recebi 50 revisão @banco /salário');
    expect(interpretacao()).toHaveTextContent('Receita');
    await usuario.click(botaoLancar());

    expect(lerEstadoSalvo().transacoes).toMatchObject([{ tipo: 'receita', valor: 5000, descricao: 'revisão' }]);
    expect(notificacoes().getByText(/Lançado: revisão R\$\s50,00/)).toBeVisible();
    await usuario.click(screen.getByRole('link', { name: 'Nova transação' }));
    expect(screen.getByRole('heading', { name: 'Transações' })).toBeVisible();
    expect(within(screen.getByRole('main')).getByText('revisão', { exact: true })).toBeVisible();
  });

  it('só grava após Enter e desfaz pelo aviso, restaurando os indicadores e preservando o gasto anterior', async () => {
    const usuario = userEvent.setup();
    const hoje = hojeISO();
    const existente: Transacao = {
      id: 'anterior', contaId: banco.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 300,
      data: hoje, descricao: 'pão', criadaEm: 2,
    };
    const { store } = renderizarApp('/', construirEstado({ contas: [banco], transacoes: [existente] }));
    const despesas = screen.getByTestId('despesas');
    const saldo = screen.getByTestId('saldo-total');

    await usuario.type(campo(), 'café{Enter}');
    expect(campo()).toHaveAccessibleDescription('Informe o valor.');
    expect(botaoLancar()).toBeDisabled();
    expect(lerEstadoSalvo().transacoes).toEqual([existente]);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);

    await usuario.type(campo(), ' 8,50 @banco /alimentação #trabalho');
    const previa = interpretacao();
    expect(previa.closest('[aria-live="polite"]')).not.toBeNull();
    for (const peca of ['Despesa', 'R$ 8,50', formatarData(hoje), 'Banco', 'Alimentação', '#trabalho', '"café"']) {
      expect(previa).toHaveTextContent(peca);
    }
    expect(lerEstadoSalvo().transacoes).toEqual([existente]);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    expect(despesas).toHaveTextContent('R$ 3,00');

    await usuario.keyboard('{Enter}');
    expect(lerEstadoSalvo().transacoes).toMatchObject([
      existente,
      { contaId: banco.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 850, data: hoje, descricao: 'café', tags: ['trabalho'] },
    ]);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
    expect(campo()).toHaveValue('');
    expect(despesas).toHaveTextContent('R$ 11,50');
    expect(saldo).toHaveTextContent('R$ 88,50');

    const aviso = within(notificacoes().getByRole('status'));
    expect(aviso.getByText(/Lançado: café R\$\s8,50/)).toBeVisible();
    await usuario.click(aviso.getByRole('button', { name: 'Desfazer' }));
    expect(notificacoes().getByRole('status')).toHaveTextContent('Desfeito: transação criada');
    expect(lerEstadoSalvo().transacoes).toEqual([existente]);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    expect(despesas).toHaveTextContent('R$ 3,00');
    expect(saldo).toHaveTextContent('R$ 97,00');
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  it('usa hoje quando a frase não tem data, mesmo com outro mês selecionado', async () => {
    const usuario = userEvent.setup();
    const hoje = hojeISO();
    const mesAnterior = somarMeses(mesDe(hoje), -1);
    renderizarApp(`/?mes=${mesAnterior}`, construirEstado({ contas: [banco] }));
    const seletor = within(screen.getByRole('group', { name: 'Mês' }));
    const despesas = screen.getByTestId('despesas');

    await usuario.type(campo(), 'café 8,50');
    expect(interpretacao()).toHaveTextContent(formatarData(hoje));
    await usuario.keyboard('{Enter}');

    expect(lerEstadoSalvo().transacoes).toMatchObject([{ data: hoje, valor: 850 }]);
    expect(seletor.getByText(nomeMes(mesAnterior))).toBeVisible();
    expect(despesas).toHaveTextContent('R$ 0,00');
    await usuario.click(seletor.getByRole('button', { name: 'Próximo mês' }));
    expect(despesas).toHaveTextContent('R$ 8,50');
  });

  it('recusa a data de corte da conta conciliada e permite corrigir a data no mesmo campo', async () => {
    const usuario = userEvent.setup();
    const estado = construirEstado({
      contas: [banco],
      conciliacoes: {
        fechadas: [{ id: 'fechamento', contaId: banco.id, data: '2026-09-30', saldoExtrato: 10000, transacaoIds: [], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });
    const { store } = renderizarApp('/', estado);
    const fraseBloqueada = 'café 8,50 @banco 30/09/2026';

    await usuario.type(campo(), fraseBloqueada);
    expect(interpretacao()).toHaveTextContent('30/09/2026');
    await usuario.click(botaoLancar());
    expect(notificacoes().getByRole('alert')).toHaveTextContent('Banco: período protegido até 30/09/2026');
    expect(campo()).toHaveValue(fraseBloqueada);
    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    expect(screen.getByTestId('saldo-total')).toHaveTextContent('R$ 100,00');

    await usuario.clear(campo());
    await usuario.type(campo(), 'café 8,50 @banco 01/10/2026{Enter}');
    expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: banco.id, data: '2026-10-01', valor: 850 }]);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
    expect(campo()).toHaveValue('');
  });
});

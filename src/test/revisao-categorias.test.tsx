import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ID_OUTROS_DESPESA, ID_OUTROS_RECEITA } from '../data/categoriasPadrao';
import {
  agruparRevisao,
  aplicarRevisaoCategorias,
  importacaoTemElegiveis,
  sugerirCategoria,
  transacoesParaRevisao,
} from '../domain/revisaoCategorias';
import type { AppState, Conta, Importacao, RegraCategoria, Transacao } from '../domain/types';
import { salvar } from '../storage/storage';
import { Store } from '../state/store';
import { construirEstado, renderizarApp } from './helpers';

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 0, arquivada: false, criadaEm: 1 };
const lote1: Importacao = { id: 'lote1', data: '2026-11-01', contaId: 'banco', transacaoIds: ['a1', 'a2'] };
const lote2: Importacao = { id: 'lote2', data: '2026-11-02', contaId: 'banco', transacaoIds: ['b1'] };

function transacao(
  id: string,
  descricao: string,
  tipo: 'despesa' | 'receita',
  categoriaId: string,
  data = '2026-11-10',
  valor = 10000,
  importacaoId = 'lote1',
): Transacao {
  return {
    id,
    contaId: 'banco',
    categoriaId,
    tipo,
    valor,
    data,
    descricao,
    criadaEm: Number(id.replace(/\D/g, '')) || 1,
    importacaoId,
  };
}

function regra(padrao: string, categoriaId: string, tipo: 'despesa' | 'receita' = 'despesa'): RegraCategoria {
  return { id: `regra-${padrao}`, padrao, modo: 'contem', tipo, categoriaId, tags: [], ativa: true };
}

describe('revisão de categorias: domínio', () => {
  it('filtra apenas importados em Outros por lote, conta e mês', () => {
    const estado = construirEstado({
      contas: [banco],
      importacoes: [lote1, lote2],
      transacoes: [
        transacao('1', 'Mercado', 'despesa', ID_OUTROS_DESPESA),
        transacao('2', 'Padaria', 'despesa', 'cat-alimentacao'),
        transacao('3', 'Feira', 'despesa', ID_OUTROS_DESPESA, '2026-10-10'),
        transacao('4', 'Bônus', 'receita', ID_OUTROS_RECEITA),
        transacao('5', 'Outro lote', 'despesa', ID_OUTROS_DESPESA, '2026-11-10', 10000, 'lote2'),
        { ...transacao('6', 'Sem importação', 'despesa', ID_OUTROS_DESPESA), importacaoId: undefined },
      ],
    });

    expect(transacoesParaRevisao(estado).map((t) => t.id)).toEqual(['3', '1', '4', '5']);
    expect(transacoesParaRevisao(estado, { lote: 'lote1' }).map((t) => t.id)).toEqual(['3', '1', '4']);
    expect(transacoesParaRevisao(estado, { mes: '2026-10' }).map((t) => t.id)).toEqual(['3']);
    expect(transacoesParaRevisao(estado, { contaId: 'banco', lote: 'lote2' }).map((t) => t.id)).toEqual(['5']);
    expect(importacaoTemElegiveis(estado, 'lote1')).toBe(true);
    expect(importacaoTemElegiveis(estado, 'inexistente')).toBe(false);
  });

  it('separa tipos com a mesma descrição e mantém descrições vazias isoladas', () => {
    const estado = construirEstado({
      contas: [banco],
      importacoes: [lote1],
      transacoes: [
        transacao('1', 'Mercado', 'despesa', ID_OUTROS_DESPESA),
        transacao('2', 'MERCADO', 'receita', ID_OUTROS_RECEITA),
        transacao('3', '', 'despesa', ID_OUTROS_DESPESA),
        transacao('4', '   ', 'despesa', ID_OUTROS_DESPESA),
      ],
    });
    const grupos = agruparRevisao(estado, transacoesParaRevisao(estado));

    expect(grupos.filter((g) => g.descricao.toLowerCase() === 'mercado')).toHaveLength(2);
    expect(grupos.filter((g) => g.semDescricao)).toHaveLength(2);
    expect(grupos.find((g) => g.descricao.toLowerCase() === 'mercado' && g.tipo === 'despesa')?.transacoes).toHaveLength(1);
    expect(grupos.find((g) => g.descricao.toLowerCase() === 'mercado' && g.tipo === 'receita')?.transacoes).toHaveLength(1);
  });

  it('sugere regra, depois histórico único, e não escolhe em conflito ou sem evidência', () => {
    const comRegra = construirEstado({ contas: [banco], regras: [regra('mercado', 'cat-alimentacao')] });
    expect(sugerirCategoria(comRegra, 'despesa', 'Mercado Central')).toMatchObject({
      categoriaId: 'cat-alimentacao',
      origem: 'regra',
      conflitante: false,
    });

    const comHistorico = construirEstado({
      contas: [banco],
      transacoes: [
        transacao('1', 'Padaria', 'despesa', 'cat-alimentacao'),
        transacao('2', 'PADARIA', 'despesa', 'cat-alimentacao'),
      ],
    });
    expect(sugerirCategoria(comHistorico, 'despesa', 'Padaria')).toEqual({
      categoriaId: 'cat-alimentacao',
      origem: 'historico',
      quantidadeHistorico: 2,
      conflitante: false,
    });

    const conflitante = construirEstado({
      contas: [banco],
      transacoes: [
        transacao('1', 'Posto', 'despesa', 'cat-transporte'),
        transacao('2', 'Posto', 'despesa', 'cat-lazer'),
      ],
    });
    expect(sugerirCategoria(conflitante, 'despesa', 'Posto')).toMatchObject({ categoriaId: null, conflitante: true });

    expect(sugerirCategoria(construirEstado(), 'despesa', 'Loja nova')).toMatchObject({ categoriaId: null, conflitante: false });
  });

  it('aplica só a categoria, pula removidas e já categorizadas e preserva os demais campos', () => {
    const original = transacao('1', 'Mercado', 'despesa', ID_OUTROS_DESPESA);
    const comTags = { ...original, tags: ['viagem'] };
    const estado = construirEstado({
      contas: [banco],
      importacoes: [lote1],
      transacoes: [
        comTags,
        transacao('2', 'Mercado', 'despesa', 'cat-lazer'),
        transacao('3', 'Mercado', 'receita', ID_OUTROS_RECEITA),
      ],
      conciliacoes: {
        fechadas: [{ id: 'fechamento', contaId: 'banco', data: '2026-11-30', saldoExtrato: 0, transacaoIds: ['1'], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });

    const resultado = aplicarRevisaoCategorias(estado, new Set(['1', '2', '3', 'removida']), 'cat-alimentacao', 'despesa');
    if (!resultado.ok) throw new Error(resultado.erro);
    expect(resultado.valor.alteradas).toBe(1);
    expect(resultado.valor.puladas).toHaveLength(3);
    const transacao1 = resultado.valor.estado.transacoes.find((t) => t.id === '1');
    expect(transacao1).toMatchObject({ categoriaId: 'cat-alimentacao', tags: ['viagem'], contaId: 'banco', data: '2026-11-10', valor: 10000 });
    expect(resultado.valor.estado.conciliacoes).toEqual(estado.conciliacoes);
  });

  it('recusa categoria arquivada e não altera nada quando nenhuma linha pode mudar', () => {
    const estado = construirEstado({
      contas: [banco],
      transacoes: [transacao('1', 'Mercado', 'despesa', 'cat-lazer')],
    });
    const arquivada = {
      ...estado,
      categorias: estado.categorias.map((categoria) => categoria.id === 'cat-alimentacao' ? { ...categoria, arquivada: true } : categoria),
    };
    expect(aplicarRevisaoCategorias(arquivada, new Set(['1']), 'cat-alimentacao', 'despesa')).toMatchObject({ ok: false, campo: 'categoriaId' });
    expect(aplicarRevisaoCategorias(estado, new Set(['1']), 'cat-alimentacao', 'despesa')).toMatchObject({ ok: false });
  });

  it('confirma uma única entrada no histórico e o desfazer preserva a conciliação', () => {
    const estado = construirEstado({
      contas: [banco],
      transacoes: [transacao('1', 'Mercado', 'despesa', ID_OUTROS_DESPESA)],
      conciliacoes: {
        fechadas: [{ id: 'fechamento', contaId: 'banco', data: '2026-11-30', saldoExtrato: 0, transacaoIds: ['1'], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });
    salvar(estado, localStorage);
    const store = new Store(localStorage);
    store.aplicar((s) => {
      const r = aplicarRevisaoCategorias(s, new Set(['1']), 'cat-alimentacao', 'despesa');
      if (!r.ok) return r;
      return { ok: true, valor: r.valor.estado };
    });
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
    expect(store.getSnapshot().estado.conciliacoes).toEqual(estado.conciliacoes);
    store.desfazer();
    expect(store.getSnapshot().estado.transacoes[0].categoriaId).toBe(ID_OUTROS_DESPESA);
    expect(store.getSnapshot().estado.conciliacoes).toEqual(estado.conciliacoes);
  });
});

describe('revisão de categorias: página', () => {
  function estadoComGrupo(): AppState {
    return construirEstado({
      contas: [banco],
      importacoes: [lote1],
      transacoes: [
        transacao('1', 'Mercado', 'despesa', ID_OUTROS_DESPESA, '2026-11-10', 5000),
        transacao('2', 'Mercado', 'despesa', ID_OUTROS_DESPESA, '2026-11-11', 7000),
      ],
    });
  }

  it('abre pela ação de Transações e mostra grupos', () => {
    const primeiro = renderizarApp('/transacoes', estadoComGrupo());
    expect(screen.getByRole('link', { name: 'Revisar categorias importadas' })).toHaveAttribute('href', '/revisar-categorias');
    primeiro.unmount();

    renderizarApp('/revisar-categorias', estadoComGrupo());
    expect(screen.getByRole('heading', { level: 1, name: 'Revisar categorias importadas' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Revisar grupo Mercado' })).toBeVisible();
    expect(screen.getByText(/2 lançamentos/)).toBeVisible();
  });

  it('desmarca uma linha, categoriza as selecionadas e permite desfazer', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/revisar-categorias', estadoComGrupo());
    await usuario.click(screen.getByRole('button', { name: 'Revisar grupo Mercado' }));

    const linhas = within(screen.getByRole('list', { name: 'Lançamentos do grupo' })).getAllByRole('checkbox');
    expect(linhas).toHaveLength(2);
    await usuario.click(linhas[1]);
    await usuario.selectOptions(screen.getByLabelText('Categoria de destino'), 'cat-alimentacao');
    await usuario.click(screen.getByRole('button', { name: 'Categorizar 1 lançamento' }));

    expect(store.getSnapshot().estado.transacoes.filter((t) => t.categoriaId === 'cat-alimentacao')).toHaveLength(1);
    const toast = screen.getByText('1 lançamento categorizado.').closest('.ds-toast') as HTMLElement;
    expect(toast).not.toBeNull();
    await usuario.click(within(toast).getByRole('button', { name: 'Desfazer' }));
    expect(store.getSnapshot().estado.transacoes.every((t) => t.categoriaId === ID_OUTROS_DESPESA)).toBe(true);
  });

  it('limita a revisão ao lote informado na URL', () => {
    const estado = construirEstado({
      contas: [banco],
      importacoes: [lote1, lote2],
      transacoes: [
        transacao('1', 'Mercado lote 1', 'despesa', ID_OUTROS_DESPESA),
        transacao('2', 'Mercado lote 2', 'despesa', ID_OUTROS_DESPESA, '2026-11-10', 10000, 'lote2'),
      ],
    });
    renderizarApp('/revisar-categorias?lote=lote2', estado);
    expect(screen.getByText(/Revisão limitada ao lote importado em 02\/11\/2026/)).toBeVisible();
    expect(screen.getByText('Mercado lote 2')).toBeVisible();
    expect(screen.queryByText('Mercado lote 1')).not.toBeInTheDocument();
  });

  it('abre regra de igualdade preenchida, avisa a regra prevalecente e exige confirmação', async () => {
    const usuario = userEvent.setup();
    const estado = construirEstado({
      contas: [banco],
      importacoes: [lote1],
      transacoes: [transacao('1', 'Mercado Central', 'despesa', ID_OUTROS_DESPESA)],
      regras: [regra('mercado', 'cat-alimentacao')],
    });
    const { store } = renderizarApp('/revisar-categorias', estado);
    await usuario.click(screen.getByRole('button', { name: 'Revisar grupo Mercado Central' }));
    await usuario.click(screen.getByRole('button', { name: 'Criar regra para esta descrição' }));

    const gaveta = screen.getByRole('dialog', { name: 'Nova regra' });
    expect(within(gaveta).getByText(/já prevalece sobre esta descrição/)).toBeVisible();
    expect(within(gaveta).getByRole('link', { name: 'Revisar regras' })).toHaveAttribute('href', '/regras');
    expect(within(gaveta).getByLabelText('Texto da descrição')).toHaveValue('Mercado Central');
    expect(within(gaveta).getByLabelText('Condição')).toHaveValue('igual');
    expect(within(gaveta).getByLabelText('Categoria de destino')).toHaveValue('cat-alimentacao');

    await usuario.click(within(gaveta).getByRole('button', { name: 'Adicionar regra' }));
    const confirmacao = screen.getByRole('dialog', { name: 'Criar regra?' });
    await usuario.click(within(confirmacao).getByRole('button', { name: 'Criar regra' }));
    const criada = store.getSnapshot().estado.regras.at(-1);
    expect(criada).toMatchObject({ padrao: 'Mercado Central', modo: 'igual', categoriaId: 'cat-alimentacao' });
  });

  it('mantém o formulário e mostra erro se a categoria da revisão for arquivada', async () => {
    const usuario = userEvent.setup();
    const estado = estadoComGrupo();
    const { store } = renderizarApp('/revisar-categorias', estado);
    await usuario.click(screen.getByRole('button', { name: 'Revisar grupo Mercado' }));
    await usuario.selectOptions(screen.getByLabelText('Categoria de destino'), 'cat-alimentacao');

    const arquivada = store.aplicar((s) => ({
      ok: true,
      valor: {
        ...s,
        categorias: s.categorias.map((categoria) => categoria.id === 'cat-alimentacao' ? { ...categoria, arquivada: true } : categoria),
      },
    }));
    if (!arquivada.ok) throw new Error(arquivada.erro);

    await usuario.click(screen.getByRole('button', { name: 'Categorizar 2 lançamentos' }));
    expect(screen.getByRole('alert')).toHaveTextContent('arquivada');
    expect(store.getSnapshot().estado.categorias.find((categoria) => categoria.id === 'cat-alimentacao')?.arquivada).toBe(true);
  });
});

describe('revisão de categorias: acesso pelo resultado da importação', () => {
  it('abre a revisão limitada ao lote a partir da importação CSV', async () => {
    const usuario = userEvent.setup();
    const arquivo = new File(['01/11/2026;Mercado;-50,00\n'], 'extrato.csv', { type: 'text/csv' });
    renderizarApp('/importar', construirEstado({ contas: [banco] }));

    await usuario.upload(screen.getByLabelText('Arquivo CSV'), arquivo);
    await screen.findByTestId('contadores');
    await usuario.click(screen.getByRole('button', { name: 'Importar 1 transação' }));
    await screen.findByTestId('resumo');

    await usuario.click(screen.getByRole('button', { name: 'Revisar categorias importadas' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Revisar categorias importadas' })).toBeVisible();
    expect(screen.getByText(/Revisão limitada ao lote importado/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Revisar grupo Mercado' })).toBeVisible();
  });
});

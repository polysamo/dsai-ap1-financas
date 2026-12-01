import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { hojeISO, mesDe, nomeMes, somarMeses } from '../domain/date';
import {
  criarModelo,
  editarModelo,
  excluirModelo,
  prepararModelo,
  renomearModelo,
  validarNomeModelo,
} from '../domain/modelosLancamento';
import type { AppState, Conta, ModeloLancamento, Transacao } from '../domain/types';
import { exportarJson, importarJson, estadoInicial } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const carteira: Conta = { id: 'carteira', nome: 'Carteira', tipo: 'dinheiro', saldoInicial: 0, arquivada: false, criadaEm: 2 };

const modelo = (parcial: Partial<ModeloLancamento> = {}): ModeloLancamento => ({
  id: 'modelo-cafe',
  nome: 'Café',
  descricao: 'café',
  tipo: 'despesa',
  contaId: banco.id,
  categoriaId: 'cat-alimentacao',
  tags: ['trabalho'],
  valor: 850,
  criadoEm: 1,
  ...parcial,
});

const estado = (parcial: Partial<AppState> = {}): AppState =>
  construirEstado({ contas: [banco], ...parcial });

const dadosModelo = {
  nome: 'Café',
  descricao: ' café ',
  tipo: 'despesa' as const,
  contaId: banco.id,
  categoriaId: 'cat-alimentacao',
  tags: [' trabalho '],
  valor: 850,
};

const notificacoes = () => within(screen.getByRole('region', { name: 'Notificações' }));

describe('modelos de lançamento rápido: domínio', () => {
  it('recusa nome vazio ou repetido, ignorando maiúsculas, acentos e espaços extras', () => {
    expect(validarNomeModelo([], '   ')).toMatchObject({ ok: false, erro: 'Informe o nome do modelo.' });
    expect(validarNomeModelo([modelo({ nome: 'Café' })], '  CAFE  ')).toMatchObject({
      ok: false,
      erro: 'Já existe um modelo com esse nome.',
      campo: 'nome',
    });
    expect(validarNomeModelo([modelo({ nome: 'Café' })], 'Café', 'modelo-cafe')).toMatchObject({ ok: true, valor: 'Café' });
    expect(validarNomeModelo([], '  Café   da   manhã  ')).toMatchObject({ ok: true, valor: 'Café da manhã' });
  });

  it('cria o modelo sem movimentar transações e valida conta, categoria, valor e tags', () => {
    const criado = criarModelo(estado(), dadosModelo);
    if (!criado.ok) throw new Error(criado.erro);
    expect(criado.valor.transacoes).toEqual([]);
    expect(criado.valor.modelosLancamento).toMatchObject([
      { nome: 'Café', descricao: 'café', tags: ['trabalho'], valor: 850, tipo: 'despesa', contaId: banco.id, categoriaId: 'cat-alimentacao' },
    ]);

    expect(criarModelo(estado(), { ...dadosModelo, contaId: 'sumiu' })).toMatchObject({ ok: false, campo: 'contaId' });
    expect(criarModelo(estado(), { ...dadosModelo, categoriaId: 'sumiu' })).toMatchObject({ ok: false, campo: 'categoriaId' });
    expect(criarModelo(estado(), { ...dadosModelo, categoriaId: 'cat-salario' })).toMatchObject({ ok: false, campo: 'categoriaId' });
    expect(criarModelo(estado(), { ...dadosModelo, valor: 0 })).toMatchObject({ ok: false, campo: 'valor' });
    expect(criarModelo(estado(), { ...dadosModelo, tags: ['a', 'b', 'c', 'd', 'e', 'f'] })).toMatchObject({ ok: false, campo: 'tags' });
  });

  it('renomeia, edita e exclui o modelo sem tocar nos lançamentos já criados', () => {
    const transacao: Transacao = { id: 't1', contaId: banco.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 850, data: '2026-10-01', descricao: 'café', criadaEm: 2 };
    const criado = criarModelo(estado({ transacoes: [transacao] }), dadosModelo);
    if (!criado.ok) throw new Error(criado.erro);
    const id = criado.valor.modelosLancamento![0].id;

    const renomeado = renomearModelo(criado.valor, id, 'Café da manhã');
    if (!renomeado.ok) throw new Error(renomeado.erro);
    expect(renomeado.valor.modelosLancamento).toMatchObject([{ id, nome: 'Café da manhã' }]);

    const editado = editarModelo(renomeado.valor, id, { ...dadosModelo, nome: 'Café da manhã', valor: undefined });
    if (!editado.ok) throw new Error(editado.erro);
    expect(editado.valor.modelosLancamento?.[0].valor).toBeUndefined();
    expect(editado.valor.transacoes).toEqual([transacao]);

    const excluido = excluirModelo(editado.valor, id);
    if (!excluido.ok) throw new Error(excluido.erro);
    expect(excluido.valor.modelosLancamento).toEqual([]);
    expect(excluido.valor.transacoes).toEqual([transacao]);
  });

  it('abre a prévia com hoje e valor opcional, sinalizando conta e categoria inválidas', () => {
    const hoje = '2026-10-07';
    const semValor = modelo({ valor: undefined });
    const previa = prepararModelo(estado(), semValor, hoje);
    expect(previa).toMatchObject({ data: hoje, valor: null, contaId: banco.id, categoriaId: 'cat-alimentacao' });
    expect(previa.contaAviso).toBeNull();
    expect(previa.categoriaAviso).toBeNull();
    expect(previa.tags).toEqual(['trabalho']);

    const categorias = estadoInicial().categorias.map((c) => (c.id === 'cat-alimentacao' ? { ...c, arquivada: true } : c));
    const comArquivadas = prepararModelo(
      estado({ contas: [{ ...banco, arquivada: true }], categorias }),
      semValor,
      hoje,
    );
    expect(comArquivadas.contaId).toBe('');
    expect(comArquivadas.categoriaId).toBe('');
    expect(comArquivadas.contaAviso).toContain('"Banco"');
    expect(comArquivadas.categoriaAviso).toContain('"Alimentação"');

    const removidas = prepararModelo(estado(), modelo({ contaId: 'sumiu', categoriaId: 'sumiu' }), hoje);
    expect(removidas.contaAviso).toContain('removida');
    expect(removidas.categoriaAviso).toContain('removida');

    const incompativel = prepararModelo(estado(), modelo({ tipo: 'receita' }), hoje);
    expect(incompativel.categoriaId).toBe('');
    expect(incompativel.categoriaAviso).toContain('não é de receita');
  });

  it('carrega backup antigo sem modelos e exporta os modelos no backup novo', () => {
    const { modelosLancamento: _modelos, ...semModelos } = estadoInicial();
    const antigo = importarJson(JSON.stringify(semModelos));
    if (!antigo.ok) throw new Error(antigo.erro);
    expect(antigo.valor.modelosLancamento).toEqual([]);

    const estadoComModelo = estado({ modelosLancamento: [modelo()] });
    expect(JSON.parse(exportarJson(estadoComModelo)).modelosLancamento).toHaveLength(1);
  });
});

describe('modelos de lançamento rápido: telas', () => {
  it('salva pela prévia válida sem criar transação e aparece em Transações e no Dashboard', async () => {
    const usuario = userEvent.setup();
    const { unmount } = renderizarApp('/transacoes', estado());

    await usuario.type(screen.getByRole('textbox', { name: 'Lançamento rápido' }), 'café 8,50 @banco /alimentação #trabalho');
    await usuario.click(screen.getByRole('button', { name: 'Salvar como modelo' }));
    const dialogo = screen.getByRole('dialog', { name: 'Salvar como modelo' });
    const formulario = within(dialogo);

    await usuario.click(formulario.getByRole('button', { name: 'Salvar modelo' }));
    expect(formulario.getByText('Informe o nome do modelo.')).toBeVisible();
    expect(lerEstadoSalvo().modelosLancamento).toEqual([]);
    expect(lerEstadoSalvo().transacoes).toEqual([]);

    await usuario.type(formulario.getByLabelText('Nome do modelo'), 'Café');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar modelo' }));

    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(lerEstadoSalvo().modelosLancamento).toMatchObject([
      { nome: 'Café', descricao: 'café', tipo: 'despesa', contaId: banco.id, categoriaId: 'cat-alimentacao', tags: ['trabalho'], valor: 850 },
    ]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Usar modelo Café' })).toBeVisible();

    unmount();
    renderizarApp('/', lerEstadoSalvo());
    expect(screen.getByRole('button', { name: 'Usar modelo Café' })).toBeVisible();
  });

  it('abre o modelo sem valor, exige um valor válido e preserva o que foi digitado na recusa', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/transacoes', estado({ modelosLancamento: [modelo({ valor: undefined })] }));

    await usuario.click(screen.getByRole('button', { name: 'Usar modelo Café' }));
    const dialogo = screen.getByRole('dialog', { name: 'Usar modelo: Café' });
    const formulario = within(dialogo);
    const valor = formulario.getByLabelText('Valor');

    expect(valor).toHaveValue('');
    expect(formulario.getByText('Este modelo não guarda valor; informe o valor deste lançamento.')).toBeVisible();
    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));
    expect(formulario.getByText('Informe um valor válido, como 49,90.')).toBeVisible();
    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(valor).toHaveValue('');

    await usuario.type(valor, '12,50');
    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));

    expect(lerEstadoSalvo().transacoes).toMatchObject([
      { contaId: banco.id, categoriaId: 'cat-alimentacao', valor: 1250, descricao: 'café', tags: ['trabalho'] },
    ]);
    expect(lerEstadoSalvo().modelosLancamento?.[0].valor).toBeUndefined();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('usa a data local de hoje mesmo com outro mês selecionado no Dashboard', async () => {
    const usuario = userEvent.setup();
    const hoje = hojeISO();
    const mesAnterior = somarMeses(mesDe(hoje), -1);
    renderizarApp(`/?mes=${mesAnterior}`, estado({ modelosLancamento: [modelo()] }));

    const seletor = within(screen.getByRole('group', { name: 'Mês' }));
    expect(seletor.getByText(nomeMes(mesAnterior))).toBeVisible();
    await usuario.click(screen.getByRole('button', { name: 'Usar modelo Café' }));
    const formulario = within(screen.getByRole('dialog', { name: 'Usar modelo: Café' }));

    expect(formulario.getByLabelText('Data')).toHaveValue(hoje);
    expect(lerEstadoSalvo().transacoes).toEqual([]);

    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));
    expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: banco.id, valor: 850, data: hoje }]);
    expect(seletor.getByText(nomeMes(mesAnterior))).toBeVisible();
  });

  it('informa conta e categoria arquivadas e permite escolher alternativas antes de confirmar', async () => {
    const usuario = userEvent.setup();
    const categorias = estadoInicial().categorias.map((c) => (c.id === 'cat-alimentacao' ? { ...c, arquivada: true } : c));
    renderizarApp('/transacoes', estado({
      contas: [{ ...banco, arquivada: true }, carteira],
      categorias,
      modelosLancamento: [modelo()],
    }));

    await usuario.click(screen.getByRole('button', { name: 'Usar modelo Café' }));
    const formulario = within(screen.getByRole('dialog', { name: 'Usar modelo: Café' }));

    expect(formulario.getByText('A conta "Banco" deste modelo está arquivada. Escolha outra conta.')).toBeVisible();
    expect(formulario.getByText('A categoria "Alimentação" deste modelo está arquivada. Escolha outra categoria.')).toBeVisible();
    expect(formulario.getByLabelText('Conta')).toHaveValue('');
    expect(formulario.getByLabelText('Categoria')).toHaveValue('');

    await usuario.selectOptions(formulario.getByLabelText('Conta'), carteira.id);
    await usuario.selectOptions(formulario.getByLabelText('Categoria'), 'cat-lazer');
    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));

    expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: carteira.id, categoriaId: 'cat-lazer', valor: 850 }]);
  });

  it('recusa período conciliado mantendo a prévia para correção e grava depois do ajuste', async () => {
    const usuario = userEvent.setup();
    const estadoConciliado = estado({
      modelosLancamento: [modelo()],
      conciliacoes: {
        fechadas: [{ id: 'fechamento', contaId: banco.id, data: '2026-09-30', saldoExtrato: 10000, transacaoIds: [], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });
    const { store } = renderizarApp('/transacoes', estadoConciliado);

    await usuario.click(screen.getByRole('button', { name: 'Usar modelo Café' }));
    const formulario = within(screen.getByRole('dialog', { name: 'Usar modelo: Café' }));
    fireEvent.change(formulario.getByLabelText('Data'), { target: { value: '2026-09-30' } });
    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));

    expect(formulario.getByRole('alert')).toHaveTextContent('Banco: período protegido até 30/09/2026');
    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    expect(formulario.getByLabelText('Data')).toHaveValue('2026-09-30');
    expect(formulario.getByLabelText('Valor')).toHaveValue('8,50');
    expect(formulario.getByLabelText('Descrição')).toHaveValue('café');

    fireEvent.change(formulario.getByLabelText('Data'), { target: { value: '2026-10-01' } });
    await usuario.click(formulario.getByRole('button', { name: 'Lançar' }));
    expect(lerEstadoSalvo().transacoes).toMatchObject([{ contaId: banco.id, data: '2026-10-01', valor: 850 }]);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
  });

  it('desfaz o lançamento pelo histórico sem perder o modelo', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/transacoes', estado({ modelosLancamento: [modelo()] }));

    await usuario.click(screen.getByRole('button', { name: 'Usar modelo Café' }));
    await usuario.click(within(screen.getByRole('dialog', { name: 'Usar modelo: Café' })).getByRole('button', { name: 'Lançar' }));
    expect(lerEstadoSalvo().transacoes).toHaveLength(1);

    const aviso = within(notificacoes().getByRole('status'));
    expect(aviso.getByText(/Lançado: café R\$\s8,50/)).toBeVisible();
    await usuario.click(aviso.getByRole('button', { name: 'Desfazer' }));

    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(store.getSnapshot().estado.modelosLancamento).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Usar modelo Café' })).toBeVisible();
  });

  it('renomeia com validação, edita o valor e exclui sem apagar lançamentos', async () => {
    const usuario = userEvent.setup();
    const transacao: Transacao = { id: 't1', contaId: banco.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 850, data: '2026-10-01', descricao: 'café', criadaEm: 2 };
    renderizarApp('/transacoes', estado({
      transacoes: [transacao],
      modelosLancamento: [modelo(), modelo({ id: 'modelo-onibus', nome: 'Transporte', descricao: 'ônibus', categoriaId: 'cat-transporte', valor: 500, criadoEm: 2 })],
    }));

    await usuario.click(screen.getByRole('button', { name: 'Renomear Transporte' }));
    const renomear = within(screen.getByRole('form', { name: 'Renomear Transporte' }));
    const nome = renomear.getByLabelText('Novo nome de Transporte');
    await usuario.clear(nome);
    await usuario.type(nome, '  cafe  ');
    await usuario.click(renomear.getByRole('button', { name: 'Salvar' }));
    expect(renomear.getByText('Já existe um modelo com esse nome.')).toBeVisible();
    expect(nome).toHaveValue('  cafe  ');

    await usuario.clear(nome);
    await usuario.type(nome, '  Transporte   executivo  ');
    await usuario.click(renomear.getByRole('button', { name: 'Salvar' }));
    expect(lerEstadoSalvo().modelosLancamento?.map((m) => m.nome)).toEqual(['Café', 'Transporte executivo']);

    await usuario.click(screen.getByRole('button', { name: 'Editar modelo Transporte executivo' }));
    const editar = within(screen.getByRole('dialog', { name: 'Editar modelo: Transporte executivo' }));
    const valor = editar.getByLabelText('Valor');
    await usuario.clear(valor);
    await usuario.click(editar.getByRole('button', { name: 'Salvar modelo' }));
    expect(lerEstadoSalvo().modelosLancamento?.find((m) => m.nome === 'Transporte executivo')?.valor).toBeUndefined();

    await usuario.click(screen.getByRole('button', { name: 'Excluir modelo Café' }));
    const confirmar = within(screen.getByRole('dialog', { name: 'Excluir modelo?' }));
    expect(confirmar.getByText(/Os lançamentos já criados com este modelo serão mantidos/)).toBeVisible();
    await usuario.click(confirmar.getByRole('button', { name: 'Excluir' }));

    expect(lerEstadoSalvo().modelosLancamento?.map((m) => m.nome)).toEqual(['Transporte executivo']);
    expect(lerEstadoSalvo().transacoes).toEqual([transacao]);
    expect(screen.queryByRole('button', { name: 'Usar modelo Café' })).not.toBeInTheDocument();
  });
});

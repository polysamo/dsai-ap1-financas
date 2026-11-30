import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  criarFavorito,
  inferirPeriodo,
  resolverFiltrosFavorito,
  validarNomeFavorito,
  type FavoritoFiltros,
} from '../domain/favoritosFiltros';
import type { AppState, Conta, Transacao } from '../domain/types';
import { CHAVE_FAVORITOS_FILTROS, gravarFavoritosFiltros, lerFavoritosFiltros } from '../lib/favoritosFiltros';
import { construirEstado, renderizarApp } from './helpers';

const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const cartao: Conta = { id: 'cartao', nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 2, cartao: { diaFechamento: 10, diaVencimento: 20, limite: 500000 } };
const HOJE = '2026-11-15';

const transacao = (id: string, data: string, categoriaId: string, descricao: string): Transacao => ({
  id, contaId: cartao.id, categoriaId, tipo: 'despesa', valor: 1000, data, descricao, criadaEm: 1,
});

const estado = (parcial: Partial<AppState> = {}): AppState =>
  construirEstado({
    contas: [banco, cartao],
    transacoes: [
      transacao('t1', '2026-11-10', 'cat-alimentacao', 'café'),
      transacao('t2', '2026-10-10', 'cat-alimentacao', 'almoço'),
    ],
    ...parcial,
  });

const favorito = (parcial: Partial<FavoritoFiltros> = {}): FavoritoFiltros => ({
  id: 'f1',
  nome: 'Alimentação no cartão',
  periodo: 'datas-fixas',
  filtros: { contaId: cartao.id, categoriaId: 'cat-alimentacao', texto: 'café' },
  ...parcial,
});

const abrirFavoritos = async (usuario: ReturnType<typeof userEvent.setup>) => {
  await usuario.click(screen.getByRole('button', { name: 'Favoritos' }));
  return screen.getByRole('dialog', { name: 'Filtros favoritos' });
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('filtros favoritos: domínio', () => {
  it('valida o nome e preserva a grafia, removendo apenas as extremidades', () => {
    expect(validarNomeFavorito([], '   ')).toMatchObject({ ok: false, erro: 'Informe o nome do favorito.' });
    expect(validarNomeFavorito([favorito({ nome: 'Café da manhã' })], '  cafe   da   manha  ')).toMatchObject({
      ok: false,
      erro: 'Já existe um favorito com esse nome.',
    });
    expect(validarNomeFavorito([], '  Café   da   manhã  ')).toMatchObject({ ok: true, valor: 'Café   da   manhã' });
    expect(validarNomeFavorito([favorito({ nome: 'Café da manhã' })], 'café da manhã', 'f1')).toMatchObject({ ok: true });
  });

  it('guarda apenas a regra no período relativo e as datas no período fixo', () => {
    const relativo = criarFavorito([], {
      nome: 'Neste mês',
      periodo: 'mes-atual',
      filtros: { de: '2026-11-01', ate: '2026-11-30', categoriaId: 'cat-alimentacao' },
    });
    if (!relativo.ok) throw new Error(relativo.erro);
    expect(relativo.valor[0]).toMatchObject({ periodo: 'mes-atual', filtros: { categoriaId: 'cat-alimentacao' } });
    expect(relativo.valor[0].filtros).not.toHaveProperty('de');
    expect(relativo.valor[0].filtros).not.toHaveProperty('ate');

    const fixo = criarFavorito([], {
      nome: 'Janeiro',
      periodo: 'datas-fixas',
      filtros: { de: '2026-01-10' },
    });
    if (!fixo.ok) throw new Error(fixo.erro);
    expect(fixo.valor[0].filtros).toEqual({ de: '2026-01-10' });
  });

  it('infere o período e recalcula mês atual e anterior na aplicação', () => {
    expect(inferirPeriodo({ de: '2026-11-01', ate: '2026-11-30' }, HOJE)).toBe('mes-atual');
    expect(inferirPeriodo({ de: '2026-10-01', ate: '2026-10-31' }, HOJE)).toBe('mes-anterior');
    expect(inferirPeriodo({ de: '2026-01-10', ate: '2026-01-20' }, HOJE)).toBe('datas-fixas');
    expect(inferirPeriodo({}, HOJE)).toBe('datas-fixas');

    const atual = resolverFiltrosFavorito(favorito({ periodo: 'mes-atual' }), estado(), '2026-12-02');
    expect(atual.filtros).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });

    const anterior = resolverFiltrosFavorito(favorito({ periodo: 'mes-anterior' }), estado(), '2026-01-15');
    expect(anterior.filtros).toMatchObject({ de: '2025-12-01', ate: '2025-12-31' });

    const fixo = resolverFiltrosFavorito(favorito({ periodo: 'datas-fixas', filtros: { de: '2026-01-10', texto: 'pão' } }), estado(), '2026-12-02');
    expect(fixo.filtros).toEqual({ de: '2026-01-10', texto: 'pão' });
  });

  it('ignora conta e categoria removidas ao aplicar, mantendo o restante e avisando', () => {
    const aplicado = resolverFiltrosFavorito(
      favorito({ filtros: { contaId: 'sumiu', categoriaId: 'sumiu', tipo: 'despesa', texto: 'café', de: '2026-11-01', ate: '2026-11-30' } }),
      estado(),
      HOJE,
    );
    expect(aplicado.filtros).toEqual({ tipo: 'despesa', texto: 'café', de: '2026-11-01', ate: '2026-11-30' });
    expect(aplicado.avisos).toHaveLength(2);
    expect(aplicado.avisos.join(' ')).toMatch(/conta.*removida/);
    expect(aplicado.avisos.join(' ')).toMatch(/categoria.*removida/);
  });

  it('lê apenas favoritos válidos e não quebra com armazenamento malformado', () => {
    expect(lerFavoritosFiltros(localStorage)).toEqual([]);
    localStorage.setItem(CHAVE_FAVORITOS_FILTROS, '{quebrado');
    expect(lerFavoritosFiltros(localStorage)).toEqual([]);

    localStorage.setItem(CHAVE_FAVORITOS_FILTROS, JSON.stringify([
      { id: 'a', nome: 'Válido', periodo: 'datas-fixas', filtros: { de: '2026-01-10', tipo: 'despesa', lixo: true } },
      { id: 'a', nome: 'Repetido', periodo: 'mes-atual', filtros: {} },
      { id: 'b', nome: ' válido ', periodo: 'mes-atual', filtros: {} },
      { id: 'c', nome: '', periodo: 'mes-atual', filtros: {} },
      { id: 'd', nome: 'Período inválido', periodo: 'outro', filtros: {} },
    ]));
    const lidos = lerFavoritosFiltros(localStorage);
    expect(lidos).toHaveLength(1);
    expect(lidos[0]).toMatchObject({ id: 'a', nome: 'Válido', filtros: { de: '2026-01-10', tipo: 'despesa' }, periodo: 'datas-fixas' });
  });
});

describe('filtros favoritos: tela', () => {
  it('salva sem alterar o estado financeiro e aplica substituindo todos os filtros', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T12:00:00'));
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/transacoes', estado());
    const snapshot = store.getSnapshot();

    await usuario.selectOptions(screen.getByLabelText('Filtrar por conta'), cartao.id);
    await usuario.selectOptions(screen.getByLabelText('Filtrar por categoria'), 'cat-alimentacao');
    await usuario.type(screen.getByLabelText('Buscar na descrição'), 'café');

    let painel = await abrirFavoritos(usuario);
    expect(painel).toHaveTextContent('Nenhum favorito salvo.');
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    const dialogo = screen.getByRole('dialog', { name: 'Salvar filtro favorito' });
    const formulario = within(dialogo);
    expect(formulario.getByLabelText('Mês atual')).toBeChecked();
    expect(formulario.getByText(/Filtros atuais:/)).toHaveTextContent('conta Cartão');
    expect(formulario.getByText(/Filtros atuais:/)).toHaveTextContent('categoria Alimentação');
    await usuario.type(formulario.getByLabelText('Nome do favorito'), 'Alimentação no cartão neste mês');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));

    expect(screen.getByLabelText('Filtrar por conta')).toHaveValue(cartao.id);
    expect(screen.getByLabelText('Filtrar por categoria')).toHaveValue('cat-alimentacao');
    expect(screen.getByLabelText('Buscar na descrição')).toHaveValue('café');
    expect(lerFavoritosFiltros(localStorage)).toMatchObject([
      {
        nome: 'Alimentação no cartão neste mês',
        periodo: 'mes-atual',
        filtros: { contaId: cartao.id, categoriaId: 'cat-alimentacao', texto: 'café' },
      },
    ]);
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
    expect(store.getSnapshot().historico).toBe(snapshot.historico);
    expect(screen.getByText('Favorito salvo.')).toBeVisible();

    await usuario.selectOptions(screen.getByLabelText('Filtrar por conta'), '');
    await usuario.selectOptions(screen.getByLabelText('Filtrar por categoria'), '');
    await usuario.selectOptions(screen.getByLabelText('Filtrar por tipo'), 'receita');
    await usuario.clear(screen.getByLabelText('Buscar na descrição'));
    expect(lerFavoritosFiltros(localStorage)[0].filtros).toEqual({
      contaId: cartao.id,
      categoriaId: 'cat-alimentacao',
      texto: 'café',
    });

    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Aplicar favorito Alimentação no cartão neste mês' }));
    expect(screen.getByLabelText('Filtrar por conta')).toHaveValue(cartao.id);
    expect(screen.getByLabelText('Filtrar por categoria')).toHaveValue('cat-alimentacao');
    expect(screen.getByLabelText('Filtrar por tipo')).toHaveValue('');
    expect(screen.getByLabelText('Buscar na descrição')).toHaveValue('café');
    expect(screen.getByLabelText('De')).toHaveValue('2026-11-01');
    expect(painel).toHaveTextContent('Favorito "Alimentação no cartão neste mês" aplicado.');
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
  });

  it('recalcula o mês atual ao aplicar depois da virada do calendário', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T12:00:00'));
    const usuario = userEvent.setup();
    renderizarApp('/transacoes', estado());

    let painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    const formulario = within(screen.getByRole('dialog', { name: 'Salvar filtro favorito' }));
    await usuario.type(formulario.getByLabelText('Nome do favorito'), 'Mês corrente');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));

    vi.setSystemTime(new Date('2026-12-02T12:00:00'));
    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Aplicar favorito Mês corrente' }));

    expect(screen.getByLabelText('De')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('Até')).toHaveValue('2026-12-31');
  });

  it('preserva datas fixas, inclusive com um único limite, e permite escolher mês anterior', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T12:00:00'));
    const usuario = userEvent.setup();
    renderizarApp('/transacoes', estado());

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-01-10' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '' } });
    let painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    let formulario = within(screen.getByRole('dialog', { name: 'Salvar filtro favorito' }));
    expect(formulario.getByLabelText('Manter as datas atuais')).toBeChecked();
    await usuario.type(formulario.getByLabelText('Nome do favorito'), 'A partir de janeiro');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));

    await usuario.clear(screen.getByLabelText('De'));
    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Aplicar favorito A partir de janeiro' }));
    expect(screen.getByLabelText('De')).toHaveValue('2026-01-10');
    expect(screen.getByLabelText('Até')).toHaveValue('');

    await usuario.keyboard('{Escape}');
    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    formulario = within(screen.getByRole('dialog', { name: 'Salvar filtro favorito' }));
    await usuario.click(formulario.getByLabelText('Mês anterior'));
    await usuario.type(formulario.getByLabelText('Nome do favorito'), 'Mês passado');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));

    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Aplicar favorito Mês passado' }));
    expect(screen.getByLabelText('De')).toHaveValue('2026-10-01');
    expect(screen.getByLabelText('Até')).toHaveValue('2026-10-31');
  });

  it('recusa nomes vazios e repetidos ao salvar e renomear, preservando os filtros', async () => {
    const usuario = userEvent.setup();
    gravarFavoritosFiltros([favorito({ id: 'a', nome: 'Café' }), favorito({ id: 'b', nome: 'Mercado' })], localStorage);
    const { store } = renderizarApp('/transacoes', estado());
    const snapshot = store.getSnapshot();

    let painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    let formulario = within(screen.getByRole('dialog', { name: 'Salvar filtro favorito' }));
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));
    expect(formulario.getByText('Informe o nome do favorito.')).toBeVisible();
    await usuario.type(formulario.getByLabelText('Nome do favorito'), '  cafe  ');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));
    expect(formulario.getByText('Já existe um favorito com esse nome.')).toBeVisible();
    await usuario.click(formulario.getByRole('button', { name: 'Cancelar' }));

    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Renomear favorito Mercado' }));
    const renomear = within(screen.getByRole('dialog', { name: 'Renomear favorito' }));
    const campo = renomear.getByLabelText('Nome do favorito');
    await usuario.clear(campo);
    await usuario.type(campo, 'café');
    await usuario.click(renomear.getByRole('button', { name: 'Salvar nome' }));
    expect(renomear.getByText('Já existe um favorito com esse nome.')).toBeVisible();
    await usuario.clear(campo);
    await usuario.type(campo, '  Mercado   do mês  ');
    await usuario.click(renomear.getByRole('button', { name: 'Salvar nome' }));

    expect(lerFavoritosFiltros(localStorage).map((f) => f.nome)).toEqual(['Café', 'Mercado   do mês']);
    expect(screen.getByLabelText('Filtrar por conta')).toHaveValue('');
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
    expect(store.getSnapshot().historico).toBe(snapshot.historico);
  });

  it('exclui só depois da confirmação e mantém os filtros aplicados', async () => {
    const usuario = userEvent.setup();
    gravarFavoritosFiltros([favorito({ id: 'a', nome: 'Café' })], localStorage);
    const { store } = renderizarApp('/transacoes', estado());
    const snapshot = store.getSnapshot();
    await usuario.selectOptions(screen.getByLabelText('Filtrar por conta'), banco.id);

    let painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Excluir favorito Café' }));
    let dialogo = within(screen.getByRole('dialog', { name: 'Excluir favorito?' }));
    await usuario.click(dialogo.getByRole('button', { name: 'Cancelar' }));
    expect(lerFavoritosFiltros(localStorage)).toHaveLength(1);

    painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Excluir favorito Café' }));
    dialogo = within(screen.getByRole('dialog', { name: 'Excluir favorito?' }));
    await usuario.click(dialogo.getByRole('button', { name: 'Excluir' }));
    expect(lerFavoritosFiltros(localStorage)).toEqual([]);
    expect(screen.getByLabelText('Filtrar por conta')).toHaveValue(banco.id);
    expect(screen.getByText('Favorito excluído.')).toBeVisible();
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
    expect(store.getSnapshot().historico).toBe(snapshot.historico);
  });

  it('persiste os favoritos após recarregar e ignora armazenamento malformado', async () => {
    const usuario = userEvent.setup();
    let app = renderizarApp('/transacoes', estado());
    let painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Salvar favorito' }));
    const formulario = within(screen.getByRole('dialog', { name: 'Salvar filtro favorito' }));
    await usuario.type(formulario.getByLabelText('Nome do favorito'), 'Persistente');
    await usuario.click(formulario.getByRole('button', { name: 'Salvar favorito' }));

    app.unmount();
    app = renderizarApp('/transacoes', estado());
    painel = await abrirFavoritos(usuario);
    expect(within(painel).getByRole('button', { name: 'Aplicar favorito Persistente' })).toBeVisible();

    localStorage.setItem(CHAVE_FAVORITOS_FILTROS, '{quebrado');
    app.unmount();
    renderizarApp('/transacoes', estado());
    painel = await abrirFavoritos(usuario);
    expect(painel).toHaveTextContent('Nenhum favorito salvo.');
  });

  it('ignora referências removidas ao aplicar e mantém o favorito salvo', async () => {
    const usuario = userEvent.setup();
    gravarFavoritosFiltros([favorito({
      id: 'a',
      nome: 'Órfão',
      filtros: { contaId: 'sumiu', categoriaId: 'sumiu', tipo: 'despesa', texto: 'café' },
    })], localStorage);
    renderizarApp('/transacoes', estado());

    const painel = await abrirFavoritos(usuario);
    await usuario.click(within(painel).getByRole('button', { name: 'Aplicar favorito Órfão' }));

    expect(screen.getByLabelText('Filtrar por conta')).toHaveValue('');
    expect(screen.getByLabelText('Filtrar por categoria')).toHaveValue('');
    expect(screen.getByLabelText('Filtrar por tipo')).toHaveValue('despesa');
    expect(screen.getByLabelText('Buscar na descrição')).toHaveValue('café');
    expect(painel).toHaveTextContent(/conta deste favorito foi removida/);
    expect(painel).toHaveTextContent(/categoria deste favorito foi removida/);
    expect(lerFavoritosFiltros(localStorage)).toHaveLength(1);
  });
});

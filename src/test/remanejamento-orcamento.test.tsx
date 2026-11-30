import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ok, type Categoria, type Conta, type Transacao } from '../domain/types';
import { CHAVE_ESTADO } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const mes = '2026-10';
const rota = `/orcamento?mes=${mes}`;
const lazer = 'cat-lazer';
const alimentacao = 'cat-alimentacao';
const saude = 'cat-saude';
const restaurantes = 'restaurantes';
const mercado = 'mercado';
const conta: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 0, arquivada: false, criadaEm: 1 };

function limite(categoriaId: string, valor: number, noMes = mes) {
  return { categoriaId, mes: noMes, limite: valor };
}

function despesa(categoriaId: string, valor: number): Transacao {
  return {
    id: `despesa-${categoriaId}`,
    contaId: conta.id,
    categoriaId,
    tipo: 'despesa',
    valor,
    data: '2026-10-10',
    descricao: 'Compra',
    criadaEm: 1,
  };
}

function subcategoria(id: string, nome: string): Categoria {
  return { id, nome, tipo: 'despesa', arquivada: false, paiId: alimentacao };
}

const botaoAbrir = () => screen.getByRole('button', { name: 'Remanejar limite' });
const formulario = () => within(screen.getByRole('form', { name: 'Remanejamento em outubro de 2026' }));
const revisar = () => formulario().getByRole('button', { name: 'Revisar remanejamento' });
const confirmar = () => formulario().getByRole('button', { name: 'Confirmar remanejamento' });

async function preencher(usuario: ReturnType<typeof userEvent.setup>, origem: string, destino: string, valor: string) {
  await usuario.selectOptions(formulario().getByLabelText('Categoria de origem'), origem);
  await usuario.selectOptions(formulario().getByLabelText('Categoria de destino'), destino);
  fireEvent.change(formulario().getByLabelText('Valor a remanejar'), { target: { value: valor } });
}

function previa(papel: 'Origem' | 'Destino', nome: string) {
  return within(formulario().getByRole('region', { name: `${papel} · ${nome}` }));
}

describe('remanejamento no orçamento mensal', () => {
  it('revisa os limites e os restantes, depois grava os dois juntos e atualiza o consumo sem alterar gastos', async () => {
    const usuario = userEvent.setup();
    const transacoes = [despesa(lazer, 15000), despesa(alimentacao, 35000)];
    const outros = [limite(saude, 5000), limite(lazer, 1234, '2026-11')];
    const orcamentos = [limite(lazer, 20000), limite(alimentacao, 40000), ...outros];
    const { unmount } = renderizarApp(rota, construirEstado({ contas: [conta], transacoes, orcamentos }));

    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '80,00');
    await usuario.click(revisar());

    const origem = previa('Origem', 'Lazer');
    const destino = previa('Destino', 'Alimentação');
    expect(origem.getByText('Limite atual').nextElementSibling).toHaveTextContent('R$ 200,00');
    expect(origem.getByText('Novo limite').nextElementSibling).toHaveTextContent('R$ 120,00');
    expect(origem.getByText('Restante após remanejar').nextElementSibling).toHaveTextContent('-R$ 30,00');
    expect(destino.getByText('Limite atual').nextElementSibling).toHaveTextContent('R$ 400,00');
    expect(destino.getByText('Novo limite').nextElementSibling).toHaveTextContent('R$ 480,00');
    expect(destino.getByText('Restante após remanejar').nextElementSibling).toHaveTextContent('R$ 130,00');
    expect(origem.getByRole('status')).toHaveTextContent('O novo limite ficará estourado.');
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);

    const gravar = vi.spyOn(Storage.prototype, 'setItem');
    try {
      await usuario.click(confirmar());
      const gravacoes = gravar.mock.calls.filter(([chave]) => chave === CHAVE_ESTADO);
      expect(gravacoes).toHaveLength(1);
    } finally {
      gravar.mockRestore();
    }

    expect(lerEstadoSalvo().orcamentos).toEqual([...outros, limite(lazer, 12000), limite(alimentacao, 48000)]);
    expect(lerEstadoSalvo().transacoes).toEqual(transacoes);
    expect(screen.getByTestId('total-limites')).toHaveTextContent('R$ 650,00');
    expect(screen.getByTestId('total-gasto-com-limite')).toHaveTextContent('R$ 500,00');
    expect(within(screen.getByTestId(`orcamento-${lazer}`)).getByTestId('estado')).toHaveTextContent('Estourado · 125%');
    expect(within(screen.getByTestId(`orcamento-${alimentacao}`)).getByTestId('estado')).toHaveTextContent('Dentro do limite · 73%');

    unmount();
    renderizarApp(rota);
    expect(within(screen.getByTestId(`orcamento-${lazer}`)).getByTestId('limite')).toHaveTextContent('R$ 120,00');
    expect(within(screen.getByTestId(`orcamento-${alimentacao}`)).getByTestId('limite')).toHaveTextContent('R$ 480,00');
  });

  it('transfere o limite inteiro em centavos para um destino sem limite e desfaz e refaz os dois em um passo', async () => {
    const usuario = userEvent.setup();
    const transacoes = [despesa(lazer, 100), despesa(alimentacao, 2500)];
    const orcamentos = [limite(lazer, 12345)];
    const ajustados = [limite(lazer, 0), limite(alimentacao, 12345)];
    const { store } = renderizarApp(rota, construirEstado({ contas: [conta], transacoes, orcamentos }));
    expect(screen.getByTestId('total-gasto-sem-orcamento')).toHaveTextContent('R$ 25,00');

    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '123,45');
    await usuario.click(revisar());
    expect(previa('Destino', 'Alimentação').getByText('Sem limite')).toBeVisible();
    expect(previa('Origem', 'Lazer').getByText('R$ 0,00')).toBeVisible();
    await usuario.click(confirmar());

    expect(lerEstadoSalvo().orcamentos).toEqual(ajustados);
    expect(screen.getByTestId('total-limites')).toHaveTextContent('R$ 123,45');
    expect(screen.getByTestId('total-gasto-sem-orcamento')).toHaveTextContent('R$ 0,00');
    expect(screen.getByTestId('total-gasto-com-limite')).toHaveTextContent('R$ 26,00');
    const notificacoes = within(screen.getByRole('region', { name: 'Notificações' }));
    expect(notificacoes.getByText('Limites remanejados.')).toBeVisible();

    await usuario.click(notificacoes.getByRole('button', { name: 'Desfazer' }));
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
    expect(screen.getByTestId('total-gasto-sem-orcamento')).toHaveTextContent('R$ 25,00');
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    await usuario.click(screen.getByRole('button', { name: 'Refazer' }));
    expect(lerEstadoSalvo().orcamentos).toEqual(ajustados);
    expect(lerEstadoSalvo().transacoes).toEqual(transacoes);
  });

  it('respeita o total pela hierarquia e aceita remanejar entre subcategorias incluídas no mesmo pai', async () => {
    const usuario = userEvent.setup();
    const categorias = [...construirEstado().categorias, subcategoria(restaurantes, 'Restaurantes'), subcategoria(mercado, 'Mercado')];
    const orcamentos = [limite(lazer, 20000), limite(alimentacao, 40000), limite(restaurantes, 10000), limite(mercado, 15000)];
    const transacoes = [despesa(restaurantes, 8000), despesa(mercado, 4000)];
    renderizarApp(rota, construirEstado({ categorias, orcamentos, transacoes, contas: [conta] }));
    await usuario.click(botaoAbrir());
    expect(formulario().getAllByRole('option', { name: 'Alimentação › Restaurantes' })).toHaveLength(2);

    await preencher(usuario, lazer, restaurantes, '30,01');
    await usuario.click(revisar());
    expect(formulario().getByRole('alert')).toHaveTextContent(/mudaria a soma dos limites do mês/);
    expect(formulario().queryByRole('button', { name: 'Confirmar remanejamento' })).not.toBeInTheDocument();
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);

    await preencher(usuario, restaurantes, mercado, '30,01');
    await usuario.click(revisar());
    expect(previa('Origem', 'Alimentação › Restaurantes').getByText('-R$ 10,01')).toBeVisible();
    expect(previa('Destino', 'Alimentação › Mercado').getByText('R$ 140,01')).toBeVisible();
    await usuario.click(confirmar());
    expect(lerEstadoSalvo().orcamentos).toEqual([limite(lazer, 20000), limite(alimentacao, 40000), limite(restaurantes, 6999), limite(mercado, 18001)]);
    expect(screen.getByTestId('total-limites')).toHaveTextContent('R$ 600,00');
  });

  it('bloqueia criar o limite do pai quando a soma perderia os limites das subcategorias', async () => {
    const usuario = userEvent.setup();
    const categorias = [...construirEstado().categorias, subcategoria(restaurantes, 'Restaurantes')];
    const orcamentos = [limite(lazer, 20000), limite(restaurantes, 10000)];
    renderizarApp(rota, construirEstado({ categorias, orcamentos }));
    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '80');
    await usuario.click(revisar());
    expect(formulario().getByRole('alert')).toHaveTextContent(/mudaria a soma dos limites do mês/);
    expect(formulario().queryByRole('button', { name: 'Confirmar remanejamento' })).not.toBeInTheDocument();
    expect(screen.getByTestId('total-limites')).toHaveTextContent('R$ 300,00');
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
  });

  it('oferece apenas origens e destinos elegíveis e rejeita valores inválidos antes da confirmação', async () => {
    const usuario = userEvent.setup();
    const categorias = construirEstado().categorias.map((categoria) => categoria.id === saude ? { ...categoria, arquivada: true } : categoria);
    const orcamentos = [limite(lazer, 20000), limite(alimentacao, 0), limite(saude, 5000), limite('cat-educacao', 2000, '2026-11')];
    renderizarApp(rota, construirEstado({ categorias, orcamentos }));
    await usuario.click(botaoAbrir());
    const origens = within(formulario().getByLabelText('Categoria de origem'));
    expect(origens.getAllByRole('option').map((opcao) => opcao.textContent)).toEqual(['Selecione a origem', 'Lazer']);
    await preencher(usuario, lazer, alimentacao, '');
    const destinos = within(formulario().getByLabelText('Categoria de destino'));
    for (const nome of ['Lazer', 'Saúde', 'Salário']) expect(destinos.queryByRole('option', { name: nome })).not.toBeInTheDocument();

    const campo = formulario().getByLabelText('Valor a remanejar');
    for (const valor of ['', 'abc', '0', '-5', '1,001', '200,01']) {
      fireEvent.change(campo, { target: { value: valor } });
      await usuario.click(revisar());
      expect(campo).toHaveAccessibleDescription(valor === '200,01' ? /excede o limite/ : /maior que zero/);
      expect(formulario().queryByRole('button', { name: 'Confirmar remanejamento' })).not.toBeInTheDocument();
    }

    fireEvent.change(campo, { target: { value: '0,01' } });
    await usuario.click(revisar());
    expect(previa('Destino', 'Alimentação').getByText('Novo limite').nextElementSibling).toHaveTextContent('R$ 0,01');
    await usuario.click(formulario().getByRole('button', { name: 'Cancelar' }));
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
    expect(botaoAbrir()).toHaveFocus();
  });

  it('explica a falta de origem e encerra a prévia sem gravar ao trocar de mês', async () => {
    const usuario = userEvent.setup();
    const orcamentos = [limite(lazer, 20000)];
    renderizarApp(rota, construirEstado({ orcamentos }));
    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '80');
    await usuario.click(revisar());
    expect(confirmar()).toBeEnabled();

    await usuario.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(screen.queryByRole('form', { name: /Remanejamento/ })).not.toBeInTheDocument();
    await usuario.click(botaoAbrir());
    expect(screen.getByText(/Defina um limite positivo em uma categoria de despesa ativa neste mês/)).toBeVisible();
    await usuario.click(screen.getByRole('button', { name: 'Mês anterior' }));
    expect(botaoAbrir()).toHaveAttribute('aria-expanded', 'false');
    await usuario.click(botaoAbrir());
    expect(formulario().getByLabelText('Valor a remanejar')).toHaveValue('');
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
  });

  it('exige nova revisão quando o gasto exibido muda entre a prévia e a confirmação', async () => {
    const usuario = userEvent.setup();
    const orcamentos = [limite(lazer, 20000), limite(alimentacao, 40000)];
    const { store } = renderizarApp(rota, construirEstado({ orcamentos, contas: [conta] }));
    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '80');
    await usuario.click(revisar());
    expect(previa('Origem', 'Lazer').getAllByText('R$ 120,00')).toHaveLength(2);

    const transacoes = [despesa(lazer, 5000)];
    act(() => {
      store.aplicar((estado) => ok({ ...estado, transacoes }));
    });
    expect(formulario().getByText(/Revise os valores atualizados/)).toBeVisible();
    expect(previa('Origem', 'Lazer').getByText('R$ 70,00')).toBeVisible();
    expect(formulario().queryByRole('button', { name: 'Confirmar remanejamento' })).not.toBeInTheDocument();
    await usuario.click(revisar());
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
    await usuario.click(confirmar());
    expect(lerEstadoSalvo().orcamentos).toEqual([limite(lazer, 12000), limite(alimentacao, 48000)]);
    expect(lerEstadoSalvo().transacoes).toEqual(transacoes);
  });

  it('preserva os dois limites e o histórico se o armazenamento falhar e permite tentar novamente', async () => {
    const usuario = userEvent.setup();
    const orcamentos = [limite(lazer, 20000), limite(alimentacao, 40000)];
    const { store } = renderizarApp(rota, construirEstado({ orcamentos }));
    const antes = store.getSnapshot();
    await usuario.click(botaoAbrir());
    await preencher(usuario, lazer, alimentacao, '80,00');
    await usuario.click(revisar());

    const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Sem espaço', 'QuotaExceededError');
    });
    try {
      await usuario.click(confirmar());
    } finally {
      gravar.mockRestore();
    }

    const notificacoes = within(screen.getByRole('region', { name: 'Notificações' }));
    expect(notificacoes.getByText(/Não foi possível gravar/)).toBeVisible();
    expect(store.getSnapshot()).toBe(antes);
    expect(lerEstadoSalvo().orcamentos).toEqual(orcamentos);
    expect(formulario().getByLabelText('Categoria de origem')).toHaveValue(lazer);
    expect(formulario().getByLabelText('Categoria de destino')).toHaveValue(alimentacao);
    expect(formulario().getByLabelText('Valor a remanejar')).toHaveValue('80,00');

    await usuario.click(confirmar());
    expect(lerEstadoSalvo().orcamentos).toEqual([limite(lazer, 12000), limite(alimentacao, 48000)]);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
  });
});

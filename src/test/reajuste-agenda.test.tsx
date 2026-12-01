import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { excluirAgendamento, marcarComoPago } from '../domain/agenda';
import { saldoConta } from '../domain/contas';
import { itensPrevistos } from '../domain/fluxoCaixa';
import { confirmarReajuste, planejarReajuste, type DadosReajuste } from '../domain/reajusteAgenda';
import type { Agendamento, Conta, Resultado } from '../domain/types';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const hoje = '2028-01-12';
const conta: Conta = { id: 'cc', nome: 'Corrente', tipo: 'corrente', saldoInicial: 500000, arquivada: false, criadaEm: 1 };

const ocorrencia = (numero: number, vencimento: string, parcial: Partial<Agendamento> = {}): Agendamento => ({
  id: `aluguel-${numero}`,
  descricao: `Aluguel (${numero}/8)`,
  tipo: 'despesa',
  valor: 100000,
  vencimento,
  contaId: conta.id,
  categoriaId: 'cat-moradia',
  criadoEm: numero,
  serie: { grupoId: 'aluguel', numero, total: 8 },
  ...parcial,
});

function valorDe<T>(resultado: Resultado<T>): T {
  if (!resultado.ok) throw new Error(resultado.erro);
  return resultado.valor;
}

const dialogo = () => within(screen.getByRole('dialog', { name: /Editar ocorrência/ }));
const linhasDaPrevia = () => within(dialogo().getByRole('list', { name: 'Ocorrências que serão alteradas' })).getAllByRole('listitem');
const confirmar = () => dialogo().getByRole('button', { name: 'Confirmar reajuste' });

function preencherValor(valor: string) {
  fireEvent.click(dialogo().getByRole('checkbox', { name: 'Alterar valor' }));
  fireEvent.change(dialogo().getByLabelText('Novo valor'), { target: { value: valor } });
}

function selecionarSeguintes() {
  fireEvent.change(dialogo().getByLabelText('Escopo do reajuste'), { target: { value: 'seguintes' } });
}

describe('Reajuste de ocorrências na Agenda', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${hoje}T12:00:00`));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('mostra os meses efetivamente alterados, preserva as baixas e grava um único passo de histórico', async () => {
    const usuario = userEvent.setup();
    const anterior = ocorrencia(1, '2027-12-12');
    const janeiro = ocorrencia(2, hoje);
    const fevereiro = ocorrencia(3, '2028-02-12', { pagoEm: '2028-02-06', transacaoId: 'manual' });
    const marco = ocorrencia(4, '2028-03-12', { pagoEm: '2028-03-10', transacaoId: 'extrato', baixaPorExtrato: true });
    const maio = ocorrencia(6, '2028-05-12', { valor: 99000 });
    const outraSerie = ocorrencia(2, hoje, { id: 'outro-aluguel', serie: { grupoId: 'outro', numero: 2, total: 8 } });
    const transacoes = [fevereiro, marco].map((a) => ({
      id: a.transacaoId!, descricao: a.descricao, data: a.pagoEm!, valor: a.valor,
      contaId: conta.id, categoriaId: a.categoriaId, tipo: a.tipo, criadaEm: a.criadoEm,
    }));
    const inicial = construirEstado({ contas: [conta], agenda: [anterior, janeiro, fevereiro, marco, maio, outraSerie], transacoes });
    const { store, unmount } = renderizarApp('/calendario?mes=2028-01', inicial);
    const botoes = screen.getAllByRole('button', { name: 'Editar ocorrência: Aluguel (2/8)' });
    await usuario.click(botoes[0]);
    expect(dialogo().getByLabelText('Escopo do reajuste')).toHaveDisplayValue('Somente esta ocorrência');
    preencherValor('1200,45');
    expect(linhasDaPrevia()).toHaveLength(1);
    selecionarSeguintes();

    const linhas = linhasDaPrevia();
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toHaveTextContent('janeiro de 2028 · 2/8');
    expect(linhas[0]).toHaveTextContent('Valor de R$ 1.000,00 para R$ 1.200,45');
    expect(linhas[0]).toHaveTextContent('Vencimento de 12/01/2028 para 12/01/2028');
    expect(linhas[1]).toHaveTextContent('maio de 2028 · 6/8');
    expect(linhas[1]).toHaveTextContent('Valor de R$ 990,00 para R$ 1.200,45');
    expect(lerEstadoSalvo().agenda).toEqual(inicial.agenda);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);

    await usuario.click(confirmar());

    const gravado = store.getSnapshot().estado;
    expect(gravado.agenda).toEqual([
      anterior, { ...janeiro, valor: 120045 }, fevereiro, marco, { ...maio, valor: 120045 }, outraSerie,
    ]);
    expect(gravado.transacoes).toEqual(transacoes);
    expect(saldoConta(gravado, conta.id)).toBe(saldoConta(inicial, conta.id));
    expect(screen.getByTestId('total-a-pagar')).toHaveTextContent('R$ 2.200,45');
    expect(within(screen.getByRole('list', { name: 'Próximos vencimentos' })).getByText('R$ 1.200,45')).toBeInTheDocument();
    expect(store.getSnapshot().historico.passado).toHaveLength(1);

    act(() => { valorDe(store.desfazer()); });
    expect(store.getSnapshot().estado.agenda).toEqual(inicial.agenda);
    act(() => { valorDe(store.refazer()); });
    expect(store.getSnapshot().estado.agenda).toEqual(gravado.agenda);
    unmount();
    const { store: reaberto } = renderizarApp('/calendario?mes=2028-05');
    expect(reaberto.getSnapshot().estado.agenda).toEqual(gravado.agenda);
    expect(screen.getByTestId('total-a-pagar')).toHaveTextContent('R$ 1.200,45');
  });

  it('edita uma receita atrasada pelo dia, permite cancelar e transfere a ocorrência ao mês de destino', async () => {
    const usuario = userEvent.setup();
    const receita = ocorrencia(1, '2028-01-11', { descricao: 'Mensalidade (1/8)', tipo: 'receita', categoriaId: 'cat-salario' });
    const pagaManual = ocorrencia(2, '2028-01-13', { pagoEm: hoje, transacaoId: 'manual' });
    const pagaExtrato = ocorrencia(3, '2028-01-14', { pagoEm: hoje, transacaoId: 'extrato', baixaPorExtrato: true });
    const avulsa = ocorrencia(4, '2028-01-15', { serie: undefined });
    const inicial = construirEstado({ contas: [conta], agenda: [receita, pagaManual, pagaExtrato, avulsa] });
    const { store } = renderizarApp('/calendario?mes=2028-01', inicial);
    const listaDoMes = within(screen.getByRole('list', { name: 'Lançamentos do mês' }));
    expect(listaDoMes.getAllByRole('button', { name: /^Editar ocorrência/ })).toHaveLength(1);

    await usuario.click(screen.getByTestId('dia-2028-01-11'));
    const dia = within(screen.getByRole('dialog', { name: 'Lançamentos de 11/01/2028' }));
    await usuario.click(dia.getByRole('button', { name: 'Editar ocorrência: Mensalidade (1/8)' }));
    expect(dialogo().queryByRole('option', { name: 'Esta e as seguintes pendentes' })).not.toBeInTheDocument();
    expect(confirmar()).toBeDisabled();
    await usuario.click(dialogo().getByRole('checkbox', { name: 'Alterar vencimento' }));
    fireEvent.change(dialogo().getByLabelText('Novo vencimento'), { target: { value: '2028-02-03' } });
    expect(linhasDaPrevia()[0]).toHaveTextContent('Vencimento de 11/01/2028 para 03/02/2028');
    await usuario.click(dialogo().getByRole('button', { name: 'Cancelar' }));
    expect(store.getSnapshot().estado.agenda).toEqual(inicial.agenda);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);

    await usuario.click(listaDoMes.getByRole('button', { name: 'Editar ocorrência: Mensalidade (1/8)' }));
    preencherValor('1150,01');
    await usuario.click(dialogo().getByRole('checkbox', { name: 'Alterar vencimento' }));
    fireEvent.change(dialogo().getByLabelText('Novo vencimento'), { target: { value: '2028-02-03' } });
    await usuario.click(confirmar());
    expect(listaDoMes.queryByText(receita.descricao)).not.toBeInTheDocument();
    expect(screen.queryByText('1 lançamento atrasado.')).not.toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Próximo mês' }));
    expect(within(screen.getByTestId('dia-2028-02-03')).getByText(/Mensalidade/)).toHaveTextContent('Pendente');
    expect(screen.getByTestId('total-a-receber')).toHaveTextContent('R$ 1.150,01');
    expect(itensPrevistos(store.getSnapshot().estado, hoje, 30)).toContainEqual(expect.objectContaining({
      origem: { tipo: 'agendamento', id: receita.id }, valor: 115001, data: '2028-02-03', tipo: 'entrada', atrasado: false,
    }));
  });

  it('aplica o dia 31 em cada mês pela ordem da série, mesmo com vencimentos deslocados', () => {
    const anterior = ocorrencia(1, '2028-04-15');
    const janeiro = ocorrencia(2, '2028-01-20');
    const remarcada = ocorrencia(3, '2027-12-20');
    const marco = ocorrencia(4, '2028-03-20', { valor: 99000 });
    const fevereiro = ocorrencia(6, '2028-02-20', { valor: 98000 });
    const jaNoFimDoMes = ocorrencia(7, '2028-04-30');
    const fevereiroSeguinte = ocorrencia(8, '2029-02-20');
    const estado = construirEstado({ agenda: [anterior, fevereiro, marco, janeiro, remarcada, jaNoFimDoMes, fevereiroSeguinte] });
    const dados = { escopo: 'seguintes', dia: 31 } as const;

    const previa = valorDe(planejarReajuste(estado.agenda, janeiro.id, hoje, dados));
    expect(previa.map(({ numero, depois }) => [numero, depois.vencimento, depois.valor])).toEqual([
      [2, '2028-01-31', 100000], [4, '2028-03-31', 99000], [6, '2028-02-29', 98000], [8, '2029-02-28', 100000],
    ]);
    const salvo = valorDe(confirmarReajuste(estado, janeiro.id, hoje, dados, previa));
    expect(salvo.agenda).toEqual([
      anterior, { ...fevereiro, vencimento: '2028-02-29' }, { ...marco, vencimento: '2028-03-31' },
      { ...janeiro, vencimento: '2028-01-31' }, remarcada, jaNoFimDoMes, { ...fevereiroSeguinte, vencimento: '2029-02-28' },
    ]);
  });

  it('impede a confirmação de campos inválidos e de uma edição sem efeito', async () => {
    const usuario = userEvent.setup();
    const janeiro = ocorrencia(1, hoje);
    const { store } = renderizarApp('/calendario?mes=2028-01', construirEstado({ agenda: [janeiro] }));
    await usuario.click(screen.getByRole('button', { name: 'Editar ocorrência: Aluguel (1/8)' }));
    preencherValor('0');
    expect(dialogo().getByLabelText('Novo valor')).toHaveAccessibleDescription(/maior que zero/);
    expect(confirmar()).toBeDisabled();
    fireEvent.change(dialogo().getByLabelText('Novo valor'), { target: { value: '1000,00' } });
    expect(dialogo().getByText('Nenhuma ocorrência será alterada.')).toBeInTheDocument();
    expect(confirmar()).toBeDisabled();

    selecionarSeguintes();
    await usuario.click(dialogo().getByRole('checkbox', { name: 'Alterar vencimento' }));
    fireEvent.change(dialogo().getByLabelText('Novo dia de vencimento'), { target: { value: '30.5' } });
    expect(dialogo().getByLabelText('Novo dia de vencimento')).toHaveAccessibleDescription(/inteiro de 1 a 31/);
    expect(confirmar()).toBeDisabled();
    expect(store.getSnapshot().historico.passado).toHaveLength(0);

    const dataInvalida = { escopo: 'ocorrencia', vencimento: '2028-02-30' } as const;
    expect(confirmarReajuste(store.getSnapshot().estado, janeiro.id, hoje, dataInvalida, []))
      .toMatchObject({ ok: false, campo: 'vencimento' });
  });

  it('pede nova confirmação após uma baixa feita desde a prévia e preserva o valor pago', async () => {
    const usuario = userEvent.setup();
    const janeiro = ocorrencia(1, hoje);
    const fevereiro = ocorrencia(2, '2028-02-12');
    const { store } = renderizarApp('/calendario?mes=2028-01', construirEstado({ contas: [conta], agenda: [janeiro, fevereiro] }));
    await usuario.click(screen.getByRole('button', { name: 'Editar ocorrência: Aluguel (1/8)' }));
    preencherValor('1100,00');
    selecionarSeguintes();
    expect(linhasDaPrevia()).toHaveLength(2);

    act(() => {
      valorDe(store.aplicar((estado) => marcarComoPago(estado, fevereiro.id, {
        contaId: conta.id, categoriaId: fevereiro.categoriaId, data: hoje,
      })));
    });
    await usuario.click(confirmar());
    expect(dialogo().getByRole('alert')).toHaveTextContent('dados da prévia mudaram');
    expect(linhasDaPrevia()).toHaveLength(1);
    expect(linhasDaPrevia()[0]).toHaveTextContent('janeiro de 2028');
    expect(store.getSnapshot().estado.agenda[0]).toEqual(janeiro);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);

    await usuario.click(confirmar());
    const estado = store.getSnapshot().estado;
    expect(estado.agenda[0].valor).toBe(110000);
    expect(estado.agenda[1]).toMatchObject({ valor: 100000, pagoEm: hoje, transacaoId: estado.transacoes[0].id });
    expect(estado.transacoes[0].valor).toBe(100000);
  });

  it('recalcula os elegíveis após a virada do dia e recusa a confirmação se a ocorrência inicial for excluída', async () => {
    const usuario = userEvent.setup();
    const janeiro = ocorrencia(1, '2028-01-15');
    const remarcadaParaHoje = ocorrencia(2, hoje);
    const { store } = renderizarApp('/calendario?mes=2028-01', construirEstado({ agenda: [janeiro, remarcadaParaHoje] }));
    await usuario.click(screen.getByRole('button', { name: 'Editar ocorrência: Aluguel (1/8)' }));
    preencherValor('1100,00');
    selecionarSeguintes();
    expect(linhasDaPrevia()).toHaveLength(2);

    vi.setSystemTime(new Date('2028-01-13T12:00:00'));
    await usuario.click(confirmar());
    expect(dialogo().getByRole('alert')).toHaveTextContent('dados da prévia mudaram');
    expect(linhasDaPrevia()).toHaveLength(1);
    expect(store.getSnapshot().estado.agenda).toEqual([janeiro, remarcadaParaHoje]);

    act(() => { valorDe(store.aplicar((estado) => excluirAgendamento(estado, janeiro.id))); });
    await usuario.click(confirmar());
    expect(dialogo().getByRole('alert')).toHaveTextContent('ocorrência escolhida foi excluída');
    expect(confirmar()).toBeDisabled();
    expect(lerEstadoSalvo().agenda).toEqual([remarcadaParaHoje]);
  });

  it('recusa o reajuste inteiro se a ocorrência inicial for paga ou atrasar após a prévia', () => {
    const janeiro = ocorrencia(1, hoje);
    const fevereiro = ocorrencia(2, '2028-02-12');
    const estado = construirEstado({ agenda: [janeiro, fevereiro] });
    const dados: DadosReajuste = { escopo: 'seguintes', valor: 110000 };
    const previa = valorDe(planejarReajuste(estado.agenda, janeiro.id, hoje, dados));

    expect(confirmarReajuste(estado, janeiro.id, '2028-01-13', dados, previa))
      .toMatchObject({ ok: false, erro: expect.stringContaining('está atrasada') });
    const paga = construirEstado({ agenda: [{ ...janeiro, pagoEm: hoje, transacaoId: 'extrato', baixaPorExtrato: true }, fevereiro] });
    expect(confirmarReajuste(paga, janeiro.id, hoje, dados, previa))
      .toMatchObject({ ok: false, erro: expect.stringContaining('já foi paga') });
  });

  it('detecta mudanças nos valores da prévia mesmo quando as ocorrências selecionadas são as mesmas', () => {
    const janeiro = ocorrencia(1, hoje);
    const fevereiro = ocorrencia(2, '2028-02-12');
    const dados: DadosReajuste = { escopo: 'seguintes', dia: 20 };
    const previa = valorDe(planejarReajuste([janeiro, fevereiro], janeiro.id, hoje, dados));
    const estado = construirEstado({ agenda: [janeiro, { ...fevereiro, valor: 123456 }] });
    expect(confirmarReajuste(estado, janeiro.id, hoje, dados, previa)).toMatchObject({ ok: false, erro: expect.stringContaining('prévia mudaram') });
    const atualizada = valorDe(planejarReajuste(estado.agenda, janeiro.id, hoje, dados));
    expect(valorDe(confirmarReajuste(estado, janeiro.id, hoje, dados, atualizada)).agenda[1]).toMatchObject({
      valor: 123456, vencimento: '2028-02-20',
    });
  });

  it('mantém a edição na tela após erro de armazenamento e permite gravar o lote na nova tentativa', async () => {
    const usuario = userEvent.setup();
    const agenda = [ocorrencia(1, hoje), ocorrencia(2, '2028-02-12')];
    const { store } = renderizarApp('/calendario?mes=2028-01', construirEstado({ agenda }));
    await usuario.click(screen.getByRole('button', { name: 'Editar ocorrência: Aluguel (1/8)' }));
    preencherValor('1100,00');
    selecionarSeguintes();
    await usuario.click(dialogo().getByRole('checkbox', { name: 'Alterar vencimento' }));
    fireEvent.change(dialogo().getByLabelText('Novo dia de vencimento'), { target: { value: '31' } });
    expect(linhasDaPrevia()[1]).toHaveTextContent('Vencimento de 12/02/2028 para 29/02/2028');

    const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Sem espaço'); });
    await usuario.click(confirmar());
    expect(dialogo().getByRole('alert')).toHaveTextContent('Não foi possível gravar');
    expect(dialogo().getByLabelText('Novo valor')).toHaveValue('1100,00');
    expect(dialogo().getByLabelText('Novo dia de vencimento')).toHaveValue(31);
    expect(store.getSnapshot().estado.agenda).toEqual(agenda);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
    expect(lerEstadoSalvo().agenda).toEqual(agenda);

    await usuario.click(confirmar());
    expect(gravar).toHaveBeenCalledTimes(2);
    expect(lerEstadoSalvo().agenda.map(({ valor, vencimento }) => [valor, vencimento])).toEqual([
      [110000, '2028-01-31'], [110000, '2028-02-29'],
    ]);
    expect(store.getSnapshot().historico.passado).toHaveLength(1);
  });
});

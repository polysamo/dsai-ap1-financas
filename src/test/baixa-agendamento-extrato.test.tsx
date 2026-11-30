import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { alertaVencimentos, excluirAgendamento, situacaoAgendamento } from '../domain/agenda';
import { rascunhoDaConta } from '../domain/conciliacao';
import { saldoConta } from '../domain/contas';
import { hojeISO } from '../domain/date';
import { itensPrevistos } from '../domain/fluxoCaixa';
import { aplicarLote, excluirLote } from '../domain/lote';
import { editarTransacao, excluirTransacao } from '../domain/transacoes';
import type { Agendamento, Conta, Transacao } from '../domain/types';
import { Store } from '../state/store';
import { CHAVE_ESTADO, exportarJson, importarJson } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const conta: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const outraConta: Conta = { ...conta, id: 'outra', nome: 'Outra conta', criadaEm: 2 };

function agendamento(id: string, campos: Partial<Agendamento> = {}): Agendamento {
  return { id, descricao: id, contaId: conta.id, categoriaId: 'cat-alimentacao', tipo: 'despesa', valor: 1000, vencimento: '2026-11-03', criadoEm: 1, ...campos };
}

function movimento(id: string, campos: Partial<Transacao> = {}): Transacao {
  return { id, descricao: id, contaId: conta.id, categoriaId: 'cat-transporte', tipo: 'despesa', valor: 1000, data: '2026-11-03', criadaEm: 1, ...campos };
}

type Usuario = ReturnType<typeof userEvent.setup>;

async function carregarCsv(usuario: Usuario, linhas: string) {
  await usuario.upload(screen.getByLabelText('Arquivo CSV'), new File([`Data;Descrição;Valor\n${linhas}\n`], 'extrato.csv'));
  await screen.findByRole('list', { name: 'Prévia da importação' });
}

function linhaOfx(descricao: string, valor: string, fitid: string, tipo = 'DEBIT') {
  return `<STMTTRN><TRNTYPE>${tipo}<DTPOSTED>20261103<TRNAMT>${valor}<FITID>${fitid}<NAME>${descricao}</STMTTRN>`;
}

async function carregarOfx(usuario: Usuario, formato: 'ofx' | 'qfx', linhas: string, saldo: string) {
  const texto = `<OFX><STMTRS><BANKACCTFROM><BANKID>1<ACCTID>123</BANKACCTFROM><BANKTRANLIST>${linhas}</BANKTRANLIST><LEDGERBAL><BALAMT>${saldo}<DTASOF>20261105</LEDGERBAL></STMTRS></OFX>`;
  await usuario.upload(screen.getByLabelText('Arquivo OFX'), new File([texto], `extrato.${formato}`));
  await screen.findByRole('list', { name: 'Prévia da importação OFX' });
}

const seletor = (linha: number) => screen.getByLabelText(`Agendamento para a linha ${linha}`);
const agenda = () => screen.getByRole('list', { name: 'Lançamentos do mês' });

it('quita uma parcela na importação CSV, recusa desfazer o lote e reabre sem mexer no movimento após recarregar', async () => {
  const usuario = userEvent.setup();
  const primeira = agendamento('aluguel-1', { descricao: 'Aluguel (1/2)', serie: { grupoId: 'aluguel', numero: 1, total: 2 } });
  const segunda = agendamento('aluguel-2', { descricao: 'Aluguel (2/2)', vencimento: '2026-12-03', serie: { grupoId: 'aluguel', numero: 2, total: 2 } });
  const { unmount, store } = renderizarApp('/importar', construirEstado({ contas: [conta], agenda: [primeira, segunda] }));
  await carregarCsv(usuario, '02/11/2026;Outra compra;-4,00\n04/11/2026;PIX imobiliária;-10,00');
  expect(seletor(3)).toHaveValue('');
  expect(itensPrevistos(lerEstadoSalvo(), '2026-11-02', 7).map((i) => i.origem.id)).toEqual([primeira.id]);
  await usuario.selectOptions(screen.getByLabelText('Categoria da linha 3'), 'cat-transporte');
  await usuario.selectOptions(seletor(3), primeira.id);
  expect(lerEstadoSalvo().agenda).toEqual([primeira, segunda]);
  await usuario.click(screen.getByRole('button', { name: 'Importar 2 transações' }));

  const confirmado = lerEstadoSalvo();
  const transacao = confirmado.transacoes[1];
  expect(confirmado.transacoes).toHaveLength(2);
  expect(transacao).toMatchObject({ descricao: 'PIX imobiliária', categoriaId: 'cat-transporte', data: '2026-11-04' });
  expect(confirmado.agenda).toEqual([{ ...primeira, pagoEm: '2026-11-04', transacaoId: transacao.id, baixaPorExtrato: true }, segunda]);
  expect(confirmado.importacoes[0].transacaoIds[1]).toBe(transacao.id);
  expect(saldoConta(confirmado, conta.id)).toBe(8600);
  expect(alertaVencimentos(confirmado, '2026-11-02').proximos).toEqual([]);
  expect(itensPrevistos(confirmado, '2026-11-02', 7)).toEqual([]);
  const antesDaRecusa = store.getSnapshot();
  await usuario.click(screen.getByRole('button', { name: 'Desfazer importação' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/Desfaça o vínculo.*Agenda/);
  expect(store.getSnapshot()).toBe(antesDaRecusa);
  expect(lerEstadoSalvo()).toEqual(confirmado);

  unmount();
  renderizarApp('/calendario?mes=2026-11');
  expect(within(agenda()).getByText('Pago')).toBeVisible();
  expect(within(agenda()).getByText(/pago em 04\/11\/2026 · Extrato: PIX imobiliária/)).toBeVisible();
  expect(screen.getByTestId('total-ja-pago')).toHaveTextContent('10,00');
  await usuario.click(within(agenda()).getByRole('button', { name: 'Desfazer vínculo: Aluguel (1/2)' }));

  const reaberto = lerEstadoSalvo();
  const situacao = situacaoAgendamento(primeira, hojeISO()) === 'atrasado' ? 'Atrasado' : 'Pendente';
  expect(within(agenda()).getByText(situacao)).toBeVisible();
  expect(reaberto).toEqual({ ...confirmado, agenda: [primeira, segunda] });
  expect(saldoConta(reaberto, conta.id)).toBe(8600);
  expect(itensPrevistos(reaberto, '2026-11-02', 7).map((i) => i.origem.id)).toEqual([primeira.id]);
});

it('mostra os candidatos por conta e distância, aplica a janela inclusiva e impede reutilizar o mesmo agendamento', async () => {
  const usuario = userEvent.setup();
  const semConta = agendamento('sem-conta', { contaId: undefined });
  const candidatas = [
    semConta,
    agendamento('limite-depois', { vencimento: '2026-11-10' }),
    agendamento('mais-proximo', { vencimento: '2026-11-04' }),
    agendamento('limite-antes', { vencimento: '2026-10-27' }),
    agendamento('fora-antes', { vencimento: '2026-10-26' }),
    agendamento('fora-depois', { vencimento: '2026-11-11' }),
    agendamento('outro-valor', { valor: 1001 }),
    agendamento('outra-conta', { contaId: outraConta.id }),
    agendamento('pago', { pagoEm: '2026-11-02' }),
  ];
  renderizarApp('/importar', construirEstado({ contas: [conta, outraConta], agenda: candidatas }));
  await carregarCsv(usuario, '03/11/2026;Débito um;-10,00\n03/11/2026;Débito dois;-10,00\n03/11/2026;Crédito;10,00\n31/11/2026;Inválido;-10,00');
  const opcoes = within(seletor(2)).getAllByRole<HTMLOptionElement>('option');
  expect(opcoes.map((o) => o.value)).toEqual(['', 'mais-proximo', 'limite-depois', 'limite-antes', 'sem-conta']);
  expect(screen.getAllByText('Correspondência ambígua. Confira as opções.')).toHaveLength(2);
  expect(screen.queryByLabelText('Agendamento para a linha 4')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Agendamento para a linha 5')).not.toBeInTheDocument();

  await usuario.selectOptions(seletor(2), semConta.id);
  expect(within(seletor(3)).getByRole('option', { name: /sem-conta.*Em uso na linha 2/ })).toBeDisabled();
  await usuario.selectOptions(seletor(2), '');
  expect(within(seletor(3)).getByRole('option', { name: /sem-conta/ })).toBeEnabled();
  await usuario.click(screen.getByLabelText('Importar linha 3'));
  expect(screen.queryByLabelText('Agendamento para a linha 3')).not.toBeInTheDocument();
  await usuario.selectOptions(seletor(2), semConta.id);
  await usuario.click(screen.getByRole('button', { name: 'Importar 2 transações' }));
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes.map((t) => t.descricao)).toEqual(['Débito um', 'Crédito']);
  expect(salvo.agenda.find((a) => a.id === semConta.id)).toMatchObject({ transacaoId: salvo.transacoes[0].id, baixaPorExtrato: true });
  expect(salvo.agenda.filter((a) => a.baixaPorExtrato)).toHaveLength(1);
});

it('importa OFX avulso com escolha opcional e mantém transferências identificadas fora das sugestões em nova revisão', async () => {
  const usuario = userEvent.setup();
  const a = agendamento('Conta a pagar');
  const b = agendamento('Outra conta a pagar', { valor: 2000 });
  const { unmount } = renderizarApp('/importar-ofx', construirEstado({ contas: [conta], agenda: [a, b] }));
  await carregarOfx(usuario, 'ofx', linhaOfx('Débito comum', '-10.00', 'D1') + linhaOfx('Transferência', '-20.00', 'T1', 'XFER'), '70.00');
  expect(seletor(1)).toHaveValue('');
  expect(screen.queryByLabelText('Agendamento para a linha 2')).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Importar 2 transações' }));
  expect(lerEstadoSalvo().agenda).toEqual([a, b]);
  expect(lerEstadoSalvo().transacoes[1]).toMatchObject({ fitid: 'T1', tipoOfx: 'XFER' });

  unmount();
  renderizarApp('/importar');
  await carregarCsv(usuario, '03/11/2026;Transferência;-20,00\n03/11/2026;Débito comum;-10,00');
  expect(screen.queryByLabelText('Agendamento para a linha 2')).not.toBeInTheDocument();
  await usuario.selectOptions(seletor(3), a.id);
  await usuario.click(screen.getByRole('button', { name: 'Confirmar vínculos com a Agenda' }));
  const salvo = lerEstadoSalvo();
  expect(salvo.importacoes).toHaveLength(1);
  expect(salvo.transacoes).toHaveLength(2);
  expect(salvo.agenda).toEqual([{ ...a, pagoEm: '2026-11-03', transacaoId: salvo.transacoes[0].id, baixaPorExtrato: true }, b]);
  await carregarCsv(usuario, '03/11/2026;Débito comum;-10,00');
  expect(screen.queryByRole('list', { name: 'Sugestões de baixa' })).not.toBeInTheDocument();
  expect(lerEstadoSalvo()).toEqual(salvo);
});

it('integra QFX à conciliação e reverte e reaplica lote, baixas e rascunho juntos', async () => {
  const usuario = userEvent.setup();
  const jaExiste = movimento('existente', { descricao: 'Fornecedor registrado', fitid: 'D1', data: '2026-11-01' });
  const pagar = agendamento('pagar', { vencimento: '2026-10-26' });
  const receber = agendamento('receber', { tipo: 'receita', valor: 2500, categoriaId: 'cat-salario', contaId: undefined });
  const inicial = construirEstado({ contas: [conta], transacoes: [jaExiste], agenda: [pagar, receber] });
  const { store } = renderizarApp('/importar-ofx', inicial);
  await carregarOfx(usuario, 'qfx', linhaOfx('Descrição no QFX', '-22.00', 'D1') + linhaOfx('Crédito em conta', '25.00', 'R1', 'CREDIT'), '115.00');
  expect(screen.getByText('Linha 1 · Fornecedor registrado')).toBeVisible();
  expect(screen.getByText(/01\/11\/2026 · Débito/)).toBeVisible();
  await usuario.selectOptions(seletor(1), pagar.id);
  await usuario.selectOptions(seletor(2), receber.id);
  await usuario.click(screen.getByRole('button', { name: 'Importar e conciliar' }));

  expect(screen.getByRole('checkbox', { name: 'Conciliar Fornecedor registrado' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Conciliar Crédito em conta' })).toBeChecked();
  const salvo = lerEstadoSalvo();
  const novoId = salvo.transacoes[1].id;
  expect(salvo.transacoes).toHaveLength(2);
  expect(salvo.transacoes[0]).toEqual(jaExiste);
  expect(salvo.agenda).toEqual([
    { ...pagar, pagoEm: '2026-11-01', transacaoId: jaExiste.id, baixaPorExtrato: true },
    expect.objectContaining({ id: receber.id, pagoEm: '2026-11-03', transacaoId: novoId, baixaPorExtrato: true }),
  ]);
  expect(salvo.importacoes[0].transacaoIds).toEqual([novoId]);
  expect(rascunhoDaConta(salvo, conta.id)).toMatchObject({ data: '2026-11-05', saldoExtrato: 11500, marcadas: [jaExiste.id, novoId] });

  act(() => { expect(store.desfazer().ok).toBe(true); });
  expect(lerEstadoSalvo()).toEqual(JSON.parse(JSON.stringify(inicial)));
  act(() => { expect(store.refazer().ok).toBe(true); });
  expect(lerEstadoSalvo()).toEqual(salvo);
});

it('mantém a prévia ao recusar vínculo desatualizado e ao falhar a gravação integrada, permitindo corrigir e repetir', async () => {
  const usuario = userEvent.setup();
  const antiga = agendamento('antiga');
  const substituta = agendamento('substituta');
  const { store } = renderizarApp('/importar', construirEstado({ contas: [conta], agenda: [antiga, substituta] }));
  await carregarCsv(usuario, '03/11/2026;Débito do extrato;-10,00');
  await usuario.selectOptions(seletor(2), antiga.id);
  act(() => { expect(store.aplicar((s) => excluirAgendamento(s, antiga.id)).ok).toBe(true); });
  const snapshot = store.getSnapshot();
  const salvo = lerEstadoSalvo();
  const conciliar = () => screen.getByRole('button', { name: 'Importar e conciliar' });
  await usuario.click(conciliar());
  expect(screen.getByRole('alert')).toHaveTextContent(/vínculo da linha 2 deixou de ser elegível/i);
  expect(screen.getByRole('list', { name: 'Prévia da importação' })).toBeVisible();
  expect(store.getSnapshot()).toBe(snapshot);
  expect(lerEstadoSalvo()).toEqual(salvo);

  await usuario.click(screen.getByRole('button', { name: 'Descartar vínculo da linha 2' }));
  await usuario.selectOptions(seletor(2), substituta.id);
  const setItem = Storage.prototype.setItem;
  const impedir = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, chave, valor) {
    if (chave === CHAVE_ESTADO) throw new Error('Armazenamento cheio');
    setItem.call(this, chave, valor);
  });
  try {
    await usuario.click(conciliar());
    expect(screen.getByRole('alert')).toHaveTextContent(/Não foi possível gravar no navegador/);
    expect(store.getSnapshot()).toBe(snapshot);
    expect(lerEstadoSalvo()).toEqual(salvo);
    expect(seletor(2)).toHaveValue(substituta.id);
  } finally {
    impedir.mockRestore();
  }
  await usuario.click(conciliar());
  const confirmado = lerEstadoSalvo();
  expect(confirmado.agenda[0]).toMatchObject({ id: substituta.id, transacaoId: confirmado.transacoes[0].id });
  expect(rascunhoDaConta(confirmado, conta.id).marcadas).toEqual([confirmado.transacoes[0].id]);
});

it('reutiliza somente a duplicata inequívoca em período protegido e preserva a origem da baixa no backup', async () => {
  const usuario = userEvent.setup();
  const bancario = movimento('bancario', { descricao: 'Tarifa bancária' });
  const ajuste = movimento('ajuste', { descricao: 'Ajuste de conciliação' });
  const manual = movimento('manual', { descricao: 'Mercado manual', data: '2026-11-06' });
  const legado = agendamento('baixa-manual', { descricao: 'Mercado agendado', pagoEm: manual.data, transacaoId: manual.id });
  const pendente = agendamento('conta-banco', { descricao: 'Tarifa agendada' });
  const conciliacoes = { fechadas: [{
    id: 'fechamento', contaId: conta.id, data: '2026-11-03', saldoExtrato: 8000,
    transacaoIds: [bancario.id, ajuste.id], ajuste: -1000, ajusteId: ajuste.id, criadaEm: 1,
  }], rascunhos: {} };
  const { unmount } = renderizarApp('/importar', construirEstado({
    contas: [conta], transacoes: [bancario, ajuste, manual], agenda: [pendente, legado], conciliacoes,
  }));
  await carregarCsv(usuario, '03/11/2026;Tarifa bancária;-10,00\n03/11/2026;Tarifa bancária;-10,00\n03/11/2026;Ajuste de conciliação;-10,00\n06/11/2026;Mercado manual;-10,00\n03/11/2026;Nova protegida;-10,00');
  expect(screen.queryByRole('list', { name: 'Sugestões de baixa' })).not.toBeInTheDocument();
  await carregarCsv(usuario, '03/11/2026;Tarifa bancária;-10,00');
  expect(seletor(2)).toHaveValue('');
  await usuario.selectOptions(seletor(2), pendente.id);
  await usuario.click(screen.getByRole('button', { name: 'Confirmar vínculos com a Agenda' }));
  expect(screen.queryByRole('list', { name: 'Sugestões de baixa' })).not.toBeInTheDocument();
  const salvo = lerEstadoSalvo();
  expect(salvo.conciliacoes).toEqual(conciliacoes);
  expect(salvo.transacoes).toEqual([bancario, ajuste, manual]);
  expect(salvo.importacoes).toEqual([]);
  expect(salvo.agenda[0]).toMatchObject({ pagoEm: bancario.data, transacaoId: bancario.id, baixaPorExtrato: true });

  const backup = importarJson(exportarJson(salvo));
  if (!backup.ok) throw new Error(backup.erro);
  unmount();
  renderizarApp('/calendario?mes=2026-11', backup.valor);
  await usuario.click(within(agenda()).getByRole('button', { name: 'Desfazer vínculo: Tarifa agendada' }));
  expect(lerEstadoSalvo()).toEqual({ ...salvo, agenda: [pendente, legado] });
  await usuario.click(within(agenda()).getByRole('button', { name: 'Reabrir Mercado agendado' }));
  expect(lerEstadoSalvo()).toMatchObject({ transacoes: [bancario, ajuste], conciliacoes });
  expect(lerEstadoSalvo().agenda[1]).not.toHaveProperty('pagoEm');
});

it('protege os dados financeiros do movimento vinculado em operações individuais e em lote, permitindo recategorizar', () => {
  const vinculada = movimento('vinculada');
  const livre = movimento('livre');
  const estado = construirEstado({
    contas: [conta, outraConta], transacoes: [vinculada, livre],
    agenda: [agendamento('conta', { transacaoId: vinculada.id, pagoEm: vinculada.data, baixaPorExtrato: true })],
  });
  const store = new Store(localStorage);
  expect(store.substituir(estado).ok).toBe(true);
  const impedimento = { ok: false, erro: expect.stringMatching(/Desfaça o vínculo.*Agenda/) };
  for (const mudanca of [
    { contaId: outraConta.id }, { data: '2026-11-05' }, { valor: 1001 }, { tipo: 'receita' as const, categoriaId: 'cat-salario' },
  ]) {
    expect(store.aplicar((s) => editarTransacao(s, vinculada.id, { ...vinculada, ...mudanca }))).toMatchObject(impedimento);
  }
  expect(store.aplicar((s) => excluirTransacao(s, vinculada.id))).toMatchObject(impedimento);
  expect(lerEstadoSalvo()).toEqual(estado);

  const ids = new Set([vinculada.id, livre.id]);
  const mover = aplicarLote(estado, ids, { tipo: 'conta', contaId: outraConta.id });
  expect(mover).toMatchObject({ ok: true, valor: {
    alteradas: 1, puladas: [{ id: vinculada.id, motivo: impedimento.erro }],
    estado: { transacoes: [vinculada, { ...livre, contaId: outraConta.id }] },
  } });
  expect(excluirLote(estado, ids)).toMatchObject({ ok: true, valor: {
    alteradas: 1, puladas: [{ id: vinculada.id, motivo: impedimento.erro }], estado: { transacoes: [vinculada] },
  } });
  expect(store.aplicar((s) => editarTransacao(s, vinculada.id, {
    ...vinculada, categoriaId: 'cat-alimentacao', descricao: 'Descrição revisada', tags: ['extrato'],
  })).ok).toBe(true);
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes[0]).toEqual({ ...vinculada, categoriaId: 'cat-alimentacao', descricao: 'Descrição revisada', tags: ['extrato'] });
  expect(salvo.agenda).toEqual(estado.agenda);
  expect(saldoConta(salvo, conta.id)).toBe(saldoConta(estado, conta.id));
  expect(store.aplicar((s) => excluirAgendamento(s, 'conta')).ok).toBe(true);
  expect(lerEstadoSalvo()).toEqual({ ...salvo, agenda: [] });
  expect(store.aplicar((s) => excluirTransacao(s, vinculada.id)).ok).toBe(true);
  expect(lerEstadoSalvo().transacoes).toEqual([livre]);
});

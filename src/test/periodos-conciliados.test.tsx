import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { criarAgendamentos, marcarComoPago, reabrirAgendamento } from '../domain/agenda';
import { excluirPagamento, registrarPagamento } from '../domain/cartoes';
import { fecharConciliacao, historicoConta, rascunhoDaConta, reabrirUltima, salvarRascunho } from '../domain/conciliacao';
import { arquivarConta, editarConta, excluirConta, reativarConta, saldoContaAte } from '../domain/contas';
import { desfazerImportacao } from '../domain/csv';
import { aplicarLote, excluirLote } from '../domain/lote';
import { criarTransacao, editarTransacao, excluirTransacao } from '../domain/transacoes';
import { criarTransferencia, editarTransferencia, excluirTransferencia } from '../domain/transferencias';
import { ok, type AppState, type Conta, type Resultado, type Transacao } from '../domain/types';
import { Store } from '../state/store';
import { CHAVE_ESTADO, salvar } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const corte = '2026-09-30';
const posterior = '2026-10-01';
const banco: Conta = { id: 'banco', nome: 'Corrente', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 };
const poupanca: Conta = { ...banco, id: 'poupanca', nome: 'Poupança', criadaEm: 2 };
const cartao: Conta = {
  ...banco, id: 'cartao', nome: 'Visa', tipo: 'cartao', saldoInicial: 0, criadaEm: 3,
  cartao: { diaFechamento: 20, diaVencimento: 27, limite: 100000 },
};
const protegida = /Corrente: período protegido até 30\/09\/2026/;

function despesa(id: string, data = corte, contaId = banco.id): Transacao {
  return { id, contaId, data, valor: 1000, tipo: 'despesa', categoriaId: 'cat-alimentacao', descricao: id, criadaEm: 1 };
}

function valor<T>(resultado: Resultado<T>): T {
  if (!resultado.ok) throw new Error(resultado.erro);
  return resultado.valor;
}

function fechar(estado: AppState, data = corte, contaId = banco.id): AppState {
  const corteAnterior = historicoConta(estado, contaId)[0]?.data ?? '';
  const rascunho = {
    data,
    saldoExtrato: saldoContaAte(estado, contaId, data),
    marcadas: estado.transacoes.filter((t) => t.contaId === contaId && t.data > corteAnterior && t.data <= data).map((t) => t.id),
  };
  return valor(fecharConciliacao(valor(salvarRascunho(estado, contaId, rascunho)), contaId));
}

function storeCom(estado: AppState) {
  salvar(estado, localStorage);
  return new Store(localStorage);
}

function verificarRecusa(store: Store, operacao: Parameters<Store['aplicar']>[0], erro = protegida) {
  const antes = store.getSnapshot();
  const persistido = localStorage.getItem(CHAVE_ESTADO);
  expect(store.aplicar(operacao)).toMatchObject({ ok: false, erro: expect.stringMatching(erro) });
  expect(store.getSnapshot()).toBe(antes);
  expect(localStorage.getItem(CHAVE_ESTADO)).toBe(persistido);
}

it('protege os dois lados da edição e permite corrigir metadados de um movimento do dia do corte', () => {
  const noCorte = despesa('No corte');
  const depois = despesa('Posterior', posterior);
  const emOutra = despesa('Outra conta', corte, poupanca.id);
  const store = storeCom(fechar(construirEstado({ contas: [banco, poupanca], transacoes: [noCorte, depois, emOutra] })));
  verificarRecusa(store, (s) => criarTransacao(s, despesa('Retroativa')));
  verificarRecusa(store, (s) => editarTransacao(s, noCorte.id, { ...noCorte, contaId: poupanca.id }));
  verificarRecusa(store, (s) => editarTransacao(s, depois.id, { ...depois, data: corte }));
  verificarRecusa(store, (s) => editarTransacao(s, emOutra.id, { ...emOutra, contaId: banco.id }));
  verificarRecusa(store, (s) => editarTransacao(s, noCorte.id, { ...noCorte, valor: 500 }));
  verificarRecusa(store, (s) => excluirTransacao(s, noCorte.id));
  valor(store.aplicar((s) => editarTransacao(s, noCorte.id, { ...noCorte, descricao: 'Mercado', tags: ['casa'], categoriaId: 'cat-saude' })));
  valor(store.aplicar((s) => criarTransacao(s, despesa('Outra retroativa', corte, poupanca.id))));
  valor(store.aplicar((s) => excluirTransacao(s, depois.id)));
  const salvo = lerEstadoSalvo();
  expect(salvo.transacoes.find((t) => t.id === noCorte.id)).toMatchObject({ descricao: 'Mercado', tags: ['casa'], categoriaId: 'cat-saude' });
  expect(saldoContaAte(salvo, banco.id, corte)).toBe(9000);
  expect(saldoContaAte(salvo, poupanca.id, corte)).toBe(8000);
});

it('recusa uma edição aberta antes do fechamento e mantém o valor digitado', async () => {
  const movimento = despesa('Padaria');
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/transacoes?texto=Padaria', construirEstado({ contas: [banco], transacoes: [movimento] }));
  await usuario.click(screen.getByRole('button', { name: 'Editar Padaria' }));
  const formulario = screen.getByRole('form', { name: 'Editar transação' });
  const valorDigitado = within(formulario).getByLabelText('Valor');
  fireEvent.change(valorDigitado, { target: { value: '25,00' } });
  act(() => { valor(store.aplicar((s) => ok(fechar(s)))); });

  const anterior = store.getSnapshot();
  await usuario.click(within(formulario).getByRole('button', { name: 'Salvar alterações' }));
  expect(within(formulario).getByRole('alert')).toHaveTextContent(protegida);
  expect(valorDigitado).toHaveValue('25,00');
  expect(store.getSnapshot()).toBe(anterior);
  expect(lerEstadoSalvo().transacoes).toEqual([movimento]);
});

it('usa o corte persistido para proteger o saldo inicial, até com conta vazia e arquivada', () => {
  const estado = construirEstado({ contas: [banco, poupanca] });
  const rascunho = valor(salvarRascunho(estado, banco.id, { data: corte, saldoExtrato: 10000, marcadas: [] }));
  expect(editarConta(rascunho, banco.id, { ...banco, saldoInicial: 5 }).ok).toBe(true);
  storeCom(fechar(rascunho));
  const recarregado = new Store(localStorage);
  verificarRecusa(recarregado, (s) => editarConta(s, banco.id, { ...banco, saldoInicial: 5 }));
  verificarRecusa(recarregado, (s) => editarConta(s, banco.id, { ...cartao, nome: banco.nome }));
  verificarRecusa(recarregado, (s) => excluirConta(s, banco.id));
  valor(recarregado.aplicar((s) => arquivarConta(s, banco.id)));
  verificarRecusa(recarregado, (s) => excluirConta(s, banco.id));
  valor(recarregado.aplicar((s) => reativarConta(s, banco.id)));
  valor(recarregado.aplicar((s) => editarConta(s, banco.id, { ...banco, nome: 'Banco' })));
  expect(lerEstadoSalvo().contas[0]).toMatchObject({ nome: 'Banco', saldoInicial: 10000, arquivada: false });
});

it('pula itens protegidos em lotes mistos, registra cada lote uma vez e recusa o lote todo bloqueado', () => {
  const antiga = despesa('Antiga');
  const futura = despesa('Futura', posterior);
  const store = storeCom(fechar(construirEstado({ contas: [banco, poupanca], transacoes: [antiga, futura] })));
  const ids = new Set([antiga.id, futura.id]);
  valor(store.aplicar((s) => {
    const lote = valor(aplicarLote(s, ids, { tipo: 'conta', contaId: poupanca.id }));
    expect(lote).toMatchObject({ alteradas: 1, puladas: [{ id: antiga.id, motivo: expect.stringMatching(protegida) }] });
    return ok(lote.estado);
  }));
  expect(store.getSnapshot().historico.passado).toHaveLength(1);
  const somenteProtegida = new Set([antiga.id]);
  verificarRecusa(store, (s) => {
    const lote = excluirLote(s, somenteProtegida);
    return lote.ok ? ok(lote.valor.estado) : lote;
  });
  valor(store.aplicar((s) => {
    const lote = valor(excluirLote(s, ids));
    expect(lote).toMatchObject({ alteradas: 1, puladas: [{ id: antiga.id, motivo: expect.stringMatching(protegida) }] });
    return ok(lote.estado);
  }));
  expect(lerEstadoSalvo().transacoes).toEqual([antiga]);
  expect(store.getSnapshot().historico.passado).toHaveLength(2);
  valor(store.desfazer());
  expect(lerEstadoSalvo().transacoes).toContainEqual({ ...futura, contaId: poupanca.id });
  valor(store.refazer());
  expect(lerEstadoSalvo().transacoes).toEqual([antiga]);
});

it('recusa transferências e pagamentos que alterariam um saldo protegido e permite os posteriores', () => {
  const transferencia = { contaOrigemId: poupanca.id, contaDestinoId: banco.id, valor: 2000, data: corte, descricao: 'Reserva' };
  const pagamento = { contaOrigemId: banco.id, contaCartaoId: cartao.id, mesFatura: '2026-10', valor: 100, data: corte };
  let estado = construirEstado({ contas: [banco, poupanca, cartao], transacoes: [despesa('Compra', corte, cartao.id)] });
  estado = valor(criarTransferencia(estado, transferencia));
  estado = valor(registrarPagamento(estado, pagamento, corte));
  const store = storeCom(fechar(estado));
  const existente = estado.transferencias![0];
  verificarRecusa(store, (s) => criarTransferencia(s, transferencia));
  verificarRecusa(store, (s) => editarTransferencia(s, existente.id, { ...transferencia, data: posterior }));
  verificarRecusa(store, (s) => excluirTransferencia(s, existente.id));
  verificarRecusa(store, (s) => registrarPagamento(s, pagamento, corte));
  verificarRecusa(store, (s) => excluirPagamento(s, estado.pagamentosFatura[0].id));
  valor(store.aplicar((s) => criarTransferencia(s, { ...transferencia, data: posterior })));
  valor(store.aplicar((s) => registrarPagamento(s, { ...pagamento, data: posterior }, posterior)));
  expect(saldoContaAte(lerEstadoSalvo(), banco.id, corte)).toBe(11900);
  expect(lerEstadoSalvo().transferencias).toHaveLength(2);
  expect(lerEstadoSalvo().pagamentosFatura).toHaveLength(2);
});

it('preserva a baixa e seu vínculo na Agenda quando a data do movimento está protegida', () => {
  const dados = { contaId: banco.id, categoriaId: 'cat-alimentacao', data: corte };
  let estado = construirEstado({ contas: [banco] });
  for (const descricao of ['Internet', 'Energia']) {
    estado = valor(criarAgendamentos(estado, { ...dados, descricao, tipo: 'despesa', valor: 1500, vencimento: corte, repeticoes: 1 }));
  }
  const [internet, energia] = estado.agenda;
  estado = valor(marcarComoPago(estado, internet.id, dados));
  const store = storeCom(fechar(estado));
  verificarRecusa(store, (s) => reabrirAgendamento(s, internet.id));
  verificarRecusa(store, (s) => marcarComoPago(s, energia.id, dados));
  valor(store.aplicar((s) => marcarComoPago(s, energia.id, { ...dados, data: posterior })));
  expect(lerEstadoSalvo().agenda[0]).toMatchObject({ pagoEm: corte, transacaoId: estado.transacoes[0].id });
  expect(lerEstadoSalvo().agenda[1]).toMatchObject({ pagoEm: posterior });
});

it('impede o ajuste enquanto houver pendências e permite fechar com transferências e faturas sem transações manuais', async () => {
  const credito = { ...despesa('Crédito'), tipo: 'receita' as const, categoriaId: 'cat-salario' };
  const estado = construirEstado({
    contas: [banco, poupanca, cartao],
    transacoes: [credito, despesa('Débito')],
    transferencias: [{ id: 'transf', contaOrigemId: poupanca.id, contaDestinoId: banco.id, data: corte, valor: 2000, descricao: '', criadaEm: 1 }],
    pagamentosFatura: [{ id: 'pag', contaOrigemId: banco.id, contaCartaoId: cartao.id, valor: 500, data: corte, mesFatura: '2026-10' }],
  });
  const comRascunho = valor(salvarRascunho(estado, banco.id, { data: corte, saldoExtrato: 11500, marcadas: [] }));
  expect(fecharConciliacao(comRascunho, banco.id, { ajustar: true })).toMatchObject({ ok: false, erro: expect.stringMatching(/pendentes/) });
  const usuario = userEvent.setup();
  const { unmount } = renderizarApp('/conciliacao', comRascunho);
  expect(screen.getByRole('button', { name: 'Fechar conciliação' })).toBeDisabled();
  expect(screen.getByText(/Confira todas as transações pendentes/)).toBeVisible();
  unmount();

  renderizarApp('/conciliacao', { ...comRascunho, transacoes: [] });
  const movimentos = screen.getByRole('list', { name: 'Transferências e pagamentos incluídos' });
  expect(movimentos).toHaveTextContent(/Transferência recebida.*20,00/);
  expect(movimentos).toHaveTextContent(/Pagamento de fatura.*5,00/);
  await usuario.click(screen.getByRole('button', { name: 'Fechar conciliação' }));
  expect(lerEstadoSalvo().conciliacoes?.fechadas[0]).toMatchObject({ saldoExtrato: 11500, transacaoIds: [] });
  expect(screen.getByText(/Período protegido até 30\/09\/2026/)).toBeVisible();
});

it('reabre só o último extrato, remove seu ajuste e mantém os cortes anteriores e de outra conta', async () => {
  let estado = construirEstado({ contas: [banco, poupanca], transacoes: [despesa('Antiga'), despesa('Nova', posterior)] });
  estado = fechar(fechar(estado), corte, poupanca.id);
  estado = valor(salvarRascunho(estado, banco.id, { data: posterior, saldoExtrato: 8500, marcadas: ['Nova'] }));
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/conciliacao?conta=banco', estado);
  await usuario.click(screen.getByRole('button', { name: 'Fechar com ajuste' }));
  await usuario.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));
  const fechado = lerEstadoSalvo();
  const ajuste = historicoConta(fechado, banco.id)[0].ajusteId;
  expect(fechado.transacoes.find((t) => t.id === ajuste)).toMatchObject({ valor: 500, tipo: 'receita' });
  expect(saldoContaAte(fechado, banco.id, posterior)).toBe(8500);

  await usuario.click(screen.getByRole('button', { name: 'Reabrir última conciliação' }));
  const dialogo = screen.getByRole('dialog');
  expect(dialogo).toHaveTextContent(/continuará protegida até 30\/09\/2026/);
  await usuario.click(within(dialogo).getByRole('button', { name: 'Reabrir' }));
  expect(screen.getByRole('checkbox', { name: 'Conciliar Nova' })).toBeChecked();
  expect(lerEstadoSalvo().transacoes.map((t) => t.id)).toEqual(['Antiga', 'Nova']);
  expect(historicoConta(lerEstadoSalvo(), poupanca.id)).toHaveLength(1);
  verificarRecusa(store, (s) => excluirTransacao(s, 'Antiga'));
  verificarRecusa(store, (s) => criarTransacao(s, despesa('Outra', corte, poupanca.id)), /Poupança.*30\/09\/2026/);
  expect(excluirTransacao(store.getSnapshot().estado, 'Nova').ok).toBe(true);
});

it('mantém a trava anterior e o rascunho se a gravação de um novo fechamento falhar', async () => {
  const rascunho = { data: posterior, saldoExtrato: 10000, marcadas: [] };
  const estado = valor(salvarRascunho(fechar(construirEstado({ contas: [banco] })), banco.id, rascunho));
  const { store } = renderizarApp('/conciliacao', estado);
  const falhaAoSalvar = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('sem espaço'); });
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Fechar conciliação' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Não foi possível gravar/);
    expect(rascunhoDaConta(lerEstadoSalvo(), banco.id)).toEqual(rascunho);
    expect(historicoConta(lerEstadoSalvo(), banco.id)).toHaveLength(1);
    verificarRecusa(store, (s) => criarTransacao(s, despesa('Ainda protegido')));
    expect(criarTransacao(store.getSnapshot().estado, despesa('Ainda aberto', posterior)).ok).toBe(true);
  } finally {
    falhaAoSalvar.mockRestore();
  }
});

it('impede desfazer global através de fechamento ou reabertura, mas desfaz e refaz movimentos posteriores', () => {
  const store = storeCom(construirEstado({ contas: [banco] }));
  valor(store.aplicar((s) => ok(fechar(s))));
  valor(store.aplicar((s) => criarTransacao(s, despesa('Posterior', posterior))));
  valor(store.desfazer());
  const congelado = store.getSnapshot();
  expect(store.desfazer()).toMatchObject({ ok: false, erro: expect.stringMatching(/fechamento ou a reabertura/) });
  expect(store.getSnapshot()).toBe(congelado);
  expect(lerEstadoSalvo().transacoes).toEqual([]);
  valor(store.refazer());
  expect(lerEstadoSalvo().transacoes).toHaveLength(1);
  valor(store.aplicar((s) => reabrirUltima(s, banco.id)));
  const reaberto = store.getSnapshot();
  expect(store.desfazer()).toMatchObject({ ok: false, erro: expect.stringMatching(/fechamento ou a reabertura/) });
  expect(store.getSnapshot()).toBe(reaberto);
  expect(lerEstadoSalvo().conciliacoes?.fechadas).toEqual([]);
});

it('ativa cortes legados, mostra a divergência e conserva a trava quando há dois extratos no mesmo dia', async () => {
  const anterior = { id: 'primeira', contaId: banco.id, data: corte, saldoExtrato: 10000, transacaoIds: [], ajuste: 0, criadaEm: 1 };
  const maisRecente = { ...anterior, id: 'segunda', criadaEm: 2 };
  const retroativa = despesa('Legada');
  const estado = construirEstado({
    contas: [banco], transacoes: [retroativa, despesa('Posterior', posterior)],
    conciliacoes: { fechadas: [anterior, maisRecente], rascunhos: {} },
    importacoes: [{ id: 'mista', data: posterior, contaId: banco.id, transacaoIds: ['Legada', 'Posterior'] }],
  });
  const usuario = userEvent.setup();
  const { store } = renderizarApp('/conciliacao', estado);
  expect(screen.getAllByText(/Diferença de R\$ 10,00 entre o extrato/)).toHaveLength(2);
  verificarRecusa(store, (s) => desfazerImportacao(s, 'mista'));
  expect(screen.queryByRole('checkbox', { name: 'Conciliar Legada' })).not.toBeInTheDocument();
  await usuario.click(screen.getByRole('button', { name: 'Reabrir última conciliação' }));
  const dialogo = screen.getByRole('dialog');
  expect(dialogo).toHaveTextContent(/continuará protegida até 30\/09\/2026/);
  await usuario.click(within(dialogo).getByRole('button', { name: 'Reabrir' }));
  expect(historicoConta(lerEstadoSalvo(), banco.id)).toEqual([anterior]);
  expect(lerEstadoSalvo().importacoes[0].transacaoIds).toEqual(['Legada', 'Posterior']);
  verificarRecusa(store, (s) => excluirTransacao(s, retroativa.id));
  const dataRepetida = { data: corte, saldoExtrato: 9000, marcadas: [] };
  expect(fecharConciliacao(valor(salvarRascunho(lerEstadoSalvo(), banco.id, dataRepetida)), banco.id))
    .toMatchObject({ ok: false, campo: 'data' });
  const novoFechamento = fechar(lerEstadoSalvo(), posterior);
  expect(historicoConta(novoFechamento, banco.id)[0]).toMatchObject({ saldoExtrato: 8000, transacaoIds: ['Posterior'] });
});

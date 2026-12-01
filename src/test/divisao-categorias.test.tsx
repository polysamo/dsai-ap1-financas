import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ID_OUTROS_DESPESA } from '../data/categoriasPadrao';
import { buscar, indexar } from '../domain/busca';
import { limiteCartao, totalFatura, transacoesDaFatura } from '../domain/cartoes';
import { calcularConciliacao, fecharConciliacao, salvarRascunho } from '../domain/conciliacao';
import { saldoConta } from '../domain/contas';
import { hojeISO } from '../domain/date';
import { progressoSemGastos, progressoTeto } from '../domain/desafios';
import { resumoEvento } from '../domain/eventos';
import { csvComparativo, csvMensal, csvPorCategoria } from '../domain/exportacao';
import { calcularExtratoConta } from '../domain/extratoConta';
import { aplicarLote } from '../domain/lote';
import { linhasOrcamento, totaisOrcamento } from '../domain/orcamento';
import { visaoAnual } from '../domain/orcamentoAnual';
import { calcularProjecao, despesasPorCategoria } from '../domain/projecao';
import { aplicarRegra } from '../domain/regras';
import { comparativoMeses, relatorioAnual, relatorioMensal, relatorioPorCategoria } from '../domain/relatorios';
import { aplicarRevisaoCategorias, transacoesParaRevisao } from '../domain/revisaoCategorias';
import { arquivarCategoria, criarTransacao, editarTransacao, excluirCategoria, excluirTransacao, type DadosTransacao } from '../domain/transacoes';
import type { AppState, Conta, ParteCategoria, RegraCategoria, Resultado, Transacao } from '../domain/types';
import { exportarJson, importarJson } from '../storage/storage';
import { construirEstado, lerEstadoSalvo, renderizarApp } from './helpers';

const ALIMENTACAO = 'cat-alimentacao';
const HIGIENE = 'higiene';
const RESTAURANTES = 'restaurantes';
const DATA = '2026-11-15';
const MES = '2026-11';
const banco: Conta = { id: 'banco', nome: 'Banco', tipo: 'corrente', saldoInicial: 50000, arquivada: false, criadaEm: 1 };
const cartao: Conta = { id: 'cartao', nome: 'Cartão', tipo: 'cartao', saldoInicial: 0, arquivada: false, criadaEm: 2, cartao: { diaFechamento: 20, diaVencimento: 27, limite: 50000 } };
const partes: ParteCategoria[] = [{ categoriaId: ALIMENTACAO, valor: 11000 }, { categoriaId: HIGIENE, valor: 4000 }];
const compra: DadosTransacao = { contaId: banco.id, categoriaId: ALIMENTACAO, tipo: 'despesa', valor: 15000, data: DATA, descricao: 'Supermercado' };

function valorDe<T>(resultado: Resultado<T>): T {
  if (!resultado.ok) throw new Error(resultado.erro);
  return resultado.valor;
}

function estadoBase(): AppState {
  const estado = construirEstado({ contas: [banco, cartao] });
  estado.categorias.push(
    { id: HIGIENE, nome: 'Higiene', tipo: 'despesa', arquivada: false },
    { id: RESTAURANTES, nome: 'Restaurantes', tipo: 'despesa', arquivada: false, paiId: ALIMENTACAO },
  );
  return estado;
}

describe('divisão de compra no domínio', () => {
  it.each([
    { nome: 'soma menor', alteracao: { partesCategoria: [partes[0], { ...partes[1], valor: 3999 }] }, campo: 'partesCategoria' },
    { nome: 'soma maior', alteracao: { partesCategoria: [partes[0], { ...partes[1], valor: 4001 }] }, campo: 'partesCategoria' },
    { nome: 'categoria repetida', alteracao: { partesCategoria: [partes[0], { ...partes[1], categoriaId: ALIMENTACAO }] }, campo: 'categoriaParte-1' },
    { nome: 'categoria de receita', alteracao: { partesCategoria: [partes[0], { ...partes[1], categoriaId: 'cat-salario' }] }, campo: 'categoriaParte-1' },
    { nome: 'valor zero', alteracao: { partesCategoria: [partes[0], { ...partes[1], valor: 0 }] }, campo: 'valorParte-1' },
    { nome: 'fração de centavo', alteracao: { partesCategoria: [partes[0], { ...partes[1], valor: 4000.5 }] }, campo: 'valorParte-1' },
    { nome: 'uma parte', alteracao: { partesCategoria: [{ ...partes[0], valor: 15000 }] }, campo: 'partesCategoria' },
    { nome: 'receita dividida', alteracao: { tipo: 'receita' as const }, campo: 'partesCategoria' },
  ])('recusa $nome sem persistir parte da compra', ({ alteracao, campo }) => {
    const estado = estadoBase();
    expect(criarTransacao(estado, { ...compra, partesCategoria: partes, ...alteracao })).toMatchObject({ ok: false, campo });
    expect(estado.transacoes).toEqual([]);
  });

  it('concilia um único débito e permite reclassificar uma compra importada após o fechamento', () => {
    const importada: Transacao = { ...compra, id: 'ofx-1', criadaEm: 3, importacaoId: 'lote', fitid: 'fit-1', tags: ['casa'] };
    let estado = { ...estadoBase(), transacoes: [importada] };
    estado = valorDe(editarTransacao(estado, importada.id, { ...importada, partesCategoria: partes }));
    const rascunho = { data: DATA, saldoExtrato: 35000, marcadas: [importada.id] };
    expect(calcularConciliacao(estado, banco.id, rascunho)).toMatchObject({
      marcadas: [{ id: importada.id, valor: 15000 }], pendentes: [], saldoConciliado: 35000, diferenca: 0,
    });
    const fechado = valorDe(fecharConciliacao(valorDe(salvarRascunho(estado, banco.id, rascunho)), banco.id));
    const reclassificada = [{ ...partes[0], valor: 10000 }, { ...partes[1], valor: 5000 }];
    const depois = valorDe(editarTransacao(fechado, importada.id, { ...importada, partesCategoria: reclassificada }));
    expect(depois.transacoes).toEqual([{ ...importada, partesCategoria: reclassificada }]);
    expect(depois.conciliacoes).toEqual(fechado.conciliacoes);
    expect(saldoConta(depois, banco.id)).toBe(35000);
    expect(calcularExtratoConta(depois, banco.id, DATA, DATA).linhas).toMatchObject([
      { chave: 'transacao:ofx-1', valor: -15000, saldo: 35000 },
    ]);

    expect(editarTransacao(fechado, importada.id, { ...importada, valor: 15001, partesCategoria: [{ ...partes[0], valor: 11001 }, partes[1]] })).toMatchObject({ ok: false, erro: expect.stringMatching(/protegido/i) });
    expect(excluirTransacao(fechado, importada.id).ok).toBe(false);
  });

  it('calcula fatura e limite pelo valor da compra à vista e bloqueia divisão de parcela e ajuste', () => {
    const comCartao = valorDe(criarTransacao(estadoBase(), { ...compra, contaId: cartao.id, partesCategoria: partes }));
    const fatura = transacoesDaFatura(comCartao, cartao, MES);
    expect(fatura).toHaveLength(1);
    expect(totalFatura(fatura)).toBe(15000);
    expect(limiteCartao(comCartao, cartao)).toMatchObject({ usado: 15000, disponivel: 35000 });
    const parcela: Transacao = { ...compra, contaId: cartao.id, id: 'parcela', criadaEm: 1, parcela: { grupoId: 'parcelamento', numero: 1, total: 2 } };
    expect(editarTransacao({ ...comCartao, transacoes: [parcela] }, parcela.id, { ...parcela, partesCategoria: partes })).toMatchObject({ ok: false, campo: 'partesCategoria' });

    const rascunho = { data: DATA, saldoExtrato: 35000, marcadas: [] };
    const comAjuste = valorDe(fecharConciliacao(valorDe(salvarRascunho(estadoBase(), banco.id, rascunho)), banco.id, { ajustar: true }));
    const ajuste = comAjuste.transacoes[0];
    expect(ajuste).toMatchObject({ tipo: 'despesa', valor: 15000 });
    expect(editarTransacao(comAjuste, ajuste.id, { ...ajuste, partesCategoria: partes })).toMatchObject({ ok: false, campo: 'partesCategoria' });
  });

  it('mantém uma parte arquivada e reatribui uma categoria em uso mesmo quando não é a primeira', () => {
    const estado = valorDe(criarTransacao(estadoBase(), { ...compra, partesCategoria: partes }));
    const arquivado = valorDe(arquivarCategoria(estado, HIGIENE));
    const { id } = arquivado.transacoes[0];
    expect(criarTransacao(arquivado, { ...compra, partesCategoria: partes })).toMatchObject({ ok: false, campo: 'categoriaParte-1' });
    expect(editarTransacao(arquivado, id, { ...compra, descricao: 'Mercado', partesCategoria: partes }).ok).toBe(true);
    expect(excluirCategoria(arquivado, HIGIENE)).toMatchObject({ ok: false, campo: 'destino' });

    const movida = valorDe(excluirCategoria(arquivado, HIGIENE, RESTAURANTES));
    expect(movida.transacoes[0].partesCategoria).toEqual([partes[0], { categoriaId: RESTAURANTES, valor: 4000 }]);
    const unificada = valorDe(excluirCategoria(movida, RESTAURANTES, ALIMENTACAO));
    expect(unificada.transacoes).toEqual([{ ...compra, id, criadaEm: estado.transacoes[0].criadaEm }]);
    expect(saldoConta(unificada, banco.id)).toBe(35000);
  });

  it('preserva a compra dividida em lote, nas regras e em uma seleção antiga da revisão de importados', () => {
    const dividida: Transacao = {
      ...compra, id: 'dividida', criadaEm: 2, importacaoId: 'lote', categoriaId: ID_OUTROS_DESPESA,
      partesCategoria: [{ ...partes[0], categoriaId: ID_OUTROS_DESPESA }, partes[1]],
    };
    const inteira: Transacao = { ...compra, id: 'inteira', criadaEm: 3, importacaoId: 'lote', categoriaId: ID_OUTROS_DESPESA };
    const regra: RegraCategoria = { id: 'r', ativa: true, tipo: 'despesa', modo: 'igual', padrao: compra.descricao, categoriaId: 'cat-lazer', tags: ['mercado'] };
    const estado = { ...estadoBase(), transacoes: [dividida, inteira], regras: [regra] };
    const ids = new Set([dividida.id, inteira.id]);

    const lote = valorDe(aplicarLote(estado, ids, { tipo: 'categoria', categoriaId: regra.categoriaId }));
    expect(lote).toMatchObject({ alteradas: 1, puladas: [{ id: dividida.id }], estado: { transacoes: [dividida, { categoriaId: regra.categoriaId }] } });
    expect(valorDe(aplicarLote(estado, ids, { tipo: 'adicionar-tags', tags: ['casa'] })).estado.transacoes[0]).toEqual({ ...dividida, tags: ['casa'] });

    const aplicada = valorDe(aplicarRegra(estado, regra.id, 'outros'));
    expect(aplicada).toMatchObject({ alteradas: 1, puladas: 1 });
    expect(aplicada.estado.transacoes).toEqual([dividida, { ...inteira, categoriaId: regra.categoriaId, tags: ['mercado'] }]);

    expect(transacoesParaRevisao(estado, { lote: 'lote' })).toEqual([inteira]);
    const revisada = valorDe(aplicarRevisaoCategorias(estado, ids, regra.categoriaId, 'despesa'));
    expect(revisada).toMatchObject({ alteradas: 1, puladas: [{ id: dividida.id }], estado: { transacoes: [dividida, { categoriaId: regra.categoriaId }] } });
  });

  it('soma as partes no orçamento mensal e anual, nos relatórios e nos CSVs', () => {
    const base = estadoBase();
    base.orcamentos = [
      { categoriaId: ALIMENTACAO, mes: MES, limite: 20000 },
      { categoriaId: ALIMENTACAO, mes: '2026-12', limite: 20000 },
    ];
    base.rolloverCategorias = [ALIMENTACAO];
    const estado = valorDe(criarTransacao(base, { ...compra, partesCategoria: [partes[0], { categoriaId: RESTAURANTES, valor: 4000 }] }));
    const linhas = linhasOrcamento(estado, MES);
    expect(linhas.find((l) => l.categoria.id === ALIMENTACAO)).toMatchObject({ gasto: 15000, gastoProprio: 11000, restante: 5000 });
    expect(linhas.find((l) => l.categoria.id === RESTAURANTES)).toMatchObject({ gasto: 4000 });
    expect(totaisOrcamento(linhas)).toMatchObject({ gastoComLimite: 15000, gastoSemOrcamento: 0 });

    const anual = visaoAnual(estado, 2026);
    expect(anual.totaisMes[10].gasto).toBe(15000);
    expect(anual.linhas.find((l) => l.categoria.id === ALIMENTACAO)?.celulas[11]).toMatchObject({ carry: 9000, limite: 29000 });
    expect(anual.linhas.find((l) => l.categoria.id === RESTAURANTES)?.realizado).toBe(4000);

    const mensal = relatorioMensal(estado, MES);
    expect(mensal).toMatchObject({ despesas: 15000, quantidade: 1, despesasPorCategoria: { linhas: [{ categoriaId: ALIMENTACAO, valor: 15000 }] } });
    const separado = relatorioMensal(estado, MES, false);
    expect(csvMensal(separado)).toEqual(expect.arrayContaining([
      ['Alimentação', '110,00', '73,3'], ['Alimentação › Restaurantes', '40,00', '26,7'],
    ]));
    expect(relatorioAnual(estado.transacoes, 2026).despesas).toBe(15000);

    const porCategoria = valorDe(relatorioPorCategoria(estado, { de: DATA, ate: DATA, tipo: 'despesa', contaId: banco.id }));
    expect(porCategoria).toMatchObject({ total: 15000, quantidade: 1, linhas: [
      { categoriaId: ALIMENTACAO, total: 11000, quantidade: 1, medio: 11000 },
      { categoriaId: RESTAURANTES, total: 4000, quantidade: 1, medio: 4000 },
    ] });
    expect(csvPorCategoria(porCategoria).at(-1)).toEqual(['Total', '150,00', '1', '']);
    const busca = buscar(indexar(estado, []), 'Alimentação › Restaurantes').find((g) => g.grupo === 'transacoes');
    expect(busca?.itens.map((i) => i.id)).toEqual([`transacao:${estado.transacoes[0].id}`]);

    const comparativo = comparativoMeses(estado, '2026-10', MES);
    expect(comparativo.linhas).toMatchObject([{ categoriaId: ALIMENTACAO, valorBase: 0, valorComparado: 15000 }]);
    expect(csvComparativo(comparativo)).toEqual(expect.arrayContaining([['Alimentação', '0,00', '150,00', '150,00', '']]));
  });

  it('restaura transações antigas e recusa um backup cuja divisão perde parte do valor', () => {
    const anterior: Transacao = { ...compra, id: 'antes', criadaEm: 0 };
    const estado = { ...estadoBase(), transacoes: [anterior] };
    const legado = valorDe(importarJson(exportarJson(estado)));
    expect(legado.transacoes).toEqual([anterior]);
    expect(relatorioMensal(legado, MES).despesasPorCategoria.linhas).toMatchObject([{ categoriaId: ALIMENTACAO, valor: 15000 }]);

    const invalido = { ...estado, transacoes: [{ ...anterior, partesCategoria: [partes[0], { ...partes[1], valor: 3999 }] }] };
    expect(importarJson(exportarJson(invalido)).ok).toBe(false);
  });

  it('considera só as partes aplicáveis na projeção e nos desafios, e indexa cada compra uma vez', () => {
    const base = estadoBase();
    base.recorrencias = [{ id: 'r', descricao: 'Mercado', categoriaId: ALIMENTACAO, tipo: 'despesa', valor: 10000, ativa: true }];
    const estado = valorDe(criarTransacao(base, { ...compra, tags: ['viagem'], partesCategoria: partes }));
    expect(calcularProjecao(estado, '2026-12-01')).toMatchObject({ tipo: 'ok', mediaDespesas: 4000, despesasRecorrentes: 10000 });
    expect(despesasPorCategoria(estado, MES)).toEqual([{ nome: 'Alimentação', valor: 11000 }, { nome: 'Higiene', valor: 4000 }]);

    const evento = { id: 'e', nome: 'Viagem', inicio: '2026-11-01', fim: '2026-11-30', orcamento: 20000, tag: 'viagem', criadoEm: 1 };
    expect(resumoEvento(estado, evento, DATA)).toMatchObject({ despesas: 15000, quantidade: 1, porCategoria: [
      { categoriaId: ALIMENTACAO, valor: 11000 }, { categoriaId: HIGIENE, valor: 4000 },
    ] });

    const desafio = { id: 'd', nome: 'Higiene', inicio: '2026-11-01', dias: 30, criadoEm: 1 };
    expect(progressoTeto(estado, { ...desafio, tipo: 'teto', categoriaId: HIGIENE, limite: 6000 }, DATA)).toMatchObject({ gasto: 4000, restante: 2000, situacao: 'andamento' });
    expect(progressoSemGastos(estado, { ...desafio, tipo: 'sem-gastos', categoriaIds: [HIGIENE, ALIMENTACAO] }, DATA)).toMatchObject({
      diasLimpos: 14, quebras: [{ transacao: { id: estado.transacoes[0].id }, valor: 15000 }],
    });
    expect(buscar(indexar(estado, []), 'Higiene').find((g) => g.grupo === 'transacoes')?.itens.map((i) => i.id)).toEqual([
      `transacao:${estado.transacoes[0].id}`,
    ]);
  });
});

describe('divisão de compra em Transações', () => {
  it('valida a diferença, salva uma linha com duas partes, filtra pela segunda e preserva o backup', async () => {
    const usuario = userEvent.setup();
    const { unmount, store } = renderizarApp('/transacoes', estadoBase());
    await usuario.click(screen.getByRole('button', { name: 'Nova transação' }));
    const formulario = within(screen.getByRole('form', { name: 'Nova transação' }));
    await usuario.selectOptions(formulario.getByLabelText('Categoria'), ALIMENTACAO);
    await usuario.type(formulario.getByLabelText('Valor', { exact: true }), '150,00');
    await usuario.type(formulario.getByLabelText('Descrição'), 'Supermercado');
    await usuario.click(formulario.getByRole('button', { name: 'Dividir entre categorias' }));
    expect(formulario.getByLabelText('Tipo')).toBeDisabled();

    const divisao = within(formulario.getByRole('group', { name: 'Divisão entre categorias' }));
    fireEvent.change(divisao.getByLabelText('Valor da parte 1'), { target: { value: '110,00' } });
    await usuario.selectOptions(divisao.getByLabelText('Categoria da parte 2'), HIGIENE);
    expect(divisao.getByRole('status')).toHaveTextContent('Falta distribuir R$ 40,00');
    await usuario.click(formulario.getByRole('button', { name: 'Adicionar transação' }));
    expect(divisao.getByLabelText('Valor da parte 2')).toHaveAccessibleDescription(/valor válido maior que zero/);
    expect(store.getSnapshot().estado.transacoes).toEqual([]);

    fireEvent.change(divisao.getByLabelText('Valor da parte 2'), { target: { value: '40,01' } });
    expect(divisao.getByRole('status')).toHaveTextContent('Acima do total em R$ 0,01');
    await usuario.click(formulario.getByRole('button', { name: 'Adicionar transação' }));
    expect(divisao.getByRole('alert')).toHaveTextContent(/soma das partes deve ser igual/);
    fireEvent.change(divisao.getByLabelText('Valor da parte 2'), { target: { value: '40,00' } });

    await usuario.click(divisao.getByRole('button', { name: 'Adicionar parte' }));
    expect(divisao.getByLabelText('Categoria da parte 3')).toBeInTheDocument();
    await usuario.click(divisao.getByRole('button', { name: 'Remover parte 3' }));
    await usuario.click(formulario.getByRole('button', { name: 'Adicionar transação' }));

    const salvo = lerEstadoSalvo();
    expect(salvo.transacoes).toMatchObject([{ descricao: 'Supermercado', valor: 15000, partesCategoria: partes }]);
    expect(valorDe(importarJson(exportarJson(salvo))).transacoes).toEqual(salvo.transacoes);
    unmount();
    renderizarApp('/transacoes');
    const filtro = screen.getByLabelText('Filtrar por categoria');
    await usuario.selectOptions(filtro, 'cat-lazer');
    expect(screen.queryByRole('button', { name: 'Editar Supermercado' })).not.toBeInTheDocument();
    await usuario.selectOptions(filtro, HIGIENE);
    const lista = within(screen.getByRole('list', { name: 'Lista de transações' }));
    expect(lista.getAllByRole('button', { name: /^Editar / })).toHaveLength(1);
    expect(lista.getByText('-R$ 150,00')).toBeInTheDocument();
    expect(screen.getByTestId('total-despesas')).toHaveTextContent('R$ 150,00');
    await usuario.click(lista.getByText('Divisão por categoria (2)'));
    expect(lista.getByRole('list', { name: 'Valores por categoria' })).toHaveTextContent('Higiene · R$ 40,00');
  });

  it('informa na tela de Regras quantas despesas divididas foram puladas e aplica a regra às demais', async () => {
    const usuario = userEvent.setup();
    const dividida: Transacao = {
      ...compra, id: 'dividida', criadaEm: 2,
      partesCategoria: [partes[0], { ...partes[1], categoriaId: ID_OUTROS_DESPESA }],
    };
    const inteira: Transacao = { ...compra, id: 'inteira', criadaEm: 3, categoriaId: ID_OUTROS_DESPESA };
    const regra: RegraCategoria = { id: 'r', ativa: true, tipo: 'despesa', modo: 'igual', padrao: compra.descricao, categoriaId: 'cat-lazer', tags: [] };
    renderizarApp('/regras', { ...estadoBase(), transacoes: [dividida, inteira], regras: [regra] });

    expect(screen.getByTestId('previa-regra-1')).toHaveTextContent('1 despesa dividida foi pulada');
    await usuario.click(screen.getByRole('button', { name: /Aplicar às existentes/ }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Aplicar' }));
    expect(screen.getByText('1 transação atualizada. 1 despesa dividida foi pulada.')).toBeInTheDocument();
    expect(lerEstadoSalvo().transacoes).toEqual([dividida, { ...inteira, categoriaId: 'cat-lazer' }]);
  });

  it('preserva o formulário após falha de gravação e permite desfazer e refazer a volta à categoria única', async () => {
    const usuario = userEvent.setup();
    const estado = valorDe(criarTransacao(estadoBase(), { ...compra, data: hojeISO(), partesCategoria: partes }));
    const { store } = renderizarApp('/transacoes', estado);
    await usuario.click(screen.getByRole('button', { name: 'Editar Supermercado' }));
    const rascunho = within(screen.getByRole('form', { name: 'Editar transação' }));
    fireEvent.change(rascunho.getByLabelText('Valor da parte 2'), { target: { value: '60,00' } });
    await usuario.click(rascunho.getByRole('button', { name: 'Cancelar' }));
    expect(lerEstadoSalvo().transacoes).toEqual(estado.transacoes);

    await usuario.click(screen.getByRole('button', { name: 'Editar Supermercado' }));
    const formulario = within(screen.getByRole('form', { name: 'Editar transação' }));
    expect(formulario.getByLabelText('Categoria da parte 2')).toHaveValue(HIGIENE);
    expect(formulario.getByLabelText('Valor da parte 2')).toHaveValue('40,00');
    await usuario.click(formulario.getByRole('button', { name: 'Voltar à categoria única' }));
    await usuario.selectOptions(formulario.getByLabelText('Categoria'), HIGIENE);

    const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('armazenamento cheio'); });
    try {
      await usuario.click(formulario.getByRole('button', { name: 'Salvar alterações' }));
      expect(formulario.getByRole('alert')).toHaveTextContent('Não foi possível gravar');
      expect(formulario.getByLabelText('Categoria')).toHaveValue(HIGIENE);
      expect(lerEstadoSalvo().transacoes).toEqual(estado.transacoes);
      expect(store.getSnapshot().estado.transacoes).toEqual(estado.transacoes);
    } finally {
      gravar.mockRestore();
    }

    await usuario.click(formulario.getByRole('button', { name: 'Salvar alterações' }));
    const [unificada] = lerEstadoSalvo().transacoes;
    expect(unificada).toMatchObject({ id: estado.transacoes[0].id, valor: 15000, categoriaId: HIGIENE });
    expect(unificada.partesCategoria).toBeUndefined();
    const controles = within(screen.getByRole('banner'));
    await usuario.click(controles.getByRole('button', { name: 'Desfazer' }));
    expect(lerEstadoSalvo().transacoes).toEqual(estado.transacoes);
    await usuario.click(controles.getByRole('button', { name: 'Refazer' }));
    expect(lerEstadoSalvo().transacoes).toEqual([unificada]);

    await usuario.click(controles.getByRole('button', { name: 'Desfazer' }));
    expect(lerEstadoSalvo().transacoes[0].partesCategoria).toEqual(partes);
    await usuario.click(screen.getByRole('button', { name: 'Excluir Supermercado' }));
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Excluir' }));
    expect(lerEstadoSalvo().transacoes).toEqual([]);
    expect(linhasOrcamento(lerEstadoSalvo(), hojeISO().slice(0, 7)).every((linha) => linha.gasto === 0)).toBe(true);
  });
});

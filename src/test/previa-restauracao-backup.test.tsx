import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gerarExemplo } from '../data/exemplo';
import { formatarData, hojeISO } from '../domain/date';
import { lerDataGeracaoBackup, resumirDados } from '../domain/previaBackup';
import { CHAVE_BACKUP } from '../lib/backup';
import { baixarArquivo } from '../lib/download';
import { CHAVE_ESTADO, SCHEMA_ATUAL, exportarJson } from '../storage/storage';
import { construirEstado, renderizarApp } from './helpers';

vi.mock('../lib/download', async (original) => ({
  ...(await original<typeof import('../lib/download')>()),
  baixarArquivo: vi.fn(),
}));

const HOJE = hojeISO();

const ANTIGO = {
  schemaVersion: 0,
  contas: [{ id: 'antiga', nome: 'Conta antiga', tipo: 'corrente', saldoInicial: 10000, arquivada: false, criadaEm: 1 }],
  transacoes: [
    { id: 't1', contaId: 'antiga', categoriaId: 'cat-outros-despesa', tipo: 'despesa', valor: 250, data: '2025-12-31', descricao: 'café', criadaEm: 2 },
    { id: 't2', contaId: 'antiga', categoriaId: 'cat-outros-despesa', tipo: 'despesa', valor: 1000, data: '2026-01-15', descricao: 'mercado', criadaEm: 3 },
  ],
};

function arquivo(conteudo: string, nome = 'backup.json'): File {
  return new File([conteudo], nome, { type: 'application/json' });
}

const entradaTeste = () => screen.getByLabelText('Arquivo de backup para testar');
const entradaRestaurar = () => screen.getByLabelText('Arquivo de dados para importar');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('prévia de backup: resumo do conteúdo', () => {
  it('conta contas, transações, intervalo de datas e fechamentos', () => {
    const estado = construirEstado({
      contas: [{ id: 'a', nome: 'A', tipo: 'corrente', saldoInicial: 0, arquivada: false, criadaEm: 1 }],
      transacoes: [
        { id: 't2', contaId: 'a', categoriaId: 'cat-outros-despesa', tipo: 'despesa', valor: 1, data: '2026-02-01', descricao: '', criadaEm: 1 },
        { id: 't1', contaId: 'a', categoriaId: 'cat-outros-despesa', tipo: 'despesa', valor: 1, data: '2026-01-15', descricao: '', criadaEm: 2 },
      ],
      conciliacoes: {
        fechadas: [{ id: 'f', contaId: 'a', data: '2026-01-31', saldoExtrato: 0, transacaoIds: [], ajuste: 0, criadaEm: 1 }],
        rascunhos: {},
      },
    });
    expect(resumirDados(estado)).toEqual({
      contas: 1,
      transacoes: 2,
      primeiraData: '2026-01-15',
      ultimaData: '2026-02-01',
      fechamentos: 1,
    });
  });

  it('lê a data de geração só quando o próprio arquivo a informa', () => {
    expect(lerDataGeracaoBackup(JSON.stringify({ dataGeracao: '2026-11-20' }))).toBe('2026-11-20');
    expect(lerDataGeracaoBackup(JSON.stringify({ geradoEm: '2026-11-20T15:30:00Z' }))).toBe('2026-11-20');
    expect(lerDataGeracaoBackup(JSON.stringify({ schemaVersion: 2, contas: [] }))).toBeNull();
    expect(lerDataGeracaoBackup(JSON.stringify({ dataGeracao: '2026-02-31' }))).toBeNull();
    expect(lerDataGeracaoBackup('nao e json')).toBeNull();
  });
});

describe('prévia e teste de restauração', () => {
  it('testa um arquivo antigo migrável e indica navegador vazio sem restaurar', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());
    const estadoAntes = store.getSnapshot().estado;

    await usuario.upload(entradaTeste(), arquivo(JSON.stringify(ANTIGO), 'antigo.json'));
    const previa = await screen.findByRole('dialog', { name: 'Teste do backup' });

    expect(previa).toHaveTextContent('Arquivo selecionado: antigo.json');
    expect(previa).toHaveTextContent('O navegador está vazio.');
    const tabela = within(previa).getByRole('table', { name: 'Comparação do backup' });
    expect(within(tabela).getByRole('row', { name: /^Contas/ })).toHaveTextContent('1');
    expect(within(tabela).getByRole('row', { name: /^Transações/ })).toHaveTextContent('2');
    expect(within(tabela).getByRole('row', { name: /Datas das transações/ })).toHaveTextContent(`de ${formatarData('2025-12-31')} a ${formatarData('2026-01-15')}`);
    expect(within(tabela).getByRole('row', { name: /Fechamentos de conciliação/ })).toHaveTextContent('Nenhum');

    await usuario.click(within(previa).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getSnapshot().estado).toBe(estadoAntes);
    expect(store.getSnapshot().historico.passado).toHaveLength(0);
  });

  it('mostra a data de geração apenas quando presente no arquivo', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/configuracoes', construirEstado());
    const comData = { ...construirEstado(), dataGeracao: '2026-11-20' };

    await usuario.upload(entradaTeste(), arquivo(JSON.stringify(comData)));
    const previa = await screen.findByRole('dialog', { name: 'Teste do backup' });
    expect(previa).toHaveTextContent(`Backup gerado em ${formatarData('2026-11-20')}`);

    await usuario.click(within(previa).getByRole('button', { name: 'Fechar' }));
    await usuario.upload(entradaTeste(), arquivo(exportarJson(construirEstado())));
    const semData = await screen.findByRole('dialog', { name: 'Teste do backup' });
    expect(semData).not.toHaveTextContent('Backup gerado em');
  });

  it('recusa arquivo inválido e versão futura sem abrir a prévia', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/configuracoes', gerarExemplo(HOJE));

    await usuario.upload(entradaTeste(), arquivo('{nao e json'));
    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não é um JSON válido.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await usuario.upload(entradaTeste(), arquivo(JSON.stringify({ schemaVersion: SCHEMA_ATUAL + 1 })));
    expect(await screen.findByRole('alert')).toHaveTextContent('versão mais nova do app');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('testar não altera armazenamento, histórico nem a data do último backup', async () => {
    const usuario = userEvent.setup();
    const estadoAtual = gerarExemplo(HOJE);
    const { store } = renderizarApp('/configuracoes', estadoAtual);
    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-01-01' }));
    const bruto = localStorage.getItem(CHAVE_ESTADO);
    const snapshot = store.getSnapshot();

    await usuario.upload(entradaTeste(), arquivo(JSON.stringify(ANTIGO)));
    const previa = await screen.findByRole('dialog', { name: 'Teste do backup' });
    expect(previa).toHaveTextContent('Transações');
    await usuario.click(within(previa).getByRole('button', { name: 'Fechar' }));

    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(bruto);
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
    expect(store.getSnapshot().historico).toBe(snapshot.historico);
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: '2026-01-01' }));
  });

  it('cancelar a restauração mantém dados, histórico e a data do último backup', async () => {
    const usuario = userEvent.setup();
    const estadoAtual = gerarExemplo(HOJE);
    const { store } = renderizarApp('/configuracoes', estadoAtual);
    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-01-01' }));
    const bruto = localStorage.getItem(CHAVE_ESTADO);
    const snapshot = store.getSnapshot();

    await usuario.upload(entradaRestaurar(), arquivo(JSON.stringify(ANTIGO)));
    const previa = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    await usuario.click(within(previa).getByRole('button', { name: 'Cancelar' }));

    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(bruto);
    expect(store.getSnapshot().estado).toBe(snapshot.estado);
    expect(store.getSnapshot().historico).toBe(snapshot.historico);
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: '2026-01-01' }));
  });

  it('restaura um arquivo antigo migrado depois da prévia', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());

    await usuario.upload(entradaRestaurar(), arquivo(JSON.stringify(ANTIGO), 'antigo.json'));
    const previa = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    expect(previa).toHaveTextContent('O conteúdo atual será substituído');
    await usuario.click(within(previa).getByRole('button', { name: 'Restaurar dados' }));

    expect(store.getSnapshot().estado.contas).toMatchObject([{ id: 'antiga', nome: 'Conta antiga' }]);
    expect(store.getSnapshot().estado.transacoes).toHaveLength(2);
    expect(screen.getByText('Dados restaurados.')).toBeVisible();
  });

  it('oferece e baixa uma cópia dos dados atuais antes de confirmar', async () => {
    const usuario = userEvent.setup();
    const estadoAtual = gerarExemplo(HOJE);
    const { store } = renderizarApp('/configuracoes', estadoAtual);
    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-01-01' }));

    await usuario.upload(entradaRestaurar(), arquivo(JSON.stringify(ANTIGO)));
    const previa = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    expect(previa).toHaveTextContent('Neste navegador');
    await usuario.click(within(previa).getByRole('button', { name: 'Baixar cópia dos dados atuais' }));

    expect(baixarArquivo).toHaveBeenCalledWith(`financas-${HOJE}.json`, exportarJson(store.getSnapshot().estado));
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: HOJE }));
    expect(previa).toHaveTextContent('Cópia dos dados atuais gerada.');

    await usuario.click(within(previa).getByRole('button', { name: 'Cancelar' }));
    expect(store.getSnapshot().estado.transacoes.length).toBe(estadoAtual.transacoes.length);
  });

  it('mantém a prévia aberta quando a gravação falha e restaura na nova tentativa', async () => {
    const usuario = userEvent.setup();
    const estadoAtual = gerarExemplo(HOJE);
    const { store } = renderizarApp('/configuracoes', estadoAtual);
    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-01-01' }));

    await usuario.upload(entradaRestaurar(), arquivo(JSON.stringify(ANTIGO)));
    const previa = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('cota', 'QuotaExceededError');
    });

    await usuario.click(within(previa).getByRole('button', { name: 'Restaurar dados' }));
    expect(within(previa).getByRole('alert')).toHaveTextContent('Não foi possível gravar no navegador');
    expect(store.getSnapshot().estado.transacoes.length).toBe(estadoAtual.transacoes.length);
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: '2026-01-01' }));

    await usuario.click(within(previa).getByRole('button', { name: 'Restaurar dados' }));
    expect(store.getSnapshot().estado.transacoes).toHaveLength(2);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: '2026-01-01' }));
  });

  it('com estado atual corrompido, informa que a comparação está indisponível e preserva o download bruto', async () => {
    const usuario = userEvent.setup();
    localStorage.setItem(CHAVE_ESTADO, '{nao e json');
    renderizarApp('/configuracoes');

    expect(screen.getByText(/estão corrompidos/i)).toBeVisible();
    await usuario.upload(entradaTeste(), arquivo(JSON.stringify(ANTIGO)));
    const previa = await screen.findByRole('dialog', { name: 'Teste do backup' });

    expect(previa).toHaveTextContent('A comparação está indisponível');
    expect(previa).toHaveTextContent('dados salvos neste navegador estão corrompidos');
    expect(screen.getByRole('button', { name: 'Exportar conteúdo bruto' })).toBeInTheDocument();
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe('{nao e json');
  });
});

import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gerarExemplo } from '../data/exemplo';
import { formatarData, hojeISO, somarDias } from '../domain/date';
import { CHAVE_BACKUP, backupDesatualizado, lerUltimoBackup, registrarBackup } from '../lib/backup';
import { CARTOES_DASHBOARD, CHAVE_DASHBOARD } from '../lib/dashboard';
import { baixarArquivo } from '../lib/download';
import { CHAVE_ESTADO, exportarJson } from '../storage/storage';
import { construirEstado, renderizarApp } from './helpers';

vi.mock('../lib/download', async (original) => ({
  ...(await original<typeof import('../lib/download')>()),
  baixarArquivo: vi.fn(),
}));

const HOJE = hojeISO();

function gravarUltimoBackup(data: string) {
  localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: data }));
}

function arquivoBackup() {
  return new File([exportarJson(gerarExemplo(HOJE))], 'backup.json', { type: 'application/json' });
}

beforeEach(() => {
  vi.mocked(baixarArquivo).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('backup: registro e antiguidade', () => {
  it('lê e grava a data, tratando registros inválidos como nunca feito', () => {
    expect(lerUltimoBackup(localStorage)).toBeNull();
    expect(registrarBackup('2026-01-15', localStorage)).toBe(true);
    expect(lerUltimoBackup(localStorage)).toBe('2026-01-15');

    localStorage.setItem(CHAVE_BACKUP, '{nao e json');
    expect(lerUltimoBackup(localStorage)).toBeNull();

    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-02-31' }));
    expect(lerUltimoBackup(localStorage)).toBeNull();

    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: 42 }));
    expect(lerUltimoBackup(localStorage)).toBeNull();

    expect(registrarBackup('2026-02-31', localStorage)).toBe(false);
  });

  it('considera antigo somente acima de 30 dias corridos', () => {
    expect(backupDesatualizado(null, '2026-03-31')).toBe(true);
    expect(backupDesatualizado('2026-03-01', '2026-03-31')).toBe(false);
    expect(backupDesatualizado('2026-02-28', '2026-03-31')).toBe(true);
  });
});

describe('backup: exportação em Configurações', () => {
  it('registra a data, mostra o último backup e não altera o estado financeiro', async () => {
    const usuario = userEvent.setup();
    const estado = gerarExemplo(HOJE);
    const { store } = renderizarApp('/configuracoes', estado);
    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);
    const historicoAntes = store.getSnapshot().historico;

    expect(screen.getByText('Nenhum backup gerado.')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Exportar dados' }));

    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: HOJE }));
    expect(screen.getByText(`Último backup: ${formatarData(HOJE)}`)).toBeInTheDocument();
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);
    expect(store.getSnapshot().historico).toBe(historicoAntes);

    const [nome, conteudo] = vi.mocked(baixarArquivo).mock.calls[0];
    expect(nome).toBe(`financas-${HOJE}.json`);
    expect(JSON.parse(conteudo)).not.toHaveProperty('ultimoBackup');
  });

  it('apagar tudo remove a data do backup e volta a informar que nenhum foi gerado', async () => {
    const usuario = userEvent.setup();
    gravarUltimoBackup(HOJE);
    const { store } = renderizarApp('/configuracoes', gerarExemplo(HOJE));

    expect(screen.getByText(`Último backup: ${formatarData(HOJE)}`)).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Apagar todos os dados' }));
    const dialogo = screen.getByRole('dialog');
    await usuario.type(within(dialogo).getByLabelText(/Digite APAGAR/), 'APAGAR');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Apagar tudo' }));

    expect(localStorage.getItem(CHAVE_BACKUP)).toBeNull();
    expect(screen.getByText('Nenhum backup gerado.')).toBeInTheDocument();
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
  });
});

describe('backup: aviso no Dashboard', () => {
  it('avisa quando nunca houve backup e gera o arquivo pelo próprio aviso', async () => {
    const usuario = userEvent.setup();
    const estado = gerarExemplo(HOJE);
    const { store, unmount } = renderizarApp('/', estado);
    const historicoAntes = store.getSnapshot().historico;

    const aviso = screen.getByRole('region', { name: 'Backup pendente' });
    expect(within(aviso).getByText(/Você ainda não gerou um backup/)).toBeInTheDocument();

    await usuario.click(within(aviso).getByRole('button', { name: 'Fazer backup' }));

    expect(baixarArquivo).toHaveBeenCalledWith(`financas-${HOJE}.json`, exportarJson(store.getSnapshot().estado));
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: HOJE }));
    expect(screen.queryByRole('region', { name: 'Backup pendente' })).not.toBeInTheDocument();
    expect(screen.getByText('Backup gerado.')).toBeInTheDocument();
    expect(store.getSnapshot().historico).toBe(historicoAntes);

    unmount();
    renderizarApp('/', estado);
    expect(screen.queryByRole('region', { name: 'Backup pendente' })).not.toBeInTheDocument();
  });

  it('continua visível com todos os cartões ocultos', () => {
    const ids = CARTOES_DASHBOARD.map((cartao) => cartao.id);
    localStorage.setItem(CHAVE_DASHBOARD, JSON.stringify({ ordem: ids, ocultos: ids }));
    renderizarApp('/', gerarExemplo(HOJE));

    expect(screen.getByRole('region', { name: 'Backup pendente' })).toBeInTheDocument();
    expect(screen.getByText(/Todos os cartões estão ocultos/)).toBeInTheDocument();
  });

  it('mostra a data de um backup antigo e não avisa com 30 dias ou menos', () => {
    const antigo = somarDias(HOJE, -31);
    gravarUltimoBackup(antigo);
    const { unmount } = renderizarApp('/', gerarExemplo(HOJE));
    expect(screen.getByRole('region', { name: 'Backup pendente' })).toHaveTextContent(`gerado em ${formatarData(antigo)}`);

    unmount();
    gravarUltimoBackup(somarDias(HOJE, -30));
    renderizarApp('/', gerarExemplo(HOJE));
    expect(screen.queryByRole('region', { name: 'Backup pendente' })).not.toBeInTheDocument();
  });

  it('não avisa sem dados e trata registro inválido como nunca feito', () => {
    renderizarApp('/', construirEstado());
    expect(screen.queryByRole('region', { name: 'Backup pendente' })).not.toBeInTheDocument();

    localStorage.setItem(CHAVE_BACKUP, '{quebrado');
    renderizarApp('/', gerarExemplo(HOJE));
    expect(screen.getByRole('region', { name: 'Backup pendente' })).toHaveTextContent('Você ainda não gerou um backup');
  });

  it('mantém o aviso e informa a falha quando não consegue registrar a data', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/', gerarExemplo(HOJE));
    const aviso = screen.getByRole('region', { name: 'Backup pendente' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('cota', 'QuotaExceededError');
    });

    await usuario.click(within(aviso).getByRole('button', { name: 'Fazer backup' }));

    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    expect(aviso).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível registrar a data/);
  });
});

describe('backup: restauração nos primeiros passos', () => {
  it('destaca Restaurar backup e importa o arquivo após confirmação, sem contar como backup gerado', async () => {
    const usuario = userEvent.setup();
    const ultimoAntes = somarDias(HOJE, -31);
    gravarUltimoBackup(ultimoAntes);
    const { store } = renderizarApp('/', construirEstado());
    expect(screen.getByText('Bem-vindo! Comece criando uma conta')).toBeInTheDocument();

    const destaque = screen.getByRole('region', { name: 'Trocou de computador?' });
    expect(within(destaque).getByText(/arquivo JSON exportado no outro computador/)).toBeInTheDocument();
    await usuario.upload(within(destaque).getByLabelText('Arquivo de backup para restaurar'), arquivoBackup());

    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/O conteúdo atual será substituído/)).toBeInTheDocument();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Restaurar dados' }));

    expect(store.getSnapshot().estado.contas.length).toBeGreaterThan(0);
    expect(screen.queryByText('Bem-vindo! Comece criando uma conta')).not.toBeInTheDocument();
    expect(screen.getByTestId('saldo-total')).toBeInTheDocument();
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: ultimoAntes }));
  });

  it('cancelar ou escolher arquivo inválido mantém os dados e o destaque', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/', construirEstado());
    const destaque = screen.getByRole('region', { name: 'Trocou de computador?' });
    const entrada = within(destaque).getByLabelText('Arquivo de backup para restaurar');

    await usuario.upload(entrada, arquivoBackup());
    await usuario.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancelar' }));

    expect(store.getSnapshot().estado.contas).toHaveLength(0);
    expect(screen.getByText('Bem-vindo! Comece criando uma conta')).toBeInTheDocument();

    await usuario.upload(entrada, new File(['{nao e json'], 'ruim.json', { type: 'application/json' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('O arquivo não é um JSON válido.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Trocou de computador?' })).toBeInTheDocument();
  });
});

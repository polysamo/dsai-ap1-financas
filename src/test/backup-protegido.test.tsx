import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gerarExemplo } from '../data/exemplo';
import { hojeISO } from '../domain/date';
import type { AppState } from '../domain/types';
import { CHAVE_BACKUP } from '../lib/backup';
import {
  ITERACOES_PBKDF2,
  TAMANHO_IV,
  TAMANHO_SALT,
  VERSAO_BACKUP_PROTEGIDO,
  analisarBackup,
  criptografiaDisponivel,
  criptografarBackup,
  descriptografarBackup,
} from '../lib/backupCriptografado';
import { baixarArquivo } from '../lib/download';
import { CHAVE_ESTADO, exportarJson } from '../storage/storage';
import { construirEstado, renderizarApp } from './helpers';

vi.mock('../lib/download', async (original) => ({
  ...(await original<typeof import('../lib/download')>()),
  baixarArquivo: vi.fn(),
}));

const HOJE = hojeISO();
const SENHA_FICTICIA = 'senha-ficticia-2026';
const ESTADO: AppState = gerarExemplo(HOJE);

let envelopeCache: Promise<string> | null = null;
function backupProtegido(): Promise<string> {
  envelopeCache ??= criptografarBackup(exportarJson(ESTADO), SENHA_FICTICIA);
  return envelopeCache;
}

function arquivo(conteudo: string, nome = 'backup-protegido.json'): File {
  return new File([conteudo], nome, { type: 'application/json' });
}

function valoresDoStorage(): string {
  return Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i) ?? '') ?? '').join(' ');
}

beforeEach(() => {
  vi.mocked(baixarArquivo).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('backup protegido: criptografia e envelope', () => {
  it('gera envelope com parâmetros corretos, sem texto legível e com salt/IV diferentes', async () => {
    const primeiro = await backupProtegido();
    const analise = analisarBackup(primeiro);
    if (analise.tipo !== 'protegido') throw new Error('esperava envelope protegido');

    expect(analise.envelope).toMatchObject({
      formato: 'financas-backup-protegido',
      versao: VERSAO_BACKUP_PROTEGIDO,
      cifra: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA-256',
      iteracoes: ITERACOES_PBKDF2,
    });
    expect(atob(analise.envelope.salt)).toHaveLength(TAMANHO_SALT);
    expect(atob(analise.envelope.iv)).toHaveLength(TAMANHO_IV);
    expect(Object.keys(JSON.parse(primeiro)).sort()).toEqual([
      'cifra', 'dados', 'formato', 'iteracoes', 'iv', 'kdf', 'salt', 'versao',
    ]);

    const texto = await descriptografarBackup(analise.envelope, SENHA_FICTICIA);
    expect(JSON.parse(texto)).toEqual(ESTADO);

    const segundo = await criptografarBackup(exportarJson(ESTADO), SENHA_FICTICIA);
    const analise2 = analisarBackup(segundo);
    if (analise2.tipo !== 'protegido') throw new Error('esperava envelope protegido');
    expect(analise2.envelope.salt).not.toBe(analise.envelope.salt);
    expect(analise2.envelope.iv).not.toBe(analise.envelope.iv);
  });

  it('recusa senha errada, adulteração e parâmetros inválidos', async () => {
    const conteudo = await backupProtegido();
    const analise = analisarBackup(conteudo);
    if (analise.tipo !== 'protegido') throw new Error('esperava envelope protegido');

    await expect(descriptografarBackup(analise.envelope, 'senha-errada-123')).rejects.toThrow('Senha incorreta');
    const adulterado = { ...analise.envelope, dados: analise.envelope.dados.slice(0, -4) + 'AAAA' };
    await expect(descriptografarBackup(adulterado, SENHA_FICTICIA)).rejects.toThrow('Senha incorreta');

    expect(analisarBackup(JSON.stringify({ ...analise.envelope, versao: 2 }))).toMatchObject({
      tipo: 'invalido',
      erro: expect.stringContaining('versão mais nova'),
    });
    expect(analisarBackup(JSON.stringify({ ...analise.envelope, salt: 'AAAA' }))).toMatchObject({
      tipo: 'invalido',
    });
    expect(analisarBackup(JSON.stringify({ ...analise.envelope, iteracoes: 1 }))).toMatchObject({
      tipo: 'invalido',
    });
    expect(criptografiaDisponivel(null)).toBe(false);
  });

  it('trata JSON comum como não protegido e exige pelo menos 8 caracteres na exportação', async () => {
    expect(analisarBackup(exportarJson(ESTADO))).toEqual({ tipo: 'comum' });
    await expect(criptografarBackup('{}', '123')).rejects.toThrow('pelo menos 8');
  });
});

describe('backup protegido: exportação em Configurações', () => {
  it('gera o arquivo protegido, registra a data e não expõe a senha', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/configuracoes', ESTADO);

    await usuario.click(screen.getByRole('button', { name: 'Exportar com senha' }));
    const dialogo = screen.getByRole('dialog', { name: 'Exportar backup protegido' });
    await usuario.type(within(dialogo).getByLabelText('Senha'), SENHA_FICTICIA);
    await usuario.type(within(dialogo).getByLabelText('Confirmar senha'), SENHA_FICTICIA);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Gerar arquivo protegido' }));

    await waitFor(() => expect(screen.getByText('Backup protegido gerado.')).toBeVisible());
    expect(baixarArquivo).toHaveBeenCalledTimes(1);
    const [nome, conteudo] = vi.mocked(baixarArquivo).mock.calls[0];
    expect(nome).toBe(`financas-${HOJE}-protegido.json`);

    const analise = analisarBackup(conteudo);
    if (analise.tipo !== 'protegido') throw new Error('esperava envelope protegido');
    expect(JSON.parse(await descriptografarBackup(analise.envelope, SENHA_FICTICIA))).toEqual(ESTADO);
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: HOJE }));
    expect(valoresDoStorage()).not.toContain(SENHA_FICTICIA);
  });

  it('valida senha curta e confirmação diferente antes de gerar', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/configuracoes', ESTADO);
    await usuario.click(screen.getByRole('button', { name: 'Exportar com senha' }));
    const dialogo = screen.getByRole('dialog', { name: 'Exportar backup protegido' });

    await usuario.type(within(dialogo).getByLabelText('Senha'), '123');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Gerar arquivo protegido' }));
    expect(within(dialogo).getByText('A senha deve ter pelo menos 8 caracteres.')).toBeVisible();
    expect(baixarArquivo).not.toHaveBeenCalled();

    await usuario.clear(within(dialogo).getByLabelText('Senha'));
    await usuario.type(within(dialogo).getByLabelText('Senha'), SENHA_FICTICIA);
    await usuario.type(within(dialogo).getByLabelText('Confirmar senha'), 'outra-senha-123');
    await usuario.click(within(dialogo).getByRole('button', { name: 'Gerar arquivo protegido' }));
    expect(within(dialogo).getByText('As senhas não conferem.')).toBeVisible();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it('desabilita a exportação protegida quando a Web Crypto não está disponível', () => {
    vi.stubGlobal('crypto', { getRandomValues: vi.fn() } as unknown as Crypto);
    renderizarApp('/configuracoes', ESTADO);

    expect(screen.getByText('A criptografia do backup não está disponível neste navegador.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Exportar com senha' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exportar dados' })).toBeEnabled();
  });
});

describe('backup protegido: restauração', () => {
  it('pede a senha em Configurações, recusa senha errada e só substitui depois da confirmação', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());
    localStorage.setItem(CHAVE_BACKUP, JSON.stringify({ ultimoBackup: '2026-01-01' }));
    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);

    await usuario.upload(screen.getByLabelText('Arquivo de dados para importar'), arquivo(await backupProtegido()));
    const senhaDialogo = await screen.findByRole('dialog', { name: 'Backup protegido por senha' });
    await usuario.type(within(senhaDialogo).getByLabelText('Senha do backup'), 'senha-errada-123');
    await usuario.click(within(senhaDialogo).getByRole('button', { name: 'Abrir backup' }));

    expect(await within(senhaDialogo).findByRole('alert')).toHaveTextContent('Senha incorreta');
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);
    expect(screen.queryByRole('dialog', { name: 'Restaurar backup?' })).not.toBeInTheDocument();

    await usuario.clear(within(senhaDialogo).getByLabelText('Senha do backup'));
    await usuario.type(within(senhaDialogo).getByLabelText('Senha do backup'), SENHA_FICTICIA);
    await usuario.click(within(senhaDialogo).getByRole('button', { name: 'Abrir backup' }));

    const confirmacao = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    expect(confirmacao).toHaveTextContent('Arquivo selecionado: backup-protegido.json');
    expect(within(confirmacao).getByRole('table', { name: 'Comparação do backup' })).toHaveTextContent('Contas');
    expect(within(confirmacao).getByRole('table', { name: 'Comparação do backup' })).toHaveTextContent('Transações');
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
    await usuario.click(within(confirmacao).getByRole('button', { name: 'Restaurar dados' }));

    expect(store.getSnapshot().estado.contas.length).toBeGreaterThan(0);
    expect(screen.getByText('Dados restaurados.')).toBeVisible();
    expect(localStorage.getItem(CHAVE_BACKUP)).toBe(JSON.stringify({ ultimoBackup: '2026-01-01' }));
  });

  it('continua aceitando backup JSON comum sem pedir senha', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());

    await usuario.upload(screen.getByLabelText('Arquivo de dados para importar'), arquivo(exportarJson(ESTADO), 'backup.json'));

    expect(screen.queryByRole('dialog', { name: 'Backup protegido por senha' })).not.toBeInTheDocument();
    const confirmacao = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    await usuario.click(within(confirmacao).getByRole('button', { name: 'Restaurar dados' }));
    expect(store.getSnapshot().estado.contas.length).toBeGreaterThan(0);
  });

  it('recusa envelope de versão futura sem pedir senha e sem substituir dados', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());
    const analise = analisarBackup(await backupProtegido());
    if (analise.tipo !== 'protegido') throw new Error('esperava envelope protegido');
    const futuro = JSON.stringify({ ...analise.envelope, versao: 2 });

    await usuario.upload(screen.getByLabelText('Arquivo de dados para importar'), arquivo(futuro));

    expect(screen.queryByRole('dialog', { name: 'Backup protegido por senha' })).not.toBeInTheDocument();
    expect(await screen.findByText(/versão mais nova do app/)).toBeVisible();
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
  });

  it('testa um backup protegido com a senha correta sem substituir os dados', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/configuracoes', construirEstado());
    const antes = localStorage.getItem(CHAVE_ESTADO);

    await usuario.upload(screen.getByLabelText('Arquivo de backup para testar'), arquivo(await backupProtegido(), 'backup-protegido.json'));
    const senhaDialogo = await screen.findByRole('dialog', { name: 'Backup protegido por senha' });
    await usuario.type(within(senhaDialogo).getByLabelText('Senha do backup'), 'senha-errada-123');
    await usuario.click(within(senhaDialogo).getByRole('button', { name: 'Abrir backup' }));
    expect(await within(senhaDialogo).findByRole('alert')).toHaveTextContent('Senha incorreta');

    await usuario.clear(within(senhaDialogo).getByLabelText('Senha do backup'));
    await usuario.type(within(senhaDialogo).getByLabelText('Senha do backup'), SENHA_FICTICIA);
    await usuario.click(within(senhaDialogo).getByRole('button', { name: 'Abrir backup' }));

    const previa = await screen.findByRole('dialog', { name: 'Teste do backup' });
    expect(previa).toHaveTextContent('Arquivo selecionado: backup-protegido.json');
    expect(within(previa).getByRole('table', { name: 'Comparação do backup' })).toHaveTextContent('Contas');
    expect(store.getSnapshot().estado.contas).toHaveLength(0);

    await usuario.click(within(previa).getByRole('button', { name: 'Fechar' }));
    expect(store.getSnapshot().estado.contas).toHaveLength(0);
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(antes);
  });

  it('pede a senha também no Restaurar backup dos primeiros passos', async () => {
    const usuario = userEvent.setup();
    const { store } = renderizarApp('/', construirEstado());

    await usuario.upload(screen.getByLabelText('Arquivo de backup para restaurar'), arquivo(await backupProtegido()));
    const senhaDialogo = await screen.findByRole('dialog', { name: 'Backup protegido por senha' });
    await usuario.type(within(senhaDialogo).getByLabelText('Senha do backup'), SENHA_FICTICIA);
    await usuario.click(within(senhaDialogo).getByRole('button', { name: 'Abrir backup' }));

    const confirmacao = await screen.findByRole('dialog', { name: 'Restaurar backup?' });
    await usuario.click(within(confirmacao).getByRole('button', { name: 'Restaurar dados' }));

    expect(store.getSnapshot().estado.contas.length).toBeGreaterThan(0);
    expect(screen.queryByText('Bem-vindo! Comece criando uma conta')).not.toBeInTheDocument();
  });
});

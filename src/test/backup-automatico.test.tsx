import { createHash } from 'node:crypto';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SecaoDados } from '../components/SecaoDados';
import { AvisoBackup } from '../components/dashboard/BackupDashboard';
import { criarConta } from '../domain/contas';
import { dataParaISO, hojeISO } from '../domain/date';
import { ToastProvider } from '../ds/Toast';
import { CHAVE_BACKUP, lerUltimoBackup } from '../lib/backup';
import { baixarArquivo } from '../lib/download';
import { ArmazenamentoPersistenteProvider } from '../state/armazenamentoPersistente';
import { BackupAutomatico } from '../state/backup';
import { BackupContext } from '../state/backupContext';
import { PreferenciasProvider } from '../state/preferencias';
import { Store, StoreProvider } from '../state/store';
import { CHAVE_BACKUP_AUTOMATICO, type AmbienteBackup, type PastaBackup } from '../storage/backup';
import { CHAVE_ESTADO, exportarJson, importarJson, SCHEMA_ATUAL } from '../storage/storage';

vi.mock('../lib/download', async (importarOriginal) => ({
  ...await importarOriginal<typeof import('../lib/download')>(),
  baixarArquivo: vi.fn(),
}));

const horaInicial = new Date('2026-11-30T13:00:00.000Z');
const dia = 24 * 60 * 60 * 1000;
const pararAoFinal: (() => void)[] = [];

afterEach(() => {
  pararAoFinal.splice(0).forEach((parar) => parar());
  vi.useRealTimers();
  vi.clearAllMocks();
});

function pastaSimulada(name = 'Meus backups') {
  const arquivos = new Map<string, string>();
  const diretorios = new Set<string>();
  const pasta = {
    name,
    permissao: 'granted' as PermissionState,
    novaPermissao: 'granted' as PermissionState,
    erroAoFechar: false,
    isSameEntry: async (outra: PastaBackup) => pasta === outra,
    queryPermission: async () => pasta.permissao,
    requestPermission: vi.fn(async () => {
      pasta.permissao = pasta.novaPermissao;
      return pasta.permissao;
    }),
    getFileHandle: async (nome: string, opcoes?: { create: boolean }) => {
      if (diretorios.has(nome)) throw new DOMException('Já existe uma pasta com esse nome', 'TypeMismatchError');
      if (!arquivos.has(nome)) {
        if (!opcoes?.create) throw new DOMException('Arquivo ausente', 'NotFoundError');
        arquivos.set(nome, '');
      }
      return {
        createWritable: async () => {
          let conteudo = '';
          return {
            write: async (texto: string) => { conteudo = texto; },
            close: async () => {
              if (pasta.erroAoFechar) throw new DOMException('Disco cheio', 'QuotaExceededError');
              arquivos.set(nome, conteudo);
            },
            abort: async () => undefined,
          };
        },
      };
    },
    removeEntry: async (nome: string) => { arquivos.delete(nome); },
  };
  return { pasta, arquivos, diretorios };
}

function navegadorSimulado() {
  const destino = pastaSimulada();
  const pastas = new Map<string, PastaBackup>();
  let fila = Promise.resolve<unknown>(undefined);
  let ids = 0;
  const ambiente = {
    escolherPasta: vi.fn<AmbienteBackup['escolherPasta']>().mockResolvedValue(destino.pasta),
    lerPasta: async (id: string) => pastas.get(id),
    salvarPasta: async (id: string, pasta: PastaBackup) => { pastas.set(id, pasta); },
    removerPasta: async (id: string) => { pastas.delete(id); },
    comExclusao<T>(operacao: () => Promise<T>): Promise<T> {
      const vez = fila.then(operacao);
      fila = vez.catch(() => undefined);
      return vez;
    },
    novoId: () => `id-${++ids}`,
    resumir: vi.fn(async (texto: string) => createHash('sha256').update(texto).digest('hex')),
  } satisfies AmbienteBackup;
  const sincronizar = () => ambiente.comExclusao(async () => undefined);
  return { ...destino, pastas, ambiente, sincronizar };
}

function abrir(ambiente: AmbienteBackup | null) {
  const store = new Store(localStorage);
  const backup = new BackupAutomatico(localStorage, ambiente);
  const parar = backup.iniciar(store, window);
  pararAoFinal.push(parar);
  return { store, backup, parar };
}

function abrirConfiguracoes({ store, backup }: ReturnType<typeof abrir>) {
  return render(
    <StoreProvider store={store}>
      <BackupContext.Provider value={backup}>
        <PreferenciasProvider>
          <ArmazenamentoPersistenteProvider>
            <SecaoDados />
          </ArmazenamentoPersistenteProvider>
        </PreferenciasProvider>
      </BackupContext.Provider>
    </StoreProvider>,
  );
}

function registrarConta(store: Store, nome: string) {
  expect(store.aplicar((estado) => criarConta(estado, { nome, tipo: 'corrente', saldoInicial: 0 }))).toEqual({
    ok: true, valor: undefined,
  });
}

function adiar<T>() {
  let resolver!: (valor: T) => void;
  const promessa = new Promise<T>((resolve) => { resolver = resolve; });
  return { promessa, resolver };
}

describe('gravação automática de backups', () => {
  it('migra a pasta já autorizada e mantém seu histórico ao registrar um backup manual', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Banco');
    await app.backup.escolherPasta();
    app.parar();
    const vinculoAnterior = localStorage.getItem(CHAVE_BACKUP_AUTOMATICO)!;
    localStorage.removeItem(CHAVE_BACKUP_AUTOMATICO);
    localStorage.setItem(CHAVE_BACKUP, vinculoAnterior);
    vi.setSystemTime(horaInicial.getTime() + dia);

    const reaberto = abrir(navegador.ambiente);
    await navegador.sincronizar();
    expect(reaberto.backup.getSnapshot()).toMatchObject({
      pasta: navegador.pasta.name, ultimaCopia: horaInicial.getTime(), situacao: 'ativo',
    });
    expect(lerUltimoBackup()).toBe(dataParaISO(horaInicial));
    expect(navegador.arquivos.size).toBe(1);
    expect(navegador.ambiente.escolherPasta).toHaveBeenCalledTimes(1);

    abrirConfiguracoes(reaberto);
    await userEvent.click(screen.getByRole('button', { name: 'Exportar dados' }));
    expect(lerUltimoBackup()).toBe(hojeISO());
    expect(localStorage.getItem(CHAVE_BACKUP_AUTOMATICO)).toBe(vinculoAnterior);
  });

  it('dispensa o lembrete no Dashboard após uma cópia automática bem-sucedida, sem baixar outro arquivo', async () => {
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Banco');
    render(
      <StoreProvider store={app.store}>
        <ToastProvider><AvisoBackup /></ToastProvider>
      </StoreProvider>,
    );
    expect(screen.getByRole('region', { name: 'Backup pendente' })).toBeInTheDocument();

    await act(() => app.backup.escolherPasta());

    expect(navegador.arquivos.size).toBe(1);
    expect(lerUltimoBackup()).toBe(hojeISO());
    expect(baixarArquivo).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Backup pendente' })).not.toBeInTheDocument();
  });

  it('aguarda o primeiro estado salvo e depois grava fora de Configurações, apenas com mudanças e após 24 h', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(horaInicial);
    const navegador = navegadorSimulado();
    const { store, backup } = abrir(navegador.ambiente);

    await backup.escolherPasta();
    expect(navegador.arquivos.size).toBe(0);
    expect(backup.getSnapshot().situacao).toBe('sem-dados');
    registrarConta(store, 'Primeira conta');
    await navegador.sincronizar();
    expect([...navegador.arquivos.values()]).toEqual([exportarJson(store.getSnapshot().estado)]);

    registrarConta(store, 'Conta dentro do intervalo');
    await vi.advanceTimersByTimeAsync(dia - 1);
    expect(navegador.arquivos.size).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(navegador.arquivos.size).toBe(2);
    expect(importarJson([...navegador.arquivos.values()][1])).toEqual({ ok: true, valor: store.getSnapshot().estado });
    expect(backup.getSnapshot().ultimaCopia).toBe(horaInicial.getTime() + dia);

    await vi.advanceTimersByTimeAsync(dia);
    expect(navegador.arquivos.size).toBe(2);
  });

  it('usa o estado salvo mais recente e uma única cadência em duas abas, inclusive após reabrir', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const navegador = navegadorSimulado();
    const primeira = abrir(navegador.ambiente);
    registrarConta(primeira.store, 'Conta inicial');
    await primeira.backup.escolherPasta();
    primeira.parar();

    vi.setSystemTime(horaInicial.getTime() + dia);
    const abaAntiga = abrir(navegador.ambiente);
    const abaNova = abrir(navegador.ambiente);
    registrarConta(abaNova.store, 'Incluída na segunda aba');
    window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_ESTADO }));
    await navegador.sincronizar();

    expect(navegador.ambiente.escolherPasta).toHaveBeenCalledTimes(1);
    expect([...navegador.arquivos.values()]).toHaveLength(2);
    expect([...navegador.arquivos.values()][1]).toBe(exportarJson(abaNova.store.getSnapshot().estado));
    expect(abaAntiga.backup.getSnapshot()).toMatchObject({
      pasta: navegador.pasta.name, situacao: 'ativo', ultimaCopia: horaInicial.getTime() + dia,
    });
  });

  it.each(['{', JSON.stringify({ schemaVersion: SCHEMA_ATUAL + 1 })])(
    'suspende a escrita com o estado ilegível %s e preserva a cópia válida anterior',
    async (bruto) => {
      const navegador = navegadorSimulado();
      const { store, backup, parar } = abrir(navegador.ambiente);
      registrarConta(store, 'Conta válida');
      await backup.escolherPasta();
      parar();

      localStorage.setItem(CHAVE_ESTADO, bruto);
      const reaberto = abrir(navegador.ambiente);
      await navegador.sincronizar();
      expect(reaberto.store.getSnapshot().problema).not.toBeNull();
      expect(reaberto.backup.getSnapshot().situacao).toBe('dados-invalidos');
      expect(localStorage.getItem(CHAVE_ESTADO)).toBe(bruto);
      expect([...navegador.arquivos.values()]).toEqual([exportarJson(store.getSnapshot().estado)]);
    },
  );

  it('preserva arquivo e pasta preexistentes ao encontrar colisões de nome', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const navegador = navegadorSimulado();
    const { store, backup } = abrir(navegador.ambiente);
    const base = 'financas-backup-2026-11-30T13-00-00.000Z-id-2';
    navegador.arquivos.set(`${base}.json`, 'arquivo preexistente');
    navegador.diretorios.add(`${base}-1.json`);
    registrarConta(store, 'Banco');

    await backup.escolherPasta();

    expect(navegador.arquivos.get(`${base}.json`)).toBe('arquivo preexistente');
    expect(navegador.diretorios.has(`${base}-1.json`)).toBe(true);
    expect(navegador.arquivos.get(`${base}-2.json`)).toBe(exportarJson(store.getSnapshot().estado));
  });
});

describe('fluxos de backup em Configurações', () => {
  it('escolhe a pasta pelo teclado e restaura o arquivo gerado pelo fluxo real de importação', async () => {
    const usuario = userEvent.setup();
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Conta que será recuperada');
    abrirConfiguracoes(app);
    const escolher = await screen.findByRole('button', { name: 'Escolher pasta de backup' });
    escolher.focus();
    await usuario.keyboard('{Enter}');
    const estadoEsperado = app.store.getSnapshot().estado;
    await waitFor(() => expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent('Última cópia local'));
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent(navegador.pasta.name);
    const [nome, conteudo] = [...navegador.arquivos][0];
    expect(nome).toMatch(/^financas-backup-.*\.json$/);
    expect(conteudo).toBe(exportarJson(estadoEsperado));

    act(() => registrarConta(app.store, 'Conta criada depois do backup'));
    await usuario.upload(screen.getByLabelText('Arquivo de dados para importar'), new File([conteudo], nome, {
      type: 'application/json',
    }));
    await screen.findByRole('dialog', { name: 'Importar dados?' });
    expect(app.store.getSnapshot().estado.contas).toHaveLength(2);
    await usuario.click(screen.getByRole('button', { name: 'Substituir e importar' }));
    expect(app.store.getSnapshot().estado).toEqual(estadoEsperado);
  });

  it('aguarda reautorização explícita ao reabrir e grava a cópia pendente após receber acesso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const usuario = userEvent.setup();
    const navegador = navegadorSimulado();
    const inicial = abrir(navegador.ambiente);
    registrarConta(inicial.store, 'Conta anterior');
    await inicial.backup.escolherPasta();
    registrarConta(inicial.store, 'Mudança aguardando backup');
    await navegador.sincronizar();
    inicial.parar();
    vi.setSystemTime(horaInicial.getTime() + dia);
    navegador.pasta.permissao = 'prompt';

    abrirConfiguracoes(abrir(navegador.ambiente));
    const autorizar = await screen.findByRole('button', { name: 'Autorizar escrita' });
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent('Backup automático pausado');
    expect(navegador.pasta.requestPermission).not.toHaveBeenCalled();
    expect(navegador.arquivos.size).toBe(1);
    navegador.pasta.novaPermissao = 'denied';
    await usuario.click(autorizar);
    expect(await screen.findByRole('button', { name: 'Autorizar escrita' })).toBeEnabled();
    expect(navegador.arquivos.size).toBe(1);

    navegador.pasta.novaPermissao = 'granted';
    await usuario.click(autorizar);
    await waitFor(() => expect(navegador.arquivos.size).toBe(2));
    expect(navegador.pasta.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent('Backup automático ativo');
  });

  it('mantém o destino e a última cópia se cancelar a troca ou escolher uma pasta sem escrita', async () => {
    const usuario = userEvent.setup();
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Banco');
    await app.backup.escolherPasta();
    abrirConfiguracoes(app);
    const troca = screen.getByRole('button', { name: 'Trocar pasta de backup' });
    const vinculo = localStorage.getItem(CHAVE_BACKUP_AUTOMATICO);
    navegador.ambiente.escolherPasta.mockRejectedValueOnce(new DOMException('Cancelado', 'AbortError'));
    await usuario.click(troca);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const outra = pastaSimulada('Pasta recusada');
    outra.pasta.permissao = 'denied';
    navegador.ambiente.escolherPasta.mockResolvedValueOnce(outra.pasta);
    await usuario.click(troca);
    expect(await screen.findByRole('alert')).toHaveTextContent('não autorizou a escrita');
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent(navegador.pasta.name);
    expect(localStorage.getItem(CHAVE_BACKUP_AUTOMATICO)).toBe(vinculo);
    expect(navegador.arquivos.size).toBe(1);
    expect(outra.arquivos.size).toBe(0);

    outra.pasta.permissao = 'granted';
    navegador.ambiente.escolherPasta.mockResolvedValueOnce(outra.pasta);
    await usuario.click(troca);
    await waitFor(() => expect(outra.arquivos.size).toBe(1));
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent(outra.pasta.name);
    expect(navegador.arquivos.size).toBe(1);
    expect(navegador.pastas.size).toBe(1);
  });

  it('conserva o último sucesso e os dados persistidos quando o disco falha e permite tentar novamente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Banco');
    await app.backup.escolherPasta();
    abrirConfiguracoes(app);
    const usuario = userEvent.setup();
    const [copiaAnterior] = [...navegador.arquivos.values()];
    const dataAnterior = lerUltimoBackup();
    vi.setSystemTime(horaInicial.getTime() + dia);
    navegador.pasta.erroAoFechar = true;

    act(() => registrarConta(app.store, 'Conta salva apesar da falha no disco'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível gravar');
    expect(screen.getByRole('alert').querySelector('time')).toHaveAttribute('datetime', horaInicial.toISOString());
    expect([...navegador.arquivos.values()]).toEqual([copiaAnterior]);
    expect(lerUltimoBackup()).toBe(dataAnterior);
    expect(importarJson(localStorage.getItem(CHAVE_ESTADO)!)).toEqual({ ok: true, valor: app.store.getSnapshot().estado });

    navegador.pasta.erroAoFechar = false;
    await usuario.click(screen.getByRole('button', { name: 'Tentar backup novamente' }));
    await waitFor(() => expect(navegador.arquivos.size).toBe(2));
    expect([...navegador.arquivos.values()][1]).toBe(exportarJson(app.store.getSnapshot().estado));
  });

  it('oferece a exportação manual em navegador sem suporte e só baixa após o acionamento', async () => {
    const app = abrir(null);
    registrarConta(app.store, 'Conta para exportar');
    abrirConfiguracoes(app);
    expect(screen.getByRole('status', { name: 'Backup automático' })).toHaveTextContent('indisponível');
    expect(screen.queryByRole('button', { name: 'Escolher pasta de backup' })).not.toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Exportar dados' }));
    expect(baixarArquivo).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^financas-\d{4}-\d{2}-\d{2}\.json$/),
      exportarJson(app.store.getSnapshot().estado),
    );
  });

  it.each(['desvincular', 'apagar'])('ao %s, cancela uma cópia pendente em outra aba e preserva as anteriores', async (acao) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(horaInicial);
    const usuario = userEvent.setup();
    const navegador = navegadorSimulado();
    const app = abrir(navegador.ambiente);
    registrarConta(app.store, 'Banco');
    await app.backup.escolherPasta();
    const outraAba = abrir(navegador.ambiente);
    await navegador.sincronizar();
    abrirConfiguracoes(app);
    const copiasAnteriores = [...navegador.arquivos];
    vi.setSystemTime(horaInicial.getTime() + dia);
    const iniciouResumo = adiar<void>();
    const liberarResumo = adiar<string>();
    navegador.ambiente.resumir.mockImplementationOnce(async () => {
      iniciouResumo.resolver();
      return liberarResumo.promessa;
    });
    registrarConta(outraAba.store, 'Alteração com backup pendente');
    await iniciouResumo.promessa;

    try {
      if (acao === 'apagar') {
        await usuario.click(screen.getByRole('button', { name: 'Apagar todos os dados' }));
        await usuario.type(screen.getByRole('textbox'), 'APAGAR');
        await usuario.click(screen.getByRole('button', { name: 'Apagar tudo' }));
        expect(localStorage.getItem(CHAVE_ESTADO)).toBeNull();
      } else {
        await usuario.click(screen.getByRole('button', { name: 'Desvincular pasta' }));
        expect(localStorage.getItem(CHAVE_ESTADO)).not.toBeNull();
      }
      expect(localStorage.getItem(CHAVE_BACKUP_AUTOMATICO)).toBeNull();
      expect(lerUltimoBackup()).toBe(acao === 'apagar' ? null : dataParaISO(horaInicial));
    } finally {
      await act(async () => {
        liberarResumo.resolver('resumo alterado');
        window.dispatchEvent(new StorageEvent('storage', { key: CHAVE_BACKUP_AUTOMATICO }));
        await navegador.sincronizar();
      });
    }
    expect([...navegador.arquivos]).toEqual(copiasAnteriores);
    expect(navegador.pastas.size).toBe(0);
    expect(outraAba.backup.getSnapshot().situacao).toBe('desligado');
    expect(screen.getByRole('button', { name: 'Escolher pasta de backup' })).toBeEnabled();
  });
});

import { PREFIXO } from './storage';

export const CHAVE_BACKUP_AUTOMATICO = `${PREFIXO}backup-automatico`;
export const CHAVE_ULTIMO_BACKUP = `${PREFIXO}backup`;

// O IndexedDB e a trava conservam os nomes para reaproveitar as pastas já autorizadas.
const NOME_BANCO_E_TRAVA = CHAVE_ULTIMO_BACKUP;
const ARMAZEM = 'pastas';
const ESCRITA = { mode: 'readwrite' } as const;

export interface VinculoBackup {
  id: string;
  ultima?: { em: number; resumo: string };
}

export function lerVinculoBackup(bruto: string | null): VinculoBackup | null {
  if (bruto === null) return null;
  try {
    const vinculo = JSON.parse(bruto) as Partial<VinculoBackup> | null;
    if (typeof vinculo?.id !== 'string') return null;
    const ultima = vinculo.ultima;
    if (ultima && typeof ultima.em === 'number' && typeof ultima.resumo === 'string' &&
        Number.isFinite(new Date(ultima.em).getTime())) {
      return { id: vinculo.id, ultima };
    }
    return { id: vinculo.id };
  } catch {
    return null;
  }
}

/** Libera a chave antiga para a data do último backup completo. */
export function migrarVinculoBackupLegado(armazenamento: Storage): number | null {
  const legado = lerVinculoBackup(armazenamento.getItem(CHAVE_ULTIMO_BACKUP));
  if (!legado) return null;
  if (!lerVinculoBackup(armazenamento.getItem(CHAVE_BACKUP_AUTOMATICO))) {
    armazenamento.setItem(CHAVE_BACKUP_AUTOMATICO, JSON.stringify(legado));
  }
  armazenamento.removeItem(CHAVE_ULTIMO_BACKUP);
  return legado.ultima?.em ?? null;
}

export interface PastaBackup {
  readonly name: string;
  isSameEntry(outra: PastaBackup): Promise<boolean>;
  queryPermission(opcoes: typeof ESCRITA): Promise<PermissionState>;
  requestPermission(opcoes: typeof ESCRITA): Promise<PermissionState>;
  getFileHandle(nome: string, opcoes?: { create: boolean }): Promise<{
    createWritable(): Promise<{
      write(conteudo: string): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    }>;
  }>;
  removeEntry(nome: string): Promise<void>;
}

export interface AmbienteBackup {
  escolherPasta(): Promise<PastaBackup>;
  lerPasta(id: string): Promise<PastaBackup | undefined>;
  salvarPasta(id: string, pasta: PastaBackup): Promise<void>;
  removerPasta(id: string): Promise<void>;
  comExclusao<T>(operacao: () => Promise<T>): Promise<T>;
  novoId(): string;
  resumir(conteudo: string): Promise<string>;
}

export function ambienteBackupDoNavegador(janela: Window & typeof globalThis): AmbienteBackup | null {
  const { showDirectoryPicker } = janela as typeof janela & {
    showDirectoryPicker?: (opcoes: typeof ESCRITA) => Promise<PastaBackup>;
  };
  if (!janela.isSecureContext || !showDirectoryPicker || !janela.indexedDB ||
      !janela.navigator.locks || !janela.crypto?.subtle || !janela.crypto.randomUUID) return null;

  async function acessarPastas<T>(
    modo: IDBTransactionMode,
    operacao: (pastas: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const banco = await new Promise<IDBDatabase>((resolve, reject) => {
      const abrir = janela.indexedDB.open(NOME_BANCO_E_TRAVA, 1);
      abrir.onupgradeneeded = () => abrir.result.createObjectStore(ARMAZEM);
      abrir.onsuccess = () => resolve(abrir.result);
      abrir.onerror = () => reject(abrir.error);
    });
    try {
      return await new Promise<T>((resolve, reject) => {
        const transacao = banco.transaction(ARMAZEM, modo);
        const pedido = operacao(transacao.objectStore(ARMAZEM));
        transacao.oncomplete = () => resolve(pedido.result);
        transacao.onabort = () => reject(transacao.error ?? pedido.error);
      });
    } finally {
      banco.close();
    }
  }

  return {
    escolherPasta: () => showDirectoryPicker.call(janela, ESCRITA),
    lerPasta: (id) => acessarPastas('readonly', (pastas) => pastas.get(id)),
    salvarPasta: async (id, pasta) => { await acessarPastas('readwrite', (pastas) => pastas.put(pasta, id)); },
    removerPasta: (id) => acessarPastas('readwrite', (pastas) => pastas.delete(id)),
    comExclusao: (operacao) => janela.navigator.locks.request(NOME_BANCO_E_TRAVA, operacao),
    novoId: () => janela.crypto.randomUUID(),
    resumir: async (conteudo) => {
      const hash = await janela.crypto.subtle.digest('SHA-256', new TextEncoder().encode(conteudo));
      return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    },
  };
}

export function podeEscrever(pasta: PastaBackup): Promise<PermissionState> {
  return pasta.queryPermission(ESCRITA);
}

export function pedirEscrita(pasta: PastaBackup): Promise<PermissionState> {
  return pasta.requestPermission(ESCRITA);
}

export function temNomeDeErro(erro: unknown, nome: string): boolean {
  return typeof erro === 'object' && erro !== null && 'name' in erro && erro.name === nome;
}

export async function gravarCopia(
  pasta: PastaBackup,
  conteudo: string,
  agora: number,
  id: string,
  podeContinuar: () => boolean,
): Promise<boolean> {
  const data = new Date(agora).toISOString().replaceAll(':', '-');
  const base = `financas-backup-${data}-${id}`;
  let nome = `${base}.json`;
  // A trava da origem impede a corrida entre abas, e o identificador evita colisões entre dispositivos.
  for (let sufixo = 1; ; sufixo++) {
    try {
      await pasta.getFileHandle(nome);
    } catch (erro) {
      if (temNomeDeErro(erro, 'NotFoundError')) break;
      if (!temNomeDeErro(erro, 'TypeMismatchError')) throw erro;
    }
    nome = `${base}-${sufixo}.json`;
  }
  if (!podeContinuar()) return false;
  const arquivo = await pasta.getFileHandle(nome, { create: true });
  let fluxo: Awaited<ReturnType<typeof arquivo.createWritable>> | undefined;
  let concluido = false;
  try {
    if (!podeContinuar()) return false;
    fluxo = await arquivo.createWritable();
    if (!podeContinuar()) return false;
    await fluxo.write(conteudo);
    if (!podeContinuar()) return false;
    await fluxo.close();
    concluido = true;
    return true;
  } finally {
    if (!concluido) {
      await fluxo?.abort().catch(() => undefined);
      await pasta.removeEntry(nome).catch(() => undefined);
    }
  }
}

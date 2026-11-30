export const FORMATO_BACKUP_PROTEGIDO = 'financas-backup-protegido';
export const VERSAO_BACKUP_PROTEGIDO = 1;
export const ITERACOES_PBKDF2 = 600_000;
export const MIN_ITERACOES_PBKDF2 = 100_000;
export const MAX_ITERACOES_PBKDF2 = 2_000_000;
export const TAMANHO_SALT = 16;
export const TAMANHO_IV = 12;
export const SENHA_MINIMA = 8;

export interface EnvelopeBackupProtegido {
  formato: typeof FORMATO_BACKUP_PROTEGIDO;
  versao: typeof VERSAO_BACKUP_PROTEGIDO;
  cifra: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA-256';
  iteracoes: number;
  salt: string;
  iv: string;
  dados: string;
}

export type AnaliseBackup =
  | { tipo: 'comum' }
  | { tipo: 'protegido'; envelope: EnvelopeBackupProtegido }
  | { tipo: 'invalido'; erro: string };

function apiPadrao(): Crypto | null {
  return typeof globalThis.crypto === 'undefined' ? null : globalThis.crypto;
}

export function criptografiaDisponivel(cryptoApi: Crypto | null = apiPadrao()): boolean {
  return Boolean(cryptoApi?.subtle && typeof cryptoApi.getRandomValues === 'function');
}

function bytesParaBase64(bytes: Uint8Array): string {
  let texto = '';
  for (const byte of bytes) texto += String.fromCharCode(byte);
  return btoa(texto);
}

function bytesDeBase64(texto: string, tamanhoEsperado?: number): Uint8Array | null {
  try {
    const binario = atob(texto);
    if (tamanhoEsperado !== undefined && binario.length !== tamanhoEsperado) return null;
    return Uint8Array.from(binario, (caractere) => caractere.charCodeAt(0));
  } catch {
    return null;
  }
}

function validarEnvelope(dados: Record<string, unknown>): AnaliseBackup {
  const versao = dados.versao;
  if (typeof versao !== 'number' || !Number.isInteger(versao) || versao < 1) {
    return { tipo: 'invalido', erro: 'Este arquivo de backup protegido é inválido ou está danificado.' };
  }
  if (versao > VERSAO_BACKUP_PROTEGIDO) {
    return { tipo: 'invalido', erro: `Este backup protegido foi gerado por uma versão mais nova do app (versão ${versao}).` };
  }
  if (dados.cifra !== 'AES-GCM-256' || dados.kdf !== 'PBKDF2-SHA-256') {
    return { tipo: 'invalido', erro: 'Este arquivo de backup protegido é inválido ou está danificado.' };
  }
  const iteracoes = dados.iteracoes;
  if (
    typeof iteracoes !== 'number'
    || !Number.isInteger(iteracoes)
    || iteracoes < MIN_ITERACOES_PBKDF2
    || iteracoes > MAX_ITERACOES_PBKDF2
  ) {
    return { tipo: 'invalido', erro: 'Este arquivo de backup protegido é inválido ou está danificado.' };
  }
  const salt = typeof dados.salt === 'string' ? bytesDeBase64(dados.salt, TAMANHO_SALT) : null;
  const iv = typeof dados.iv === 'string' ? bytesDeBase64(dados.iv, TAMANHO_IV) : null;
  const cifrado = typeof dados.dados === 'string' ? bytesDeBase64(dados.dados) : null;
  if (!salt || !iv || !cifrado || cifrado.length === 0) {
    return { tipo: 'invalido', erro: 'Este arquivo de backup protegido é inválido ou está danificado.' };
  }
  return {
    tipo: 'protegido',
    envelope: {
      formato: FORMATO_BACKUP_PROTEGIDO,
      versao: VERSAO_BACKUP_PROTEGIDO,
      cifra: 'AES-GCM-256',
      kdf: 'PBKDF2-SHA-256',
      iteracoes,
      salt: dados.salt as string,
      iv: dados.iv as string,
      dados: dados.dados as string,
    },
  };
}

/** Identifica o conteúdo pelo marcador; JSON comum segue como backup sem senha. */
export function analisarBackup(texto: string): AnaliseBackup {
  let analisado: unknown;
  try {
    analisado = JSON.parse(texto);
  } catch {
    return { tipo: 'comum' };
  }
  if (typeof analisado !== 'object' || analisado === null || Array.isArray(analisado)) return { tipo: 'comum' };
  const dados = analisado as Record<string, unknown>;
  if (dados.formato !== FORMATO_BACKUP_PROTEGIDO) return { tipo: 'comum' };
  return validarEnvelope(dados);
}

async function derivarChave(subtle: SubtleCrypto, senha: string, salt: Uint8Array, iteracoes: number): Promise<CryptoKey> {
  const material = await subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: iteracoes, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function exigirCriptografia(cryptoApi: Crypto | null): SubtleCrypto {
  if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error('Criptografia não disponível neste navegador.');
  }
  return cryptoApi.subtle;
}

/** Criptografa o JSON de backup; salt e IV são novos em cada chamada. */
export async function criptografarBackup(texto: string, senha: string, cryptoApi: Crypto | null = apiPadrao()): Promise<string> {
  const subtle = exigirCriptografia(cryptoApi);
  if (senha.length < SENHA_MINIMA) throw new Error(`A senha deve ter pelo menos ${SENHA_MINIMA} caracteres.`);
  const salt = cryptoApi!.getRandomValues(new Uint8Array(TAMANHO_SALT));
  const iv = cryptoApi!.getRandomValues(new Uint8Array(TAMANHO_IV));
  const chave = await derivarChave(subtle, senha, salt, ITERACOES_PBKDF2);
  const cifrado = await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, chave, new TextEncoder().encode(texto));
  const envelope: EnvelopeBackupProtegido = {
    formato: FORMATO_BACKUP_PROTEGIDO,
    versao: VERSAO_BACKUP_PROTEGIDO,
    cifra: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA-256',
    iteracoes: ITERACOES_PBKDF2,
    salt: bytesParaBase64(salt),
    iv: bytesParaBase64(iv),
    dados: bytesParaBase64(new Uint8Array(cifrado)),
  };
  return JSON.stringify(envelope, null, 2);
}

/** Decifra um envelope já validado; senha errada e adulteração falham sem revelar dados. */
export async function descriptografarBackup(
  envelope: EnvelopeBackupProtegido,
  senha: string,
  cryptoApi: Crypto | null = apiPadrao(),
): Promise<string> {
  const subtle = exigirCriptografia(cryptoApi);
  const salt = bytesDeBase64(envelope.salt, TAMANHO_SALT);
  const iv = bytesDeBase64(envelope.iv, TAMANHO_IV);
  const cifrado = bytesDeBase64(envelope.dados);
  if (!salt || !iv || !cifrado) throw new Error('Este arquivo de backup protegido é inválido ou está danificado.');
  try {
    const chave = await derivarChave(subtle, senha, salt, envelope.iteracoes);
    const texto = await subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, chave, cifrado as BufferSource);
    return new TextDecoder().decode(texto);
  } catch {
    throw new Error('Senha incorreta ou arquivo de backup danificado.');
  }
}

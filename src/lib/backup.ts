import { dataValida, diasEntre, hojeISO } from '../domain/date';
import type { AppState } from '../domain/types';
import { CHAVE_ULTIMO_BACKUP, migrarVinculoBackupLegado } from '../storage/backup';
import { exportarJson } from '../storage/storage';
import { criptografarBackup } from './backupCriptografado';
import { baixarArquivo } from './download';

/** Data do último backup completo gerado neste navegador, fora do estado financeiro. */
export const CHAVE_BACKUP = CHAVE_ULTIMO_BACKUP;
const ouvintesBackup = new Set<() => void>();

export function inscreverUltimoBackup(ouvinte: () => void): () => void {
  const aoMudarStorage = (evento: StorageEvent) => {
    if (evento.key === CHAVE_BACKUP || evento.key === null) ouvinte();
  };
  ouvintesBackup.add(ouvinte);
  window.addEventListener('storage', aoMudarStorage);
  return () => {
    ouvintesBackup.delete(ouvinte);
    window.removeEventListener('storage', aoMudarStorage);
  };
}

/** Acima deste número de dias corridos, o Dashboard volta a lembrar o usuário. */
export const DIAS_PARA_BACKUP_ANTIGO = 30;

interface RegistroBackup {
  ultimoBackup: string;
}

/**
 * Lê a data do último backup. Chave ausente, JSON inválido ou data malformada
 * são tratados como "nunca feito", sem lançar erro.
 */
export function lerUltimoBackup(armazenamento: Storage = localStorage): string | null {
  try {
    const bruto = armazenamento.getItem(CHAVE_BACKUP);
    if (bruto === null) return null;
    const dados: unknown = JSON.parse(bruto);
    if (typeof dados !== 'object' || dados === null) return null;
    const data = (dados as { ultimoBackup?: unknown }).ultimoBackup;
    return typeof data === 'string' && dataValida(data) ? data : null;
  } catch {
    return null;
  }
}

/** Grava a data; devolve `false` se o navegador recusar ou a data for inválida. */
export function registrarBackup(data: string = hojeISO(), armazenamento: Storage = localStorage): boolean {
  if (!dataValida(data)) return false;
  try {
    migrarVinculoBackupLegado(armazenamento);
    const registro: RegistroBackup = { ultimoBackup: data };
    armazenamento.setItem(CHAVE_BACKUP, JSON.stringify(registro));
  } catch {
    return false;
  }
  ouvintesBackup.forEach((ouvinte) => ouvinte());
  return true;
}

/** Verdadeiro quando nunca houve backup ou quando ele tem mais de 30 dias corridos. */
export function backupDesatualizado(ultimo: string | null, hoje: string = hojeISO()): boolean {
  if (ultimo === null || !dataValida(ultimo) || !dataValida(hoje)) return true;
  return diasEntre(ultimo, hoje) > DIAS_PARA_BACKUP_ANTIGO;
}

/** Baixa o mesmo JSON de "Exportar dados" e registra a data; `false` se não conseguir registrar. */
export function gerarBackup(estado: AppState, data: string = hojeISO(), armazenamento: Storage = localStorage): boolean {
  baixarArquivo(`financas-${data}.json`, exportarJson(estado));
  return registrarBackup(data, armazenamento);
}

/** Baixa o backup protegido por senha e registra a data; `false` se não conseguir registrar. */
export async function gerarBackupProtegido(
  estado: AppState,
  senha: string,
  data: string = hojeISO(),
  armazenamento: Storage = localStorage,
): Promise<boolean> {
  const conteudo = await criptografarBackup(exportarJson(estado), senha);
  baixarArquivo(`financas-${data}-protegido.json`, conteudo);
  return registrarBackup(data, armazenamento);
}

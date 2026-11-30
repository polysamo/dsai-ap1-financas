import { createContext, useContext, useSyncExternalStore } from 'react';
import { inscreverUltimoBackup, lerUltimoBackup } from '../lib/backup';
import { BACKUP_INDISPONIVEL, type BackupAutomatico } from './backup';

export const BackupContext = createContext<BackupAutomatico | null>(null);

const semInscricao = () => () => undefined;
const indisponivel = () => BACKUP_INDISPONIVEL;

export function useUltimoBackup() {
  return useSyncExternalStore(inscreverUltimoBackup, lerUltimoBackup);
}

export function useBackupAutomatico() {
  const backup = useContext(BackupContext);
  const estado = useSyncExternalStore(backup?.subscribe ?? semInscricao, backup?.getSnapshot ?? indisponivel);
  return { backup, estado };
}

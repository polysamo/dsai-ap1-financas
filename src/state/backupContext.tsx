import { createContext, useContext, useSyncExternalStore } from 'react';
import { BACKUP_INDISPONIVEL, type BackupAutomatico } from './backup';

export const BackupContext = createContext<BackupAutomatico | null>(null);

const semInscricao = () => () => undefined;
const indisponivel = () => BACKUP_INDISPONIVEL;

export function useBackupAutomatico() {
  const backup = useContext(BackupContext);
  const estado = useSyncExternalStore(backup?.subscribe ?? semInscricao, backup?.getSnapshot ?? indisponivel);
  return { backup, estado };
}

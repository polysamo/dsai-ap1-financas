import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { aplicarPreferencias, lerPreferencias } from './lib/preferencias';
import { BackupAutomatico } from './state/backup';
import { BackupContext } from './state/backupContext';
import { Store, StoreProvider } from './state/store';
import { ambienteBackupDoNavegador } from './storage/backup';
import './index.css';

aplicarPreferencias(lerPreferencias(window.localStorage));

const store = new Store(window.localStorage);
const backup = new BackupAutomatico(window.localStorage, ambienteBackupDoNavegador(window));
backup.iniciar(store, window);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider store={store}>
      <BackupContext.Provider value={backup}>
        <App />
      </BackupContext.Provider>
    </StoreProvider>
  </StrictMode>,
);

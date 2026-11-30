import { useState } from 'react';
import { Alert, Button } from '../../ds';
import { formatarData, hojeISO } from '../../domain/date';
import { backupDesatualizado, gerarBackup, lerUltimoBackup } from '../../lib/backup';
import { useEstado, useStore } from '../../state/store';
import { useFeedback } from '../../state/useFeedback';
import { ImportarBackup } from '../ImportarBackup';
import './BackupDashboard.css';

/** Lembrete de backup no Dashboard, fora da grade personalizável. */
export function AvisoBackup() {
  const estado = useEstado();
  const { sucesso, erro } = useFeedback();
  const [ultimo, setUltimo] = useState(() => lerUltimoBackup());
  const temDados = estado.contas.length > 0 || estado.transacoes.length > 0;

  if (!temDados || !backupDesatualizado(ultimo)) return null;

  const fazerBackup = () => {
    const hoje = hojeISO();
    if (gerarBackup(estado, hoje)) {
      setUltimo(hoje);
      sucesso('Backup gerado.');
    } else {
      erro('Arquivo de backup gerado, mas não foi possível registrar a data.');
    }
  };

  return (
    <section className="dashboard__aviso-backup" aria-labelledby="aviso-backup-titulo">
      <div className="dashboard__aviso-backup-texto">
        <h2 id="aviso-backup-titulo" className="dashboard__aviso-backup-titulo">
          <span aria-hidden="true">⚠ </span>Backup pendente
        </h2>
        <p>
          {ultimo
            ? `Seu último backup foi gerado em ${formatarData(ultimo)}.`
            : 'Você ainda não gerou um backup dos seus dados.'}{' '}
          Exporte uma cópia atualizada para não perder tudo se este navegador for limpo ou você trocar de computador.
        </p>
      </div>
      <Button tamanho="pequeno" onClick={fazerBackup}>
        Fazer backup
      </Button>
    </section>
  );
}

/** Destaque de restauração exibido na tela de primeiros passos do Dashboard. */
export function RestaurarBackup() {
  const store = useStore();
  const [erro, setErro] = useState<string | null>(null);

  return (
    <section className="dashboard__restaurar" aria-labelledby="restaurar-backup-titulo">
      <p id="restaurar-backup-titulo" className="dashboard__restaurar-titulo">
        Trocou de computador?
      </p>
      <p className="dashboard__restaurar-texto">
        Restaure o backup exportado no outro computador. Se ele estiver protegido, a senha será pedida antes de substituir os dados.
      </p>
      {erro ? <Alert tipo="erro">{erro}</Alert> : null}
      <ImportarBackup
        rotulo="Restaurar backup"
        rotuloArquivo="Arquivo de backup para restaurar"
        tituloConfirmacao="Restaurar backup?"
        mensagemConfirmacao="O conteúdo atual será substituído pelo do arquivo. Isso não pode ser desfeito."
        rotuloConfirmar="Restaurar dados"
        onSubstituir={(novo) => store.substituir(novo)}
        onInicio={() => setErro(null)}
        onErro={setErro}
      />
    </section>
  );
}

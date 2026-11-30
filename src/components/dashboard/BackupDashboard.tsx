import { useRef, useState } from 'react';
import { Alert, Button, ConfirmDialog } from '../../ds';
import { formatarData, hojeISO } from '../../domain/date';
import type { AppState } from '../../domain/types';
import { backupDesatualizado, gerarBackup, lerUltimoBackup } from '../../lib/backup';
import { lerArquivoTexto } from '../../lib/download';
import { importarJson } from '../../storage/storage';
import { useEstado, useStore } from '../../state/store';
import { useFeedback } from '../../state/useFeedback';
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
  const [arquivo, setArquivo] = useState<AppState | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);

  const escolherArquivo = async (selecionado: File | undefined) => {
    if (!selecionado) return;
    setErro(null);
    try {
      const resultado = importarJson(await lerArquivoTexto(selecionado));
      if (resultado.ok) setArquivo(resultado.valor);
      else setErro(resultado.erro);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao ler o arquivo.');
    }
    if (entradaArquivo.current) entradaArquivo.current.value = '';
  };

  const confirmar = () => {
    if (!arquivo) return;
    const resultado = store.substituir(arquivo);
    if (!resultado.ok) setErro(resultado.erro);
    setArquivo(null);
  };

  return (
    <section className="dashboard__restaurar" aria-labelledby="restaurar-backup-titulo">
      <p id="restaurar-backup-titulo" className="dashboard__restaurar-titulo">
        Trocou de computador?
      </p>
      <p className="dashboard__restaurar-texto">
        Restaure o arquivo JSON exportado no outro computador para trazer seus dados.
      </p>
      {erro ? <Alert tipo="erro">{erro}</Alert> : null}
      <Button variante="secundario" onClick={() => entradaArquivo.current?.click()}>
        Restaurar backup
      </Button>
      <input
        ref={entradaArquivo}
        type="file"
        accept="application/json,.json"
        aria-label="Arquivo de backup para restaurar"
        className="sr-somente"
        onChange={(e) => void escolherArquivo(e.target.files?.[0])}
      />
      {arquivo ? (
        <ConfirmDialog
          titulo="Restaurar backup?"
          mensagem="O conteúdo atual será substituído pelo do arquivo. Isso não pode ser desfeito."
          rotuloConfirmar="Restaurar dados"
          perigo
          onCancelar={() => setArquivo(null)}
          onConfirmar={confirmar}
        />
      ) : null}
    </section>
  );
}

import { useRef, useState } from 'react';
import { Alerta, Botao, Cartao } from './ui';
import { ConfirmDialog } from './ConfirmDialog';
import { ProtecaoArmazenamento } from './ProtecaoArmazenamento';
import './SecaoDados.css';
import { gerarExemplo } from '../data/exemplo';
import { formatarData, hojeISO } from '../domain/date';
import type { AppState } from '../domain/types';
import { gerarBackup } from '../lib/backup';
import { lerArquivoTexto } from '../lib/download';
import { importarJson } from '../storage/storage';
import { useBackupAutomatico, useUltimoBackup } from '../state/backupContext';
import { usePreferencias } from '../state/preferencias';
import { useEstado, useStore } from '../state/store';

type Acao = { tipo: 'importar'; estado: AppState } | { tipo: 'apagar' } | { tipo: 'exemplo' } | null;
type Mensagem = { tipo: 'erro' | 'sucesso'; texto: string } | null;

const ESTADOS_BACKUP = {
  indisponivel: 'O backup automático em pasta está indisponível neste navegador ou endereço. Use Exportar dados para baixar uma cópia.',
  carregando: 'Verificando o backup automático.',
  desligado: 'Backup automático desligado.',
  ativo: 'Backup automático ativo.',
  'sem-dados': 'Backup automático ativo. A primeira cópia aguarda os dados serem salvos no navegador.',
  'sem-permissao': 'Backup automático pausado. Autorize a escrita na pasta ou escolha outra.',
  'dados-invalidos': 'Backup automático pausado. Os dados salvos não puderam ser carregados.',
  falha: 'Não foi possível gravar o backup automático. Tente novamente, escolha outra pasta ou use Exportar dados.',
};

const dataDaCopia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Exportar, importar, exemplo e apagar tudo; vive na página Configurações. */
export function SecaoDados() {
  const store = useStore();
  const { redefinir } = usePreferencias();
  const estado = useEstado();
  const { backup, estado: estadoBackup } = useBackupAutomatico();
  const [operandoBackup, setOperandoBackup] = useState(false);
  const [acao, setAcao] = useState<Acao>(null);
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const temDados = estado.contas.length > 0 || estado.transacoes.length > 0;
  const ultimoBackup = useUltimoBackup();

  const exportar = () => {
    const data = hojeISO();
    const registrou = gerarBackup(estado, data);
    setMensagem(
      registrou
        ? { tipo: 'sucesso', texto: 'Arquivo de exportação gerado.' }
        : { tipo: 'erro', texto: 'Arquivo de exportação gerado, mas não foi possível registrar a data do backup.' },
    );
  };

  const escolherArquivo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    setMensagem(null);
    try {
      const r = importarJson(await lerArquivoTexto(arquivo));
      if (!r.ok) setMensagem({ tipo: 'erro', texto: r.erro });
      else setAcao({ tipo: 'importar', estado: r.valor });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e instanceof Error ? e.message : 'Falha ao ler o arquivo.' });
    }
    if (entradaArquivo.current) entradaArquivo.current.value = '';
  };

  const operarBackup = async (operar: () => Promise<unknown>) => {
    setOperandoBackup(true);
    try {
      await operar();
    } finally {
      setOperandoBackup(false);
    }
  };

  const confirmar = async () => {
    if (!acao) return;
    setAcao(null);
    if (acao.tipo === 'apagar') {
      const desvinculado = backup?.desvincular();
      store.apagarTudo();
      redefinir();
      const limpouBackup = await desvinculado;
      setMensagem(limpouBackup === false
        ? { tipo: 'erro', texto: 'Os dados foram apagados, mas houve uma falha ao limpar a configuração de backup.' }
        : { tipo: 'sucesso', texto: 'Todos os dados foram apagados.' });
    } else {
      const novo = acao.tipo === 'importar' ? acao.estado : gerarExemplo(hojeISO());
      const r = store.substituir(novo);
      setMensagem(
        r.ok
          ? { tipo: 'sucesso', texto: acao.tipo === 'importar' ? 'Dados importados.' : 'Dados de exemplo carregados.' }
          : { tipo: 'erro', texto: r.erro },
      );
    }
  };

  return (
    <section aria-labelledby="secao-dados">
      <h2 id="secao-dados" className="dados-titulo">
        Dados
      </h2>
      <div className="pilha">
        {mensagem ? <Alerta tipo={mensagem.tipo}>{mensagem.texto}</Alerta> : null}
        <Cartao titulo="Backup">
          <p className="dados-texto">
            Exporte um arquivo JSON para guardar uma cópia ou importá-la em outro computador.
          </p>
          <p className="dados-backup-data">
            {ultimoBackup ? `Último backup: ${formatarData(ultimoBackup)}` : 'Nenhum backup gerado.'}
          </p>
          <div className="linha">
            <Botao onClick={exportar}>Exportar dados</Botao>
            <Botao variante="secundario" onClick={() => entradaArquivo.current?.click()}>
              Importar dados
            </Botao>
            <input
              ref={entradaArquivo}
              type="file"
              accept="application/json,.json"
              aria-label="Arquivo de dados para importar"
              className="sr-somente"
              onChange={(e) => void escolherArquivo(e.target.files?.[0])}
            />
          </div>
          <div className="dados-backup pilha pilha--p">
            <div role={estadoBackup.situacao === 'falha' ? 'alert' : 'status'} aria-label="Backup automático">
              <p className="dados-texto">{ESTADOS_BACKUP[estadoBackup.situacao]}</p>
              {estadoBackup.pasta !== null ? <p className="dados-texto">Pasta de backup: <strong>{estadoBackup.pasta}</strong></p> : null}
              {estadoBackup.ultimaCopia !== null ? (
                <p className="dados-texto">Última cópia local: <time dateTime={new Date(estadoBackup.ultimaCopia).toISOString()}>
                  {dataDaCopia.format(estadoBackup.ultimaCopia)}
                </time></p>
              ) : null}
            </div>
            {estadoBackup.aviso ? <Alerta tipo="erro">{estadoBackup.aviso}</Alerta> : null}
            {backup && estadoBackup.situacao !== 'indisponivel' && estadoBackup.situacao !== 'carregando' ? (
              <div className="linha">
                <Botao variante="secundario" disabled={operandoBackup} onClick={() => void operarBackup(backup.escolherPasta)}>
                  {estadoBackup.pasta ? 'Trocar pasta de backup' : 'Escolher pasta de backup'}
                </Botao>
                {estadoBackup.situacao === 'sem-permissao' ? (
                  <Botao variante="secundario" disabled={operandoBackup} onClick={() => void operarBackup(backup.reautorizar)}>
                    Autorizar escrita
                  </Botao>
                ) : null}
                {estadoBackup.situacao === 'falha' ? (
                  <Botao variante="secundario" disabled={operandoBackup} onClick={() => void operarBackup(backup.tentarNovamente)}>
                    Tentar backup novamente
                  </Botao>
                ) : null}
                {estadoBackup.situacao !== 'desligado' ? (
                  <Botao variante="secundario" disabled={operandoBackup} onClick={() => void operarBackup(backup.desvincular)}>
                    Desvincular pasta
                  </Botao>
                ) : null}
              </div>
            ) : null}
            {estadoBackup.pasta ? (
              <p className="dados-texto">As cópias já gravadas ficam na pasta ao desvincular ou apagar os dados do navegador.</p>
            ) : null}
          </div>
        </Cartao>
        <ProtecaoArmazenamento />
        <Cartao titulo="Dados de exemplo">
          <p className="dados-texto">Carrega contas, transações, orçamento, metas e recorrências fictícias para explorar o app.</p>
          <Botao variante="secundario" onClick={() => (temDados ? setAcao({ tipo: 'exemplo' }) : confirmarDireto())}>
            Carregar dados de exemplo
          </Botao>
        </Cartao>
        <Cartao titulo="Zona de perigo">
          <p className="dados-texto">Remove tudo o que o app guardou neste navegador e volta ao primeiro uso.</p>
          <Botao variante="perigo" onClick={() => setAcao({ tipo: 'apagar' })}>
            Apagar todos os dados
          </Botao>
        </Cartao>
      </div>

      {acao?.tipo === 'importar' ? (
        <ConfirmDialog
          titulo="Importar dados?"
          mensagem="O conteúdo atual será substituído pelo do arquivo. Isso não pode ser desfeito."
          rotuloConfirmar="Substituir e importar"
          perigo
          onCancelar={() => setAcao(null)}
          onConfirmar={() => void confirmar()}
        />
      ) : null}
      {acao?.tipo === 'exemplo' ? (
        <ConfirmDialog
          titulo="Carregar dados de exemplo?"
          mensagem="Os dados atuais serão substituídos pelos dados de exemplo."
          rotuloConfirmar="Substituir"
          perigo
          onCancelar={() => setAcao(null)}
          onConfirmar={() => void confirmar()}
        />
      ) : null}
      {acao?.tipo === 'apagar' ? (
        <ConfirmDialog
          titulo="Apagar todos os dados?"
          mensagem="Os dados e a configuração de backup serão removidos deste navegador. As cópias já gravadas ficam na pasta."
          rotuloConfirmar="Apagar tudo"
          perigo
          textoDigitado="APAGAR"
          onCancelar={() => setAcao(null)}
          onConfirmar={() => void confirmar()}
        />
      ) : null}
    </section>
  );

  function confirmarDireto() {
    const r = store.substituir(gerarExemplo(hojeISO()));
    setMensagem(r.ok ? { tipo: 'sucesso', texto: 'Dados de exemplo carregados.' } : { tipo: 'erro', texto: r.erro });
  }
}

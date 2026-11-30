import { useRef, useState } from 'react';
import { Input, Modal } from '../ds';
import type { VarianteBotao } from '../ds/Button';
import { hojeISO } from '../domain/date';
import { lerDataGeracaoBackup, resumirDados, type ResumoDados } from '../domain/previaBackup';
import type { AppState, DataISO, Resultado } from '../domain/types';
import { gerarBackup } from '../lib/backup';
import { analisarBackup, descriptografarBackup, type EnvelopeBackupProtegido } from '../lib/backupCriptografado';
import { lerArquivoTexto } from '../lib/download';
import { importarJson } from '../storage/storage';
import { useSnapshot } from '../state/store';
import { Alerta, Botao } from './ui';
import { PreviaBackup } from './PreviaBackup';

interface Props {
  rotulo: string;
  rotuloArquivo: string;
  /** `testar` valida e mostra a prévia sem oferecer a substituição. */
  modo?: 'restaurar' | 'testar';
  tituloPrevia?: string;
  tituloConfirmacao?: string;
  mensagemConfirmacao?: string;
  rotuloConfirmar?: string;
  variante?: VarianteBotao;
  onSubstituir?: (estado: AppState) => Resultado<void>;
  onInicio?: () => void;
  onErro?: (mensagem: string) => void;
  onSucesso?: () => void;
}

interface Protegido {
  nome: string;
  envelope: EnvelopeBackupProtegido;
}

interface PreviaSelecionada {
  nome: string;
  estado: AppState;
  resumo: ResumoDados;
  dataGeracao: DataISO | null;
}

type Aviso = { tipo: 'sucesso' | 'erro'; texto: string } | null;

function criarPrevia(nome: string, texto: string, estado: AppState): PreviaSelecionada {
  return {
    nome,
    estado,
    resumo: resumirDados(estado),
    dataGeracao: lerDataGeracaoBackup(texto),
  };
}

/** Valida e mostra a prévia de um backup comum ou protegido antes de qualquer substituição. */
export function ImportarBackup({
  rotulo,
  rotuloArquivo,
  modo = 'restaurar',
  tituloPrevia,
  tituloConfirmacao,
  mensagemConfirmacao,
  rotuloConfirmar,
  variante = 'secundario',
  onSubstituir,
  onInicio,
  onErro,
  onSucesso,
}: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const snapshot = useSnapshot();
  const [protegido, setProtegido] = useState<Protegido | null>(null);
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [processando, setProcessando] = useState(false);
  const [previa, setPrevia] = useState<PreviaSelecionada | null>(null);
  const [erroPrevia, setErroPrevia] = useState<string | null>(null);
  const [avisoPrevia, setAvisoPrevia] = useState<Aviso>(null);
  const problemaAtual = snapshot.problema
    ? snapshot.problema.tipo === 'corrompido'
      ? 'A comparação está indisponível porque os dados salvos neste navegador estão corrompidos. Exporte o conteúdo bruto antes de continuar.'
      : `A comparação está indisponível porque os dados salvos foram criados por uma versão mais nova do app (esquema ${snapshot.problema.versao}).`
    : null;
  const resumoAtual = problemaAtual ? null : resumirDados(snapshot.estado);
  const vazio = resumoAtual !== null && resumoAtual.contas === 0 && resumoAtual.transacoes === 0;

  const fecharPrevia = () => {
    setPrevia(null);
    setErroPrevia(null);
    setAvisoPrevia(null);
  };

  const escolher = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    onInicio?.();
    fecharPrevia();
    setProtegido(null);
    setErroSenha(null);
    try {
      const texto = await lerArquivoTexto(arquivo);
      const analise = analisarBackup(texto);
      if (analise.tipo === 'invalido') {
        onErro?.(analise.erro);
        return;
      }
      if (analise.tipo === 'protegido') {
        setProtegido({ nome: arquivo.name, envelope: analise.envelope });
        setSenha('');
        return;
      }
      const resultado = importarJson(texto);
      if (resultado.ok) setPrevia(criarPrevia(arquivo.name, texto, resultado.valor));
      else onErro?.(resultado.erro);
    } catch (e) {
      onErro?.(e instanceof Error ? e.message : 'Falha ao ler o arquivo.');
    } finally {
      if (entrada.current) entrada.current.value = '';
    }
  };

  const fecharSenha = () => {
    if (processando) return;
    setProtegido(null);
    setSenha('');
    setErroSenha(null);
  };

  const abrirComSenha = async () => {
    if (!protegido) return;
    if (senha.length === 0) {
      setErroSenha('Informe a senha do backup.');
      return;
    }
    setProcessando(true);
    setErroSenha(null);
    try {
      const texto = await descriptografarBackup(protegido.envelope, senha);
      const resultado = importarJson(texto);
      if (!resultado.ok) {
        setErroSenha(resultado.erro);
        return;
      }
      setProtegido(null);
      setSenha('');
      setPrevia(criarPrevia(protegido.nome, texto, resultado.valor));
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Não foi possível abrir o backup.');
    } finally {
      setProcessando(false);
    }
  };

  const baixarAtuais = () => {
    if (!resumoAtual) return;
    const registrou = gerarBackup(snapshot.estado, hojeISO());
    setAvisoPrevia(
      registrou
        ? { tipo: 'sucesso', texto: 'Cópia dos dados atuais gerada.' }
        : { tipo: 'erro', texto: 'Cópia gerada, mas não foi possível registrar a data do backup.' },
    );
  };

  const confirmar = () => {
    if (!previa || !onSubstituir) return;
    setErroPrevia(null);
    setAvisoPrevia(null);
    const resultado = onSubstituir(previa.estado);
    if (!resultado.ok) {
      // A prévia continua aberta para tentar de novo sem escolher o arquivo novamente.
      setErroPrevia(resultado.erro);
      return;
    }
    fecharPrevia();
    onSucesso?.();
  };

  return (
    <>
      <Botao variante={variante} onClick={() => entrada.current?.click()}>
        {rotulo}
      </Botao>
      <input
        ref={entrada}
        type="file"
        accept="application/json,.json"
        aria-label={rotuloArquivo}
        className="sr-somente"
        onChange={(e) => void escolher(e.target.files?.[0])}
      />
      {protegido ? (
        <Modal
          aberto
          semBotaoFechar
          titulo="Backup protegido por senha"
          onFechar={fecharSenha}
          rodape={
            <>
              <Botao variante="secundario" onClick={fecharSenha} disabled={processando}>
                Cancelar
              </Botao>
              <Botao onClick={() => void abrirComSenha()} carregando={processando}>
                Abrir backup
              </Botao>
            </>
          }
        >
          <div className="pilha pilha--p">
            <p className="dados-texto">
              O arquivo <strong>{protegido.nome}</strong> está protegido. Informe a senha usada ao exportá-lo.
            </p>
            <Input
              label="Senha do backup"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              erro={erroSenha ?? undefined}
              autoComplete="off"
              disabled={processando}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void abrirComSenha();
                }
              }}
            />
          </div>
        </Modal>
      ) : null}
      {previa ? (
        <Modal
          aberto
          tamanho="medio"
          semBotaoFechar={modo === 'testar'}
          titulo={modo === 'testar' ? (tituloPrevia ?? 'Teste do backup') : (tituloConfirmacao ?? 'Restaurar backup?')}
          onFechar={fecharPrevia}
          rodape={
            <>
              <Botao variante="secundario" onClick={fecharPrevia}>
                {modo === 'testar' ? 'Fechar' : 'Cancelar'}
              </Botao>
              {modo === 'restaurar' ? (
                <Botao variante="perigo" onClick={confirmar}>
                  {rotuloConfirmar ?? 'Restaurar dados'}
                </Botao>
              ) : null}
            </>
          }
        >
          <div className="pilha pilha--p">
            {modo === 'restaurar' && mensagemConfirmacao ? <p className="dados-texto">{mensagemConfirmacao}</p> : null}
            <PreviaBackup
              arquivo={previa.nome}
              resumo={previa.resumo}
              dataGeracao={previa.dataGeracao}
              atual={resumoAtual}
              vazio={vazio}
              problema={problemaAtual}
            />
            {modo === 'restaurar' && !problemaAtual ? (
              <div className="linha">
                <Botao variante="secundario" onClick={baixarAtuais}>
                  Baixar cópia dos dados atuais
                </Botao>
              </div>
            ) : null}
            {avisoPrevia ? <Alerta tipo={avisoPrevia.tipo}>{avisoPrevia.texto}</Alerta> : null}
            {erroPrevia ? <Alerta>{erroPrevia}</Alerta> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}

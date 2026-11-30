import { useRef, useState } from 'react';
import { Input, Modal } from '../ds';
import type { VarianteBotao } from '../ds/Button';
import type { AppState, Resultado } from '../domain/types';
import { analisarBackup, descriptografarBackup, type EnvelopeBackupProtegido } from '../lib/backupCriptografado';
import { lerArquivoTexto } from '../lib/download';
import { importarJson } from '../storage/storage';
import { Botao } from './ui';
import { ConfirmDialog } from './ConfirmDialog';

interface Props {
  rotulo: string;
  rotuloArquivo: string;
  tituloConfirmacao: string;
  mensagemConfirmacao: string;
  rotuloConfirmar: string;
  variante?: VarianteBotao;
  onSubstituir: (estado: AppState) => Resultado<void>;
  onInicio?: () => void;
  onErro?: (mensagem: string) => void;
  onSucesso?: () => void;
}

/** Importa backup comum ou protegido, pedindo a senha somente no segundo caso. */
export function ImportarBackup({
  rotulo,
  rotuloArquivo,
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
  const [protegido, setProtegido] = useState<{ nome: string; envelope: EnvelopeBackupProtegido } | null>(null);
  const [senha, setSenha] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [processando, setProcessando] = useState(false);
  const [estado, setEstado] = useState<AppState | null>(null);

  const escolher = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    onInicio?.();
    setEstado(null);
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
      if (resultado.ok) setEstado(resultado.valor);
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
      setEstado(resultado.valor);
    } catch (e) {
      setErroSenha(e instanceof Error ? e.message : 'Não foi possível abrir o backup.');
    } finally {
      setProcessando(false);
    }
  };

  const confirmar = () => {
    if (!estado) return;
    const resultado = onSubstituir(estado);
    setEstado(null);
    if (resultado.ok) onSucesso?.();
    else onErro?.(resultado.erro);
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
      {estado ? (
        <ConfirmDialog
          titulo={tituloConfirmacao}
          mensagem={mensagemConfirmacao}
          rotuloConfirmar={rotuloConfirmar}
          perigo
          onCancelar={() => setEstado(null)}
          onConfirmar={confirmar}
        />
      ) : null}
    </>
  );
}

import { useState } from 'react';
import { Input, Modal } from '../ds';
import { hojeISO } from '../domain/date';
import type { AppState } from '../domain/types';
import { gerarBackupProtegido } from '../lib/backup';
import { SENHA_MINIMA, criptografiaDisponivel } from '../lib/backupCriptografado';
import { Alerta, Botao } from './ui';

interface Props {
  estado: AppState;
  onInicio?: () => void;
  onSucesso: () => void;
  onErro: (mensagem: string) => void;
}

/** Exporta o backup JSON cifrado com uma senha escolhida pelo usuário. */
export function ExportarBackupComSenha({ estado, onInicio, onSucesso, onErro }: Props) {
  const disponivel = criptografiaDisponivel();
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [erroConfirmacao, setErroConfirmacao] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [processando, setProcessando] = useState(false);

  const abrir = () => {
    onInicio?.();
    setSenha('');
    setConfirmacao('');
    setErroSenha(null);
    setErroConfirmacao(null);
    setErroGeral(null);
    setAberto(true);
  };

  const fechar = () => {
    if (processando) return;
    setAberto(false);
    setSenha('');
    setConfirmacao('');
    setErroSenha(null);
    setErroConfirmacao(null);
    setErroGeral(null);
  };

  const gerar = async () => {
    const curta = senha.length < SENHA_MINIMA ? `A senha deve ter pelo menos ${SENHA_MINIMA} caracteres.` : null;
    const diferente = senha !== confirmacao ? 'As senhas não conferem.' : null;
    setErroSenha(curta);
    setErroConfirmacao(diferente);
    if (curta || diferente) return;

    setProcessando(true);
    setErroGeral(null);
    onInicio?.();
    try {
      const registrou = await gerarBackupProtegido(estado, senha, hojeISO());
      if (registrou) onSucesso();
      else onErro('Arquivo protegido gerado, mas não foi possível registrar a data do backup.');
      setAberto(false);
      setSenha('');
      setConfirmacao('');
    } catch (e) {
      setErroGeral(e instanceof Error ? e.message : 'Não foi possível gerar o backup protegido.');
    } finally {
      setProcessando(false);
    }
  };

  return (
    <>
      <Botao variante="secundario" disabled={!disponivel} onClick={abrir}>
        Exportar com senha
      </Botao>
      {aberto ? (
        <Modal
          aberto
          titulo="Exportar backup protegido"
          onFechar={fechar}
          rodape={
            <>
              <Botao variante="secundario" onClick={fechar} disabled={processando}>
                Cancelar
              </Botao>
              <Botao onClick={() => void gerar()} carregando={processando}>
                Gerar arquivo protegido
              </Botao>
            </>
          }
        >
          <p className="dados-texto">
            O arquivo será criptografado neste navegador e pedirá esta senha ao ser restaurado. Sem ela, o backup não pode ser recuperado pelo app.
          </p>
          <div className="pilha pilha--p">
            <Input
              label="Senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              erro={erroSenha ?? undefined}
              autoComplete="new-password"
              disabled={processando}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void gerar();
                }
              }}
            />
            <Input
              label="Confirmar senha"
              type="password"
              value={confirmacao}
              onChange={(e) => setConfirmacao(e.target.value)}
              erro={erroConfirmacao ?? undefined}
              autoComplete="new-password"
              disabled={processando}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void gerar();
                }
              }}
            />
            {erroGeral ? <Alerta tipo="erro">{erroGeral}</Alerta> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}

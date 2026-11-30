import { Botao, Cartao } from './ui';
import type { EstadoArmazenamentoPersistente } from '../lib/armazenamentoPersistente';
import { useArmazenamentoPersistente } from '../state/armazenamentoPersistente';

const ROTULO: Record<EstadoArmazenamentoPersistente, string> = {
  verificando: 'Verificando…',
  concedido: 'Concedido',
  negado: 'Não concedido',
  indisponivel: 'Não disponível neste navegador',
};

/** Estado da proteção contra remoção automática pelo navegador, dentro da seção Dados. */
export function ProtecaoArmazenamento() {
  const { estado, solicitando, solicitar } = useArmazenamentoPersistente();
  const mostrarBotao = estado === 'negado' || solicitando;

  return (
    <Cartao titulo="Armazenamento persistente">
      <p className="dados-texto">
        Quando concedido, o navegador evita remover os dados automaticamente por falta de espaço. Limpar os dados do site manualmente ainda apaga tudo, então mantenha backups.
      </p>
      <p className="dados-persistencia" role="status" aria-live="polite">
        <strong>Armazenamento persistente:</strong> {ROTULO[estado]}
      </p>
      {mostrarBotao ? (
        <Botao variante="secundario" disabled={solicitando} onClick={solicitar}>
          Solicitar proteção
        </Botao>
      ) : null}
    </Cartao>
  );
}

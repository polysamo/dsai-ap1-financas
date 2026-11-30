import { useId, useRef, useState, type FormEvent } from 'react';
import { nomeMes } from '../domain/date';
import { formatarMoeda, parseValor } from '../domain/money';
import { simularRemanejamento, type LimiteRemanejado, type LinhaOrcamento } from '../domain/orcamento';
import { falha, ok, type Mes } from '../domain/types';
import { useEstado } from '../state/store';
import { useFeedback } from '../state/useFeedback';
import { Alerta, Botao, CampoSelect, CampoTexto, Cartao, Valor } from './ui';

interface Props {
  mes: Mes;
  linhas: LinhaOrcamento[];
}

export function RemanejamentoOrcamento({ mes, linhas }: Props) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);

  const fechar = () => {
    setAberto(false);
    botao.current?.focus();
  };

  return (
    <>
      <Botao
        variante="secundario"
        aria-expanded={aberto}
        aria-controls={aberto ? id : undefined}
        onClick={(evento) => {
          botao.current = evento.currentTarget;
          setAberto(!aberto);
        }}
      >
        Remanejar limite
      </Botao>
      {aberto ? (
        <div id={id} className="orcamento-remanejamento">
          <Cartao titulo={`Remanejamento em ${nomeMes(mes)}`}>
            <FormularioRemanejamento mes={mes} linhas={linhas} fechar={fechar} />
          </Cartao>
        </div>
      ) : null}
    </>
  );
}

interface Previa {
  origem: LimiteRemanejado;
  destino: LimiteRemanejado;
}

function mesmoLimite(a: LimiteRemanejado, b: LimiteRemanejado) {
  return a.nome === b.nome && a.atual === b.atual && a.novo === b.novo && a.restante === b.restante;
}

function mesmaPrevia(a: Previa, b: Previa) {
  return mesmoLimite(a.origem, b.origem) && mesmoLimite(a.destino, b.destino);
}

const MENSAGEM_PREVIA = 'Os dados do orçamento mudaram. Revise os valores atualizados antes de confirmar.';

function FormularioRemanejamento({ mes, linhas, fechar }: Props & { fechar: () => void }) {
  const estado = useEstado();
  const { executar } = useFeedback();
  const [campos, setCampos] = useState({ origemId: '', destinoId: '', texto: '' });
  const [revisada, setRevisada] = useState<Previa | null>(null);
  const [tentouRevisar, setTentouRevisar] = useState(false);
  const ativas = linhas.filter((linha) => !linha.categoria.arquivada);
  const origens = ativas.filter((linha) => linha.limite !== null && linha.limite > 0);
  const destinos = ativas.filter((linha) => linha.categoria.id !== campos.origemId);

  const alterar = (mudanca: Partial<typeof campos>) => {
    setCampos((atuais) => ({ ...atuais, ...mudanca }));
    setRevisada(null);
  };

  if (ativas.length < 2 || origens.length === 0) {
    return (
      <div className="orcamento-remanejamento-form">
        <Alerta tipo="info">
          {ativas.length < 2
            ? 'É preciso ter pelo menos duas categorias de despesa ativas para remanejar um limite.'
            : 'Defina um limite positivo em uma categoria de despesa ativa neste mês para começar.'}
        </Alerta>
        <div className="orcamento-remanejamento-acoes">
          <Botao variante="secundario" onClick={fechar}>Fechar</Botao>
        </div>
      </div>
    );
  }

  const pedido = { mes, origemId: campos.origemId, destinoId: campos.destinoId, valor: parseValor(campos.texto) };
  const simulacao = simularRemanejamento(estado, pedido);
  const erro = tentouRevisar && !simulacao.ok ? simulacao : undefined;
  const previa = revisada && simulacao.ok ? simulacao.valor : null;
  const podeConfirmar = revisada !== null && previa !== null && mesmaPrevia(revisada, previa);

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setTentouRevisar(true);
    if (!simulacao.ok) return;
    if (!podeConfirmar) {
      const { origem, destino } = simulacao.valor;
      setRevisada({ origem, destino });
      return;
    }

    const resultado = executar((atual) => {
      const conferida = simularRemanejamento(atual, pedido);
      if (!conferida.ok) return conferida;
      if (!mesmaPrevia(revisada, conferida.valor)) return falha(MENSAGEM_PREVIA);
      return ok(conferida.valor.estado);
    }, 'Limites remanejados.');
    if (resultado.ok) fechar();
  };

  return (
    <form className="orcamento-remanejamento-form" aria-label={`Remanejamento em ${nomeMes(mes)}`} onSubmit={enviar} noValidate>
      <div className="orcamento-remanejamento-campos">
        <CampoSelect
          label="Categoria de origem"
          value={campos.origemId}
          erro={erro?.campo === 'origem' ? erro.erro : undefined}
          onChange={(evento) => {
            const origemId = evento.target.value;
            alterar({ origemId, destinoId: origemId === campos.destinoId ? '' : campos.destinoId });
          }}
        >
          <option value="">Selecione a origem</option>
          {origens.map((linha) => <option key={linha.categoria.id} value={linha.categoria.id}>{linha.nome}</option>)}
        </CampoSelect>
        <CampoSelect
          label="Categoria de destino"
          value={campos.destinoId}
          erro={erro?.campo === 'destino' ? erro.erro : undefined}
          onChange={(evento) => alterar({ destinoId: evento.target.value })}
        >
          <option value="">Selecione o destino</option>
          {destinos.map((linha) => <option key={linha.categoria.id} value={linha.categoria.id}>{linha.nome}</option>)}
        </CampoSelect>
        <CampoTexto
          label="Valor a remanejar"
          value={campos.texto}
          inputMode="decimal"
          placeholder="0,00"
          erro={erro?.campo === 'valor' ? erro.erro : undefined}
          onChange={(evento) => alterar({ texto: evento.target.value })}
        />
      </div>
      {erro && !erro.campo ? <Alerta>{erro.erro}</Alerta> : null}
      {revisada && !podeConfirmar ? <Alerta tipo="aviso">{MENSAGEM_PREVIA}</Alerta> : null}
      {previa ? (
        <div className="orcamento-remanejamento-previa" role="group" aria-label="Prévia do remanejamento">
          <ResumoRemanejamento papel="Origem" limite={previa.origem} />
          <ResumoRemanejamento papel="Destino" limite={previa.destino} />
        </div>
      ) : null}
      <div className="orcamento-remanejamento-acoes">
        <Botao variante="secundario" onClick={fechar}>Cancelar</Botao>
        <Botao type="submit">{podeConfirmar ? 'Confirmar remanejamento' : 'Revisar remanejamento'}</Botao>
      </div>
    </form>
  );
}

function ResumoRemanejamento({ papel, limite }: { papel: string; limite: LimiteRemanejado }) {
  const titulo = `${papel} · ${limite.nome}`;
  return (
    <section className="orcamento-remanejamento-resumo" aria-label={titulo}>
      <h3>{titulo}</h3>
      <dl>
        <div><dt>Limite atual</dt><dd className="tabular-nums">{limite.atual === null ? 'Sem limite' : formatarMoeda(limite.atual)}</dd></div>
        <div><dt>Novo limite</dt><dd className="tabular-nums">{formatarMoeda(limite.novo)}</dd></div>
        <div><dt>Restante após remanejar</dt><dd><Valor centavos={limite.restante} texto={formatarMoeda(limite.restante)} /></dd></div>
      </dl>
      {limite.restante < 0 ? <Alerta tipo="aviso">O novo limite ficará estourado.</Alerta> : null}
    </section>
  );
}

import { useState, type FormEvent } from 'react';
import { situacaoAgendamento } from '../../domain/agenda';
import { formatarData, hojeISO, mesDe, nomeMes } from '../../domain/date';
import { formatarMoeda, parseValor, valorParaCampo } from '../../domain/money';
import { confirmarReajuste, planejarReajuste, type DadosReajuste } from '../../domain/reajusteAgenda';
import type { Agendamento } from '../../domain/types';
import { Checkbox } from '../../ds/Checkbox';
import { useStore } from '../../state/store';
import { Alerta, Botao, CampoSelect, CampoTexto, Valor } from '../ui';

interface Props {
  item: Agendamento;
  onConfirmar: () => void;
  onCancelar: () => void;
}

export function ReajusteAgendaForm({ item, onConfirmar, onCancelar }: Props) {
  const store = useStore();
  const criarRevisao = () => ({ agenda: store.getSnapshot().estado.agenda, hoje: hojeISO() });
  // Mantém a prévia exibida até revalidá-la na confirmação, mesmo se a Agenda mudar.
  const [revisao, setRevisao] = useState(criarRevisao);
  const [escopo, setEscopo] = useState<DadosReajuste['escopo']>('ocorrencia');
  const [alterarValor, setAlterarValor] = useState(false);
  const [alterarVencimento, setAlterarVencimento] = useState(false);
  const [valor, setValor] = useState(() => valorParaCampo(item.valor));
  const [vencimento, setVencimento] = useState(item.vencimento);
  const [dia, setDia] = useState(() => String(Number(item.vencimento.slice(8, 10))));
  const [erro, setErro] = useState<string | null>(null);

  const atual = revisao.agenda.find((a) => a.id === item.id);
  const emSerie = escopo === 'seguintes';
  const permiteSerie = atual && situacaoAgendamento(atual, revisao.hoje) === 'pendente';
  const valorNovo = alterarValor ? parseValor(valor) : undefined;
  const dados: DadosReajuste = emSerie
    ? { escopo, valor: valorNovo, dia: alterarVencimento ? Number(dia) : undefined }
    : { escopo, valor: valorNovo, vencimento: alterarVencimento ? vencimento : undefined };
  const previa = planejarReajuste(revisao.agenda, item.id, revisao.hoje, dados);
  const erroCampo = !previa.ok && previa.campo ? previa : null;
  const erroGeral = erro ?? (!previa.ok && !erroCampo ? previa.erro : null);
  const podeConfirmar = previa.ok && previa.valor.length > 0;

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!previa.ok || previa.valor.length === 0) return;
    const resultado = store.aplicar((estado) => confirmarReajuste(estado, item.id, hojeISO(), dados, previa.valor));
    if (resultado.ok) {
      onConfirmar();
    } else {
      setRevisao(criarRevisao());
      setErro(resultado.erro);
    }
  }

  return (
    <form className="agenda-form" onSubmit={enviar} onChange={() => setErro(null)} noValidate>
      <CampoSelect label="Escopo do reajuste" value={escopo} onChange={(e) => setEscopo(e.target.value as DadosReajuste['escopo'])}>
        <option value="ocorrencia">Somente esta ocorrência</option>
        {permiteSerie || emSerie ? <option value="seguintes" disabled={!permiteSerie}>Esta e as seguintes pendentes</option> : null}
      </CampoSelect>

      <Checkbox label="Alterar valor" checked={alterarValor} onChange={(e) => setAlterarValor(e.target.checked)} />
      {alterarValor ? (
        <CampoTexto
          label="Novo valor"
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          erro={erroCampo?.campo === 'valor' ? erroCampo.erro : undefined}
        />
      ) : null}

      <Checkbox label="Alterar vencimento" checked={alterarVencimento} onChange={(e) => setAlterarVencimento(e.target.checked)} />
      {alterarVencimento ? (
        emSerie ? (
          <CampoTexto
            label="Novo dia de vencimento"
            type="number"
            min={1}
            max={31}
            step={1}
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            dica="Nos meses mais curtos, o vencimento cai no último dia."
            erro={erroCampo?.campo === 'vencimento' ? erroCampo.erro : undefined}
          />
        ) : (
          <CampoTexto
            label="Novo vencimento"
            type="date"
            value={vencimento}
            onChange={(e) => setVencimento(e.target.value)}
            erro={erroCampo?.campo === 'vencimento' ? erroCampo.erro : undefined}
          />
        )
      ) : null}

      {erroGeral ? <Alerta>{erroGeral}</Alerta> : null}

      {previa.ok && (alterarValor || alterarVencimento) ? (
        previa.valor.length > 0 ? (
          <section aria-label="Prévia do reajuste">
            <h3 className="agenda-previa-titulo">Ocorrências que serão alteradas</h3>
            <ol className="agenda-lista" aria-label="Ocorrências que serão alteradas" role="list">
              {previa.valor.map(({ id, numero, total, antes, depois }) => (
                <li key={id} className="agenda-item">
                  <div>
                    <strong>{nomeMes(mesDe(antes.vencimento))} · {numero}/{total}</strong>
                    <div>
                      Valor de <Valor centavos={antes.valor} texto={formatarMoeda(antes.valor)} /> para{' '}
                      <Valor centavos={depois.valor} texto={formatarMoeda(depois.valor)} />
                    </div>
                    <div>Vencimento de {formatarData(antes.vencimento)} para {formatarData(depois.vencimento)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <p className="agenda-texto-suave">Nenhuma ocorrência será alterada.</p>
        )
      ) : null}

      <div className="agenda-form-botoes">
        <Botao type="submit" disabled={!podeConfirmar}>Confirmar reajuste</Botao>
        <Botao type="button" variante="secundario" onClick={onCancelar}>Cancelar</Botao>
      </div>
    </form>
  );
}

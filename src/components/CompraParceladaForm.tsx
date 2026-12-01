import { useMemo, useRef, useState, type FormEvent } from 'react';
import { PARCELAS_MAX, PARCELAS_MIN, criarCompraParcelada, simularCompraParcelada, type FaturaSimulada, type SimulacaoCompraParcelada } from '../domain/cartoes';
import { formatarData, hojeISO, nomeMes } from '../domain/date';
import { formatarMoeda, parseValor } from '../domain/money';
import { useEstado, useStore } from '../state/store';
import { Alerta, Botao, CampoSelect, CampoTexto } from './ui';
import './CompraParceladaForm.css';

interface Props {
  contaId: string;
  onConcluir: () => void;
}

type Erros = Partial<Record<'descricao' | 'categoriaId' | 'geral', string>>;

function mesmaPrevia(anterior: SimulacaoCompraParcelada, atual: SimulacaoCompraParcelada): boolean {
  // Com os mesmos dados da compra e ciclo, somente os totais lançados podem mudar.
  return anterior.diaFechamento === atual.diaFechamento
    && anterior.diaVencimento === atual.diaVencimento
    && anterior.faturas.every((fatura, indice) => fatura.totalLancado === atual.faturas[indice]?.totalLancado);
}

function PreviaFaturas({ faturas, totalParcelas }: { faturas: FaturaSimulada[]; totalParcelas: number }) {
  const [primeira, segunda] = faturas.flatMap((fatura) => fatura.parcelas);
  return (
    <section className="compra-parcelada__linha compra-parcelada__faturas" aria-label="Impacto nas faturas">
      <h3>Impacto nas faturas</h3>
      <p className="compra-parcelada__previa" aria-live="polite" data-testid="previa-parcelas">
        {totalParcelas} parcelas: 1ª de <span className="tabular-nums">{formatarMoeda(primeira.valor)}</span>, demais de{' '}
        <span className="tabular-nums">{formatarMoeda(segunda.valor)}</span>
      </p>
      {faturas.map((fatura) => (
        <section key={fatura.mes} className="compra-parcelada__fatura" aria-label={nomeMes(fatura.mes)}>
          <h4>{nomeMes(fatura.mes)}</h4>
          <p>Vence em {formatarData(fatura.vencimento)}</p>
          <ul aria-label="Parcelas desta compra">
            {fatura.parcelas.map((parcela) => (
              <li key={parcela.numero}>
                {parcela.numero}/{totalParcelas} · {formatarData(parcela.data)} · <span className="tabular-nums">{formatarMoeda(parcela.valor)}</span>
              </li>
            ))}
          </ul>
          <dl className="compra-parcelada__totais">
            <div><dt>Já lançado</dt><dd className="tabular-nums">{formatarMoeda(fatura.totalLancado)}</dd></div>
            <div><dt>Acréscimo</dt><dd className="tabular-nums">{formatarMoeda(fatura.acrescimo)}</dd></div>
            <div><dt>Total projetado</dt><dd className="tabular-nums">{formatarMoeda(fatura.totalProjetado)}</dd></div>
          </dl>
        </section>
      ))}
    </section>
  );
}

export function CompraParceladaForm({ contaId, onConcluir }: Props) {
  const store = useStore();
  const estado = useEstado();
  const [estadoDaPrevia, setEstadoDaPrevia] = useState(estado);
  const confirmada = useRef(false);
  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [parcelas, setParcelas] = useState('');
  const [data, setData] = useState(hojeISO());
  const [categoriaId, setCategoriaId] = useState('');
  const [erros, setErros] = useState<Erros>({});

  const total = parseValor(valor) ?? Number.NaN;
  const n = Number(parcelas);
  const previa = useMemo(
    () => simularCompraParcelada(estadoDaPrevia, { contaId, valorTotal: total, parcelas: n, data }),
    [estadoDaPrevia, contaId, total, n, data],
  );
  const conta = estado.contas.find((c) => c.id === contaId);
  const atualizarPrevia = () => {
    setEstadoDaPrevia(estado);
    setErros({});
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (confirmada.current || !previa.ok) return;

    const dados = { contaId, descricao, valorTotal: total, parcelas: n, data, categoriaId };
    const atual = store.getSnapshot().estado;
    if (atual !== estadoDaPrevia) {
      const nova = simularCompraParcelada(atual, dados);
      if (!nova.ok || !mesmaPrevia(previa.valor, nova.valor)) {
        setEstadoDaPrevia(atual);
        setErros(nova.ok ? { geral: 'A prévia mudou. Revise os novos valores e confirme novamente.' } : {});
        return;
      }
    }

    const r = store.aplicar((s) => criarCompraParcelada(s, dados));
    if (!r.ok) {
      setErros(r.campo === 'descricao' || r.campo === 'categoriaId' ? { [r.campo]: r.erro } : { geral: r.erro });
      return;
    }
    confirmada.current = true;
    onConcluir();
  };

  return (
    <form onSubmit={enviar} noValidate aria-label="Compra parcelada" className="compra-parcelada">
      {conta ? <p className="compra-parcelada__linha compra-parcelada__cartao">Cartão: <strong>{conta.nome}</strong></p> : null}
      <CampoTexto label="Descrição da compra" value={descricao} onChange={(e) => setDescricao(e.target.value)} erro={erros.descricao} autoComplete="off" />
      <CampoTexto label="Valor total" value={valor} onChange={(e) => { setValor(e.target.value); atualizarPrevia(); }} inputMode="decimal" placeholder="0,00" />
      <CampoTexto label="Número de parcelas" value={parcelas} onChange={(e) => { setParcelas(e.target.value); atualizarPrevia(); }} inputMode="numeric" placeholder={`${PARCELAS_MIN} a ${PARCELAS_MAX}`} />
      <CampoTexto label="Data da primeira parcela" type="date" value={data} onChange={(e) => { setData(e.target.value); atualizarPrevia(); }} />
      <CampoSelect label="Categoria da compra" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} erro={erros.categoriaId}>
        <option value="">Selecione…</option>
        {estado.categorias
          .filter((c) => c.tipo === 'despesa' && !c.arquivada)
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
      </CampoSelect>
      {previa.ok ? (
        <PreviaFaturas faturas={previa.valor.faturas} totalParcelas={n} />
      ) : (
        <p className="compra-parcelada__linha compra-parcelada__previa" role="status">
          {previa.campo === 'valorTotal' && Number.isNaN(total) ? 'Informe um valor válido, como 1.200,00.' : previa.erro}
        </p>
      )}
      {erros.geral ? (
        <div className="compra-parcelada__linha">
          <Alerta>{erros.geral}</Alerta>
        </div>
      ) : null}
      <div className="compra-parcelada__linha">
        <Botao type="submit" disabled={!previa.ok}>Lançar compra parcelada</Botao>
      </div>
    </form>
  );
}

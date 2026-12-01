import { useMemo, useState } from 'react';
import { ordenarContas } from '../domain/contas';
import { dataValida, formatarData } from '../domain/date';
import { calcularExtratoConta, type MovimentoExtrato } from '../domain/extratoConta';
import { formatarMoeda } from '../domain/money';
import { Table, type Coluna } from '../ds/Table';
import { useEstado } from '../state/store';
import { CampoSelect, CampoTexto, Cartao, Valor } from './ui';
import './ExtratoConta.css';

const ROTULO_TIPO: Record<MovimentoExtrato['tipo'], string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  transferencia: 'Transferência',
  'pagamento-fatura': 'Pagamento de fatura',
};

export function ExtratoConta() {
  const estado = useEstado();
  const [contaId, setContaId] = useState('');
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const contas = useMemo(() => ordenarContas(estado.contas), [estado.contas]);
  const conta = contas.find((c) => c.id === contaId);
  const inicioValido = dataValida(inicio);
  const fimValido = dataValida(fim);
  const invertido = inicioValido && fimValido && fim < inicio;
  const consultar = conta !== undefined && inicioValido && fimValido && !invertido;
  const extrato = useMemo(
    () => consultar ? calcularExtratoConta(estado, contaId, inicio, fim) : null,
    [consultar, estado, contaId, inicio, fim],
  );

  if (contas.length === 0) return null;

  const nomes = new Map(contas.map((c) => [c.id, c.nome]));
  const colunas: Coluna<MovimentoExtrato>[] = [
    { id: 'data', titulo: 'Data', celula: (m) => <time dateTime={m.data}>{formatarData(m.data)}</time> },
    { id: 'tipo', titulo: 'Tipo', celula: (m) => ROTULO_TIPO[m.tipo] },
    {
      id: 'descricao',
      titulo: 'Descrição',
      celula: (m) => {
        const outraConta = m.outraContaId && (nomes.get(m.outraContaId) ?? 'Conta removida');
        const rota = outraConta && `${m.valor < 0 ? 'Para' : 'De'} ${outraConta}`;
        return <span className="contas-extrato__descricao">{[rota, m.descricao].filter(Boolean).join(' · ') || '—'}</span>;
      },
    },
    {
      id: 'valor',
      titulo: 'Valor',
      alinhar: 'direita',
      celula: (m) => <Valor centavos={m.valor} texto={`${m.valor > 0 ? '+' : ''}${formatarMoeda(m.valor)}`} className="contas-extrato__valor" />,
    },
    {
      id: 'saldo',
      titulo: 'Saldo após o movimento',
      alinhar: 'direita',
      celula: (m) => <Valor centavos={m.saldo} texto={formatarMoeda(m.saldo)} className="contas-extrato__valor" />,
    },
  ];

  return (
    <Cartao titulo="Extrato unificado" className="contas-extrato">
      <fieldset className="contas-extrato__filtros" aria-label="Filtros do extrato">
        <CampoSelect
          label="Conta"
          required
          value={conta?.id ?? ''}
          onChange={(e) => setContaId(e.target.value)}
          erro={contaId && !conta ? 'A conta selecionada foi removida. Escolha outra conta.' : undefined}
        >
          <option value="">Selecione uma conta</option>
          {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.arquivada ? ' (arquivada)' : ''}</option>)}
        </CampoSelect>
        <CampoTexto
          label="Início do período"
          type="date"
          required
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          erro={inicio && !inicioValido ? 'Informe uma data inicial válida.' : undefined}
        />
        <CampoTexto
          label="Fim do período"
          type="date"
          required
          value={fim}
          onChange={(e) => setFim(e.target.value)}
          erro={invertido ? 'O fim deve ser igual ou posterior ao início.' : fim && !fimValido ? 'Informe uma data final válida.' : undefined}
        />
      </fieldset>

      {(!conta || !inicio || !fim) && (
        <p role="status" className="contas-extrato__nota">Escolha uma conta e informe as duas datas do período.</p>
      )}

      {extrato && (
        <>
          <dl className="contas-extrato__abertura">
            <dt>Saldo inicial do período</dt>
            <dd><Valor centavos={extrato.saldoInicial} texto={formatarMoeda(extrato.saldoInicial)} /></dd>
          </dl>
          {extrato.linhas.length > 0 && (
            <p className="contas-extrato__nota">A ordem dos movimentos dentro do dia pode diferir da ordem no extrato do banco.</p>
          )}
          <Table
            legenda="Movimentos do extrato"
            colunas={colunas}
            linhas={extrato.linhas}
            chave={(m) => m.chave}
            vazio={<p role="status" className="contas-extrato__nota">Nenhum movimento neste período.</p>}
          />
        </>
      )}
    </Cartao>
  );
}

import { formatarData } from '../domain/date';
import type { SugestaoVinculoExtrato, VinculoExtrato } from '../domain/importacaoExtrato';
import { formatarMoeda } from '../domain/money';
import type { AppState } from '../domain/types';
import { Botao, CampoSelect, Cartao, Valor } from './ui';
import './vinculos-agenda-previa.css';

interface Props {
  estado: AppState;
  sugestoes: SugestaoVinculoExtrato[];
  vinculos: ReadonlyMap<number, VinculoExtrato>;
  onSelecionar: (indice: number, vinculo?: VinculoExtrato) => void;
}

export function VinculosAgendaPrevia({ estado, sugestoes, vinculos, onSelecionar }: Props) {
  if (sugestoes.length === 0 && vinculos.size === 0) return null;
  const porIndice = new Map(sugestoes.map((s) => [s.indice, s]));
  const linhaPorAgendamento = new Map([...vinculos].map(([indice, v]) => [v.agendamentoId, indice]));
  const nomesContas = new Map(estado.contas.map((c) => [c.id, c.nome]));
  const nomesCategorias = new Map(estado.categorias.map((c) => [c.id, c.nome]));
  const invalidos = new Set<number>();
  for (const [indice, vinculo] of vinculos) {
    const sugestao = porIndice.get(indice);
    if (!sugestao || sugestao.transacaoId !== vinculo.transacaoId || !sugestao.opcoes.some((a) => a.id === vinculo.agendamentoId)) {
      invalidos.add(indice);
    }
  }

  return (
    <Cartao titulo="Vínculos com a Agenda">
      {[...invalidos].map((indice) => (
        <p key={indice} className="vinculos-agenda__invalido">
          A escolha da linha {indice} deixou de ser elegível.
          <Botao variante="secundario" aria-label={`Descartar vínculo da linha ${indice}`} onClick={() => onSelecionar(indice)}>
            Descartar escolha
          </Botao>
        </p>
      ))}
      {sugestoes.length > 0 ? (
        <ul className="vinculos-agenda__lista" aria-label="Sugestões de baixa">
          {sugestoes.map(({ indice, movimento, transacaoId, opcoes, ambigua }) => {
            const centavos = movimento.tipo === 'despesa' ? -movimento.valor : movimento.valor;
            const categoria = movimento.categoriaId ? nomesCategorias.get(movimento.categoriaId) : undefined;
            return (
              <li key={indice} className="vinculos-agenda__linha">
                <div>
                  <strong>Linha {indice} · {movimento.descricao || 'Sem descrição'}</strong>
                  <div>
                    {nomesContas.get(movimento.contaId)} · {formatarData(movimento.data)} · {movimento.tipo === 'despesa' ? 'Débito' : 'Crédito'} ·{' '}
                    <Valor centavos={centavos} texto={formatarMoeda(centavos)} />
                    {categoria ? ` · ${categoria}` : ''}
                    {transacaoId ? ' · Já registrada' : ''}
                  </div>
                  {ambigua ? <div>Correspondência ambígua. Confira as opções.</div> : null}
                </div>
                <CampoSelect
                  label={`Agendamento para a linha ${indice}`}
                  value={invalidos.has(indice) ? '' : vinculos.get(indice)?.agendamentoId ?? ''}
                  onChange={(e) => onSelecionar(indice, e.target.value ? { agendamentoId: e.target.value, transacaoId } : undefined)}
                >
                  <option value="">Sem vínculo</option>
                  {opcoes.map((a) => {
                    const outraLinha = linhaPorAgendamento.get(a.id);
                    const usada = outraLinha !== undefined && outraLinha !== indice;
                    const conta = a.contaId ? nomesContas.get(a.contaId) : 'Sem conta definida';
                    const categoriaAgenda = nomesCategorias.get(a.categoriaId);
                    return (
                      <option key={a.id} value={a.id} disabled={usada}>
                        {a.descricao} · {formatarData(a.vencimento)} · {conta}
                        {categoriaAgenda ? ` · ${categoriaAgenda}` : ''}
                        {usada ? ` · Em uso na linha ${outraLinha}` : ''}
                      </option>
                    );
                  })}
                </CampoSelect>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Cartao>
  );
}

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../ds/Badge';
import { cartoesAtivos, faturasEmAberto } from '../../domain/cartoes';
import { formatarData, hojeISO } from '../../domain/date';
import { formatarMoeda } from '../../domain/money';
import type { AppState } from '../../domain/types';
import { Cartao, Valor } from '../ui';

/** Resumo das faturas em aberto dos cartões no Dashboard. */
export function ProximaFaturaCard({ estado }: { estado: AppState }) {
  const hoje = hojeISO();
  const faturas = useMemo(() => faturasEmAberto(estado, hoje), [estado, hoje]);
  const semCartoes = useMemo(() => cartoesAtivos(estado.contas).length === 0, [estado.contas]);

  return (
    <Cartao titulo="Próxima fatura">
      {faturas.length === 0 ? (
        <div className="dashboard__vazio-cartao">
          <p className="dashboard__texto-mudo">
            {semCartoes ? 'Nenhum cartão de crédito cadastrado.' : 'Nenhuma fatura em aberto.'}
          </p>
          <Link
            to={semCartoes ? '/contas?novo=cartao' : '/cartoes'}
            className="dashboard__link dashboard__link--secundario"
          >
            {semCartoes ? 'Criar cartão' : 'Abrir cartões'}
          </Link>
        </div>
      ) : (
        <ul className="dashboard__lista dashboard__lista--larga dashboard__faturas" aria-label="Faturas em aberto por cartão">
          {faturas.map((fatura, indice) => {
            const proxima = faturas.length > 1 && indice === 0;
            const busca = new URLSearchParams({ cartao: fatura.conta.id, mes: fatura.mes }).toString();
            return (
              <li key={fatura.conta.id} className={`dashboard__fatura${proxima ? ' dashboard__fatura--proxima' : ''}`}>
                <div className="dashboard__fatura-cabecalho">
                  <strong className="dashboard__meta-nome">{fatura.conta.nome}</strong>
                  {proxima ? <Badge tom="aviso">Vencimento mais próximo</Badge> : null}
                </div>
                <dl className="dashboard__fatura-detalhes">
                  <div>
                    <dt className="dashboard__texto-mudo">Valor em aberto</dt>
                    <dd>
                      <Valor centavos={fatura.resumo.restante} texto={formatarMoeda(fatura.resumo.restante)} />
                    </dd>
                  </div>
                  <div>
                    <dt className="dashboard__texto-mudo">Vencimento</dt>
                    <dd>
                      <time dateTime={fatura.resumo.vencimento}>{formatarData(fatura.resumo.vencimento)}</time>
                    </dd>
                  </div>
                </dl>
                <Link
                  to={`/cartoes?${busca}`}
                  className="dashboard__link-cartao"
                  aria-label={`Conferir ou pagar fatura de ${fatura.conta.nome}`}
                >
                  Conferir ou pagar
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Cartao>
  );
}

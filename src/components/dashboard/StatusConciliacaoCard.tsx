import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { statusConciliacaoPorConta } from '../../domain/conciliacao';
import { formatarData } from '../../domain/date';
import { formatarMoeda } from '../../domain/money';
import type { AppState } from '../../domain/types';
import { Cartao, Valor } from '../ui';

export function StatusConciliacaoCard({ estado }: { estado: AppState }) {
  const linhas = useMemo(() => statusConciliacaoPorConta(estado), [estado]);

  return (
    <Cartao titulo="Status da conciliação">
      {linhas.length === 0 ? (
        <p className="dashboard__texto-mudo">Nenhuma conta para conciliar</p>
      ) : (
        <ul className="dashboard__lista" role="list" aria-label="Status da conciliação por conta">
          {linhas.map((status) => (
            <li key={status.conta.id} className="dashboard__conciliacao-conta">
              <strong>{status.conta.nome}</strong>
              {status.extrato ? (
                <>
                  <dl className="dashboard__conciliacao-resumo">
                    <div>
                      <dt className="dashboard__texto-mudo">Data do extrato</dt>
                      <dd><time dateTime={status.extrato.data}>{formatarData(status.extrato.data)}</time></dd>
                    </div>
                    <div>
                      <dt className="dashboard__texto-mudo">Saldo do extrato</dt>
                      <dd><Valor centavos={status.extrato.saldoExtrato} texto={formatarMoeda(status.extrato.saldoExtrato)} /></dd>
                    </div>
                  </dl>
                  {status.saldoDivergente ? (
                    <p className="dashboard__conciliacao-aviso">Saldo registrado diverge do extrato nesta data</p>
                  ) : <p className="dashboard__texto">Saldo confere na data do extrato</p>}
                  <p className="dashboard__texto">
                    {status.temPendenciasPosteriores ? 'Há movimentos posteriores pendentes' : 'Sem movimentos posteriores pendentes'}
                  </p>
                </>
              ) : <p className="dashboard__texto-mudo">Nenhum extrato conciliado</p>}
              <Link
                to={{ pathname: '/conciliacao', search: new URLSearchParams({ conta: status.conta.id }).toString() }}
                className="dashboard__link-cartao"
                aria-label={'Abrir conciliação de ' + status.conta.nome}
              >
                Abrir conciliação
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

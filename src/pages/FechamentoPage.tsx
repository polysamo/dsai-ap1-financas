import { Link, useSearchParams } from 'react-router-dom';
import { Botao, Cartao, TituloPagina, Valor } from '../components/ui';
import { MonthPicker } from '../components/novos';
import { Badge, Checkbox } from '../ds';
import { formatarData, hojeISO, mesDe, mesValido, nomeMes } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import { resumoFechamento, type StatusContaFechamento } from '../domain/fechamento';
import { useFechamento } from '../state/fechamento';
import { useEstado } from '../state/store';
import { revisaoDoMes } from '../lib/fechamento';
import './FechamentoPage.css';

function statusConta(status: StatusContaFechamento) {
  switch (status.tipo) {
    case 'em-dia':
      return (
        <>
          <Badge tom="sucesso">Em dia</Badge>
          <span className="fechamento-detalhe">Conferida em {formatarData(status.data)}</span>
        </>
      );
    case 'sem-extrato':
      return <Badge tom="aviso">Sem extrato</Badge>;
    case 'cobertura-insuficiente':
      return (
        <>
          <Badge tom="aviso">Cobertura insuficiente</Badge>
          {status.ultima ? <span className="fechamento-detalhe">Último fechamento em {formatarData(status.ultima)}</span> : null}
        </>
      );
    case 'divergencia':
      return (
        <>
          <Badge tom="perigo">Divergência no saldo</Badge>
          <span className="fechamento-detalhe">Fechamento em {formatarData(status.data)}</span>
        </>
      );
  }
}

function linkTarefa(rota: string, mes: string, parametros: Record<string, string> = {}) {
  const busca = new URLSearchParams({ ...parametros, mesFechamento: mes, retorno: 'fechamento' });
  return `${rota}?${busca.toString()}`;
}

export function FechamentoPage() {
  const estado = useEstado();
  const [params, setParams] = useSearchParams();
  const mesParam = params.get('mes') ?? '';
  const mes = mesValido(mesParam) ? mesParam : mesDe(hojeISO());
  const { prefs, alternarConta, marcarOrcamentoRevisado } = useFechamento();
  const revisao = revisaoDoMes(prefs, mes);
  const resumo = resumoFechamento(estado, mes, revisao.contasExcluidas, revisao.orcamentoRevisado?.assinatura ?? null);
  const contasIncluidas = resumo.contas.filter((item) => item.incluida).length;
  const faturasEmAberto = resumo.faturas.filter((fatura) => fatura.resumo.restante > 0);
  const linhasComLimite = resumo.orcamento.linhas.filter((linha) => linha.limite !== null);

  const irPara = (novo: string) => setParams({ mes: novo }, { replace: true });

  return (
    <div>
      <TituloPagina descricao={`Confira contas, faturas e orçamento de ${nomeMes(mes)} antes de encerrar o mês.`}>
        Fechamento do mês
      </TituloPagina>
      <div className="fechamento">
        <MonthPicker mes={mes} onChange={irPara} />

        <section className={`fechamento-resumo${resumo.concluido ? ' fechamento-resumo--concluido' : ''}`} aria-labelledby="fechamento-resumo-titulo">
          <h2 id="fechamento-resumo-titulo">{resumo.concluido ? 'Revisão concluída' : `${resumo.pendencias} ${resumo.pendencias === 1 ? 'pendência' : 'pendências'}`}</h2>
          <p>
            {resumo.concluido
              ? `A revisão de ${nomeMes(mes)} está concluída.`
              : `A revisão de ${nomeMes(mes)} ainda tem ${resumo.pendencias === 1 ? 'uma pendência' : `${resumo.pendencias} pendências`}.`}
          </p>
          <ul className="fechamento-pendencias">
            <li>{resumo.pendentes.contas} {resumo.pendentes.contas === 1 ? 'conta pendente' : 'contas pendentes'}</li>
            <li>{resumo.pendentes.faturas} {resumo.pendentes.faturas === 1 ? 'fatura em aberto' : 'faturas em aberto'}</li>
            <li>{resumo.orcamentoRevisado ? 'Orçamento revisado' : 'Orçamento aguardando revisão'}</li>
          </ul>
        </section>

        <Cartao titulo="Contas">
          <p className="fechamento-texto">Escolha as contas que entram na revisão de {nomeMes(mes)}.</p>
          {resumo.contas.length === 0 ? (
            <div className="fechamento-vazio">
              <p className="fechamento-texto-mudo">Nenhuma conta para conciliar.</p>
              <Link to="/contas" className="fechamento-link">Abrir Contas</Link>
            </div>
          ) : (
            <>
              <p className="fechamento-resumo-contas" role="status">
                {contasIncluidas} de {resumo.contas.length} {resumo.contas.length === 1 ? 'conta incluída' : 'contas incluídas'} ·{' '}
                {resumo.contasExcluidas} {resumo.contasExcluidas === 1 ? 'excluída' : 'excluídas'} da revisão
              </p>
              {contasIncluidas === 0 ? <p className="fechamento-aviso">Sem contas selecionadas</p> : null}
              <ul className="fechamento-lista" aria-label="Contas da revisão">
                {resumo.contas.map(({ conta, incluida, status }) => (
                  <li key={conta.id} className="fechamento-item">
                    <div className="fechamento-item-topo">
                      <Checkbox label={`Incluir ${conta.nome}`} checked={incluida} onChange={() => alternarConta(mes, conta.id)} />
                      {incluida ? <div className="fechamento-status">{statusConta(status)}</div> : <span className="fechamento-detalhe">Fora da revisão</span>}
                    </div>
                    <Link to={linkTarefa('/conciliacao', mes, { conta: conta.id })} className="fechamento-link">
                      Abrir conciliação de {conta.nome}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Cartao>

        <Cartao titulo="Faturas">
          <p className="fechamento-texto">Faturas com vencimento em {nomeMes(mes)} ou anteriores ainda em aberto.</p>
          {resumo.faturas.length === 0 ? (
            <div className="fechamento-vazio">
              <p className="fechamento-texto-mudo">Nenhuma fatura com vencimento neste mês.</p>
              <Link to={linkTarefa('/cartoes', mes)} className="fechamento-link">Abrir Cartões</Link>
            </div>
          ) : (
            <>
              {faturasEmAberto.length === 0 ? <p className="fechamento-aviso">Nenhuma fatura em aberto.</p> : null}
              <ul className="fechamento-lista" aria-label="Faturas do fechamento">
                {resumo.faturas.map((fatura) => (
                  <li key={`${fatura.conta.id}-${fatura.mesFatura}`} className="fechamento-item">
                    <div className="fechamento-item-topo">
                      <strong>{fatura.conta.nome}</strong>
                      <div className="fechamento-status">
                        {fatura.atrasada ? <Badge tom="perigo">Em atraso</Badge> : null}
                        {fatura.resumo.restante === 0 ? <Badge tom="sucesso">Paga</Badge> : <Badge tom="aviso">Em aberto</Badge>}
                      </div>
                    </div>
                    <p className="fechamento-detalhe">
                      Fatura de {nomeMes(fatura.mesFatura)} · vence em {formatarData(fatura.resumo.vencimento)}
                    </p>
                    <p className="fechamento-detalhe">
                      Valor em aberto: <Valor centavos={fatura.resumo.restante} texto={formatarMoeda(fatura.resumo.restante)} />
                    </p>
                    <Link
                      to={linkTarefa('/cartoes', mes, { cartao: fatura.conta.id, mes: fatura.mesFatura })}
                      className="fechamento-link"
                      aria-label={`Abrir fatura de ${fatura.conta.nome} de ${nomeMes(fatura.mesFatura)}`}
                    >
                      Abrir fatura de {fatura.conta.nome}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link to={linkTarefa('/cartoes', mes)} className="fechamento-link">Abrir Cartões</Link>
            </>
          )}
        </Cartao>

        <Cartao titulo="Orçamento">
          <p className="fechamento-texto">Confira os limites e gastos de {nomeMes(mes)}.</p>
          {resumo.orcamento.semLimites ? (
            <p className="fechamento-texto-mudo">Nenhum limite definido para {nomeMes(mes)}.</p>
          ) : (
            <>
              <dl className="fechamento-totais">
                <div>
                  <dt>Soma dos limites</dt>
                  <dd>{formatarMoeda(resumo.orcamento.totais.limites)}</dd>
                </div>
                <div>
                  <dt>Gasto nas categorias com limite</dt>
                  <dd>{formatarMoeda(resumo.orcamento.totais.gastoComLimite)}</dd>
                </div>
              </dl>
              <ul className="fechamento-lista" aria-label="Limites do orçamento">
                {linhasComLimite.map((linha) => (
                  <li key={linha.categoria.id} className="fechamento-item fechamento-item--compacto">
                    <span>{linha.nome}</span>
                    <span className={linha.estado === 'estourado' ? 'fechamento-estourado' : undefined}>
                      {formatarMoeda(linha.gasto)} de {formatarMoeda(linha.limite ?? 0)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {resumo.orcamento.acimaDoLimite.length > 0 ? (
            <div className="fechamento-acima">
              <p className="fechamento-texto">Categorias acima do limite:</p>
              <ul>
                {resumo.orcamento.acimaDoLimite.map((linha) => (
                  <li key={linha.categoria.id}>{linha.nome}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="fechamento-texto-mudo">Nenhuma categoria acima do limite.</p>
          )}
          <div className="fechamento-acoes">
            <Link
              to={linkTarefa('/orcamento', mes, { mes })}
              className="fechamento-link"
              aria-label={`Abrir orçamento de ${nomeMes(mes)}`}
            >
              Abrir orçamento
            </Link>
            {resumo.orcamentoRevisado ? (
              <p className="fechamento-aviso">Orçamento revisado.</p>
            ) : (
              <Botao onClick={() => marcarOrcamentoRevisado(mes, resumo.orcamento.assinatura)}>Orçamento revisado</Botao>
            )}
          </div>
        </Cartao>
      </div>
    </div>
  );
}

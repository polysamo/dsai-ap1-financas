import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ConferenciaFaturaCsv } from '../components/ConferenciaFaturaCsv';
import { CompraParceladaForm } from '../components/CompraParceladaForm';
import { VoltarFechamento } from '../components/VoltarFechamento';
import { LimiteCartaoBarra } from '../components/LimiteCartaoBarra';
import { PagamentoFaturaForm } from '../components/PagamentoFaturaForm';
import { Alerta, Botao, CampoSelect, CampoTexto, Cartao, EstadoVazio, TituloPagina, Valor } from '../components/ui';
import { Drawer } from '../ds/Drawer';
import { EmptyState } from '../components/EmptyState';
import {
  cartoesAtivos,
  cicloFatura,

  excluirPagamento,
  limiteCartao,
  mesFaturaAberta,
  registrarPagamento,
  resumoFatura,
  type SituacaoFatura,
} from '../domain/cartoes';
import { formatarData, hojeISO, mesValido, nomeMes, somarMeses } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import { useEstado, useStore } from '../state/store';
import './CartoesPage.css';

const ROTULO_SITUACAO: Record<SituacaoFatura, string> = { aberta: 'Aberta', fechada: 'Fechada', paga: 'Paga' };
const COR_SITUACAO: Record<SituacaoFatura, string> = {
  aberta: 'cartoes__situacao--aberta',
  fechada: 'cartoes__situacao--fechada',
  paga: 'cartoes__situacao--paga',
};

export function CartoesPage() {
  const store = useStore();
  const estado = useEstado();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [gaveta, setGaveta] = useState<'pagamento' | 'pagamento-com-pendencias' | { cartaoId: string } | null>(null);
  const [conferencia, setConferencia] = useState<{ contexto: string; temEscolhas: boolean } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const hoje = hojeISO();

  const cartoes = cartoesAtivos(estado.contas);
  const escolhido = cartoes.find((c) => c.id === params.get('cartao')) ?? cartoes[0];
  const mesParam = params.get('mes') ?? '';
  const mes = mesValido(mesParam) ? mesParam : escolhido?.cartao ? mesFaturaAberta(escolhido.cartao, hoje) : hoje.slice(0, 7);

  const resumo = useMemo(() => (escolhido ? resumoFatura(estado, escolhido, mes, hoje) : null), [estado, escolhido, mes, hoje]);
  const limite = useMemo(() => (escolhido ? limiteCartao(estado, escolhido) : null), [estado, escolhido]);
  const ciclo = escolhido?.cartao ? cicloFatura(escolhido.cartao, mes) : null;
  const contexto = JSON.stringify([escolhido?.id, mes, ciclo?.inicio, ciclo?.fim]);
  const categorias = new Map(estado.categorias.map((c) => [c.id, c.nome]));
  const pagamentos = estado.pagamentosFatura.filter((p) => escolhido && p.contaCartaoId === escolhido.id && p.mesFatura === mes);
  const contasOrigem = estado.contas.filter((c) => !c.arquivada && c.tipo !== 'cartao');
  const nomeConta = new Map(estado.contas.map((c) => [c.id, c.nome]));

  const retorno = params.get('retorno');
  const mesFechamento = params.get('mesFechamento');
  const extras = {
    ...(retorno ? { retorno } : {}),
    ...(mesFechamento ? { mesFechamento } : {}),
  };
  const navegar = (parcial: Record<string, string>) => setParams({
    ...extras,
    ...(escolhido ? { cartao: escolhido.id } : {}),
    mes,
    ...parcial,
  }, { replace: true });

  const fecharCompra = () => setGaveta(null);
  const gavetaCompra = gaveta && typeof gaveta === 'object' ? (
    <Drawer aberto titulo="Compra parcelada" onFechar={fecharCompra}>
      <CompraParceladaForm key={gaveta.cartaoId} contaId={gaveta.cartaoId} onConcluir={fecharCompra} />
    </Drawer>
  ) : null;

  if (!escolhido) {
    return (
      <div>
        {gavetaCompra}
        <TituloPagina>Cartões</TituloPagina>
        <VoltarFechamento />
        <EmptyState
          titulo="Nenhum cartão de crédito"
          descricao="Cartão é um tipo de conta: crie uma conta do tipo cartão de crédito para acompanhar faturas, limite e parcelas."
          acaoRotulo="Criar cartão de crédito"
          onAcao={() => navigate('/contas?novo=cartao')}
        />
      </div>
    );
  }

  return (
    <div>
      {gavetaCompra}
      <TituloPagina
        acoes={
          escolhido.cartao ? (
            <>
              <Botao
                variante="secundario"
                aria-expanded={conferencia !== null}
                aria-controls={conferencia ? 'conferencia-fatura-csv' : undefined}
                onClick={() => setConferencia((atual) => atual ? null : { contexto, temEscolhas: false })}
              >Conferir CSV</Botao>
              <Botao variante="secundario" onClick={() => setGaveta({ cartaoId: escolhido.id })}>Compra parcelada</Botao>
              {resumo && resumo.restante > 0 ? <Botao onClick={() => setGaveta('pagamento')}>Pagar fatura</Botao> : null}
            </>
          ) : undefined
        }
      >
        Cartões
      </TituloPagina>
      <VoltarFechamento />
      <div className="cartoes">
        {erro ? <Alerta>{erro}</Alerta> : null}
        <Cartao>
          <div className="cartoes__seletor">
            <CampoSelect label="Cartão" value={escolhido.id} onChange={(e) => setParams({ ...extras, cartao: e.target.value })}>
              {cartoes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </CampoSelect>
          </div>
        </Cartao>

        {!escolhido.cartao || !ciclo || !resumo || !limite ? (
          <EstadoVazio titulo="Cartão sem ciclo configurado" acao={<Link to="/contas" className="cartoes__link">Configurar em Contas</Link>}>
            Edite a conta "{escolhido.nome}" e informe o dia de fechamento, o dia de vencimento e o limite.
          </EstadoVazio>
        ) : (
          <>
            <section className="cartoes__cartao-visual" aria-label={`Cartão ${escolhido.nome}`}>
              <p className="cartoes__cartao-nome">{escolhido.nome}</p>
              <p className="cartoes__cartao-rotulo">Fatura atual</p>
              <p className="cartoes__cartao-valor">{formatarMoeda(resumo.total)}</p>
              <p className="cartoes__cartao-datas">
                Fecha dia {escolhido.cartao.diaFechamento} · vence dia {escolhido.cartao.diaVencimento}
              </p>
            </section>
            <Cartao titulo="Limite">
              <LimiteCartaoBarra limite={limite} total={escolhido.cartao.limite} />
            </Cartao>

            <Cartao>
              <div className="cartoes__navegacao">
                <Botao variante="secundario" onClick={() => navegar({ mes: somarMeses(mes, -1) })}>
                  Fatura anterior
                </Botao>
                <div className="cartoes__campo-mes">
                  <CampoTexto label="Mês da fatura" type="month" value={mes} onChange={(e) => mesValido(e.target.value) && navegar({ mes: e.target.value })} />
                </div>
                <Botao variante="secundario" onClick={() => navegar({ mes: somarMeses(mes, 1) })}>
                  Próxima fatura
                </Botao>
              </div>
            </Cartao>

            {conferencia ? (
              <ConferenciaFaturaCsv
                key={contexto}
                cartao={escolhido}
                mes={mes}
                ciclo={ciclo}
                resumo={resumo}
                categorias={estado.categorias}
                avisoContexto={conferencia.contexto !== contexto && conferencia.temEscolhas}
                onEscolhas={(temEscolhas) => setConferencia({ contexto, temEscolhas })}
                onCancelar={() => setConferencia(null)}
                onPagar={(pendencias) => setGaveta(pendencias ? 'pagamento-com-pendencias' : 'pagamento')}
              />
            ) : null}

            <Cartao
              titulo={`Fatura de ${nomeMes(mes)}`}
              acoes={
                <span className={`cartoes__situacao ${COR_SITUACAO[resumo.situacao]}`} data-testid="situacao">
                  {ROTULO_SITUACAO[resumo.situacao]}
                </span>
              }
            >
              <p className="cartoes__ciclo" data-testid="ciclo">
                Ciclo de {formatarData(ciclo.inicio)} a {formatarData(ciclo.fim)} · vence em{' '}
                <span data-testid="vencimento">{formatarData(resumo.vencimento)}</span>
              </p>
              <dl className="cartoes__fatura-resumo">
                <div>
                  <dt>Total da fatura</dt>
                  <dd className="cartoes__fatura-total" data-testid="fatura-total">{formatarMoeda(resumo.total)}</dd>
                </div>
                <div>
                  <dt>Pago</dt>
                  <dd data-testid="fatura-pago">{formatarMoeda(resumo.pago)}</dd>
                </div>
                <div>
                  <dt>Restante</dt>
                  <dd data-testid="fatura-restante">{formatarMoeda(resumo.restante)}</dd>
                </div>
              </dl>
              {resumo.transacoes.length === 0 ? (
                <p className="cartoes__texto-mudo">Nenhuma compra neste ciclo.</p>
              ) : (
                <ul className="cartoes__lista" aria-label="Compras da fatura">
                  {resumo.transacoes.map((t) => (
                    <li key={t.id} className="cartoes__item">
                      <span className="cartoes__item-texto">
                        <span className="cartoes__item-titulo">{t.descricao || 'Sem descrição'}</span>
                        <span className="cartoes__item-detalhe">
                          {formatarData(t.data)} · {t.partesCategoria ? 'Categorias divididas' : (categorias.get(t.categoriaId) ?? 'Sem categoria')}
                        </span>
                      </span>
                      <Valor centavos={t.tipo === 'despesa' ? -t.valor : t.valor} texto={formatarMoeda(t.tipo === 'despesa' ? -t.valor : t.valor)} />
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>

            <Cartao titulo="Pagamentos desta fatura">
              {pagamentos.length === 0 ? <p className="cartoes__texto-mudo">Nenhum pagamento registrado.</p> : null}
              {pagamentos.length > 0 ? (
                <ul className="cartoes__lista cartoes__lista--espaco" aria-label="Pagamentos registrados">
                  {pagamentos.map((p) => (
                    <li key={p.id} className="cartoes__item">
                      <span>
                        {formatarData(p.data)} · de {nomeConta.get(p.contaOrigemId) ?? 'conta removida'} · {formatarMoeda(p.valor)}
                      </span>
                      <Botao
                        variante="secundario"
                        aria-label={`Excluir pagamento de ${formatarData(p.data)}`}
                        onClick={() => {
                          const r = store.aplicar((s) => excluirPagamento(s, p.id));
                          setErro(r.ok ? null : r.erro);
                        }}
                      >
                        Excluir
                      </Botao>
                    </li>
                  ))}
                </ul>
              ) : null}
              {resumo.restante > 0 ? null : <p className="cartoes__texto-mudo">Não há valor a pagar nesta fatura.</p>}
            </Cartao>

            <Drawer aberto={(gaveta === 'pagamento' || gaveta === 'pagamento-com-pendencias') && resumo.restante > 0} titulo="Pagar fatura" onFechar={() => setGaveta(null)}>
              {gaveta === 'pagamento-com-pendencias' ? (
                <Alerta tipo="aviso">A conferência ainda tem pendências. Confira o restante registrado antes de pagar.</Alerta>
              ) : null}
              <PagamentoFaturaForm
                key={`${escolhido.id}-${mes}-${resumo.restante}`}
                contaCartaoId={escolhido.id}
                mesFatura={mes}
                restante={resumo.restante}
                contasOrigem={contasOrigem}
                onSalvar={(dados) => {
                  const r = store.aplicar((s) => registrarPagamento(s, dados, hoje));
                  if (r.ok) setGaveta(null);
                  return r;
                }}
              />
            </Drawer>

          </>
        )}
      </div>
    </div>
  );
}

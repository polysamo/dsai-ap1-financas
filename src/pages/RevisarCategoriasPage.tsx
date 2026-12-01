import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alerta, Botao, CampoSelect, CampoTexto, Cartao, EstadoVazio, TituloPagina, Valor } from '../components/ui';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { OpcoesCategorias } from '../components/OpcoesCategorias';
import { RegraForm } from '../components/regras/RegraForm';
import { Badge } from '../ds';
import { Drawer } from '../ds/Drawer';
import { formatarData, mesValido } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import {
  criarRegra,
  ehOutros,
  primeiraRegra,
  mensagemDivididasPuladas,
  planejarAplicacaoRegra,
  aplicarRegra,
  validarRegra,
  transacoesAtingidas,
  type DadosRegra,
} from '../domain/regras';
import {
  aplicarRevisaoCategorias,
  gruposRevisao,
  mensagemRevisao,
  type GrupoRevisaoCategorias,
  type SugestaoCategoria,
} from '../domain/revisaoCategorias';
import type { AppState, RegraCategoria, Transacao } from '../domain/types';
import { useEstado, useStore } from '../state/store';
import { useFeedback } from '../state/useFeedback';
import { ok } from '../domain/types';
import './RevisarCategoriasPage.css';

function nomeCategoria(estado: AppState, id: string | null): string {
  return estado.categorias.find((categoria) => categoria.id === id)?.nome ?? 'categoria removida';
}

function textoDaSugestao(estado: AppState, sugestao: SugestaoCategoria): string {
  if (sugestao.origem === 'regra') {
    return `Sugestão: ${nomeCategoria(estado, sugestao.categoriaId)} (regra “${sugestao.regraPadrao ?? ''}”).`;
  }
  if (sugestao.origem === 'historico') {
    return `Sugestão: ${nomeCategoria(estado, sugestao.categoriaId)} (histórico de ${sugestao.quantidadeHistorico ?? 0} lançamentos).`;
  }
  return sugestao.conflitante
    ? 'Há categorias conflitantes no histórico; escolha uma categoria.'
    : 'Sem sugestão; escolha uma categoria.';
}

function totalDoGrupo(grupo: GrupoRevisaoCategorias): number {
  return grupo.transacoes.reduce((total, transacao) => total + (transacao.tipo === 'despesa' ? -transacao.valor : transacao.valor), 0);
}

function linkDoLancamento(transacao: Transacao): string {
  const params = new URLSearchParams({ de: transacao.data, ate: transacao.data, conta: transacao.contaId });
  if (transacao.descricao) params.set('texto', transacao.descricao);
  return `/transacoes?${params.toString()}`;
}

export function RevisarCategoriasPage() {
  const store = useStore();
  const estado = useEstado();
  const { sucesso, erro: avisarErro } = useFeedback();
  const [params, setParams] = useSearchParams();
  const lote = params.get('lote') || undefined;
  const contaId = params.get('conta') || undefined;
  const mesParam = params.get('mes') ?? '';
  const mes = mesValido(mesParam) ? mesParam : undefined;

  const [grupoChave, setGrupoChave] = useState<string | null>(null);
  const [selecionadas, setSelecionadas] = useState<ReadonlySet<string>>(new Set());
  const [categoriaId, setCategoriaId] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [regraAberta, setRegraAberta] = useState<GrupoRevisaoCategorias | null>(null);
  const [regraPendente, setRegraPendente] = useState<DadosRegra | null>(null);
  const [regraCriada, setRegraCriada] = useState<RegraCategoria | null>(null);
  const [regraParaAplicar, setRegraParaAplicar] = useState<RegraCategoria | null>(null);

  const grupos = useMemo(() => gruposRevisao(estado, { lote, contaId, mes }), [estado, lote, contaId, mes]);
  const grupo = grupos.find((item) => item.chave === grupoChave) ?? null;
  const importacao = lote ? estado.importacoes.find((item) => item.id === lote) : null;
  const nomeConta = useMemo(() => new Map(estado.contas.map((conta) => [conta.id, conta.nome])), [estado.contas]);
  const categoriaEscolhida = estado.categorias.find((categoria) => categoria.id === categoriaId);
  const categoriasSemOutros = estado.categorias.filter((categoria) => !ehOutros(categoria));
  const categoriaCriada = regraCriada ? nomeCategoria(estado, regraCriada.categoriaId) : '';
  const atingidasPelaRegra = regraCriada ? transacoesAtingidas(estado, regraCriada, 'outros') : [];
  const previaRegra = regraParaAplicar ? planejarAplicacaoRegra(estado, regraParaAplicar, 'outros') : null;
  const regraInicial: RegraCategoria | undefined = regraAberta
    ? {
        id: 'nova',
        padrao: regraAberta.descricao,
        modo: 'igual',
        tipo: regraAberta.tipo,
        categoriaId: categoriaId || regraAberta.sugestao.categoriaId || '',
        tags: [],
        ativa: true,
      }
    : undefined;
  const regraPrevalecente = regraAberta ? primeiraRegra(estado, regraAberta.descricao, regraAberta.tipo) : undefined;

  const alterarFiltro = (chave: 'lote' | 'conta' | 'mes', valor: string | undefined) => {
    const novos = new URLSearchParams(params);
    if (valor) novos.set(chave, valor);
    else novos.delete(chave);
    setParams(novos, { replace: true });
    setGrupoChave(null);
    setCategoriaId('');
    setSelecionadas(new Set());
    setErro(null);
  };

  const abrirGrupo = (item: GrupoRevisaoCategorias) => {
    setGrupoChave(item.chave);
    setSelecionadas(new Set(item.transacoes.map((transacao) => transacao.id)));
    setCategoriaId(item.sugestao.categoriaId ?? '');
    setErro(null);
  };

  const alternarLinha = (id: string) => {
    setSelecionadas((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  };

  const confirmar = () => {
    if (!grupo) return;
    if (!categoriaId) {
      setErro('Escolha uma categoria diferente de Outros.');
      return;
    }
    let resultado: { alteradas: number; puladas: { id: string; motivo: string }[] } | null = null;
    const r = store.aplicar((s) => {
      const revisao = aplicarRevisaoCategorias(s, selecionadas, categoriaId, grupo.tipo);
      if (!revisao.ok) return revisao;
      resultado = revisao.valor;
      return ok(revisao.valor.estado);
    });
    if (!r.ok || !resultado) {
      setErro(r.ok ? 'Não foi possível categorizar os lançamentos.' : r.erro);
      return;
    }
    sucesso(mensagemRevisao(resultado), true);
    setGrupoChave(null);
    setSelecionadas(new Set());
    setCategoriaId('');
    setErro(null);
  };

  const abrirRegra = (item: GrupoRevisaoCategorias) => {
    setRegraAberta(item);
    setRegraCriada(null);
    setErro(null);
  };

  const confirmarRegra = () => {
    if (!regraPendente) return;
    let criada: RegraCategoria | null = null;
    const r = store.aplicar((s) => {
      const resultado = criarRegra(s, regraPendente);
      if (!resultado.ok) return resultado;
      criada = resultado.valor.regras[resultado.valor.regras.length - 1];
      return ok(resultado.valor);
    });
    setRegraPendente(null);
    if (!r.ok || !criada) {
      avisarErro(r.ok ? 'Não foi possível criar a regra.' : r.erro);
      return;
    }
    setRegraCriada(criada);
    sucesso('Regra criada.', true);
  };

  const aplicarRegraCriada = () => {
    if (!regraParaAplicar) return;
    let alteradas = 0;
    let puladas = 0;
    const r = store.aplicar((s) => {
      const resultado = aplicarRegra(s, regraParaAplicar.id, 'outros');
      if (!resultado.ok) return resultado;
      ({ alteradas, puladas } = resultado.valor);
      return ok(resultado.valor.estado);
    });
    setRegraParaAplicar(null);
    if (!r.ok) avisarErro(r.erro);
    else sucesso(`${alteradas} ${alteradas === 1 ? 'lançamento atualizado' : 'lançamentos atualizados'}.${mensagemDivididasPuladas(puladas)}`, alteradas > 0);
  };

  const voltarFiltros = (chave: 'lote' | 'conta' | 'mes') => alterarFiltro(chave, undefined);

  return (
    <div>
      <TituloPagina descricao="Revise os lançamentos importados que ainda estão em Outros, agrupados pela descrição do extrato.">
        Revisar categorias importadas
      </TituloPagina>
      <div className="revisao">
        <Link to="/transacoes" className="revisao-voltar">Voltar para Transações</Link>

        {lote && !importacao ? <Alerta tipo="erro">Lote de importação não encontrado.</Alerta> : null}
        {importacao ? (
          <Alerta tipo="info">
            <span className="revisao-lote">
              Revisão limitada ao lote importado em {formatarData(importacao.data)} ({nomeConta.get(importacao.contaId) ?? 'conta removida'}).
              <Botao variante="link" onClick={() => voltarFiltros('lote')}>Ver todas as importações</Botao>
            </span>
          </Alerta>
        ) : null}

        <Cartao titulo="Filtros">
          <div className="revisao-filtros">
            <CampoSelect label="Conta" value={contaId ?? ''} onChange={(e) => alterarFiltro('conta', e.target.value || undefined)}>
              <option value="">Todas as contas</option>
              {estado.contas.map((conta) => (
                <option key={conta.id} value={conta.id}>{conta.nome}</option>
              ))}
            </CampoSelect>
            <CampoTexto
              label="Mês"
              type="month"
              value={mes ?? ''}
              onChange={(e) => alterarFiltro('mes', e.target.value || undefined)}
            />
            {lote || contaId || mes ? (
              <Botao variante="secundario" onClick={() => {
                setParams({}, { replace: true });
                setGrupoChave(null);
                setCategoriaId('');
                setSelecionadas(new Set());
                setErro(null);
              }}>
                Limpar filtros
              </Botao>
            ) : null}
          </div>
        </Cartao>

        {erro ? <Alerta tipo="erro">{erro}</Alerta> : null}
        {regraCriada ? (
          <Alerta tipo="sucesso">
            <span className="revisao-regra-criada">
              Regra “{regraCriada.padrao}” criada para {categoriaCriada}.
              {atingidasPelaRegra.length > 0 ? (
                <Botao variante="secundario" onClick={() => setRegraParaAplicar(regraCriada)}>
                  Aplicar aos lançamentos existentes ({atingidasPelaRegra.length})
                </Botao>
              ) : null}
            </span>
          </Alerta>
        ) : null}

        {grupos.length === 0 ? (
          <EstadoVazio
            titulo={lote ? 'Nenhum lançamento deste lote ainda está em Outros' : 'Nenhum lançamento importado em Outros'}
            acao={<Link to="/transacoes" className="revisao-voltar">Ir para Transações</Link>}
          >
            As importações que já foram categorizadas não aparecem aqui.
          </EstadoVazio>
        ) : (
          <Cartao titulo="Grupos de lançamentos">
            <ul className="revisao-grupos" aria-label="Grupos de lançamentos importados">
              {grupos.map((item) => (
                <li key={item.chave} className="revisao-grupo">
                  <div className="revisao-grupo__info">
                    <p className="revisao-grupo__titulo">
                      {item.semDescricao ? 'Sem descrição' : item.descricao}
                      <Badge tom={item.tipo === 'despesa' ? 'aviso' : 'sucesso'}>{item.tipo === 'despesa' ? 'Despesa' : 'Receita'}</Badge>
                    </p>
                    <p className="revisao-grupo__meta">
                      {item.transacoes.length} {item.transacoes.length === 1 ? 'lançamento' : 'lançamentos'} ·{' '}
                      <Valor centavos={totalDoGrupo(item)} texto={formatarMoeda(totalDoGrupo(item))} />
                    </p>
                    <p className="revisao-grupo__sugestao">{textoDaSugestao(estado, item.sugestao)}</p>
                  </div>
                  <Botao
                    variante="secundario"
                    aria-label={item.semDescricao
                      ? `Revisar lançamento sem descrição de ${formatarData(item.transacoes[0].data)}`
                      : `Revisar grupo ${item.descricao}`}
                    onClick={() => abrirGrupo(item)}
                  >
                    Revisar
                  </Botao>
                </li>
              ))}
            </ul>
          </Cartao>
        )}

        {grupo ? (
          <Cartao titulo={`Revisar ${grupo.semDescricao ? 'lançamentos sem descrição' : grupo.descricao}`}>
            <p className="revisao-sugestao">{textoDaSugestao(estado, grupo.sugestao)}</p>
            <CampoSelect label="Categoria de destino" value={categoriaId} onChange={(e) => { setCategoriaId(e.target.value); setErro(null); }}>
              <option value="">Selecione…</option>
              <OpcoesCategorias categorias={categoriasSemOutros} tipo={grupo.tipo} />
            </CampoSelect>
            <p className="revisao-aviso">
              {selecionadas.size} {selecionadas.size === 1 ? 'linha selecionada' : 'linhas selecionadas'} · Nova categoria: {categoriaEscolhida?.nome ?? 'não escolhida'}.
              Somente a categoria será alterada; conta, data, tipo, valor, tags e conciliação serão preservados.
            </p>
            <ul className="revisao-linhas" aria-label="Lançamentos do grupo">
              {grupo.transacoes.map((transacao) => (
                <li key={transacao.id} className="revisao-linha">
                  <label className="revisao-linha__marcar">
                    <input type="checkbox" checked={selecionadas.has(transacao.id)} onChange={() => alternarLinha(transacao.id)} />
                    <span>
                      <strong>{transacao.descricao || 'Sem descrição'}</strong>
                      <span className="revisao-linha__detalhe">
                        {formatarData(transacao.data)} · {formatarMoeda(transacao.tipo === 'despesa' ? -transacao.valor : transacao.valor)} ·{' '}
                        {nomeConta.get(transacao.contaId) ?? 'Conta removida'}
                      </span>
                    </span>
                  </label>
                  <Link to={linkDoLancamento(transacao)} className="revisao-link">Abrir lançamento</Link>
                </li>
              ))}
            </ul>
            <div className="revisao-acoes">
              <Botao disabled={selecionadas.size === 0 || !categoriaId} onClick={confirmar}>
                Categorizar {selecionadas.size} {selecionadas.size === 1 ? 'lançamento' : 'lançamentos'}
              </Botao>
              {grupo.descricao ? (
                <Botao variante="secundario" onClick={() => abrirRegra(grupo)}>
                  Criar regra para esta descrição
                </Botao>
              ) : null}
              <Botao variante="secundario" onClick={() => setGrupoChave(null)}>Cancelar</Botao>
            </div>
          </Cartao>
        ) : null}

        <Drawer aberto={regraAberta !== null} titulo="Nova regra" onFechar={() => setRegraAberta(null)}>
          {regraAberta ? (
            <div className="pilha">
              {regraPrevalecente ? (
                <Alerta tipo="aviso">
                  A regra “{regraPrevalecente.padrao}” já prevalece sobre esta descrição. <Link to="/regras">Revisar regras</Link>
                </Alerta>
              ) : null}
              <RegraForm
                estado={estado}
                inicial={regraInicial}
                nova
                onCancelar={() => setRegraAberta(null)}
                onSalvar={(dados) => {
                  const validacao = validarRegra(estado, dados);
                  if (!validacao.ok) return validacao;
                  setRegraPendente(dados);
                  setRegraAberta(null);
                  return ok(undefined);
                }}
              />
            </div>
          ) : null}
        </Drawer>

        {regraPendente ? (
          <ConfirmDialog
            titulo="Criar regra?"
            mensagem={`Criar uma regra de igualdade para “${regraPendente.padrao}” com a categoria ${nomeCategoria(estado, regraPendente.categoriaId)}?`}
            rotuloConfirmar="Criar regra"
            onCancelar={() => setRegraPendente(null)}
            onConfirmar={confirmarRegra}
          />
        ) : null}

        {regraParaAplicar && previaRegra ? (
          <ConfirmDialog
            titulo="Aplicar regra aos lançamentos existentes?"
            mensagem={`${previaRegra.atingidas.length} lançamentos em Outros serão categorizados como ${nomeCategoria(estado, regraParaAplicar.categoriaId)}.${mensagemDivididasPuladas(previaRegra.puladas)}`}
            rotuloConfirmar="Aplicar"
            onCancelar={() => setRegraParaAplicar(null)}
            onConfirmar={aplicarRegraCriada}
          />
        ) : null}
      </div>
    </div>
  );
}

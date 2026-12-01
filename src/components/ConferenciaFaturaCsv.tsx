import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { cicloFatura, transacoesDaFatura, type ResumoFatura } from '../domain/cartoes';
import {
  compararFatura,
  dataNoCiclo,
  descricaoCompraFatura,
  erroMapeamentoFatura,
  lerLinhasFatura,
  sugerirMapeamentoFatura,
  type EscolhaConferencia,
  type LancamentoFatura,
  type LinhaComparada,
  type LinhaFaturaCsv,
  type MapeamentoFatura,
} from '../domain/conferenciaFatura';
import { decodificar, parseCsv, validarArquivo } from '../domain/csv';
import { dataValida, formatarData } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import { criarTransacao } from '../domain/transacoes';
import { falha, ok, type Categoria, type Conta, type Mes, type Resultado } from '../domain/types';
import { lerArquivoBuffer } from '../lib/download';
import { useStore } from '../state/store';
import { CsvMapeamento } from './CsvMapeamento';
import { SelecionarArquivoExtrato } from './SelecionarArquivoExtrato';
import { Alerta, Botao, CampoSelect, CampoTexto, Cartao, Valor } from './ui';
import './ConferenciaFaturaCsv.css';

interface Props {
  cartao: Conta;
  mes: Mes;
  ciclo: ReturnType<typeof cicloFatura>;
  resumo: ResumoFatura;
  categorias: Categoria[];
  avisoContexto: boolean;
  onEscolhas: (temEscolhas: boolean) => void;
  onCancelar: () => void;
  onPagar: (pendencias: boolean) => void;
}

interface Arquivo {
  nome: string;
  linhas: string[][];
  totalColunas: number;
  mapeamento: MapeamentoFatura;
}

const GRUPOS = [
  ['conferida', 'Conferidos'], ['ausente', 'Ausentes'], ['ambigua', 'Ambíguos'],
  ['invalida', 'Linhas inválidas'], ['excluida', 'Linhas excluídas'],
] as const;

function ValorConferencia({ valor }: { valor: number }) {
  return <Valor centavos={valor} texto={formatarMoeda(valor)} />;
}

function rotuloParcela(parcela: LinhaFaturaCsv['parcela']) {
  return parcela ? `Parcela ${parcela.numero}/${parcela.total}` : '';
}

function FormCompra({ linha, ciclo, categorias, onSalvar, onCancelar }: {
  linha: LinhaFaturaCsv;
  ciclo: Props['ciclo'];
  categorias: Categoria[];
  onSalvar: (data: string, categoria: string) => Resultado<void>;
  onCancelar: () => void;
}) {
  const [data, setData] = useState(linha.data && dataNoCiclo(linha.data, ciclo) ? linha.data : '');
  const [categoria, setCategoria] = useState('');
  const [erro, setErro] = useState<{ erro: string; campo?: string } | null>(null);
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const resultado = onSalvar(data, categoria);
    if (!resultado.ok) setErro(resultado);
  };

  return (
    <form className="conferencia-fatura__compra" aria-label={`Cadastrar compra da linha ${linha.indice}`} onSubmit={enviar} noValidate>
      <p><strong>{descricaoCompraFatura(linha) || 'Sem descrição'}</strong> · <ValorConferencia valor={linha.valor} /></p>
      <CampoTexto
        label="Data do lançamento"
        type="date"
        min={ciclo.inicio}
        max={ciclo.fim}
        value={data}
        onChange={(e) => setData(e.target.value)}
        erro={erro?.campo === 'data' ? erro.erro : undefined}
      />
      <CampoSelect
        label="Categoria da compra"
        value={categoria}
        onChange={(e) => setCategoria(e.target.value)}
        erro={erro?.campo === 'categoriaId' ? erro.erro : undefined}
      >
        <option value="">Selecione a categoria</option>
        {categorias.filter((c) => c.tipo === 'despesa' && !c.arquivada).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </CampoSelect>
      {erro && !erro.campo ? <Alerta>{erro.erro}</Alerta> : null}
      <div className="conferencia-fatura__acoes">
        <Botao type="submit">Confirmar compra</Botao>
        <Botao variante="secundario" onClick={onCancelar}>Cancelar cadastro</Botao>
      </div>
    </form>
  );
}

export function ConferenciaFaturaCsv({ cartao, mes, ciclo, resumo, categorias, avisoContexto, onEscolhas, onCancelar, onPagar }: Props) {
  const store = useStore();
  const leituraAtual = useRef(0);
  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [escolhas, setEscolhas] = useState(new Map<number, EscolhaConferencia>());
  const [compra, setCompra] = useState<number | null>(null);
  const [vinculo, setVinculo] = useState<number | null>(null);
  const [erroArquivo, setErroArquivo] = useState('');
  const [aviso, setAviso] = useState('');

  const erroMapeamento = arquivo ? erroMapeamentoFatura(arquivo.mapeamento, arquivo.totalColunas) : null;
  const linhas = useMemo(() => arquivo && !erroMapeamento ? lerLinhasFatura(arquivo.linhas, arquivo.mapeamento) : [], [arquivo, erroMapeamento]);
  const previa = useMemo(() => compararFatura(linhas, resumo.transacoes, escolhas), [linhas, resumo.transacoes, escolhas]);

  useEffect(() => {
    if (previa.invalidos.length === 0) return;
    setEscolhas((atuais) => {
      const novas = new Map(atuais);
      for (const [indice, escolha] of previa.invalidos) {
        if (novas.get(indice) === escolha) novas.set(indice, { tipo: 'revisar' });
      }
      return novas;
    });
  }, [previa.invalidos]);

  const escolher = (indice: number, escolha?: EscolhaConferencia) => {
    const novas = new Map(escolhas);
    if (escolha) novas.set(indice, escolha);
    else novas.delete(indice);
    setEscolhas(novas);
    onEscolhas(novas.size > 0);
  };

  const limparEscolhas = (mensagem: string) => {
    setAviso(escolhas.size ? mensagem : '');
    setEscolhas(new Map());
    setCompra(null);
    setVinculo(null);
    onEscolhas(false);
  };

  const carregarArquivo = async (file: File) => {
    const leitura = ++leituraAtual.current;
    limparEscolhas('O arquivo mudou e as escolhas manuais foram descartadas.');
    setArquivo(null);
    setErroArquivo('');
    const valido = validarArquivo(file.name, file.size);
    if (!valido.ok) {
      setErroArquivo(valido.erro);
      return;
    }
    try {
      const texto = decodificar(new Uint8Array(await lerArquivoBuffer(file)));
      if (leitura !== leituraAtual.current) return;
      const linhasArquivo = parseCsv(texto, undefined, { exigirAspasFechadas: true });
      if (linhasArquivo.length === 0) {
        setErroArquivo('O arquivo está vazio.');
        return;
      }
      setArquivo({
        nome: file.name,
        linhas: linhasArquivo,
        totalColunas: linhasArquivo.reduce((total, linha) => Math.max(total, linha.length), 0),
        mapeamento: sugerirMapeamentoFatura(linhasArquivo),
      });
    } catch (erro) {
      if (leitura === leituraAtual.current) {
        setErroArquivo(erro instanceof Error ? erro.message : 'Não foi possível ler o arquivo.');
      }
    }
  };

  const trocarMapeamento = (mapeamento: MapeamentoFatura) => {
    if (!arquivo) return;
    limparEscolhas('O mapeamento mudou e as escolhas manuais foram descartadas.');
    setArquivo({ ...arquivo, mapeamento });
  };

  const salvarCompra = (linha: LinhaFaturaCsv, data: string, categoriaId: string): Resultado<void> => {
    let transacaoId = '';
    const resultado = store.aplicar((estado) => {
      const atual = estado.contas.find((conta) => conta.id === cartao.id);
      if (!atual?.cartao || atual.tipo !== 'cartao' || atual.arquivada) return falha('Escolha um cartão ativo com ciclo configurado.');
      const cicloAtual = cicloFatura(atual.cartao, mes);
      if (cicloAtual.inicio !== ciclo.inicio || cicloAtual.fim !== ciclo.fim) return falha('O ciclo do cartão mudou. Confira o CSV novamente.');
      const comparacao = compararFatura(linhas, transacoesDaFatura(estado, atual, mes), escolhas);
      const ausente = comparacao.grupos.ausente.some((item) => item.linha.indice === linha.indice);
      if (!ausente || linha.tipo !== 'despesa') return falha('A linha precisa estar disponível como compra ausente.');
      if (!dataValida(data) || !dataNoCiclo(data, cicloAtual)) return falha('Informe uma data dentro do ciclo da fatura.', 'data');
      const criada = criarTransacao(estado, {
        contaId: atual.id,
        tipo: 'despesa',
        descricao: descricaoCompraFatura(linha),
        valor: linha.valor,
        data,
        categoriaId,
      });
      if (criada.ok) transacaoId = criada.valor.transacoes[criada.valor.transacoes.length - 1].id;
      return criada;
    });
    if (!resultado.ok) return resultado;
    escolher(linha.indice, { tipo: 'vincular', transacaoId });
    setCompra(null);
    return ok(undefined);
  };

  const nomeCategoria = new Map(categorias.map((categoria) => [categoria.id, categoria.nome]));
  const detalheLancamento = (lancamento: LancamentoFatura) => [
    lancamento.descricao || 'Sem descrição',
    formatarData(lancamento.transacao.data),
    rotuloParcela(lancamento.parcela),
    lancamento.transacao.partesCategoria ? 'Categorias divididas' : nomeCategoria.get(lancamento.transacao.categoriaId),
  ].filter(Boolean).join(' · ');

  const renderizarLinha = (item: LinhaComparada) => {
    const { linha, situacao } = item;
    const possuiDataFora = linha.data && !dataNoCiclo(linha.data, ciclo);
    const efeito = linha.tipo === 'receita' ? -linha.valor : linha.valor;
    const rotulo = linha.tipo === 'receita' ? 'Estorno' : rotuloParcela(linha.parcela) || 'Compra';
    return (
      <li key={linha.indice} className="conferencia-fatura__linha" aria-label={`Linha ${linha.indice}`}>
        <p><strong>{linha.descricao || 'Sem descrição'}</strong> · Linha {linha.indice}</p>
        <p>
          {linha.data ? formatarData(linha.data) : 'Data indisponível'} · {rotulo}
          {linha.valor ? <> · <ValorConferencia valor={efeito} /></> : null}
          {possuiDataFora ? ' · Data fora do ciclo' : ''}
        </p>
        {situacao === 'invalida' ? <p>{linha.erro}</p> : null}
        {situacao === 'conferida' ? <p>{item.manual ? 'Vínculo manual' : 'Correspondência automática'} · {detalheLancamento(item.lancamento)}</p> : null}
        {situacao === 'ambigua' ? (
          <>
            <p>{item.repetida ? 'Há linhas idênticas no arquivo.' : 'Há lançamento com o mesmo tipo e valor.'}</p>
            {vinculo === linha.indice && item.candidatos.length > 0 ? (
              <CampoSelect label={`Lançamento para a linha ${linha.indice}`} value="" onChange={(e) => {
                if (!e.target.value) return;
                escolher(linha.indice, { tipo: 'vincular', transacaoId: e.target.value });
                setVinculo(null);
              }}>
                <option value="">Compare a data, a descrição e a parcela</option>
                {item.candidatos.map((lancamento, i) => (
                  <option key={lancamento.transacao.id} value={lancamento.transacao.id}>#{i + 1} · {detalheLancamento(lancamento)}</option>
                ))}
              </CampoSelect>
            ) : null}
          </>
        ) : null}
        <div className="conferencia-fatura__acoes">
          {situacao === 'conferida' && item.manual ? (
            <Botao variante="secundario" onClick={() => escolher(linha.indice, { tipo: 'revisar' })}>Desfazer vínculo</Botao>
          ) : null}
          {situacao === 'ambigua' && item.candidatos.length > 0 ? (
            <Botao variante="secundario" aria-expanded={vinculo === linha.indice} onClick={() => setVinculo(vinculo === linha.indice ? null : linha.indice)}>Vincular lançamento</Botao>
          ) : null}
          {situacao === 'ambigua' ? (
            <Botao variante="secundario" onClick={() => {
              escolher(linha.indice, { tipo: 'ausente' });
              setVinculo(null);
            }}>Marcar como ausente no app</Botao>
          ) : null}
          {situacao === 'ausente' && escolhas.get(linha.indice)?.tipo === 'ausente' ? (
            <Botao variante="secundario" onClick={() => escolher(linha.indice, { tipo: 'revisar' })}>Revisar correspondência</Botao>
          ) : null}
          {situacao === 'ausente' && linha.tipo === 'despesa' && compra !== linha.indice ? (
            <Botao variante="secundario" onClick={() => setCompra(linha.indice)}>Cadastrar compra</Botao>
          ) : null}
          {situacao === 'excluida' ? (
            <Botao variante="secundario" onClick={() => escolher(linha.indice)}>Reincluir linha</Botao>
          ) : (
            <Botao variante="fantasma" onClick={() => {
              if (compra === linha.indice) setCompra(null);
              if (vinculo === linha.indice) setVinculo(null);
              escolher(linha.indice, { tipo: 'excluir' });
            }}>Excluir da conferência</Botao>
          )}
        </div>
        {situacao === 'ausente' && compra === linha.indice ? (
          <FormCompra linha={linha} ciclo={ciclo} categorias={categorias} onSalvar={(data, categoria) => salvarCompra(linha, data, categoria)} onCancelar={() => setCompra(null)} />
        ) : null}
      </li>
    );
  };

  const diferenca = previa.total - resumo.total;
  const pendencias = diferenca !== 0 || previa.grupos.ausente.length > 0 || previa.grupos.ambigua.length > 0
    || previa.grupos.invalida.length > 0 || previa.semVinculo.length > 0;

  return (
    <Cartao titulo="Conferir fatura por CSV" className="conferencia-fatura" acoes={
      <Botao variante="secundario" onClick={onCancelar}>Encerrar conferência</Botao>
    }>
      <div id="conferencia-fatura-csv" role="region" aria-label="Conferência da fatura" className="conferencia-fatura__conteudo">
        <p><strong>{cartao.nome}</strong> · Ciclo de {formatarData(ciclo.inicio)} a {formatarData(ciclo.fim)}</p>
        {avisoContexto ? <Alerta tipo="aviso">O cartão ou ciclo mudou e as escolhas manuais foram descartadas.</Alerta> : null}
        {aviso ? <Alerta tipo="aviso">{aviso}</Alerta> : null}
        <SelecionarArquivoExtrato formato="CSV" nomeArquivo={arquivo?.nome ?? null} carregarArquivo={carregarArquivo} informarErro={setErroArquivo} />
        {erroArquivo ? <Alerta>{erroArquivo}</Alerta> : null}
        {arquivo ? (
          <>
            <CsvMapeamento
              colunas={Array.from({ length: arquivo.totalColunas }, (_, i) => arquivo.mapeamento.csv.temCabecalho ? arquivo.linhas[0][i] ?? '' : '')}
              mapeamento={arquivo.mapeamento.csv}
              onChange={(csv) => trocarMapeamento({ ...arquivo.mapeamento, csv })}
            />
            <div className="conferencia-fatura__campos">
              {arquivo.mapeamento.csv.colValor !== null ? (
                <CampoSelect label="Sinal das compras" value={arquivo.mapeamento.compraPositiva ? 'positivo' : 'negativo'} onChange={(e) => trocarMapeamento({ ...arquivo.mapeamento, compraPositiva: e.target.value === 'positivo' })}>
                  <option value="positivo">Compra positiva, estorno negativo</option>
                  <option value="negativo">Compra negativa, estorno positivo</option>
                </CampoSelect>
              ) : null}
              {([['colNumero', 'Coluna do número da parcela'], ['colTotal', 'Coluna do total de parcelas']] as const).map(([campo, label]) => (
                <CampoSelect key={campo} label={label} value={arquivo.mapeamento[campo] ?? ''} onChange={(e) => trocarMapeamento({ ...arquivo.mapeamento, [campo]: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">Sem coluna</option>
                  {Array.from({ length: arquivo.totalColunas }, (_, i) => (
                    <option key={i} value={i}>{arquivo.mapeamento.csv.temCabecalho && arquivo.linhas[0][i] ? arquivo.linhas[0][i] : `Coluna ${i + 1}`}</option>
                  ))}
                </CampoSelect>
              ))}
            </div>
            {erroMapeamento ? <Alerta>{erroMapeamento}</Alerta> : null}
            {!erroMapeamento && linhas.length === 0 ? <Alerta tipo="aviso">O arquivo não contém linhas de movimentos.</Alerta> : null}
          </>
        ) : null}
        {linhas.length > 0 ? (
          <>
            <dl className="cartoes__fatura-resumo" role="group" aria-label="Totais da conferência">
              <div><dt>Total do CSV</dt><dd><ValorConferencia valor={previa.total} /></dd></div>
              <div><dt>Total no app</dt><dd><ValorConferencia valor={resumo.total} /></dd></div>
              <div><dt>Diferença (CSV menos app)</dt><dd><ValorConferencia valor={diferenca} /></dd></div>
            </dl>
            {GRUPOS.map(([grupo, rotulo]) => (
              <section key={grupo} aria-label={rotulo}>
                <h3>{rotulo} ({previa.grupos[grupo].length})</h3>
                {previa.grupos[grupo].length ? <ul className="conferencia-fatura__lista">{previa.grupos[grupo].map(renderizarLinha)}</ul> : null}
              </section>
            ))}
            <section aria-label="Lançamentos do app sem vínculo">
              <h3>Lançamentos do app sem vínculo ({previa.semVinculo.length})</h3>
              {previa.semVinculo.length ? (
                <ul className="conferencia-fatura__lista">
                  {previa.semVinculo.map(({ lancamento, temCandidato }) => (
                    <li key={lancamento.transacao.id} className="conferencia-fatura__linha">
                      <p>{detalheLancamento(lancamento)} · <ValorConferencia valor={lancamento.tipo === 'despesa' ? lancamento.valor : -lancamento.valor} /></p>
                      <p>{temCandidato ? 'Aguardando revisão' : 'Sem correspondência no CSV'}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
            {resumo.restante > 0 ? <Botao className="conferencia-fatura__pagar" onClick={() => onPagar(pendencias)}>Pagar fatura</Botao> : null}
          </>
        ) : null}
      </div>
    </Cartao>
  );
}

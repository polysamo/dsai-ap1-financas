import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AcoesImportacaoExtrato } from '../components/AcoesImportacaoExtrato';
import { CsvMapeamento } from '../components/CsvMapeamento';
import { CsvPrevia, type LinhaPrevia } from '../components/CsvPrevia';
import { Alerta, Botao, Cartao, CampoSelect, TituloPagina } from '../components/ui';
import { EmptyState } from '../components/EmptyState';
import { SelecionarArquivoExtrato } from '../components/SelecionarArquivoExtrato';
import {
  adivinharMapeamento,
  chaveLinhaCsv,
  decodificar,
  desfazerImportacao,
  detectarSeparador,
  importarTransacoes,
  interpretarLinhaCsv,
  interpretarLinhas,
  marcarDuplicatas,
  marcarRepresentadasPorTransferencia,
  parseCsv,
  sugerirCategoria,
  sugerirTags,
  validarArquivo,
  type CorrecaoCsv,
} from '../domain/csv';
import { hojeISO } from '../domain/date';
import { dataCorte } from '../domain/periodosConciliados';
import { importacaoTemElegiveis } from '../domain/revisaoCategorias';
import { falha, type AppState, type Importacao, type MapeamentoCsv } from '../domain/types';
import { lerArquivoBuffer } from '../lib/download';
import { useEstado, useStore } from '../state/store';
import './ImportarCsvPage.css';

interface Resumo {
  importacaoId: string;
  importadas: number;
  ignoradas: number;
  comErro: number;
}

const ETAPAS = ['Conta', 'Arquivo', 'Mapear colunas', 'Revisar', 'Confirmar'];

export function ImportarCsvPage() {
  const navigate = useNavigate();
  const store = useStore();
  const estado = useEstado();
  const contasAtivas = estado.contas.filter((c) => !c.arquivada);

  const [contaId, setContaId] = useState('');
  const contaEfetiva = contasAtivas.some((c) => c.id === contaId) ? contaId : (contasAtivas[0]?.id ?? '');
  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null);
  const [revisaoArquivo, setRevisaoArquivo] = useState(0);
  const leituraAtual = useRef(0);
  const [linhasCsv, setLinhasCsv] = useState<string[][] | null>(null);
  const [mapeamento, setMapeamento] = useState<MapeamentoCsv | null>(null);
  const [correcoes, setCorrecoes] = useState(new Map<number, CorrecaoCsv>());
  // A seleção padrão é implícita. Somente exclusões e autorizações de uma duplicata são registradas.
  const [selecao, setSelecao] = useState(new Map<number, false | string>());
  const [categoriasEscolhidas, setCategoriasEscolhidas] = useState(new Map<number, string>());
  const [avisoMapeamento, setAvisoMapeamento] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);

  const ultimaImportacao = estado.importacoes[estado.importacoes.length - 1];

  const limparRevisao = () => {
    setCorrecoes(new Map());
    setSelecao(new Map());
    setCategoriasEscolhidas(new Map());
  };

  const reiniciar = () => {
    leituraAtual.current++;
    setNomeArquivo(null);
    setLinhasCsv(null);
    setMapeamento(null);
    setAvisoMapeamento(false);
    limparRevisao();
  };

  const carregarArquivo = async (arquivo: File) => {
    reiniciar();
    const leitura = leituraAtual.current;
    setErro(null);
    setResumo(null);
    const valido = validarArquivo(arquivo.name, arquivo.size);
    if (!valido.ok) {
      setErro(valido.erro);
      return;
    }
    try {
      const texto = decodificar(new Uint8Array(await lerArquivoBuffer(arquivo)));
      if (leitura !== leituraAtual.current) return;
      const linhas = parseCsv(texto, detectarSeparador(texto));
      if (linhas.length === 0) {
        setErro('O arquivo está vazio.');
        return;
      }
      const lembrado = estado.mapeamentosCsv[contaEfetiva];
      const colunas = Math.max(...linhas.map((l) => l.length));
      const aproveitavel = lembrado && [lembrado.colData, lembrado.colDescricao, lembrado.colValor, lembrado.colCredito, lembrado.colDebito].every((c) => c === null || c < colunas);
      setLinhasCsv(linhas);
      setMapeamento(aproveitavel ? lembrado : adivinharMapeamento(linhas));
      setNomeArquivo(arquivo.name);
      setRevisaoArquivo(leitura);
    } catch (e) {
      if (leitura === leituraAtual.current) {
        setErro(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
      }
    }
  };

  const trocarMapeamento = (novo: MapeamentoCsv) => {
    setAvisoMapeamento(correcoes.size > 0);
    setErro(null);
    setMapeamento(novo);
    setCorrecoes(new Map());
    limparConfirmacoesDeDuplicata();
  };

  const limparConfirmacoesDeDuplicata = () => {
    setSelecao((atual) => new Map([...atual].filter(([, escolha]) => escolha === false)));
  };

  const trocarConta = (id: string) => {
    setContaId(id);
    setErro(null);
    limparConfirmacoesDeDuplicata();
  };

  const dadosLinhas = useMemo(
    () => linhasCsv && mapeamento ? interpretarLinhas(linhasCsv, mapeamento, correcoes) : [],
    [linhasCsv, mapeamento, correcoes],
  );
  const duplicadas = useMemo(() => marcarDuplicatas(dadosLinhas, estado, contaEfetiva), [dadosLinhas, estado, contaEfetiva]);
  const representadas = useMemo(() => marcarRepresentadasPorTransferencia(dadosLinhas, estado, contaEfetiva), [dadosLinhas, estado, contaEfetiva]);
  const categoriasAtivas = useMemo(
    () => new Map(estado.categorias.filter((c) => !c.arquivada).map((c) => [c.id, c])),
    [estado.categorias],
  );
  const corte = dataCorte(estado, contaEfetiva);
  const linhas: LinhaPrevia[] = useMemo(() => dadosLinhas.map((linha) => {
    const duplicata = duplicadas.has(linha.indice);
    const escolha = selecao.get(linha.indice);
    const selecionada = !linha.erro && escolha !== false && (!duplicata || escolha === chaveLinhaCsv(linha));
    const manual = categoriasAtivas.get(categoriasEscolhidas.get(linha.indice) ?? '');
    return {
      ...linha,
      duplicata,
      representadaPorTransferencia: representadas.has(linha.indice),
      protegida: Boolean(!linha.erro && linha.data && corte && linha.data <= corte && (!duplicata || selecionada)),
      selecionada,
      categoriaId: linha.erro ? undefined : (manual?.tipo === linha.tipo ? manual.id : sugerirCategoria(estado, linha.descricao, linha.tipo)),
      tags: linha.erro ? [] : sugerirTags(estado, linha.descricao, linha.tipo),
    };
  }), [dadosLinhas, duplicadas, representadas, estado, corte, selecao, categoriasAtivas, categoriasEscolhidas]);

  const selecionarLinha = (linha: LinhaPrevia, selecionada: boolean) => {
    setSelecao((atual) => {
      const nova = new Map(atual);
      const duplicataConfirmada = selecionada && linha.duplicata ? chaveLinhaCsv(linha) : undefined;
      if (!selecionada) nova.set(linha.indice, false);
      else if (duplicataConfirmada !== undefined) nova.set(linha.indice, duplicataConfirmada);
      else nova.delete(linha.indice);
      return nova;
    });
  };

  const alterarCorrecao = (linha: LinhaPrevia, correcao?: CorrecaoCsv) => {
    if (!mapeamento) return;
    const { indice, originais } = linha;
    const revisada = interpretarLinhaCsv(indice, originais, mapeamento.formatoData, correcao);
    setCorrecoes((atuais) => {
      const novas = new Map(atuais);
      if (correcao) novas.set(indice, correcao);
      else novas.delete(indice);
      return novas;
    });
    if (typeof selecao.get(indice) === 'string' && chaveLinhaCsv(revisada) !== chaveLinhaCsv(linha)) {
      setSelecao((atual) => {
        const nova = new Map(atual);
        nova.delete(indice);
        return nova;
      });
    }
    const manual = categoriasEscolhidas.get(indice);
    if (manual && !revisada.erro && categoriasAtivas.get(manual)?.tipo !== revisada.tipo) {
      setCategoriasEscolhidas((atuais) => {
        const novas = new Map(atuais);
        novas.delete(indice);
        return novas;
      });
    }
    setAvisoMapeamento(false);
    setErro(null);
  };

  const chavePrevia = JSON.stringify([revisaoArquivo, mapeamento]);

  const aImportar = linhas.filter((l) => l.selecionada);
  const comErro = linhas.filter((l) => l.erro).length;
  const ignoradas = linhas.length - aImportar.length - comErro;

  const criarLote = (s: AppState) => {
    if (!mapeamento) return falha('Confira o mapeamento do arquivo.');
    const itens = aImportar.map((l) => ({ data: l.data!, descricao: l.descricao, valor: l.valor, tipo: l.tipo, categoriaId: l.categoriaId ?? '', tags: l.tags }));
    return importarTransacoes(s, contaEfetiva, itens, mapeamento, hojeISO());
  };

  const mostrarResumo = (importacao: Importacao) => {
    setResumo({ importacaoId: importacao.id, importadas: importacao.transacaoIds.length, ignoradas, comErro });
    reiniciar();
  };

  const desfazer = (id: string) => {
    const r = store.aplicar((s) => desfazerImportacao(s, id));
    if (!r.ok) return setErro(r.erro);
    setErro(null);
    setResumo(null);
  };

  return (
    <div>
      <TituloPagina>Importar CSV</TituloPagina>
      <div className="importar-pagina">
        <ol className="importar-etapas" aria-label="Etapas da importação">
          {ETAPAS.map((nome, i) => {
            const atual = resumo ? 4 : linhasCsv ? 3 : contasAtivas.length === 0 ? 0 : 1;
            return (
              <li key={nome} className={`importar-etapa${i < atual ? ' importar-etapa--feita' : ''}${i === atual ? ' importar-etapa--atual' : ''}`} aria-current={i === atual ? 'step' : undefined}>
                <span className="importar-etapa__num">{i < atual ? '✓' : i + 1}</span>
                <span className="importar-etapa__nome">{nome}</span>
              </li>
            );
          })}
        </ol>
        {erro ? <Alerta>{erro}</Alerta> : null}

        {resumo ? (
          <Alerta tipo="sucesso">
            <span className="importar-resumo">
              <span data-testid="resumo">
                Importação concluída: {resumo.importadas} importadas, {resumo.ignoradas} ignoradas, {resumo.comErro} com erro.
              </span>
              <Botao variante="secundario" onClick={() => desfazer(resumo.importacaoId)}>
                Desfazer importação
              </Botao>
              {importacaoTemElegiveis(estado, resumo.importacaoId) ? (
                <Botao variante="secundario" onClick={() => navigate(`/revisar-categorias?lote=${resumo.importacaoId}`)}>
                  Revisar categorias importadas
                </Botao>
              ) : null}
            </span>
          </Alerta>
        ) : null}

        {contasAtivas.length === 0 ? (
          <EmptyState titulo="Nenhuma conta para receber a importação" descricao="As transações importadas precisam de uma conta de destino." acaoRotulo="Criar uma conta" onAcao={() => navigate('/contas?novo=1')} />
        ) : (
          <Cartao titulo="1. Escolha o arquivo e a conta">
            <div className="importar-escolha">
              <CampoSelect label="Conta de destino" value={contaEfetiva} onChange={(e) => trocarConta(e.target.value)}>
                {contasAtivas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </CampoSelect>
              <SelecionarArquivoExtrato formato="CSV" nomeArquivo={nomeArquivo} carregarArquivo={carregarArquivo} informarErro={setErro} />
            </div>
          </Cartao>
        )}

        {linhasCsv && mapeamento ? (
          <>
            <Cartao titulo="2. Mapeie as colunas">
              <CsvMapeamento colunas={linhasCsv[0].map((c, i) => (mapeamento.temCabecalho ? c : `${i + 1}`))} mapeamento={mapeamento} onChange={trocarMapeamento} />
            </Cartao>
            <Cartao
              titulo="3. Revise e confirme"
              acoes={
                <span className="importar-contadores" aria-live="polite" data-testid="contadores">
                  {aImportar.length} a importar · {ignoradas} ignoradas · {comErro} com erro
                </span>
              }
            >
              {avisoMapeamento ? <Alerta tipo="aviso">O mapeamento mudou e as correções da prévia foram descartadas.</Alerta> : null}
              {linhas.length === 0 ? (
                <p className="importar-vazio">Nenhuma linha de dados no arquivo.</p>
              ) : (
                <CsvPrevia
                  key={chavePrevia}
                  linhas={linhas}
                  categorias={estado.categorias}
                  formatoData={mapeamento.formatoData}
                  onSelecionar={selecionarLinha}
                  onCategoria={(i, c) => setCategoriasEscolhidas((atuais) => new Map(atuais).set(i, c))}
                  onCorrigir={alterarCorrecao}
                />
              )}
              <AcoesImportacaoExtrato
                key={JSON.stringify([chavePrevia, contaEfetiva])}
                revisaoLinhas={correcoes}
                className="importar-acoes"
                contaId={contaEfetiva}
                linhas={linhas}
                criarLote={criarLote}
                informarErro={setErro}
                onImportado={mostrarResumo}
                onCancelar={reiniciar}
              />
            </Cartao>
          </>
        ) : null}

        {!resumo && !linhasCsv && ultimaImportacao ? (
          <Cartao titulo="Última importação">
            <div className="importar-ultima">
              <span>
                {ultimaImportacao.transacaoIds.length} transações em {ultimaImportacao.data.split('-').reverse().join('/')}.
              </span>
              <Botao variante="secundario" onClick={() => desfazer(ultimaImportacao.id)}>
                Desfazer importação
              </Botao>
              {importacaoTemElegiveis(estado, ultimaImportacao.id) ? (
                <Botao variante="secundario" onClick={() => navigate(`/revisar-categorias?lote=${ultimaImportacao.id}`)}>
                  Revisar categorias importadas
                </Botao>
              ) : null}
            </div>
          </Cartao>
        ) : null}
      </div>
    </div>
  );
}

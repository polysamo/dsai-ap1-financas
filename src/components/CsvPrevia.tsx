import { useId, useRef, useState } from 'react';
import type { CorrecaoCsv, LinhaCsv } from '../domain/csv';
import { formatarData } from '../domain/date';
import { formatarMoeda } from '../domain/money';
import { formatarTags } from '../domain/tags';
import { DESCRICAO_MAX } from '../domain/transacoes';
import type { Categoria, FormatoData } from '../domain/types';
import { OpcoesCategorias } from './OpcoesCategorias';
import { Botao, CampoTexto } from './ui';
import './CsvPrevia.css';

export interface LinhaPrevia extends LinhaCsv {
  duplicata: boolean;
  /** Já representada por uma transferência reconhecida. */
  representadaPorTransferencia?: boolean;
  protegida?: boolean;
  selecionada: boolean;
  categoriaId?: string;
  /** Tags da regra que casou com a linha. */
  tags: string[];
}

interface AcoesLinha {
  categorias: Categoria[];
  formatoData: FormatoData;
  onSelecionar: (linha: LinhaPrevia, selecionada: boolean) => void;
  onCategoria: (indice: number, categoriaId: string) => void;
  onCorrigir: (linha: LinhaPrevia, correcao?: CorrecaoCsv) => void;
}

interface Props extends AcoesLinha {
  linhas: LinhaPrevia[];
}

function EditorLinhaCsv({ linha, formatoData, id, onAplicar, onFechar }: {
  linha: LinhaPrevia;
  formatoData: FormatoData;
  id: string;
  onAplicar: (correcao: CorrecaoCsv) => void;
  onFechar: () => void;
}) {
  const { originais, correcao } = linha;
  const iniciais = {
    data: correcao?.data ?? originais.data,
    descricao: correcao?.descricao ?? linha.descricao,
    valor: linha.valorParaEdicao,
  };
  const [campos, setCampos] = useState(iniciais);
  const original = (valor: string) => valor.trim() ? valor : '(vazio)';

  return (
    <form
      id={id}
      aria-label={`Corrigir linha ${linha.indice}`}
      className="csv-previa-editor"
      onSubmit={(evento) => {
        evento.preventDefault();
        const alterados: CorrecaoCsv = {};
        for (const campo of ['data', 'descricao', 'valor'] as const) {
          if (campos[campo] !== iniciais[campo]) alterados[campo] = campos[campo];
        }
        if (Object.keys(alterados).length) onAplicar({ ...correcao, ...alterados });
        onFechar();
      }}
    >
      <div>
        <p className="csv-previa-originais-titulo">Dados do arquivo</p>
        <dl className="csv-previa-originais">
          <div><dt>Data</dt><dd>{original(originais.data)}</dd></div>
          <div><dt>Descrição</dt><dd>{original(originais.descricao)}</dd></div>
          {'valor' in originais ? (
            <div><dt>Valor</dt><dd>{original(originais.valor)}</dd></div>
          ) : (
            <>
              <div><dt>Crédito</dt><dd>{original(originais.credito)}</dd></div>
              <div><dt>Débito</dt><dd>{original(originais.debito)}</dd></div>
            </>
          )}
        </dl>
      </div>
      <div className="csv-previa-campos">
        <CampoTexto autoFocus label="Data" dica={`Formato ${formatoData}`} value={campos.data} onChange={(e) => setCampos({ ...campos, data: e.target.value })} />
        <CampoTexto label="Descrição" dica={`Opcional, até ${DESCRICAO_MAX} caracteres`} value={campos.descricao} onChange={(e) => setCampos({ ...campos, descricao: e.target.value })} />
        <CampoTexto label="Valor" dica="Use sinal de menos para despesas" value={campos.valor} onChange={(e) => setCampos({ ...campos, valor: e.target.value })} />
      </div>
      <div className="csv-previa-acoes">
        <Botao type="submit" tamanho="pequeno">Aplicar correção</Botao>
        <Botao variante="secundario" tamanho="pequeno" onClick={onFechar}>Cancelar edição</Botao>
      </div>
    </form>
  );
}

function CsvPreviaLinha({ linha: l, categorias, formatoData, onSelecionar, onCategoria, onCorrigir }: AcoesLinha & { linha: LinhaPrevia }) {
  const [editando, setEditando] = useState(false);
  const acoesLinha = useRef<HTMLDivElement>(null);
  const idEditor = useId();
  const fecharEditor = () => {
    setEditando(false);
    acoesLinha.current?.querySelector('button')?.focus();
  };
  const estado = l.erro
    ? `Erro: ${l.erro}`
    : l.representadaPorTransferencia
      ? 'Já representada por transferência'
      : l.protegida
        ? 'Período protegido'
        : l.duplicata ? 'Possível duplicata' : 'Pronta';
  const aviso = l.protegida || l.duplicata;
  const cor = l.erro ? 'csv-previa-estado--erro' : aviso ? 'csv-previa-estado--aviso' : 'csv-previa-estado--pronta';
  const classeLinha = l.erro ? ' csv-previa-linha--erro' : aviso ? ' csv-previa-linha--aviso' : '';
  const rotulo = `linha ${l.indice}`;
  return (
    <li className={`csv-previa-linha${classeLinha}`}>
      <input
        type="checkbox"
        aria-label={`Importar ${rotulo}`}
        checked={l.selecionada}
        disabled={Boolean(l.erro)}
        onChange={(e) => onSelecionar(l, e.target.checked)}
        className="csv-previa-marca"
      />
      <div className="csv-previa-info">
        <p className="csv-previa-descricao">{l.descricao || '(sem descrição)'}</p>
        <p className="csv-previa-detalhe">
          {l.data ? formatarData(l.data) : 'sem data'} · {l.erro ? '—' : `${l.tipo === 'receita' ? 'Receita' : 'Despesa'} ${formatarMoeda(l.valor)}`}
        </p>
        <p className={`csv-previa-estado ${cor}`} data-testid={`estado-linha-${l.indice}`} aria-live="polite">
          {estado}
        </p>
        {l.protegida && (l.duplicata || l.representadaPorTransferencia) ? (
          <p className={`csv-previa-estado ${cor}`}>{l.representadaPorTransferencia ? 'Período protegido' : 'Possível duplicata'}</p>
        ) : null}
        {l.tags.length > 0 ? (
          <p className="csv-previa-detalhe" data-testid={`tags-linha-${l.indice}`}>
            Tags: {formatarTags(l.tags)}
          </p>
        ) : null}
      </div>
      <div className="csv-previa-controles">
        {!l.erro ? (
          <select
            aria-label={`Categoria da ${rotulo}`}
            value={l.categoriaId ?? ''}
            onChange={(e) => onCategoria(l.indice, e.target.value)}
            className="csv-previa-categoria"
          >
            <OpcoesCategorias categorias={categorias} tipo={l.tipo} />
          </select>
        ) : null}
        <div className="csv-previa-acoes" ref={acoesLinha}>
          <Botao
            variante="secundario"
            tamanho="pequeno"
            aria-label={`Editar ${rotulo}`}
            aria-expanded={editando}
            aria-controls={editando ? idEditor : undefined}
            onClick={() => setEditando(!editando)}
          >
            Editar
          </Botao>
          {l.correcao ? (
            <Botao
              variante="secundario"
              tamanho="pequeno"
              aria-label={`Desfazer correção da ${rotulo}`}
              onClick={() => {
                onCorrigir(l);
                fecharEditor();
              }}
            >
              Desfazer correção
            </Botao>
          ) : null}
        </div>
      </div>
      {editando ? (
        <EditorLinhaCsv id={idEditor} linha={l} formatoData={formatoData} onAplicar={(correcao) => onCorrigir(l, correcao)} onFechar={fecharEditor} />
      ) : null}
    </li>
  );
}

export function CsvPrevia({ linhas, ...acoes }: Props) {
  return (
    <ul className="csv-previa" aria-label="Prévia da importação">
      {linhas.map((linha) => <CsvPreviaLinha key={linha.indice} linha={linha} {...acoes} />)}
    </ul>
  );
}

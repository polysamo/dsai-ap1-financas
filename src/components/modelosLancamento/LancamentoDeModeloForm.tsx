import { useState, type FormEvent } from 'react';
import { DESCRICAO_MAX, type DadosTransacao } from '../../domain/transacoes';
import { prepararModelo } from '../../domain/modelosLancamento';
import { parseValor, valorParaCampo } from '../../domain/money';
import { formatarTags, parseTags, TAG_TAMANHO_MAX, TAGS_MAX } from '../../domain/tags';
import type { AppState, DataISO, ModeloLancamento, Resultado, TipoMovimento } from '../../domain/types';
import { Alerta, Botao, CampoSelect, CampoTexto } from '../ui';
import { OpcoesCategorias } from '../OpcoesCategorias';
import './modelosLancamento.css';

type Erros = Partial<Record<'contaId' | 'categoriaId' | 'valor' | 'data' | 'descricao' | 'tags' | 'geral', string>>;

interface Props {
  estado: AppState;
  modelo: ModeloLancamento;
  hoje: DataISO;
  onConfirmar: (dados: DadosTransacao) => Resultado<void>;
  onCancelar: () => void;
}

/**
 * Prévia editável de um modelo: abre com a data local de hoje e permite ajustar
 * os dados deste lançamento sem alterar o modelo. Não grava nada por si só.
 */
export function LancamentoDeModeloForm({ estado, modelo, hoje, onConfirmar, onCancelar }: Props) {
  const [inicial] = useState(() => prepararModelo(estado, modelo, hoje));
  const [tipo, setTipo] = useState<TipoMovimento>(inicial.tipo);
  const [contaId, setContaId] = useState(inicial.contaId);
  const [categoriaId, setCategoriaId] = useState(inicial.categoriaId);
  const [valor, setValor] = useState(inicial.valor !== null ? valorParaCampo(inicial.valor) : '');
  const [data, setData] = useState(inicial.data);
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [tags, setTags] = useState(formatarTags(inicial.tags));
  const [avisoConta, setAvisoConta] = useState(inicial.contaAviso);
  const [avisoCategoria, setAvisoCategoria] = useState(inicial.categoriaAviso);
  const [erros, setErros] = useState<Erros>({});

  const contasDisponiveis = estado.contas.filter((c) => !c.arquivada);

  const trocarTipo = (novo: TipoMovimento) => {
    setTipo(novo);
    setCategoriaId('');
    setAvisoCategoria(null);
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const centavos = parseValor(valor);
    if (centavos === null || centavos <= 0) {
      setErros({ valor: 'Informe um valor válido, como 49,90.' });
      return;
    }
    const r = onConfirmar({
      contaId,
      categoriaId,
      tipo,
      valor: centavos,
      data,
      descricao,
      tags: parseTags(tags),
    });
    if (!r.ok) {
      const campo = r.campo as keyof Erros | undefined;
      setErros(campo ? { [campo]: r.erro } : { geral: r.erro });
    }
  };

  return (
    <form onSubmit={enviar} noValidate aria-label={`Lançamento do modelo ${modelo.nome}`} className="modelo-form">
      {avisoConta ? (
        <div className="modelo-form__largo">
          <Alerta tipo="aviso">{avisoConta}</Alerta>
        </div>
      ) : null}
      {avisoCategoria ? (
        <div className="modelo-form__largo">
          <Alerta tipo="aviso">{avisoCategoria}</Alerta>
        </div>
      ) : null}
      <CampoSelect label="Tipo" value={tipo} onChange={(e) => trocarTipo(e.target.value as TipoMovimento)}>
        <option value="despesa">Despesa</option>
        <option value="receita">Receita</option>
      </CampoSelect>
      <CampoSelect
        label="Conta"
        value={contaId}
        onChange={(e) => {
          setContaId(e.target.value);
          setAvisoConta(null);
        }}
        erro={erros.contaId}
      >
        <option value="">Selecione…</option>
        {contasDisponiveis.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelect>
      <CampoSelect
        label="Categoria"
        value={categoriaId}
        onChange={(e) => {
          setCategoriaId(e.target.value);
          setAvisoCategoria(null);
        }}
        erro={erros.categoriaId}
      >
        <option value="">Selecione…</option>
        <OpcoesCategorias categorias={estado.categorias} tipo={tipo} />
      </CampoSelect>
      <CampoTexto
        label="Valor"
        value={valor}
        onChange={(e) => {
          setValor(e.target.value);
          setErros((atual) => ({ ...atual, valor: undefined }));
        }}
        erro={erros.valor}
        dica={inicial.valor === null ? 'Este modelo não guarda valor; informe o valor deste lançamento.' : undefined}
        inputMode="decimal"
        placeholder="0,00"
      />
      <CampoTexto label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erros.data} />
      <CampoTexto
        label="Descrição"
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
        erro={erros.descricao}
        maxLength={DESCRICAO_MAX}
        autoComplete="off"
      />
      <CampoTexto
        label="Tags"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        erro={erros.tags}
        dica={`Opcional, separadas por vírgula (até ${TAGS_MAX}, ${TAG_TAMANHO_MAX} caracteres cada).`}
        autoComplete="off"
      />
      {erros.geral ? (
        <div className="modelo-form__largo">
          <Alerta>{erros.geral}</Alerta>
        </div>
      ) : null}
      <div className="modelo-form__acoes">
        <Botao type="submit">Lançar</Botao>
        <Botao variante="secundario" onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

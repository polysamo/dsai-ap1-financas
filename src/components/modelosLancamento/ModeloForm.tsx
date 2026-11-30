import { useState, type FormEvent } from 'react';
import { DESCRICAO_MAX } from '../../domain/transacoes';
import { NOME_MODELO_MAX, type DadosModelo } from '../../domain/modelosLancamento';
import { parseValor, valorParaCampo } from '../../domain/money';
import { formatarTags, parseTags, TAG_TAMANHO_MAX, TAGS_MAX } from '../../domain/tags';
import type { AppState, Resultado, TipoMovimento } from '../../domain/types';
import { Alerta, Botao, CampoSelect, CampoTexto } from '../ui';
import { OpcoesCategorias } from '../OpcoesCategorias';
import './modelosLancamento.css';

type Erros = Partial<Record<'nome' | 'contaId' | 'categoriaId' | 'valor' | 'descricao' | 'tags' | 'geral', string>>;

interface Props {
  estado: AppState;
  inicial: DadosModelo;
  ariaLabel: string;
  rotuloSalvar: string;
  onSalvar: (dados: DadosModelo) => Resultado<void>;
  onCancelar: () => void;
}

/** Formulário de criação ou edição de um modelo; não grava transações. */
export function ModeloForm({ estado, inicial, ariaLabel, rotuloSalvar, onSalvar, onCancelar }: Props) {
  const [nome, setNome] = useState(inicial.nome);
  const [tipo, setTipo] = useState<TipoMovimento>(inicial.tipo);
  const [contaId, setContaId] = useState(inicial.contaId);
  const [categoriaId, setCategoriaId] = useState(inicial.categoriaId);
  const [valor, setValor] = useState(inicial.valor !== undefined ? valorParaCampo(inicial.valor) : '');
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [tags, setTags] = useState(formatarTags(inicial.tags));
  const [erros, setErros] = useState<Erros>({});

  const contasDisponiveis = estado.contas.filter((c) => !c.arquivada || c.id === inicial.contaId);

  const trocarTipo = (novo: TipoMovimento) => {
    setTipo(novo);
    setCategoriaId('');
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const textoValor = valor.trim();
    const centavos = textoValor === '' ? undefined : parseValor(textoValor);
    if (textoValor !== '' && (centavos === null || centavos === undefined || centavos <= 0)) {
      setErros({ valor: 'Informe um valor válido, como 49,90.' });
      return;
    }
    const r = onSalvar({
      nome,
      descricao,
      tipo,
      contaId,
      categoriaId,
      tags: parseTags(tags),
      ...(centavos !== null && centavos !== undefined ? { valor: centavos } : {}),
    });
    if (!r.ok) {
      const campo = r.campo as keyof Erros | undefined;
      setErros(campo ? { [campo]: r.erro } : { geral: r.erro });
    }
  };

  return (
    <form onSubmit={enviar} noValidate aria-label={ariaLabel} className="modelo-form">
      <CampoTexto
        label="Nome do modelo"
        value={nome}
        onChange={(e) => {
          setNome(e.target.value);
          setErros((atual) => ({ ...atual, nome: undefined }));
        }}
        erro={erros.nome}
        maxLength={NOME_MODELO_MAX}
        autoComplete="off"
      />
      <CampoSelect label="Tipo" value={tipo} onChange={(e) => trocarTipo(e.target.value as TipoMovimento)}>
        <option value="despesa">Despesa</option>
        <option value="receita">Receita</option>
      </CampoSelect>
      <CampoSelect label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)} erro={erros.contaId}>
        <option value="">Selecione…</option>
        {contasDisponiveis.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
            {c.arquivada ? ' (arquivada)' : ''}
          </option>
        ))}
      </CampoSelect>
      <CampoSelect label="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} erro={erros.categoriaId}>
        <option value="">Selecione…</option>
        <OpcoesCategorias categorias={estado.categorias} tipo={tipo} manterId={tipo === inicial.tipo ? inicial.categoriaId : undefined} />
      </CampoSelect>
      <CampoTexto
        label="Valor"
        value={valor}
        onChange={(e) => {
          setValor(e.target.value);
          setErros((atual) => ({ ...atual, valor: undefined }));
        }}
        erro={erros.valor}
        dica="Opcional. Deixe em branco para informar o valor a cada uso."
        inputMode="decimal"
        placeholder="0,00"
      />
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
        <Botao type="submit">{rotuloSalvar}</Botao>
        <Botao variante="secundario" onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

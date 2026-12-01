import { useRef, useState, type FormEvent } from 'react';
import { OpcoesCategorias } from './OpcoesCategorias';
import { Link } from 'react-router-dom';
import { partesPorCategoria, podeDividirDespesa } from '../domain/categoriasDaTransacao';
import { hojeISO } from '../domain/date';
import { formatarMoeda, parseValor, valorParaCampo } from '../domain/money';
import { formatarTags, parseTags, TAG_TAMANHO_MAX, TAGS_MAX } from '../domain/tags';
import type { DadosTransacao } from '../domain/transacoes';
import type { AppState, Resultado, TipoMovimento, Transacao } from '../domain/types';
import { Alerta, Botao, CampoSelect, CampoTexto } from './ui';
import './TransacaoForm.css';

interface Props {
  estado: AppState;
  inicial?: Transacao;
  onSalvar: (dados: DadosTransacao) => Resultado<void>;
  onCancelar: () => void;
}

type Erros = Partial<Record<string, string>>;

interface ParteDoFormulario {
  chave: number;
  categoriaId: string;
  valor: string;
}

export function TransacaoForm({ estado, inicial, onSalvar, onCancelar }: Props) {
  const contasDisponiveis = estado.contas.filter((c) => !c.arquivada || c.id === inicial?.contaId);
  const [tipo, setTipo] = useState<TipoMovimento>(inicial?.tipo ?? 'despesa');
  const [contaId, setContaId] = useState(inicial?.contaId ?? contasDisponiveis[0]?.id ?? '');
  const [categoriaId, setCategoriaId] = useState(inicial?.categoriaId ?? '');
  const [valor, setValor] = useState(inicial ? valorParaCampo(inicial.valor) : '');
  const [data, setData] = useState(inicial?.data ?? hojeISO());
  const [descricao, setDescricao] = useState(inicial?.descricao ?? '');
  const [tags, setTags] = useState(formatarTags(inicial?.tags));
  const [erros, setErros] = useState<Erros>({});
  const [partes, setPartes] = useState<ParteDoFormulario[] | null>(() =>
    inicial?.partesCategoria?.map(({ categoriaId, valor }, chave) => ({ chave, categoriaId, valor: valorParaCampo(valor) })) ?? null,
  );
  const proximaChave = useRef(inicial?.partesCategoria?.length ?? 0);
  const categoriasAnteriores = new Set(inicial ? partesPorCategoria(inicial).map((parte) => parte.categoriaId) : []);
  const total = parseValor(valor);
  const partesEmCentavos = partes?.map((parte) => ({ categoriaId: parte.categoriaId, valor: parseValor(parte.valor) ?? 0 }));
  const soma = partesEmCentavos?.reduce((acumulado, parte) => acumulado + parte.valor, 0) ?? 0;
  const diferenca = total === null ? null : total - soma;

  if (contasDisponiveis.length === 0) {
    return (
      <Alerta tipo="aviso">
        Você precisa de ao menos uma conta ativa para registrar transações.{' '}
        <Link to="/contas" className="transacao-form__link">
          Criar uma conta
        </Link>
      </Alerta>
    );
  }

  const trocarTipo = (novo: TipoMovimento) => {
    setTipo(novo);
    setCategoriaId('');
    setErros({});
  };

  const novaParte = (categoriaId = '', valor = ''): ParteDoFormulario => ({ chave: proximaChave.current++, categoriaId, valor });

  const atualizarParte = (chave: number, campos: Partial<Pick<ParteDoFormulario, 'categoriaId' | 'valor'>>) => {
    setPartes(partes?.map((parte) => parte.chave === chave ? { ...parte, ...campos } : parte) ?? null);
    setErros({});
  };

  const voltarCategoriaUnica = () => {
    setCategoriaId(partes?.[0]?.categoriaId ?? '');
    setPartes(null);
    setErros({});
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (total === null) {
      setErros({ valor: 'Informe um valor válido, como 49,90.' });
      return;
    }
    const r = onSalvar({
      contaId, categoriaId, tipo, valor: total, data, descricao, tags: parseTags(tags),
      ...(partesEmCentavos ? { partesCategoria: partesEmCentavos } : {}),
    });
    if (!r.ok) setErros(r.campo ? { [r.campo]: r.erro } : { geral: r.erro });
  };

  return (
    <form onSubmit={enviar} noValidate aria-label={inicial ? 'Editar transação' : 'Nova transação'} className="transacao-form">
      <CampoSelect label="Tipo" value={tipo} onChange={(e) => trocarTipo(e.target.value as TipoMovimento)} disabled={partes !== null}
        dica={partes ? 'Para trocar o tipo, volte à categoria única.' : undefined}>
        <option value="despesa">Despesa</option>
        <option value="receita">Receita</option>
      </CampoSelect>
      <CampoSelect label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)} erro={erros.contaId}>
        {contasDisponiveis.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </CampoSelect>
      {partes === null ? (
        <CampoSelect label="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} erro={erros.categoriaId}>
          <option value="">Selecione…</option>
          <OpcoesCategorias categorias={estado.categorias} tipo={tipo} manterIds={categoriasAnteriores} />
        </CampoSelect>
      ) : null}
      <CampoTexto label="Valor" value={valor} onChange={(e) => setValor(e.target.value)} erro={erros.valor} inputMode="decimal" placeholder="0,00" />
      <CampoTexto label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} erro={erros.data} />
      <CampoTexto label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} erro={erros.descricao} maxLength={140} autoComplete="off" />
      <CampoTexto
        label="Tags"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        erro={erros.tags}
        dica={`Opcional, separadas por vírgula (até ${TAGS_MAX}, ${TAG_TAMANHO_MAX} caracteres cada).`}
        autoComplete="off"
      />
      {partes ? (
        <fieldset className="transacao-form__largo transacao-form__divisao">
          <legend>Divisão entre categorias</legend>
          {partes.map((parte, i) => (
            <div className="transacao-form__parte" key={parte.chave}>
              <CampoSelect label={`Categoria da parte ${i + 1}`} value={parte.categoriaId} erro={erros[`categoriaParte-${i}`]}
                onChange={(e) => atualizarParte(parte.chave, { categoriaId: e.target.value })}>
                <option value="">Selecione…</option>
                <OpcoesCategorias categorias={estado.categorias} tipo="despesa" manterIds={categoriasAnteriores} nomesCompletos />
              </CampoSelect>
              <CampoTexto label={`Valor da parte ${i + 1}`} value={parte.valor} erro={erros[`valorParte-${i}`]}
                onChange={(e) => atualizarParte(parte.chave, { valor: e.target.value })} inputMode="decimal" placeholder="0,00" />
              <Botao variante="secundario" tamanho="pequeno" disabled={partes.length === 1} aria-label={`Remover parte ${i + 1}`}
                onClick={() => { setPartes(partes.filter((item) => item.chave !== parte.chave)); setErros({}); }}>
                Remover
              </Botao>
            </div>
          ))}
          <div className="transacao-form__acoes">
            <Botao variante="secundario" onClick={() => setPartes([...partes, novaParte()])}>Adicionar parte</Botao>
            <Botao variante="secundario" onClick={voltarCategoriaUnica}>Voltar à categoria única</Botao>
          </div>
          <p className="transacao-form__totais" role="status">
            Total da compra {total === null ? '—' : formatarMoeda(total)} · Soma das partes {formatarMoeda(soma)}
            {diferenca === null ? null : diferenca > 0 ? ` · Falta distribuir ${formatarMoeda(diferenca)}`
              : diferenca < 0 ? ` · Acima do total em ${formatarMoeda(-diferenca)}` : ' · Restante a distribuir R$ 0,00'}
          </p>
          {erros.partesCategoria ? <Alerta>{erros.partesCategoria}</Alerta> : null}
        </fieldset>
      ) : podeDividirDespesa(estado, tipo, inicial) ? (
        <div className="transacao-form__largo">
          <Botao variante="secundario" onClick={() => { setPartes([novaParte(categoriaId, valor), novaParte()]); setErros({}); }}>
            Dividir entre categorias
          </Botao>
        </div>
      ) : null}
      {erros.geral ? (
        <div className="transacao-form__largo">
          <Alerta>{erros.geral}</Alerta>
        </div>
      ) : null}
      <div className="transacao-form__acoes">
        <Botao type="submit">{inicial ? 'Salvar alterações' : 'Adicionar transação'}</Botao>
        <Botao variante="secundario" onClick={onCancelar}>
          Cancelar
        </Botao>
      </div>
    </form>
  );
}

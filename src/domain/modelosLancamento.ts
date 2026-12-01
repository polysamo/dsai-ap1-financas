import { novoId, proximoTempo } from './id';
import { nomeCompleto } from './subcategorias';
import { validarTags } from './tags';
import { DESCRICAO_MAX, normalizarTexto } from './transacoes';
import {
  falha,
  ok,
  type AppState,
  type Centavos,
  type DataISO,
  type ModeloLancamento,
  type Resultado,
  type TipoMovimento,
} from './types';

export const NOME_MODELO_MAX = 60;

export interface DadosModelo {
  nome: string;
  descricao: string;
  tipo: TipoMovimento;
  contaId: string;
  categoriaId: string;
  tags?: string[];
  /** Ausente quando o modelo deixa o valor para ser informado a cada uso. */
  valor?: Centavos;
}

/** Nome com espaços internos colapsados, mas preservando maiúsculas e acentos. */
function limparNome(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

/** Nomes vazios ou repetidos são recusados; a comparação ignora maiúsculas, acentos e espaços extras. */
export function validarNomeModelo(modelos: ModeloLancamento[], nome: string, ignorarId?: string): Resultado<string> {
  const limpo = limparNome(nome);
  if (!limpo) return falha('Informe o nome do modelo.', 'nome');
  if (limpo.length > NOME_MODELO_MAX) return falha(`O nome do modelo deve ter no máximo ${NOME_MODELO_MAX} caracteres.`, 'nome');
  const alvo = normalizarTexto(limpo);
  if (modelos.some((m) => m.id !== ignorarId && normalizarTexto(m.nome) === alvo)) {
    return falha('Já existe um modelo com esse nome.', 'nome');
  }
  return ok(limpo);
}

function validarDadosModelo(estado: AppState, dados: DadosModelo, ignorarId?: string): Resultado<DadosModelo> {
  const nome = validarNomeModelo(estado.modelosLancamento ?? [], dados.nome, ignorarId);
  if (!nome.ok) return nome;

  const conta = estado.contas.find((c) => c.id === dados.contaId);
  if (!conta) return falha('Selecione uma conta.', 'contaId');
  if (conta.arquivada) return falha('Esta conta está arquivada.', 'contaId');

  const categoria = estado.categorias.find((c) => c.id === dados.categoriaId);
  if (!categoria) return falha('Selecione uma categoria.', 'categoriaId');
  if (categoria.arquivada) return falha('Esta categoria está arquivada.', 'categoriaId');
  if (categoria.tipo !== dados.tipo) return falha(`A categoria deve ser de ${dados.tipo}.`, 'categoriaId');

  const descricao = dados.descricao.trim();
  if (descricao.length > DESCRICAO_MAX) return falha(`A descrição deve ter no máximo ${DESCRICAO_MAX} caracteres.`, 'descricao');

  if (dados.valor !== undefined && (!Number.isInteger(dados.valor) || dados.valor <= 0)) {
    return falha('O valor deve ser maior que zero.', 'valor');
  }

  const tags = validarTags(dados.tags);
  if (!tags.ok) return tags;

  return ok({
    nome: nome.valor,
    descricao,
    tipo: dados.tipo,
    contaId: dados.contaId,
    categoriaId: dados.categoriaId,
    ...(tags.valor.length > 0 ? { tags: tags.valor } : {}),
    ...(dados.valor !== undefined ? { valor: dados.valor } : {}),
  });
}

export function criarModelo(estado: AppState, dados: DadosModelo): Resultado<AppState> {
  const v = validarDadosModelo(estado, dados);
  if (!v.ok) return v;
  const modelo: ModeloLancamento = { ...v.valor, id: novoId(), criadoEm: proximoTempo() };
  return ok({ ...estado, modelosLancamento: [...(estado.modelosLancamento ?? []), modelo] });
}

export function editarModelo(estado: AppState, id: string, dados: DadosModelo): Resultado<AppState> {
  const atual = (estado.modelosLancamento ?? []).find((m) => m.id === id);
  if (!atual) return falha('Modelo não encontrado.');
  const v = validarDadosModelo(estado, dados, id);
  if (!v.ok) return v;
  return ok({
    ...estado,
    // Substitui os dados em vez de mesclar, para que limpar o valor ou as tags realmente remova o campo.
    modelosLancamento: (estado.modelosLancamento ?? []).map((m) => (m.id === id ? { id: m.id, criadoEm: m.criadoEm, ...v.valor } : m)),
  });
}

export function renomearModelo(estado: AppState, id: string, nomeNovo: string): Resultado<AppState> {
  const atual = (estado.modelosLancamento ?? []).find((m) => m.id === id);
  if (!atual) return falha('Modelo não encontrado.');
  const nome = validarNomeModelo(estado.modelosLancamento ?? [], nomeNovo, id);
  if (!nome.ok) return nome;
  if (nome.valor === atual.nome) return ok(estado);
  return ok({
    ...estado,
    modelosLancamento: (estado.modelosLancamento ?? []).map((m) => (m.id === id ? { ...m, nome: nome.valor } : m)),
  });
}

/** Excluir o modelo não toca nas transações já criadas com ele. */
export function excluirModelo(estado: AppState, id: string): Resultado<AppState> {
  if (!(estado.modelosLancamento ?? []).some((m) => m.id === id)) return falha('Modelo não encontrado.');
  return ok({ ...estado, modelosLancamento: (estado.modelosLancamento ?? []).filter((m) => m.id !== id) });
}

/** Dados editáveis para o formulário de edição do modelo. */
export function dadosDoModelo(modelo: ModeloLancamento): DadosModelo {
  return {
    nome: modelo.nome,
    descricao: modelo.descricao,
    tipo: modelo.tipo,
    contaId: modelo.contaId,
    categoriaId: modelo.categoriaId,
    ...(modelo.tags?.length ? { tags: [...modelo.tags] } : {}),
    ...(modelo.valor !== undefined ? { valor: modelo.valor } : {}),
  };
}

export interface PreviaModelo {
  tipo: TipoMovimento;
  /** Vazio quando a conta do modelo foi removida ou arquivada. */
  contaId: string;
  /** Vazio quando a categoria foi removida, arquivada ou ficou incompatível com o tipo. */
  categoriaId: string;
  /** `null` quando o modelo não guarda valor. */
  valor: Centavos | null;
  /** Sempre a data local informada ao abrir o modelo, nunca a data de criação ou do mês exibido. */
  data: DataISO;
  descricao: string;
  tags: string[];
  contaAviso: string | null;
  categoriaAviso: string | null;
}

/** Prepara a prévia editável de um modelo, sinalizando referências que precisam ser corrigidas. */
export function prepararModelo(estado: AppState, modelo: ModeloLancamento, hoje: DataISO): PreviaModelo {
  const conta = estado.contas.find((c) => c.id === modelo.contaId);
  const contaValida = conta !== undefined && !conta.arquivada;
  const categoria = estado.categorias.find((c) => c.id === modelo.categoriaId);
  const categoriaValida = categoria !== undefined && !categoria.arquivada && categoria.tipo === modelo.tipo;

  let contaAviso: string | null = null;
  if (!conta) contaAviso = 'A conta deste modelo foi removida. Escolha outra conta.';
  else if (conta.arquivada) contaAviso = `A conta "${conta.nome}" deste modelo está arquivada. Escolha outra conta.`;

  let categoriaAviso: string | null = null;
  if (!categoria) categoriaAviso = 'A categoria deste modelo foi removida. Escolha outra categoria.';
  else if (categoria.arquivada) {
    categoriaAviso = `A categoria "${nomeCompleto(estado.categorias, categoria.id)}" deste modelo está arquivada. Escolha outra categoria.`;
  } else if (categoria.tipo !== modelo.tipo) {
    categoriaAviso = `A categoria deste modelo não é de ${modelo.tipo}. Escolha outra categoria.`;
  }

  return {
    tipo: modelo.tipo,
    contaId: contaValida ? modelo.contaId : '',
    categoriaId: categoriaValida ? modelo.categoriaId : '',
    valor: modelo.valor ?? null,
    data: hoje,
    descricao: modelo.descricao,
    tags: [...(modelo.tags ?? [])],
    contaAviso,
    categoriaAviso,
  };
}

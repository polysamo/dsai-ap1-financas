import { arvoreCategorias, nomeCompleto } from '../domain/subcategorias';
import type { Categoria, TipoMovimento } from '../domain/types';

/** Recuo visual das subcategorias dentro de um <select> (option não aceita estilo de padding em todos os navegadores). */
const RECUO = '\u00a0\u00a0\u00a0';

/**
 * `<option>`s das categorias ativas de um tipo, com as subcategorias recuadas abaixo do pai.
 * `manterId` mantém na lista uma categoria arquivada que já está em uso (edição).
 */
interface Props {
  categorias: Categoria[];
  tipo: TipoMovimento;
  manterId?: string;
  manterIds?: ReadonlySet<string>;
  nomesCompletos?: boolean;
}

export function OpcoesCategorias({ categorias, tipo, manterId, manterIds, nomesCompletos }: Props) {
  const nos = arvoreCategorias(categorias, tipo, (c) => !c.arquivada || c.id === manterId || (manterIds?.has(c.id) ?? false));
  return (
    <>
      {nos.map(({ categoria: c, nivel }) => (
        <option key={c.id} value={c.id}>
          {nivel === 1 ? RECUO : ''}
          {nomesCompletos ? nomeCompleto(categorias, c.id) : c.nome}
          {c.arquivada ? ' (arquivada)' : ''}
        </option>
      ))}
    </>
  );
}

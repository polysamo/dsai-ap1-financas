import { useState } from 'react';
import { Popover } from '../../ds';
import { formatarData, hojeISO } from '../../domain/date';
import {
  criarFavorito,
  excluirFavorito,
  renomearFavorito,
  resolverFiltrosFavorito,
  type FavoritoFiltros,
  type PeriodoFavorito,
} from '../../domain/favoritosFiltros';
import type { FiltrosTransacoes } from '../../domain/transacoes';
import { falha, ok, type AppState, type Resultado } from '../../domain/types';
import { gravarFavoritosFiltros, lerFavoritosFiltros } from '../../lib/favoritosFiltros';
import { useFeedback } from '../../state/useFeedback';
import { ConfirmDialog } from '../ConfirmDialog';
import { Botao } from '../ui';
import { FavoritoRenomearDialog, FavoritoSalvarDialog } from './FavoritoDialogs';
import './favoritosFiltros.css';

function descreverPeriodo(favorito: FavoritoFiltros): string {
  if (favorito.periodo === 'mes-atual') return 'Mês atual';
  if (favorito.periodo === 'mes-anterior') return 'Mês anterior';
  const { de, ate } = favorito.filtros;
  if (de && ate) return `${formatarData(de)} a ${formatarData(ate)}`;
  if (de) return `a partir de ${formatarData(de)}`;
  if (ate) return `até ${formatarData(ate)}`;
  return 'Todas as datas';
}

interface Props {
  estado: AppState;
  filtros: FiltrosTransacoes;
  onAplicar: (filtros: FiltrosTransacoes) => void;
}

/** Controle de filtros favoritos exibido no rodapé da barra de filtros de Transações. */
export function FavoritosFiltros({ estado, filtros, onAplicar }: Props) {
  const { sucesso, erro } = useFeedback();
  const [favoritos, setFavoritos] = useState<FavoritoFiltros[]>(() => lerFavoritosFiltros(window.localStorage));
  const [salvando, setSalvando] = useState(false);
  const [renomeando, setRenomeando] = useState<FavoritoFiltros | null>(null);
  const [excluindo, setExcluindo] = useState<FavoritoFiltros | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const persistir = (lista: FavoritoFiltros[]): boolean => {
    if (!gravarFavoritosFiltros(lista, window.localStorage)) return false;
    setFavoritos(lista);
    return true;
  };

  const salvar = (nome: string, periodo: PeriodoFavorito): Resultado<void> => {
    const r = criarFavorito(favoritos, { nome, periodo, filtros });
    if (!r.ok) return r;
    if (!persistir(r.valor)) return falha('Não foi possível salvar o favorito neste navegador.');
    sucesso('Favorito salvo.');
    setSalvando(false);
    setAviso(null);
    return ok(undefined);
  };

  const renomear = (nome: string): Resultado<void> => {
    if (!renomeando) return falha('Favorito não encontrado.');
    const r = renomearFavorito(favoritos, renomeando.id, nome);
    if (!r.ok) return r;
    if (!persistir(r.valor)) return falha('Não foi possível renomear o favorito neste navegador.');
    sucesso('Favorito renomeado.');
    setRenomeando(null);
    return ok(undefined);
  };

  const confirmarExclusao = () => {
    if (!excluindo) return;
    const r = excluirFavorito(favoritos, excluindo.id);
    if (!r.ok) {
      erro(r.erro);
    } else if (persistir(r.valor)) {
      sucesso('Favorito excluído.');
    } else {
      erro('Não foi possível gravar os favoritos neste navegador.');
    }
    setExcluindo(null);
  };

  const aplicar = (favorito: FavoritoFiltros) => {
    const aplicado = resolverFiltrosFavorito(favorito, estado, hojeISO());
    onAplicar(aplicado.filtros);
    setAviso([`Favorito "${favorito.nome}" aplicado.`, ...aplicado.avisos].join(' '));
  };

  return (
    <>
      <Popover gatilho="Favoritos" rotulo="Filtros favoritos" className="favoritos">
        <div className="favoritos__painel">
          <div className="favoritos__topo">
            <p className="favoritos__titulo">Filtros favoritos</p>
            <Botao tamanho="pequeno" onClick={() => setSalvando(true)}>
              Salvar favorito
            </Botao>
          </div>
          {aviso ? (
            <p className="favoritos__aviso" role="status">
              {aviso}
            </p>
          ) : null}
          {favoritos.length === 0 ? (
            <p className="favoritos__vazio">Nenhum favorito salvo.</p>
          ) : (
            <ul className="favoritos__lista" aria-label="Favoritos salvos">
              {favoritos.map((favorito) => (
                <li key={favorito.id} className="favoritos__item">
                  <div className="favoritos__dados">
                    <Botao
                      variante="secundario"
                      tamanho="pequeno"
                      aria-label={`Aplicar favorito ${favorito.nome}`}
                      onClick={() => aplicar(favorito)}
                    >
                      {favorito.nome}
                    </Botao>
                    <span className="favoritos__periodo">{descreverPeriodo(favorito)}</span>
                  </div>
                  <div className="favoritos__acoes">
                    <Botao
                      variante="fantasma"
                      tamanho="pequeno"
                      aria-label={`Renomear favorito ${favorito.nome}`}
                      onClick={() => setRenomeando(favorito)}
                    >
                      Renomear
                    </Botao>
                    <Botao
                      variante="perigo"
                      tamanho="pequeno"
                      aria-label={`Excluir favorito ${favorito.nome}`}
                      onClick={() => setExcluindo(favorito)}
                    >
                      Excluir
                    </Botao>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Popover>

      {salvando ? (
        <FavoritoSalvarDialog estado={estado} filtros={filtros} onSalvar={salvar} onCancelar={() => setSalvando(false)} />
      ) : null}
      {renomeando ? (
        <FavoritoRenomearDialog
          favorito={renomeando}
          onSalvar={renomear}
          onCancelar={() => setRenomeando(null)}
        />
      ) : null}
      {excluindo ? (
        <ConfirmDialog
          titulo="Excluir favorito?"
          mensagem={`Excluir "${excluindo.nome}"? Os filtros aplicados na tela não serão alterados.`}
          rotuloConfirmar="Excluir"
          perigo
          onCancelar={() => setExcluindo(null)}
          onConfirmar={confirmarExclusao}
        />
      ) : null}
    </>
  );
}

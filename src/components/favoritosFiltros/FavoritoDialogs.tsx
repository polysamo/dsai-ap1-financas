import { useState, type FormEvent } from 'react';
import { Modal, RadioGroup } from '../../ds';
import { formatarData, hojeISO } from '../../domain/date';
import {
  inferirPeriodo,
  NOME_FAVORITO_MAX,
  PERIODOS_FAVORITO,
  type FavoritoFiltros,
  type PeriodoFavorito,
} from '../../domain/favoritosFiltros';
import { nomeCompleto } from '../../domain/subcategorias';
import type { FiltrosTransacoes } from '../../domain/transacoes';
import type { AppState, Resultado } from '../../domain/types';
import { Alerta, Botao, CampoTexto } from '../ui';
import './favoritosFiltros.css';

/** Resumo legível dos filtros atuais, usado no diálogo de salvar. */
export function resumoDosFiltros(filtros: FiltrosTransacoes, estado: AppState): string {
  const partes: string[] = [];
  if (filtros.de && filtros.ate) partes.push(`${formatarData(filtros.de)} a ${formatarData(filtros.ate)}`);
  else if (filtros.de) partes.push(`a partir de ${formatarData(filtros.de)}`);
  else if (filtros.ate) partes.push(`até ${formatarData(filtros.ate)}`);
  const conta = estado.contas.find((c) => c.id === filtros.contaId);
  if (filtros.contaId) partes.push(`conta ${conta?.nome ?? 'removida'}`);
  if (filtros.categoriaId) partes.push(`categoria ${nomeCompleto(estado.categorias, filtros.categoriaId)}`);
  if (filtros.tipo) partes.push(filtros.tipo === 'receita' ? 'receitas' : 'despesas');
  if (filtros.tag) partes.push(`tag #${filtros.tag}`);
  if (filtros.texto) partes.push(`texto "${filtros.texto}"`);
  return partes.length > 0 ? partes.join(' · ') : 'Todos os lançamentos';
}

function AcoesDialogo({ onCancelar, rotulo }: { onCancelar: () => void; rotulo: string }) {
  return (
    <div className="favorito-form__acoes">
      <Botao type="submit">{rotulo}</Botao>
      <Botao variante="secundario" onClick={onCancelar}>
        Cancelar
      </Botao>
    </div>
  );
}

interface SalvarProps {
  estado: AppState;
  filtros: FiltrosTransacoes;
  onSalvar: (nome: string, periodo: PeriodoFavorito) => Resultado<void>;
  onCancelar: () => void;
}

/** Diálogo que captura nome e comportamento de período de um novo favorito. */
export function FavoritoSalvarDialog({ estado, filtros, onSalvar, onCancelar }: SalvarProps) {
  const [nome, setNome] = useState('');
  const [periodo, setPeriodo] = useState<PeriodoFavorito>(() => inferirPeriodo(filtros, hojeISO()));
  const [erro, setErro] = useState<string | null>(null);
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setErroGeral(null);
    const r = onSalvar(nome, periodo);
    if (!r.ok) {
      if (r.campo === 'nome') setErro(r.erro);
      else setErroGeral(r.erro);
    }
  };

  return (
    <Modal aberto titulo="Salvar filtro favorito" onFechar={onCancelar}>
      <form onSubmit={enviar} noValidate aria-label="Salvar filtro favorito" className="favorito-form">
        <CampoTexto
          label="Nome do favorito"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setErro(null);
          }}
          erro={erro ?? undefined}
          maxLength={NOME_FAVORITO_MAX}
          autoComplete="off"
        />
        <p className="favorito-form__resumo">Filtros atuais: {resumoDosFiltros(filtros, estado)}</p>
        <RadioGroup
          legenda="Período do favorito"
          opcoes={PERIODOS_FAVORITO}
          value={periodo}
          onChange={(valor) => setPeriodo(valor as PeriodoFavorito)}
        />
        {erroGeral ? <Alerta>{erroGeral}</Alerta> : null}
        <AcoesDialogo onCancelar={onCancelar} rotulo="Salvar favorito" />
      </form>
    </Modal>
  );
}

interface RenomearProps {
  favorito: FavoritoFiltros;
  onSalvar: (nome: string) => Resultado<void>;
  onCancelar: () => void;
}

/** Diálogo de renomeação; filtros e período do favorito não são editados aqui. */
export function FavoritoRenomearDialog({ favorito, onSalvar, onCancelar }: RenomearProps) {
  const [nome, setNome] = useState(favorito.nome);
  const [erro, setErro] = useState<string | null>(null);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const r = onSalvar(nome);
    if (!r.ok) setErro(r.erro);
  };

  return (
    <Modal aberto titulo="Renomear favorito" onFechar={onCancelar}>
      <form onSubmit={enviar} noValidate aria-label={`Renomear favorito ${favorito.nome}`} className="favorito-form">
        <CampoTexto
          label="Nome do favorito"
          value={nome}
          onChange={(e) => {
            setNome(e.target.value);
            setErro(null);
          }}
          erro={erro ?? undefined}
          maxLength={NOME_FAVORITO_MAX}
          autoComplete="off"
        />
        <AcoesDialogo onCancelar={onCancelar} rotulo="Salvar nome" />
      </form>
    </Modal>
  );
}

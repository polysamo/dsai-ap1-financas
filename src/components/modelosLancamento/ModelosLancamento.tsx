import { useState, type FormEvent } from 'react';
import { Drawer } from '../../ds';
import { hojeISO } from '../../domain/date';
import {
  dadosDoModelo,
  editarModelo,
  excluirModelo,
  renomearModelo,
  type DadosModelo,
} from '../../domain/modelosLancamento';
import { formatarMoeda } from '../../domain/money';
import { nomeCompleto } from '../../domain/subcategorias';
import { criarTransacao, type DadosTransacao } from '../../domain/transacoes';
import type { AppState, ModeloLancamento } from '../../domain/types';
import { useEstado, useStore } from '../../state/store';
import { useFeedback } from '../../state/useFeedback';
import { ConfirmDialog } from '../ConfirmDialog';
import { Botao, CampoTexto } from '../ui';
import { LancamentoDeModeloForm } from './LancamentoDeModeloForm';
import { ModeloForm } from './ModeloForm';
import './modelosLancamento.css';

function resumoModelo(estado: AppState, modelo: ModeloLancamento): string {
  const conta = estado.contas.find((c) => c.id === modelo.contaId)?.nome ?? 'Conta removida';
  const categoria = nomeCompleto(estado.categorias, modelo.categoriaId);
  const valor = modelo.valor !== undefined ? formatarMoeda(modelo.valor) : 'valor a informar';
  return `${modelo.tipo === 'receita' ? 'Receita' : 'Despesa'} · ${conta} · ${categoria} · ${valor}`;
}

/** Lista os modelos nas duas telas do lançamento rápido e permite usá-los, renomear, editar ou excluir. */
export function ModelosLancamento() {
  const store = useStore();
  const estado = useEstado();
  const { sucesso, erro } = useFeedback();
  const [abrindo, setAbrindo] = useState<ModeloLancamento | null>(null);
  const [editando, setEditando] = useState<ModeloLancamento | null>(null);
  const [renomeando, setRenomeando] = useState<ModeloLancamento | null>(null);
  const [nomeNovo, setNomeNovo] = useState('');
  const [erroNome, setErroNome] = useState<string | undefined>();
  const [excluindo, setExcluindo] = useState<ModeloLancamento | null>(null);
  const modelos = estado.modelosLancamento ?? [];

  if (modelos.length === 0) return null;

  const iniciarRenomeacao = (modelo: ModeloLancamento) => {
    setRenomeando(modelo);
    setNomeNovo(modelo.nome);
    setErroNome(undefined);
  };

  const salvarNome = (e: FormEvent) => {
    e.preventDefault();
    if (!renomeando) return;
    const r = store.aplicar((s) => renomearModelo(s, renomeando.id, nomeNovo));
    if (!r.ok) {
      setErroNome(r.erro);
      return;
    }
    sucesso('Modelo renomeado.');
    setRenomeando(null);
    setErroNome(undefined);
  };

  return (
    <section className="modelos" aria-label="Modelos de lançamento rápido">
      <h3 className="modelos__titulo">Modelos de lançamento rápido</h3>
      <ul className="modelos__lista">
        {modelos.map((modelo) => (
          <li key={modelo.id} className="modelos__item">
            {renomeando?.id === modelo.id ? (
              <form onSubmit={salvarNome} noValidate aria-label={`Renomear ${modelo.nome}`} className="modelos__renomear">
                <div className="modelos__renomear-campo">
                  <CampoTexto
                    label={`Novo nome de ${modelo.nome}`}
                    value={nomeNovo}
                    onChange={(e) => {
                      setNomeNovo(e.target.value);
                      setErroNome(undefined);
                    }}
                    erro={erroNome}
                    maxLength={60}
                    autoComplete="off"
                  />
                </div>
                <div className="modelos__renomear-acoes">
                  <Botao type="submit">Salvar</Botao>
                  <Botao
                    variante="secundario"
                    onClick={() => {
                      setRenomeando(null);
                      setErroNome(undefined);
                    }}
                  >
                    Cancelar
                  </Botao>
                </div>
              </form>
            ) : (
              <>
                <div className="modelos__info">
                  <Botao
                    variante="secundario"
                    tamanho="pequeno"
                    aria-label={`Usar modelo ${modelo.nome}`}
                    onClick={() => setAbrindo(modelo)}
                  >
                    {modelo.nome}
                  </Botao>
                  <p className="modelos__resumo">{resumoModelo(estado, modelo)}</p>
                </div>
                <div className="modelos__acoes">
                  <Botao variante="secundario" tamanho="pequeno" aria-label={`Renomear ${modelo.nome}`} onClick={() => iniciarRenomeacao(modelo)}>
                    Renomear
                  </Botao>
                  <Botao variante="secundario" tamanho="pequeno" aria-label={`Editar modelo ${modelo.nome}`} onClick={() => setEditando(modelo)}>
                    Editar
                  </Botao>
                  <Botao variante="perigo" tamanho="pequeno" aria-label={`Excluir modelo ${modelo.nome}`} onClick={() => setExcluindo(modelo)}>
                    Excluir
                  </Botao>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      {abrindo ? (
        <Drawer aberto titulo={`Usar modelo: ${abrindo.nome}`} onFechar={() => setAbrindo(null)}>
          <LancamentoDeModeloForm
            key={abrindo.id}
            estado={estado}
            modelo={abrindo}
            hoje={hojeISO()}
            onCancelar={() => setAbrindo(null)}
            onConfirmar={(dados: DadosTransacao) => {
              const r = store.aplicar((s) => criarTransacao(s, dados));
              if (r.ok) {
                sucesso(`Lançado: ${dados.descricao || 'transação'} ${formatarMoeda(dados.valor)}`, true);
                setAbrindo(null);
              }
              return r;
            }}
          />
        </Drawer>
      ) : null}

      {editando ? (
        <Drawer aberto titulo={`Editar modelo: ${editando.nome}`} onFechar={() => setEditando(null)}>
          <ModeloForm
            key={editando.id}
            estado={estado}
            inicial={dadosDoModelo(editando)}
            ariaLabel={`Editar modelo ${editando.nome}`}
            rotuloSalvar="Salvar modelo"
            onCancelar={() => setEditando(null)}
            onSalvar={(dados: DadosModelo) => {
              const r = store.aplicar((s) => editarModelo(s, editando.id, dados));
              if (r.ok) {
                sucesso('Modelo atualizado.');
                setEditando(null);
              }
              return r;
            }}
          />
        </Drawer>
      ) : null}

      {excluindo ? (
        <ConfirmDialog
          titulo="Excluir modelo?"
          mensagem={`Excluir "${excluindo.nome}"? Os lançamentos já criados com este modelo serão mantidos.`}
          rotuloConfirmar="Excluir"
          perigo
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            const r = store.aplicar((s) => excluirModelo(s, excluindo.id));
            setExcluindo(null);
            if (r.ok) sucesso('Modelo excluído.', true);
            else erro(r.erro);
          }}
        />
      ) : null}
    </section>
  );
}

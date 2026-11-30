import { Alerta } from './ui';
import { formatarData } from '../domain/date';
import type { ResumoDados } from '../domain/previaBackup';
import type { DataISO } from '../domain/types';
import './PreviaBackup.css';

function intervalo(resumo: ResumoDados): string {
  if (resumo.primeiraData === null || resumo.ultimaData === null) return 'Sem transações';
  if (resumo.primeiraData === resumo.ultimaData) return formatarData(resumo.primeiraData);
  return `de ${formatarData(resumo.primeiraData)} a ${formatarData(resumo.ultimaData)}`;
}

function fechamentos(quantidade: number): string {
  if (quantidade === 0) return 'Nenhum';
  return `${quantidade} ${quantidade === 1 ? 'fechamento' : 'fechamentos'}`;
}

const SEM_COMPARACAO = '—';

interface Props {
  arquivo: string;
  resumo: ResumoDados;
  dataGeracao: DataISO | null;
  /** `null` quando os dados atuais não podem ser lidos. */
  atual: ResumoDados | null;
  vazio: boolean;
  problema: string | null;
}

/** Resumo comparativo do arquivo escolhido com os dados atuais do navegador. */
export function PreviaBackup({ arquivo, resumo, dataGeracao, atual, vazio, problema }: Props) {
  return (
    <div className="previa-backup">
      <p className="previa-backup__arquivo">
        Arquivo selecionado: <strong>{arquivo}</strong>
      </p>
      {dataGeracao ? <p className="previa-backup__texto">Backup gerado em {formatarData(dataGeracao)}.</p> : null}
      {problema ? <Alerta tipo="aviso">{problema}</Alerta> : null}
      {atual && vazio ? <p className="previa-backup__texto">O navegador está vazio.</p> : null}
      <table className="previa-backup__tabela">
        <caption>Comparação do backup</caption>
        <thead>
          <tr>
            <th scope="col">Informação</th>
            <th scope="col">Backup selecionado</th>
            <th scope="col">Neste navegador</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Contas</th>
            <td>{resumo.contas}</td>
            <td>{atual ? atual.contas : SEM_COMPARACAO}</td>
          </tr>
          <tr>
            <th scope="row">Transações</th>
            <td>{resumo.transacoes}</td>
            <td>{atual ? atual.transacoes : SEM_COMPARACAO}</td>
          </tr>
          <tr>
            <th scope="row">Datas das transações</th>
            <td>{intervalo(resumo)}</td>
            <td>{atual ? intervalo(atual) : SEM_COMPARACAO}</td>
          </tr>
          <tr>
            <th scope="row">Fechamentos de conciliação</th>
            <td>{fechamentos(resumo.fechamentos)}</td>
            <td>{atual ? fechamentos(atual.fechamentos) : SEM_COMPARACAO}</td>
          </tr>
          {dataGeracao ? (
            <tr>
              <th scope="row">Data de geração</th>
              <td>{formatarData(dataGeracao)}</td>
              <td>{SEM_COMPARACAO}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

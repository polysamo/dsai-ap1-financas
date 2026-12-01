import { Link, useSearchParams } from 'react-router-dom';
import { mesValido, nomeMes } from '../domain/date';
import './VoltarFechamento.css';

/** Link de retorno para o roteiro, exibido quando a tarefa foi aberta por ele. */
export function VoltarFechamento() {
  const [params] = useSearchParams();
  const mes = params.get('mesFechamento') ?? '';
  if (params.get('retorno') !== 'fechamento' || !mesValido(mes)) return null;
  return (
    <Link to={`/fechamento?mes=${mes}`} className="voltar-fechamento">
      Voltar ao fechamento de {nomeMes(mes)}
    </Link>
  );
}

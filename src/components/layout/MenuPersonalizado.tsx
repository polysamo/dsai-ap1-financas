import { useState } from 'react';
import { Button, Checkbox, Modal, Switch } from '../../ds';
import { gruposNavegacao, modoMenu, rotuloDe, type ModoMenu } from '../../navegacao';
import './MenuPersonalizado.css';

const ROTULO_MODO: Record<ModoMenu, string> = {
  completo: 'Menu completo',
  essencial: 'Modo Essencial ativo',
  personalizado: 'Menu personalizado',
};

interface Props {
  ocultos: string[];
  onAlternarItem: (to: string) => void;
  onModoEssencial: (ligado: boolean) => void;
  onRestaurar: () => void;
  onFechar: () => void;
}

/** Diálogo para escolher as telas visíveis na sidebar e na gaveta Mais. */
export function MenuPersonalizado({ ocultos, onAlternarItem, onModoEssencial, onRestaurar, onFechar }: Props) {
  const [anuncio, setAnuncio] = useState('');
  const modo = modoMenu(ocultos);

  const alternarItem = (to: string) => {
    const rotulo = rotuloDe(to);
    const ficaraOculto = !ocultos.includes(to);
    onAlternarItem(to);
    setAnuncio(`${rotulo} ${ficaraOculto ? 'oculto' : 'visível'}.`);
  };

  const alternarEssencial = (ligado: boolean) => {
    onModoEssencial(ligado);
    setAnuncio(ligado ? 'Modo Essencial ativado.' : 'Menu completo restaurado.');
  };

  const restaurar = () => {
    onRestaurar();
    setAnuncio('Menu completo restaurado.');
  };

  return (
    <Modal
      aberto
      titulo="Personalizar menu"
      tamanho="grande"
      onFechar={onFechar}
      rodape={
        <>
          <Button variante="secundario" onClick={restaurar}>
            Restaurar menu completo
          </Button>
          <Button onClick={onFechar}>Concluir</Button>
        </>
      }
    >
      <p className="menu-personalizado__intro">
        Marque as telas que devem aparecer na sidebar e na gaveta Mais. As telas ocultas continuam disponíveis pela busca (Ctrl+K).
      </p>
      <div className="menu-personalizado__modo">
        <Switch
          label="Modo Essencial"
          checked={modo === 'essencial'}
          onChange={alternarEssencial}
          dica="Mostra apenas Dashboard, Transações, Contas, Cartões, Orçamento e Metas."
        />
        <p className="menu-personalizado__estado">{ROTULO_MODO[modo]}</p>
      </div>
      <p className="sr-somente" role="status" aria-live="polite">
        {anuncio}
      </p>
      {gruposNavegacao.map((grupo) => (
        <fieldset key={grupo.titulo} className="menu-personalizado__grupo">
          <legend>{grupo.titulo}</legend>
          {grupo.itens.map((to) => (
            <Checkbox key={to} label={rotuloDe(to)} checked={!ocultos.includes(to)} onChange={() => alternarItem(to)} />
          ))}
        </fieldset>
      ))}
    </Modal>
  );
}

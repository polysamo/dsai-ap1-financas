import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BarraInferior } from '../components/layout/BarraInferior';
import { CHAVE_LAYOUT, LAYOUT_PADRAO, lerLayout } from '../lib/layout';
import { rotasEssenciais, rotasMenuPrincipal, rotasNaoEssenciais, rotuloDe } from '../navegacao';
import { CHAVE_ESTADO } from '../storage/storage';
import { construirEstado, renderizarApp } from './helpers';

const sidebar = () => screen.getByRole('complementary');
const principal = () => within(sidebar()).getByRole('navigation', { name: 'Principal' });

async function abrirPersonalizacao(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(within(sidebar()).getByRole('button', { name: 'Personalizar menu' }));
  return screen.getByRole('dialog', { name: 'Personalizar menu' });
}

function gravarLayoutCustomizado(parcial: Record<string, unknown>) {
  localStorage.setItem(CHAVE_LAYOUT, JSON.stringify({ ...LAYOUT_PADRAO, ...parcial }));
}

describe('menu personalizável: predefinições e leitura', () => {
  it('começa com o menu completo e entende Modo Essencial e menu personalizado', () => {
    expect(lerLayout(localStorage)).toEqual(LAYOUT_PADRAO);
    expect(rotasEssenciais).toEqual(['/', '/transacoes', '/contas', '/cartoes', '/orcamento', '/metas']);
    expect(rotasNaoEssenciais).toHaveLength(rotasMenuPrincipal.length - rotasEssenciais.length);

    renderizarApp('/', construirEstado());
    expect(within(principal()).getByRole('link', { name: 'Investimentos' })).toBeInTheDocument();
  });

  it('tolera ocultos inválidos ou duplicados e preserva as demais preferências', () => {
    localStorage.setItem(
      CHAVE_LAYOUT,
      JSON.stringify({
        recolhida: 'sim',
        gruposFechados: [1, 'Automação'],
        ocultos: ['/inexistente', '/investimentos', '/investimentos', 5],
      }),
    );

    expect(lerLayout(localStorage)).toEqual({
      recolhida: false,
      gruposFechados: ['Automação'],
      ocultos: ['/investimentos'],
    });
  });
});

describe('menu personalizável: diálogo', () => {
  it('oculta e mostra um item, persiste e não altera o estado financeiro', async () => {
    const usuario = userEvent.setup();
    const { unmount } = renderizarApp('/', construirEstado());
    const estadoAntes = localStorage.getItem(CHAVE_ESTADO);
    const dialogo = await abrirPersonalizacao(usuario);
    const investimentos = within(dialogo).getByRole('checkbox', { name: 'Investimentos' });

    await usuario.click(investimentos);

    expect(investimentos).not.toBeChecked();
    expect(within(principal()).queryByRole('link', { name: 'Investimentos' })).not.toBeInTheDocument();
    expect(lerLayout(localStorage).ocultos).toEqual(['/investimentos']);
    expect(localStorage.getItem(CHAVE_ESTADO)).toBe(estadoAntes);
    expect(within(dialogo).getByText('Menu personalizado')).toBeVisible();
    expect(within(dialogo).getByRole('status')).toHaveTextContent('Investimentos oculto.');

    await usuario.click(within(dialogo).getByRole('button', { name: 'Concluir' }));
    unmount();
    renderizarApp('/', construirEstado());
    expect(within(principal()).queryByRole('link', { name: 'Investimentos' })).not.toBeInTheDocument();

    const outraSessao = await abrirPersonalizacao(usuario);
    await usuario.click(within(outraSessao).getByRole('checkbox', { name: 'Investimentos' }));
    expect(within(principal()).getByRole('link', { name: 'Investimentos' })).toBeInTheDocument();
    expect(lerLayout(localStorage).ocultos).toEqual([]);
  });

  it('ativa o Modo Essencial com o conjunto exato e restaura o menu completo ao desligar', async () => {
    const usuario = userEvent.setup();
    renderizarApp('/', construirEstado());
    const dialogo = await abrirPersonalizacao(usuario);
    const chave = within(dialogo).getByRole('switch', { name: 'Modo Essencial' });

    expect(chave).toHaveAttribute('aria-checked', 'false');
    await usuario.click(chave);

    expect(chave).toHaveAttribute('aria-checked', 'true');
    expect(within(dialogo).getByText('Modo Essencial ativo')).toBeVisible();
    for (const rota of rotasEssenciais) {
      expect(within(dialogo).getByRole('checkbox', { name: rotuloDe(rota) })).toBeChecked();
    }
    for (const rota of rotasNaoEssenciais) {
      expect(within(dialogo).getByRole('checkbox', { name: rotuloDe(rota) })).not.toBeChecked();
    }
    expect(lerLayout(localStorage).ocultos).toEqual(rotasNaoEssenciais);
    expect(within(principal()).queryByRole('link', { name: 'Investimentos' })).not.toBeInTheDocument();
    expect(within(principal()).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();

    await usuario.click(chave);

    expect(chave).toHaveAttribute('aria-checked', 'false');
    expect(within(dialogo).getByText('Menu completo')).toBeVisible();
    expect(within(dialogo).getByRole('status')).toHaveTextContent('Menu completo restaurado.');
    expect(within(principal()).getByRole('link', { name: 'Investimentos' })).toBeInTheDocument();
    expect(lerLayout(localStorage).ocultos).toEqual([]);
  });

  it('restaura o menu completo sem perder recolhimento nem grupos fechados', async () => {
    const usuario = userEvent.setup();
    gravarLayoutCustomizado({ recolhida: true, gruposFechados: ['Automação'], ocultos: ['/investimentos'] });
    renderizarApp('/', construirEstado());

    const dialogo = await abrirPersonalizacao(usuario);
    expect(within(dialogo).getByText('Menu personalizado')).toBeVisible();
    await usuario.click(within(dialogo).getByRole('button', { name: 'Restaurar menu completo' }));

    expect(within(dialogo).getByText('Menu completo')).toBeVisible();
    for (const rota of rotasMenuPrincipal) {
      expect(within(dialogo).getByRole('checkbox', { name: rotuloDe(rota) })).toBeChecked();
    }
    expect(lerLayout(localStorage)).toEqual({
      recolhida: true,
      gruposFechados: ['Automação'],
      ocultos: [],
    });
  });

  it('mostra estado vazio quando todas as telas estão ocultas e restaura a partir dele', async () => {
    const usuario = userEvent.setup();
    gravarLayoutCustomizado({ ocultos: rotasMenuPrincipal });
    renderizarApp('/', construirEstado());

    expect(within(principal()).getByText('Nenhum item do menu visível')).toBeVisible();
    expect(within(sidebar()).getByRole('link', { name: 'Ajuda' })).toBeInTheDocument();
    const dialogo = await abrirPersonalizacao(usuario);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Restaurar menu completo' }));
    await usuario.click(within(dialogo).getByRole('button', { name: 'Concluir' }));

    expect(within(principal()).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
  });
});

describe('menu personalizável: páginas ocultas e celular', () => {
  it('abre uma tela oculta por URL direta e continua encontrando-a na busca', async () => {
    const usuario = userEvent.setup();
    gravarLayoutCustomizado({ ocultos: ['/investimentos'] });
    const primeiro = renderizarApp('/investimentos', construirEstado());

    expect(screen.getByRole('heading', { name: 'Investimentos', level: 1 })).toBeVisible();
    expect(within(principal()).queryByRole('link', { name: 'Investimentos' })).not.toBeInTheDocument();
    primeiro.unmount();

    renderizarApp('/', construirEstado());
    await usuario.click(within(screen.getByRole('banner')).getByRole('button', { name: /Buscar/ }));
    const campo = screen.getByRole('combobox', { name: 'Buscar no app' });
    await usuario.type(campo, 'Investimentos');
    await usuario.click(await screen.findByRole('option', { name: /Investimentos/ }));

    expect(screen.getByRole('heading', { name: 'Investimentos', level: 1 })).toBeVisible();
  });

  it('aplica os itens ocultos na gaveta Mais, mantém o rodapé e abre a personalização', async () => {
    const usuario = userEvent.setup();
    const aoPersonalizar = vi.fn();
    render(
      <MemoryRouter>
        <BarraInferior aoBuscar={vi.fn()} aoPersonalizar={aoPersonalizar} ocultos={['/investimentos']} />
      </MemoryRouter>,
    );

    const barra = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(barra).getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(within(barra).getByRole('link', { name: 'Transações' })).toBeInTheDocument();
    await usuario.click(within(barra).getByRole('button', { name: 'Mais' }));

    const gaveta = screen.getByRole('dialog', { name: 'Mais' });
    expect(within(gaveta).queryByRole('link', { name: 'Investimentos' })).not.toBeInTheDocument();
    expect(within(gaveta).getByRole('link', { name: 'Ajuda' })).toBeInTheDocument();

    await usuario.click(within(gaveta).getByRole('button', { name: 'Personalizar menu' }));
    expect(aoPersonalizar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Mais' })).not.toBeInTheDocument();
  });

  it('mostra o estado vazio na gaveta Mais quando nada do menu está visível', async () => {
    const usuario = userEvent.setup();
    render(
      <MemoryRouter>
        <BarraInferior aoBuscar={vi.fn()} aoPersonalizar={vi.fn()} ocultos={rotasMenuPrincipal} />
      </MemoryRouter>,
    );

    await usuario.click(screen.getByRole('button', { name: 'Mais' }));
    const gaveta = screen.getByRole('dialog', { name: 'Mais' });
    expect(within(gaveta).getByText('Nenhum item do menu visível')).toBeVisible();
    expect(within(gaveta).getByRole('button', { name: 'Buscar' })).toBeInTheDocument();
  });
});

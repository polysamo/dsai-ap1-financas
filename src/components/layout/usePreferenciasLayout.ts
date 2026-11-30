import { useCallback, useState } from 'react';
import { rotasNaoEssenciais } from '../../navegacao';
import { gravarLayout, lerLayout, type PreferenciasLayout } from '../../lib/layout';

/** Estado da sidebar e do menu, lembrado em `localStorage`. */
export function usePreferenciasLayout() {
  const [prefs, setPrefs] = useState<PreferenciasLayout>(() => lerLayout(window.localStorage));

  const atualizar = useCallback((f: (p: PreferenciasLayout) => PreferenciasLayout) => {
    setPrefs((atual) => {
      const nova = f(atual);
      gravarLayout(nova, window.localStorage);
      return nova;
    });
  }, []);

  const alternarRecolhida = useCallback(() => atualizar((p) => ({ ...p, recolhida: !p.recolhida })), [atualizar]);
  const alternarGrupo = useCallback(
    (titulo: string) => atualizar((p) => ({ ...p, gruposFechados: p.gruposFechados.includes(titulo) ? p.gruposFechados.filter((g) => g !== titulo) : [...p.gruposFechados, titulo] })),
    [atualizar],
  );
  const alternarItem = useCallback(
    (to: string) => atualizar((p) => ({
      ...p,
      ocultos: p.ocultos.includes(to) ? p.ocultos.filter((item) => item !== to) : [...p.ocultos, to],
    })),
    [atualizar],
  );
  const definirModoEssencial = useCallback(
    (ligado: boolean) => atualizar((p) => ({ ...p, ocultos: ligado ? [...rotasNaoEssenciais] : [] })),
    [atualizar],
  );
  const restaurarMenu = useCallback(() => atualizar((p) => ({ ...p, ocultos: [] })), [atualizar]);

  return { ...prefs, alternarRecolhida, alternarGrupo, alternarItem, definirModoEssencial, restaurarMenu };
}

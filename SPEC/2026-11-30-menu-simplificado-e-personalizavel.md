# Menu simplificado e personalizável (2026-11-30)

## O quê e por quê

Com mais de trinta telas, a sidebar e a gaveta **Mais** do celular continuam longas para quem usa só uma parte do app no dia a dia. Esta parte retoma a personalização da navegação que ficou fora do escopo em [Layout e navegação](2026-10-04-layout-e-navegacao.md): um diálogo **Personalizar menu** permite ativar um **Modo Essencial**, mostrar ou ocultar telas e restaurar o menu completo.

O Modo Essencial deixa visíveis apenas **Dashboard, Transações, Contas, Cartões, Orçamento e Metas**. Fora dele, o menu pode ser personalizado item a item. As telas ocultas continuam abrindo por URL direta e permanecem no índice da [Busca global](2026-10-04-busca-global.md), inclusive por `Ctrl+K`; nenhuma rota ou dado financeiro muda.

A escolha é só de apresentação e fica em `financas:layout`, a mesma chave já usada para o estado recolhido e os grupos fechados, fora do `AppState`: não entra na exportação, não altera o esquema e não interfere nos cálculos. Os itens de rodapé (**Ajuda**, **Atalhos**, **Configurações**) continuam sempre visíveis. A barra inferior fixa do celular mantém seus atalhos; a personalização vale para a sidebar e para a gaveta **Mais**.

O dado persistido é a lista `ocultos` de rotas escondidas do menu principal. A ausência da chave vale como menu completo. Rotas desconhecidas, duplicadas e valores que não sejam texto são ignorados; JSON inválido volta ao menu completo sem quebrar a navegação.

## Critérios de aceitação

1. `financas:layout` passa a aceitar `ocultos: string[]` junto de `recolhida` e `gruposFechados`. O padrão é lista vazia, dados antigos sem o campo continuam funcionando e a gravação preserva os outros campos. Nenhuma alteração é feita em `financas:estado`, no esquema ou na exportação.
2. A sidebar e a gaveta **Mais** exibem apenas as telas não ocultas. Grupos sem nenhum item visível não aparecem. Se todos os itens do menu principal forem ocultados, a navegação mostra **Nenhum item do menu visível** e mantém o acesso à personalização e ao rodapé.
3. Os itens **Ajuda**, **Atalhos** e **Configurações** do rodapé permanecem sempre visíveis e não entram na lista de itens personalizáveis. A barra inferior fixa do celular continua com Dashboard, Transações, "+", Orçamento e Mais, independentemente das escolhas.
4. A sidebar oferece o botão **Personalizar menu**, inclusive no modo recolhido e quando o menu está vazio. A gaveta **Mais** do celular oferece a mesma ação. O botão abre um diálogo modal com título **Personalizar menu**, foco preso, fechamento por Esc e retorno do foco ao botão que o abriu.
5. O diálogo lista as telas do menu principal agrupadas como na sidebar, cada uma com uma caixa de seleção marcada quando a tela está visível. Alterar uma caixa atualiza imediatamente a sidebar e a gaveta **Mais**, grava `financas:layout` e anuncia a mudança em região `aria-live`.
6. O diálogo tem o controle **Modo Essencial**, com `aria-checked`, ativado somente quando o conjunto visível é exatamente o conjunto essencial: **Dashboard, Transações, Contas, Cartões, Orçamento e Metas**. Ativá-lo oculta todas as demais telas do menu principal; desativá-lo restaura o menu completo.
7. Alterações manuais nas caixas podem deixar o menu diferente do completo e do essencial; nesse caso o controle **Modo Essencial** fica desligado e o diálogo informa **Menu personalizado**. O diálogo também informa **Menu completo** quando nada está oculto e **Modo Essencial ativo** quando o conjunto essencial exato está visível.
8. O botão **Restaurar menu completo** limpa `ocultos`, marca todas as caixas, desliga o Modo Essencial e mantém o estado recolhido e os grupos abertos ou fechados como estavam.
9. Uma tela oculta continua abrindo por URL direta, mantém título, trilha e conteúdo normais, e aparece na busca global como qualquer outra página. Ocultar ou restaurar itens não filtra, reordena nem remove páginas do índice de busca.
10. A personalização sobrevive a recarregar a página. Preferências inválidas não quebram o menu nem impedem a restauração do menu completo.
11. O diálogo, as caixas, o controle de Modo Essencial e os botões são operáveis por teclado e têm nomes acessíveis. Em 360 px, o diálogo e a lista funcionam sem rolagem horizontal.
12. Os testes cobrem: menu completo padrão; ocultar e mostrar item com persistência; grupo que fica vazio; todos os itens ocultos; Modo Essencial exato e seu desligamento; menu personalizado; restauração do menu completo; rodapé sempre visível; sidebar recolhida; gaveta Mais; abertura por URL de tela oculta; busca encontrando tela oculta; preferências antigas e malformadas; ausência de alteração no estado financeiro.

## Fora do escopo

- Criar, remover ou reordenar telas do menu; a ordem continua a definida em `navegacao.ts`.
- Personalizar os itens do rodapé, a barra inferior fixa do celular ou a tela Design system, que continua acessível pela busca.
- Favoritos, telas recentes, ícones personalizados ou múltiplos perfis de menu.
- Alterar rotas, permissões ou o conteúdo das telas; telas ocultas continuam funcionando normalmente.
- Sincronizar as preferências de menu entre navegadores, perfis ou dispositivos.
- Incluir `financas:layout` na exportação, no backup ou no `AppState`.

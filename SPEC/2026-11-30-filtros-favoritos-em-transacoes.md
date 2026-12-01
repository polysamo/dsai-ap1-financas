# Filtros favoritos em Transações (2026-11-30)

## O quê e por quê

A tela de Transações permite combinar período, conta, categoria, tipo, tag e texto, mas toda combinação se perde ao sair da tela ou recarregar a página. Para consultas recorrentes, como “Alimentação no cartão neste mês”, o usuário precisa montar os mesmos filtros novamente.

Esta parte permite salvar uma combinação de filtros com um nome e reaplicá-la depois. O favorito também registra como o período deve se comportar: **Mês atual** e **Mês anterior** acompanham o calendário, enquanto **Manter as datas atuais** conserva exatamente as datas escolhidas no momento em que o favorito foi salvo. Favoritos são preferências locais de interface: não criam transações, não alteram saldos e não entram no backup financeiro.

Esta SPEC complementa [Categorias e transações](2026-10-01-categorias-e-transacoes.md), [Redesenho: Transações](2026-10-04-redesenho-transacoes.md) — que deixou “salvar filtros favoritos” fora do escopo — e [Dashboard personalizável v2](2026-11-24-personalizacao-do-dashboard-v2.md), seguindo o padrão de preferências locais separadas do estado financeiro.

## Critérios de aceitação

1. Na barra de filtros de Transações existe um controle **Favoritos**, operável por teclado, que lista os favoritos salvos e oferece **Salvar favorito**. Sem favoritos, a lista informa que nenhum foi salvo. A lista não substitui nem esconde os filtros existentes.
2. **Salvar favorito** abre um diálogo com o nome, um resumo dos filtros atuais e a escolha do período: **Mês atual**, **Mês anterior** ou **Manter as datas atuais**. A escolha inicial acompanha os filtros: datas iguais ao mês corrente selecionam **Mês atual**; datas iguais ao mês anterior selecionam **Mês anterior**; qualquer outro intervalo seleciona **Manter as datas atuais**. Salvar não cria nem altera transações e não muda os filtros aplicados.
3. O nome do favorito é obrigatório, tem no máximo 60 caracteres e é único, comparando sem diferenciar maiúsculas, acentos ou espaços extras. Nome vazio ou repetido é recusado com mensagem junto ao campo; renomear segue as mesmas regras. Nomes são exibidos com a grafia escolhida, apenas com espaços nas extremidades removidos.
4. O favorito guarda todos os filtros aplicáveis no momento da gravação: conta, categoria, tipo, tag e texto, além do período escolhido. **Mês atual** e **Mês anterior** guardam apenas a regra relativa; **Manter as datas atuais** guarda as datas **De** e **Até** exatamente como estavam, inclusive quando só uma delas foi informada. Sem nenhuma data, **Manter as datas atuais** representa todas as datas.
5. Aplicar um favorito substitui integralmente os filtros atuais, inclusive removendo filtros que o favorito não usa. **Mês atual** recalcula o primeiro e o último dia do mês local de hoje, e **Mês anterior**, os do mês anterior, no momento da aplicação. Datas fixas permanecem iguais às salvas. A lista, os totais e o resumo anunciado são atualizados imediatamente, sem criar transações.
6. Depois de aplicar um favorito, alterar manualmente qualquer filtro não altera o favorito salvo. O período relativo também não muda sozinho se o calendário virar com a tela aberta: ele só é recalculado numa nova aplicação do favorito.
7. Se o favorito referencia uma conta ou categoria que foi removida, aplicar mantém os demais filtros e ignora a referência inexistente, com aviso acessível; o favorito permanece salvo como estava. Contas e categorias apenas arquivadas continuam sendo usadas como filtro, assim como já ocorre na barra atual.
8. Renomear abre a lista de favoritos com o nome atual preenchido, valida o novo nome e preserva os filtros, o período e a ordem dos demais favoritos. Aplicar ou renomear não altera os filtros que estão em uso na tela.
9. Excluir pede confirmação com o nome do favorito. Confirmar remove apenas o favorito; os filtros aplicados, os dados financeiros e o histórico de alterações continuam como estavam. Cancelar mantém o favorito.
10. Os favoritos são lembrados no navegador atual, sobrevivem a recarregar a página e ficam fora do `AppState` e do JSON exportado. Sem favoritos gravados, a lista começa vazia. Registros inválidos — JSON malformado, item sem identificador ou nome, período desconhecido ou lista com formato inesperado — não quebram a tela: entradas inválidas são ignoradas e as válidas continuam disponíveis.
11. Aplicar, salvar, renomear ou excluir um favorito não altera o estado financeiro nem cria entrada no histórico de alterações. Os favoritos não são exportados, importados ou sincronizados com outros navegadores, perfis ou dispositivos.
12. O controle, o diálogo, a lista, renomear e excluir têm nomes acessíveis, funcionam por teclado e em 360 px sem rolagem horizontal. Aplicar um favorito anuncia a mudança do resumo e as mensagens de sucesso ou erro são comunicadas por texto.
13. Os testes cobrem: salvar e aplicar; período do mês atual recalculado após a virada do mês; mês anterior; datas fixas preservadas, inclusive com apenas um limite; aplicação substituindo todos os filtros; alteração manual sem modificar o favorito; nome vazio e repetido; renomear e excluir com cancelamento; persistência após recarregar; lista vazia; registro local malformado ou item inválido; conta ou categoria removida; ausência de escrita no estado financeiro e no histórico.

## Fora do escopo

- Períodos relativos além de **Mês atual** e **Mês anterior**, como hoje, últimos 30 dias, trimestre ou ano.
- Salvar favoritos em outras telas ou compartilhar uma combinação por link.
- Editar os filtros de um favorito sem salvar um novo; a edição possível nesta parte é renomear.
- Sincronizar, exportar, importar ou versionar favoritos junto do backup financeiro.
- Criar filtros novos, alterar a semântica dos filtros existentes ou mudar o mês atual como padrão da tela.
- Definir ordem manual dos favoritos; eles aparecem na ordem em que foram salvos.

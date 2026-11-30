# Acesso à importação de extrato no Dashboard (2026-11-30)

## O quê e por quê

O Dashboard é a tela inicial do app. Hoje, para trazer um extrato, o usuário precisa localizar **Importar CSV** ou **Importar OFX** na navegação. O atalho **Importar extrato** permite começar na tela inicial, escolher o formato e seguir até a conferência do saldo da conta pelo fluxo já disponível.

Esta SPEC complementa [Importação de CSV](2026-10-01-importacao-csv.md), [Importação de OFX](2026-10-01-importacao-ofx.md) e [Importação e conciliação de extrato no mesmo fluxo](2026-11-28-importacao-e-conciliacao-de-extrato.md).

## Critérios de aceitação

1. Ao abrir o app, o cabeçalho do Dashboard exibe **Importar extrato** como uma ação fora da grade do [Dashboard personalizável](2026-11-24-personalizacao-do-dashboard-v2.md). O atalho continua acessível com todos os cartões ocultos e independe do mês exibido.
2. Ao acionar **Importar extrato**, o usuário pode escolher **CSV** ou **OFX/QFX**. Cada opção abre diretamente a etapa inicial do fluxo correspondente, com a escolha da conta de destino e do arquivo. CSV abre `/importar` e OFX/QFX abre `/importar-ofx`. A escolha do formato apenas navega para a tela de importação.
3. Quando a importação com conferência estiver disponível para a conta de destino, o mesmo atalho inicia o percurso que oferece **Importar e conciliar** após a prévia. Ao confirmar essa ação, o usuário segue para a Conciliação da conta escolhida com o rascunho preparado pelo fluxo integrado, sem fornecer o extrato novamente. O fechamento exige confirmação na tela de Conciliação.
4. A importação avulsa continua acessível pelo mesmo atalho. Se a conta de destino aceita importação avulsa e é inelegível para conciliação, a prévia oferece apenas a importação avulsa. Sem conta ativa, o atalho continua visível e cada opção leva ao estado da respectiva tela que orienta a criar uma conta antes de importar.
5. O atalho e as opções de formato têm nomes identificáveis por tecnologias assistivas e podem ser acionados por teclado. Em 360 px, as opções ficam acessíveis sem rolagem horizontal.
6. A verificação cobre a abertura pelo Dashboard, a disponibilidade com todos os cartões ocultos e sem conta ativa, o acionamento por teclado e os destinos de CSV e OFX/QFX. Pelo atalho, um cenário de cada formato verifica a prévia e a chegada à Conciliação na conta escolhida após **Importar e conciliar**. Um cenário com conta elegível apenas para importação avulsa verifica que ela pode concluir a importação.

## Fora do escopo

- Novos formatos de extrato e mudanças na leitura de arquivos, na prévia, na detecção de duplicatas ou nas regras de conciliação.
- Redesenho das telas de importação e reorganização da navegação geral do app.

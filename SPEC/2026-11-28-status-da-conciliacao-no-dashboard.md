# Status da conciliação no Dashboard (2026-11-28)

## O quê e por quê

O Dashboard mostra o saldo total atual, mas hoje é preciso abrir a Conciliação e selecionar cada conta para descobrir a data e o saldo do último extrato conferido. O cartão **Status da conciliação** reúne essas informações por conta, indica se há movimentos registrados depois do último extrato que ainda precisam de conferência e dá acesso direto à conta na tela de Conciliação.

Esta SPEC complementa [Conciliação de contas](2026-10-01-reconciliacao-de-contas.md), [Importação e conciliação de extrato no mesmo fluxo](2026-11-28-importacao-e-conciliacao-de-extrato.md) e [Dashboard personalizável v2](2026-11-24-personalizacao-do-dashboard-v2.md). A data de referência segue a mesma regra de [Bloqueio de períodos conciliados por conta](2026-11-28-bloqueio-de-periodos-conciliados-por-conta.md), e o cartão funciona com os fechamentos já gravados.

## Critérios de aceitação

1. O Dashboard exibe um único cartão **Status da conciliação**, com uma linha por conta ativa elegível na tela de Conciliação, na mesma ordem do seletor de contas dessa tela. Cartões de crédito e contas arquivadas ficam fora da lista. Quando não houver conta elegível, o cartão informa **Nenhuma conta para conciliar**.
2. Para cada conta com fechamento, a linha mostra o nome da conta, a data do extrato mais recente e o saldo daquele extrato, em formato brasileiro, inclusive quando o saldo for zero ou negativo. Vale a maior data de extrato entre os fechamentos da conta. Em caso de empate, vale o fechamento que aparece primeiro no histórico da conta.
3. Quando o saldo reconstruído dos registros atuais da conta até o dia do extrato, inclusive, divergir do valor guardado no fechamento, a linha mantém a data e o valor do extrato e avisa **Saldo registrado diverge do extrato nesta data**. A comparação usa o saldo inicial e os efeitos de transações, transferências e pagamentos de fatura sobre a conta, com as mesmas regras de saldo usadas em Contas e o limite da data do extrato.
4. Para uma conta com fechamento, a linha informa **Há movimentos posteriores pendentes** ou **Sem movimentos posteriores pendentes**. Conta como pendência qualquer transação registrada da conta ainda sem fechamento, transferência que nela entre ou saia ou pagamento de fatura debitado nela, desde que o movimento tenha data estritamente posterior à do extrato. A indicação vale mesmo quando os valores se compensam ou quando a transação já está marcada em um rascunho. Previsões sem movimento registrado ficam fora da indicação.
5. Uma conta elegível sem fechamento, inclusive quando há um rascunho ou quando os dados salvos são anteriores ao histórico de conciliação, mostra **Nenhum extrato conciliado**. Nesse caso, a data, o saldo conferido e o indicador de movimentos posteriores ficam ausentes.
6. Cada linha oferece **Abrir conciliação**, com o nome da conta identificável por tecnologias assistivas. O link abre `/conciliacao?conta=<id>` na conta da linha, com seu histórico e seu rascunho, quando houver. Abrir o link preserva os dados da conta e segue o mesmo fluxo de conferência disponível pela navegação.
7. O status reflete os dados locais ao voltar ao Dashboard e ao recarregar. Fechar ou reabrir uma conciliação atualiza a linha pelos fechamentos vigentes da conta, seguindo a regra da data do extrato. Se a reabertura retirar o único fechamento, a linha volta a exibir **Nenhum extrato conciliado**. Alterações em movimentos registrados também atualizam o status. A data, o saldo e a indicação de pendências do cartão independem do mês escolhido no Dashboard.
8. O cartão entra visível ao final da ordem padrão e ao final das preferências já salvas que ainda não o incluem. O usuário pode movê-lo, ocultá-lo, mostrá-lo e restaurar o padrão pela personalização existente. O cartão segue o comportamento responsivo do Dashboard, usa texto para comunicar os estados e oferece links acionáveis por teclado.
9. Os testes cobrem contas com fechamentos em datas diferentes e na mesma data, conta sem fechamento, rascunho, conta arquivada, cartão de crédito e ausência de contas elegíveis. Também verificam a fronteira da data do extrato, cada tipo de movimento posterior, divergência em fechamento legado, navegação para a conta certa, atualização após fechamento e reabertura, independência do mês selecionado e preferências de cartões já gravadas.

## Fora do escopo

- Mudanças no cálculo dos indicadores do Dashboard e nas regras de importação, fechamento, ajuste, reabertura e bloqueio de períodos.
- Listagem detalhada dos movimentos no Dashboard, conciliação de cartões e integração bancária.

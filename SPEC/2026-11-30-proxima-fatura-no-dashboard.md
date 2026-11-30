# Próxima fatura no Dashboard (2026-11-30)

## O quê e por quê

Hoje, para descobrir qual fatura de cartão de crédito vence primeiro, é preciso abrir Cartões e conferir um cartão por vez. O Dashboard passa a ter um cartão personalizável **Próxima fatura**, que reúne as faturas em aberto dos cartões de crédito ativos, com nome do cartão, valor em aberto, vencimento e link para conferir a fatura ou registrar o pagamento.

Quando há mais de uma fatura em aberto, a de vencimento mais próximo é destacada com texto, sem depender apenas de cor. A lista é ordenada por vencimento e não depende do mês selecionado no Dashboard: o cartão sempre usa a data atual.

Para cada cartão ativo com ciclo configurado, a fatura em aberto é a de menor vencimento entre as faturas com valor restante maior que zero, dos ciclos já iniciados até o ciclo aberto atual. O ciclo aberto atual segue a mesma regra da tela Cartões: se hoje ainda não passou do dia de fechamento, é o mês do fechamento; caso contrário, é o mês seguinte. Isso garante que uma fatura recém-fechada e ainda não paga apareça, em vez de ser escondida pela fatura do próximo ciclo.

O valor em aberto é o restante da fatura, calculado como total menos pagamentos, nunca negativo, com as mesmas regras de [Cartões e faturas](2026-10-01-cartoes-e-faturas.md). Faturas pagas, cartões arquivados, cartões sem ciclo configurado, contas de outros tipos e faturas sem valor restante ficam fora da lista. O link de cada linha abre `/cartoes?cartao=<id>&mes=<mesFatura>`, onde a fatura pode ser conferida e paga pelo fluxo existente.

Esta SPEC complementa [Dashboard personalizável v2](2026-11-24-personalizacao-do-dashboard-v2.md), [Dashboard e projeção v2](2026-10-01-dashboard-e-projecao-v2.md) e [Status da conciliação no Dashboard](2026-11-28-status-da-conciliacao-no-dashboard.md).

## Critérios de aceitação

1. O Dashboard tem um cartão **Próxima fatura**, identificado pelo id `proxima-fatura`, visível por padrão ao final da ordem, inclusive para preferências já salvas que ainda não o incluem. Ele pode ser movido, ocultado, mostrado e restaurado pela personalização existente, sem alterar os demais cartões.
2. Para cada cartão de crédito ativo e com ciclo configurado, o cartão considera a fatura de menor vencimento com valor restante maior que zero entre os ciclos já iniciados até o ciclo aberto atual, inclusive quando esse vencimento já passou. Uma fatura fechada e não paga pode ser a escolhida; faturas totalmente pagas ou sem compras não entram.
3. Cada linha mostra o nome do cartão, o valor em aberto em reais (total menos pagamentos, nunca negativo), o vencimento em formato brasileiro e um link **Conferir ou pagar**, com nome acessível que identifica o cartão, como **Conferir ou pagar fatura de Nubank**.
4. O link abre `/cartoes?cartao=<id>&mes=<mesFatura>` na fatura correta do cartão, exibindo o total, o pago, o restante e a ação **Pagar fatura** quando houver valor em aberto.
5. As linhas são ordenadas pelo vencimento, da mais próxima para a mais distante; em caso de empate, pelo nome do cartão em ordem alfabética. Com duas ou mais linhas, a primeira recebe o destaque textual **Vencimento mais próximo** e um tratamento visual distinto; com apenas uma, não há esse destaque.
6. Cartões arquivados, contas que não são cartão de crédito, cartões sem ciclo configurado e faturas com restante zero ficam fora da lista. Se houver cartões ativos, mas nenhuma fatura em aberto, o cartão mostra **Nenhuma fatura em aberto** e um link para `/cartoes`. Se não houver nenhum cartão de crédito ativo, mostra **Nenhum cartão de crédito cadastrado** e um link para `/contas?novo=cartao`.
7. Pagamentos parciais atualizam o valor em aberto; pagar a fatura por completo remove a linha e, se houver outra fatura ainda em aberto para o mesmo cartão, ela passa a ser considerada. Novas transações, exclusões, alterações no ciclo, arquivamento do cartão e pagamentos refletem no cartão ao voltar ao Dashboard ou recarregar. O conteúdo não depende do mês escolhido no seletor do Dashboard.
8. O cartão não altera faturas, pagamentos, cartões ou qualquer dado financeiro, não cria entrada no histórico de alterações e não registra pagamento no próprio Dashboard; toda ação acontece na tela Cartões pelo link.
9. Em 360 px, o cartão permite ler nome, valor, vencimento e links sem rolagem horizontal. Os links são acionáveis por teclado e o destaque da fatura mais próxima é comunicado por texto, não apenas por cor.
10. Os testes cobrem: um cartão com fatura em aberto; vários cartões ordenados por vencimento; empate pelo nome; destaque apenas com mais de uma linha; fatura fechada e não paga; fatura paga e fatura sem compras; pagamento parcial e total; cartão arquivado, sem ciclo e conta comum; estados vazios; URL do link com cartão e mês corretos; independência do mês selecionado; personalização e preferências salvas sem o novo cartão.

## Fora do escopo

- Pagar fatura, alterar valor ou editar o ciclo diretamente no cartão do Dashboard.
- Notificações, alertas de vencimento, juros, multas ou cálculo de atraso.
- Histórico completo de faturas no Dashboard; o cartão mostra no máximo uma fatura em aberto por cartão.
- Faturas de ciclos futuros que ainda não começaram, cartões de crédito adicionais ou integração bancária.
- Mudanças no cálculo de faturas, pagamentos, limites, parcelamento ou na tela Cartões.
- Sincronizar os dados ou a personalização entre navegadores, perfis ou dispositivos.

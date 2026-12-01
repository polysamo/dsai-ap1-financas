# Remanejamento de orçamento entre categorias (2026-11-30)

## O quê e por quê

Na tela **Orçamento**, a pessoa poderá mover parte do limite mensal de uma categoria de despesa para outra, como R$ 80,00 de Lazer para Alimentação. A prévia mostra quanto restará em cada categoria após o remanejamento. A confirmação grava os dois limites juntos, preservando o total planejado do mês e os gastos já registrados.

O fluxo complementa o [orçamento mensal](2026-10-01-orcamento.md) e segue as regras de [subcategorias](2026-10-04-subcategorias.md) e o feedback definido no [redesenho de Orçamento](2026-10-05-redesenho-orcamento.md). A [visão anual](2026-10-01-orcamento-anual-e-rollover.md) continua lendo os mesmos limites mensais e aplica suas regras atuais de rollover.

## Critérios de aceitação

1. Em **Orçamento**, a ação **Remanejar limite** mostra o mês selecionado e permite escolher origem, destino e valor. As categorias devem ser de despesa, ativas e distintas. A origem precisa ter limite positivo no mês. Um destino sem limite recebe um limite inicial igual ao valor remanejado. Subcategorias são identificadas pelo nome completo. Quando faltam categorias elegíveis, a tela informa o motivo. Trocar de mês encerra a prévia sem gravar.
2. O valor deve ser positivo, expresso em centavos e de no máximo o limite definido da origem. Campo vazio, zero, valor inválido ou valor acima desse limite impede a confirmação e exibe o motivo. É possível remanejar o limite inteiro, caso em que a origem mantém um limite explícito de R$ 0,00.
3. Antes de confirmar, a prévia mostra o limite atual e o novo limite de cada categoria e quanto restará em cada uma. O restante é o novo limite menos o gasto que a tela já exibe para a categoria. Se o restante ficar negativo, a prévia sinaliza o estouro em texto e permite confirmar. Por exemplo, com R$ 200,00 de limite e R$ 150,00 de gasto em Lazer, e R$ 400,00 de limite e R$ 350,00 de gasto em Alimentação, remanejar R$ 80,00 deixa Lazer com limite de R$ 120,00 e restante de −R$ 30,00, e Alimentação com limite de R$ 480,00 e restante de R$ 130,00.
4. A **Soma dos limites** do mês deve continuar com o mesmo valor depois do remanejamento. A validação considera que uma subcategoria cujo pai tem limite fica fora dessa soma, inclusive quando criar um limite no destino muda quais subcategorias entram nela. Se a operação reduzir ou aumentar a soma, a prévia explica o motivo e impede a confirmação. Por exemplo, se Alimentação já tem limite, remanejar de Lazer para Alimentação › Restaurantes reduz a soma mensal e deve ser recusado. Remanejar entre duas subcategorias de Alimentação com limites definidos mantém a soma e é permitido.
5. A pessoa pode cancelar sem gravar. Ao confirmar, o app revalida a operação para o mês da prévia e grava a redução na origem e o aumento no destino como uma única alteração. Se os dados exibidos tiverem mudado desde a prévia, a pessoa precisa revisar o resultado atualizado antes de confirmar. Em caso de falha de gravação, o app informa o erro, mantém os campos preenchidos e preserva ambos os limites anteriores.
6. Após o sucesso, os dois limites e os indicadores de consumo são atualizados na tela e os limites persistem após recarregar. Os demais limites e as transações permanecem intactos. Ao criar um limite no destino, o gasto dessa categoria passa a compor o resumo conforme as regras atuais de gasto com limite e sem orçamento.
7. A confirmação mostra uma notificação com **Desfazer**. Desfazer restaura os dois limites em um único passo e volta a deixar o destino sem limite quando for o caso. Refazer reaplica os dois limites juntos.

## Fora do escopo

- Remanejamento entre meses ou operação com mais de duas categorias.
- Movimentação de dinheiro entre contas ou reclassificação de transações.
- Ação de remanejamento na tela **Orçamento anual** ou mudança nas regras de rollover e de totalização.

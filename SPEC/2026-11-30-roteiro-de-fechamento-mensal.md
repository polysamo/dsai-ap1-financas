# Roteiro de fechamento mensal (2026-11-30)

## O quê e por quê

O cliente descreve o fechamento do mês como uma rotina de três tarefas: conferir o saldo das contas com os extratos, pagar a fatura e revisar o orçamento. O Dashboard já tem entradas para essas tarefas, mas o usuário ainda precisa descobrir o que falta cruzando as telas. Um roteiro do mês reúne as pendências e abre cada tarefa no contexto certo.

Esta SPEC integra [Status da conciliação no Dashboard](2026-11-28-status-da-conciliacao-no-dashboard.md), [Conciliação de contas](2026-10-01-reconciliacao-de-contas.md), [Cartões e faturas](2026-10-01-cartoes-e-faturas.md) e [Orçamento](2026-10-01-orcamento.md). A revisão do mês e as escolhas do roteiro são locais.

## Critérios de aceitação

1. A ação **Revisar mês** no Dashboard abre o roteiro para o mês selecionado. O usuário também pode trocar de mês no roteiro. Os acessos para resolver pendências indicam a conta, o cartão e o ciclo da fatura ou o mês do orçamento, conforme a tarefa. Voltar ao roteiro mantém o mês escolhido.
2. O roteiro lista as contas ativas aceitas na Conciliação e permite escolher quais ficam na revisão daquele mês. Todas começam incluídas no primeiro acesso ao mês. A escolha persiste localmente e o resumo informa quantas contas foram excluídas da revisão. Se nenhuma conta estiver incluída, a etapa aparece como **Sem contas selecionadas**.
3. Uma conta incluída está em dia para o mês quando existe fechamento com data igual ou posterior ao último dia do mês e o saldo reconstruído bate com o extrato deste fechamento. Se mais de um fechamento atender a essas condições, a tela usa o de data mais recente. A tela mostra a data efetiva da conferência e sinaliza ausência de extrato, cobertura insuficiente ou divergência quando nenhum fechamento comprovar a cobertura do mês. Reabrir uma conciliação atualiza a cobertura conforme os fechamentos restantes. Movimentos posteriores à data coberta não tornam pendente um mês já coberto.
4. A etapa de faturas lista os cartões e os ciclos com vencimento no mês selecionado que têm valor a pagar ou pagamento registrado. Também mostra, com indicação de atraso, faturas de vencimentos anteriores ainda em aberto. Usa o vencimento real e o valor restante, inclusive após pagamento parcial ou quando fechamento e vencimento caem em meses diferentes. Sem faturas a pagar, indica a condição e oferece acesso a Cartões.
5. A etapa de orçamento mostra limites, gastos e categorias acima do limite segundo o Orçamento do mês. Se nenhum limite tiver sido definido, indica isso e mantém o acesso à tela do mês. O usuário pode registrar **Orçamento revisado** após conferir os dados. Se os valores de gasto ou limite exibidos para o mês mudarem, a etapa volta a pedir revisão.
6. O roteiro informa as pendências e indica que a revisão está concluída quando as tarefas aplicáveis estiverem resolvidas e o orçamento tiver sido revisado. Os estados são recalculados ao retornar das telas e ao recarregar. Consultar ou revisar o roteiro só grava as escolhas de acompanhamento e a confirmação da revisão do orçamento.
7. A navegação por teclado permite trocar o mês, definir as contas incluídas e abrir as tarefas. Os testes cobrem fechamento no último dia e em data posterior, reabertura, divergência, cartão com vencimento em outro mês, pagamento parcial, retorno ao mês certo e nova revisão após editar o orçamento.

## Fora do escopo

- Bloquear o mês inteiro ou alterar as travas por conta.
- Fechar conciliações, registrar pagamentos ou editar limites automaticamente.
- Gerar um relatório fiscal ou congelar uma fotografia definitiva do mês.

# Extrato unificado com saldo após cada movimento (2026-11-30)

## O quê e por quê

Em Contas, a pessoa poderá escolher uma conta e um período para consultar o saldo de abertura e acompanhar quanto cada movimento alterou o saldo. Hoje a tela mostra o saldo por conta, enquanto os movimentos são consultados em telas diferentes. Reuni-los em ordem de data ajuda a localizar o dia em que o saldo do app começou a divergir do extrato do banco.

Esta SPEC complementa [Redesenho de Contas](2026-10-04-redesenho-contas.md), [Transferências entre contas](2026-10-01-transferencias-entre-contas.md), [Cartões e faturas](2026-10-01-cartoes-e-faturas.md) e [Conciliação de contas](2026-10-01-reconciliacao-de-contas.md). A consulta é feita no navegador com os dados já registrados no app.

## Critérios de aceitação

1. Na tela **Contas**, a consulta do extrato permite selecionar uma conta por vez, incluindo cartões e contas arquivadas, e informar as datas de início e fim. As duas datas são obrigatórias e inclusivas. Um período de um único dia é válido. Campos ausentes, datas inválidas ou um fim anterior ao início recebem orientação para correção antes de exibir o extrato. Se a conta selecionada deixar de existir, a consulta pede outra conta. Quando nenhuma conta existe, a tela orienta a criar a primeira.
2. O **Saldo inicial do período** corresponde ao saldo inicial cadastrado mais os efeitos de todos os movimentos da conta com data anterior ao início. A lista traz somente os movimentos da conta entre as duas datas, inclusive. Em um período válido sem movimentos, aparece o saldo inicial do período e uma mensagem de lista vazia.
3. Cada linha mostra data, tipo, descrição ou identificação do movimento, valor com sinal e **Saldo após o movimento**. Receitas entram com sinal positivo e despesas com sinal negativo, incluindo transações importadas e ajustes de conciliação já registrados. Transferências saem da conta de origem e entram na conta de destino. Pagamentos de fatura saem da conta pagadora e entram no cartão. Cada transferência ou pagamento ocupa uma linha no extrato de cada conta envolvida, com o nome da outra conta. Uma baixa de agendamento com transação vinculada aparece pela própria transação.
4. As linhas vão da data mais antiga para a mais recente. No mesmo dia, transações e transferências seguem a ordem de criação quando disponível, seguidas pelos pagamentos de fatura. Os empates restantes seguem uma ordem estável com os dados existentes, preservada ao recarregar e ao mudar o período sem alterar os movimentos do dia. A interface informa que a sequência dentro do dia pode diferir da ordem bancária.
5. O saldo de cada linha soma o valor com sinal ao saldo imediatamente anterior, em centavos. O saldo da última linha coincide com o saldo calculado da conta até o fim do período. Em um período vazio, esse saldo corresponde ao saldo de abertura. Ao mudar a conta, o período ou os dados registrados, a consulta reflete a seleção e os dados atuais. Consultar o extrato é uma operação de leitura, inclusive em períodos conciliados.
6. A consulta permite selecionar a conta e as datas por teclado e ler o saldo de abertura e as linhas em telas estreitas. Todos os valores monetários do extrato respeitam a opção existente de ocultar valores. O sinal de entrada ou saída é legível sem depender da cor.
7. Para conferir o cálculo, uma conta com R$ 1.000,00 de saldo cadastrado e uma receita de R$ 100,00 anterior ao início abre o período com R$ 1.100,00. No primeiro dia, uma receita de R$ 200,00 seguida de uma despesa de R$ 50,00 leva o saldo a R$ 1.300,00 e depois a R$ 1.250,00. Uma transferência enviada de R$ 120,00 baixa o saldo a R$ 1.130,00. No último dia, uma transferência recebida de R$ 70,00 seguida de um pagamento de fatura de R$ 150,00 leva o saldo a R$ 1.200,00 e depois a R$ 1.050,00. Um movimento posterior ao fim fica de fora. O cartão correspondente mostra o pagamento como entrada de R$ 150,00.
8. Os testes cobrem a seleção na tela, os limites inclusivos, a validação do período, a lista vazia, a ordem e o saldo em movimentos do mesmo dia, as duas pontas de transferências e pagamentos, um ajuste de conciliação, uma transação vinculada à Agenda e a consulta de conta arquivada. A verificação inclui dados existentes com pagamentos de fatura sem horário de criação e a opção de ocultar valores.

## Fora do escopo

- Importar, exportar ou comparar extratos bancários automaticamente e apontar divergências.
- Editar movimentos, criar ajustes ou fechar e reabrir conciliações pelo extrato.
- Exibir várias contas em uma única consulta ou incluir previsões de movimentos ainda sem lançamento.

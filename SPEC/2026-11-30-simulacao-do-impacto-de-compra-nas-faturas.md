# Simulação do impacto de uma compra nas próximas faturas (2026-11-30)

## O quê e por quê

Em **Cartões**, a prévia de **Compra parcelada** passará a mostrar em quais faturas a compra entraria e quanto cada uma passaria a custar. A pessoa poderá comparar alternativas mudando a data da compra ou o número de parcelas no mesmo formulário. O app só registra a opção que a pessoa confirmar.

Esta SPEC amplia a prévia da divisão em parcelas e segue as regras de [Cartões e faturas](2026-10-01-cartoes-e-faturas.md). O total exibido segue a mesma distinção entre compras, estornos e pagamentos descrita em [Conferência de fatura de cartão por CSV](2026-11-30-conferencia-de-fatura-de-cartao-por-csv.md).

## Critérios de aceitação

1. Em **Cartões › Compra parcelada**, a pessoa vê o cartão selecionado. Com um cartão ativo e ciclo configurado, a prévia fica disponível ao preencher valor total, data da primeira parcela e número de parcelas válidos. Para a simulação, a data da compra é a data da primeira parcela do formulário atual. O número de parcelas deve ser inteiro de 2 a 48 e o total deve comportar pelo menos um centavo por parcela. Campos ausentes ou inválidos deixam a prévia indisponível e a tela indica o que falta corrigir. Se o cartão estiver sem ciclo configurado, a tela orienta a configurá-lo em **Contas**.

2. A prévia mostra todas as faturas afetadas em ordem de fechamento, com o mês de fechamento e a data de vencimento. Em cada fatura, identifica as parcelas pelo número, data e valor e mostra o total já lançado, o acréscimo da compra e o total projetado. A base considera os lançamentos já registrados para aquele cartão e ciclo, incluindo compras, parcelas de outras compras e estornos. Um ciclo sem lançamentos tem base de R$ 0,00. Pagamentos entram apenas no restante a pagar calculado na tela de fatura. O total projetado é o total já lançado mais a soma das parcelas simuladas daquele ciclo.

3. A divisão soma exatamente o valor da compra em centavos, com o resto na primeira parcela. Cada parcela segue o dia da primeira, limitado ao último dia de cada mês. A fatura reúne datas do dia seguinte ao fechamento anterior até o dia do fechamento atual, inclusive. Uma parcela datada no dia seguinte ao fechamento entra na próxima fatura. Se duas parcelas caírem no mesmo ciclo, ambas aparecem na mesma fatura e seus valores entram no acréscimo. Por exemplo, com fechamento no dia 28, as parcelas de 29/01/2027 e 28/02/2027 entram na fatura de fevereiro. A prévia aplica essas regras também na virada do ano e mostra o vencimento mesmo quando cai no mês seguinte ao fechamento.

4. Mudar o valor total, a data ou o número de parcelas atualiza a prévia no mesmo formulário e mantém os demais campos preenchidos. A pessoa pode alternar entre opções e comparar os valores antes de escolher. Por exemplo, com fechamento no dia 20, vencimento no dia 5 e totais já lançados de R$ 200,00 em dezembro de 2026 e R$ 50,00 em janeiro de 2027, sem lançamentos em fevereiro e março, uma compra de R$ 100,01 em duas parcelas datada de 20/12 projeta R$ 250,01 em dezembro e R$ 100,00 em janeiro. Mudar a data para 21/12 projeta R$ 100,01 em janeiro e R$ 50,00 em fevereiro. Com a data de 21/12 e três parcelas, os totais projetados são R$ 83,35 em janeiro e R$ 33,33 em fevereiro e março.

5. Abrir ou recalcular a prévia deixa o histórico e os dados gravados intactos. Fechar o formulário ou sair da tela descarta a simulação. Descrição e categoria podem ser preenchidas depois de simular. A ação final **Lançar compra parcelada** exige uma descrição preenchida, uma categoria de despesa ativa e as demais validações do lançamento atual. Se o cartão ficar indisponível, a confirmação é bloqueada com o motivo. Se a configuração do ciclo ou os totais exibidos mudarem após a revisão, o app mostra a prévia atualizada e exige que a pessoa confirme o novo resultado.

6. Uma confirmação bem-sucedida grava apenas a opção em revisão, como um único grupo de despesas parceladas. As faturas passam a mostrar os mesmos valores e ciclos da última prévia aceita. As parcelas ficam disponíveis após recarregar o app. Confirmações repetidas da mesma simulação não duplicam a compra. Se a gravação falhar, nenhuma parcela fica registrada e a pessoa recebe a mensagem de erro com os dados do formulário disponíveis para tentar de novo.

## Fora do escopo

- Comparação lado a lado, histórico, compartilhamento ou salvamento de simulações.
- Simulação em outros pontos de lançamento ou comparação entre cartões.
- Alterações nas regras de fechamento, vencimento, pagamentos e limite do cartão.
- Cálculo de juros, descontos, encargos ou comparação entre compra à vista e parcelada.

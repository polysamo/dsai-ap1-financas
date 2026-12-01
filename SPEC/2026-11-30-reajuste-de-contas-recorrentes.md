# Reajuste de contas recorrentes a partir de um mês (2026-11-30)

## O quê e por quê

Na Agenda, disponível em **Calendário**, a pessoa poderá corrigir o valor ou o vencimento de uma ocorrência ou aplicar um reajuste às ocorrências pendentes da mesma série a partir de um mês. Ao reajustar o aluguel, por exemplo, poderá conferir quais meses receberão o novo valor antes de confirmar, preservando os pagamentos já registrados.

A edição complementa as regras existentes da Agenda e preserva as baixas e os critérios de previsão do fluxo de caixa. [Calendário financeiro](2026-10-01-calendario-financeiro.md) · [Baixa de conta agendada com lançamento do extrato](2026-11-30-baixa-de-agendamento-por-extrato.md) · [Fluxo de caixa diário](2026-10-01-fluxo-de-caixa-diario.md)

## Critérios de aceitação

1. A ação **Editar ocorrência** está disponível na lista do mês e na lista de um dia para ocorrências recorrentes a pagar ou a receber com situação **Pendente** ou **Atrasado**. Uma ocorrência **Paga**, por baixa manual ou por vínculo com o extrato, fica indisponível para edição. A ocorrência escolhida identifica a série e o início do reajuste.

2. O escopo inicial **Somente esta ocorrência** permite alterar seu valor, sua data de vencimento ou ambos. A data pode cair em outro mês e, após a confirmação, a ocorrência aparece no mês do novo vencimento. O escopo **Esta e as seguintes pendentes** fica disponível ao iniciar por uma ocorrência **Pendente**. Abrange a ocorrência escolhida e as de numeração posterior do mesmo grupo com pagamento em aberto e vencimento de hoje em diante. A seleção segue a numeração da série mesmo após uma edição individual da data. Lacunas de exclusões são respeitadas e ocorrências de outras séries ficam de fora, mesmo com a mesma descrição.

3. A pessoa escolhe quais campos alterar. O valor informado deve ser maior que zero e expresso em centavos inteiros. A edição individual exige uma data válida quando o vencimento for alterado. No reajuste em série, a pessoa informa um dia inteiro de 1 a 31 para o vencimento. Cada ocorrência elegível mantém seu mês e ano de vencimento e usa esse dia, limitado ao último dia daquele mês. Assim, escolher o dia 31 resulta em 31 de janeiro, 28 ou 29 de fevereiro e 31 de março. Cada campo que ficou fora do reajuste mantém o dado registrado em cada ocorrência. A interface indica os campos inválidos e só permite confirmar quando todos os campos escolhidos forem válidos e houver ao menos uma ocorrência com mudança efetiva.

4. Antes da confirmação, a prévia mostra cada ocorrência que terá algum dado alterado, em ordem da série, com número, mês e ano de referência pelo vencimento atual e os valores e vencimentos antes e depois. Se uma edição individual mudar o mês, a nova data mostra o mês de destino. Por exemplo, se a pessoa escolher o aluguel de janeiro e aplicar um novo valor às seguintes pendentes, com janeiro e março pendentes e fevereiro já pago, a prévia mostra janeiro e março. Mudar o escopo ou os campos atualiza a prévia. Cancelar descarta a edição.

5. A confirmação revalida a seleção e os dados da prévia. Se o estado da Agenda ou a passagem do dia mudar o conjunto de ocorrências afetadas ou o conteúdo da prévia, a interface informa o motivo e exige nova confirmação após mostrar os dados atualizados. Se a ocorrência escolhida for excluída ou deixar de ser elegível para o escopo, a confirmação é recusada com o motivo. A operação grava em conjunto as alterações da última prévia confirmada. Em caso de falha na gravação, nenhuma ocorrência é alterada e os dados informados ficam disponíveis para nova tentativa.

6. Uma confirmação altera apenas os campos escolhidos das ocorrências da prévia. Os saldos, as transações e os vínculos de baixa são preservados. A Agenda recalcula a situação pelas datas atuais e atualiza a grade, as listas, os totais e os alertas. O **Fluxo de caixa** reflete os novos valores e vencimentos segundo suas regras de previsão. As alterações persistem após recarregar o app, inclusive para séries criadas antes da funcionalidade. O histórico global da sessão permite desfazer ou refazer o reajuste inteiro em um único passo, seguindo as restrições existentes da Conciliação.

## Fora do escopo

- Edição de lançamentos avulsos, ocorrências pagas e campos além de valor e vencimento.
- Criação, renumeração ou extensão de séries e alterações da frequência mensal.
- Reajuste percentual ou por índice, juros, multa, desconto e baixa em lote.
- Alterações nas recorrências da projeção mensal, em assinaturas, compras parceladas de cartão e dívidas.

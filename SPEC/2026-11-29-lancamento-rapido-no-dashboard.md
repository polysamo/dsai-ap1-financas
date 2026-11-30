# Lançamento rápido no Dashboard (2026-11-29)

## O quê e por quê

Para anotar um gasto como “café 8,50”, hoje é preciso abrir Transações. O Dashboard passa a oferecer o mesmo lançamento por texto para revisar, registrar e desfazer o gasto na própria tela. O fluxo segue [Lançamento rápido por texto](2026-10-04-lancamento-rapido.md) e [Redesenho de Transações](2026-10-04-redesenho-transacoes.md).

## Critérios de aceitação

1. Com pelo menos uma conta ativa, o Dashboard exibe um campo **Lançamento rápido** perto do cabeçalho, fora da grade do [Dashboard personalizável](2026-11-24-personalizacao-do-dashboard-v2.md). Ele continua acessível com todos os cartões ocultos. Sem conta ativa, o campo fica oculto e seguem valendo as condições do estado de primeiros passos. O acesso **Nova transação** continua levando a Transações.
2. A mesma frase, com os mesmos dados e a mesma data de referência, gera a mesma interpretação ou mensagem de erro nas duas telas. Valem a sintaxe, as sugestões, a ajuda e os tipos de transação já aceitos em Transações. Sem data na frase, vale hoje, independentemente do mês selecionado no Dashboard.
3. Enquanto se digita, a prévia mostra tipo, valor, data, conta, categoria, descrição e tags, quando presentes, ou exibe o erro de interpretação junto ao campo. A prévia é anunciada por tecnologia assistiva. Digitar ou revisar a prévia não grava dados. Sem uma interpretação válida, a confirmação fica indisponível.
4. Enter ou **Lançar** confirma uma única transação pelo mesmo fluxo de gravação de Transações. Se a gravação falhar, o app mostra o motivo, mantém a frase disponível para correção e não cria transação nem entrada no histórico. Isso inclui uma data protegida para a conta escolhida, conforme [Bloqueio de períodos conciliados por conta](2026-11-28-bloqueio-de-periodos-conciliados-por-conta.md).
5. Ao registrar com sucesso, o campo é limpo, o lançamento fica disponível em Transações e a notificação informa a descrição e o valor, com a ação **Desfazer** do histórico existente. Cada lançamento gera uma única entrada no histórico. Acionar **Desfazer** enquanto o lançamento for a última alteração registrada remove a transação. O registro e o desfazer atualizam os indicadores afetados, como **Despesas do mês** quando a despesa pertence ao mês exibido, sem trocar a tela nem o mês selecionado.
6. O campo, a ajuda, **Lançar** e **Desfazer** são operáveis por teclado. Em 360 px, o fluxo funciona sem rolagem horizontal.
7. Os testes cobrem acesso com todos os cartões ocultos, estado sem conta ativa, prévia sem gravação, frase inválida, recusa em período conciliado com preservação da frase, confirmação por Enter e pelo botão, atualização dos indicadores e desfazer sem sair do Dashboard. Um cenário com outro mês selecionado verifica a data padrão e a preservação da seleção. O fluxo de Transações continua coberto pelos testes existentes.

## Fora do escopo

- Novos formatos de texto, teto de valor específico para o Dashboard, parcelamento e transferências por texto.
- Mudanças na grade personalizável, nos cálculos do Dashboard ou nas regras do histórico global de alterações.

# Modelos de lançamento rápido (2026-11-30)

## O quê e por quê

Para gastos pequenos que se repetem, como café ou transporte, o lançamento rápido já evita o formulário completo. Um modelo reutilizável poupa digitar a mesma descrição, conta e categoria toda vez, mantendo a prévia e a confirmação antes da gravação.

Esta SPEC complementa [Lançamento rápido por texto](2026-10-04-lancamento-rapido.md), [Lançamento rápido no Dashboard](2026-11-29-lancamento-rapido-no-dashboard.md) e [Categorias e transações](2026-10-01-categorias-e-transacoes.md). Os modelos são dados locais do usuário.

## Critérios de aceitação

1. A prévia válida do lançamento rápido oferece **Salvar como modelo**, com nome, descrição, tipo, conta, categoria, tags e valor opcional. O usuário pode escolher deixar o valor em branco no modelo para informar a cada uso. Salvar o modelo por essa ação não cria uma transação.
2. Os mesmos modelos aparecem nas telas de Transações e Dashboard, perto do lançamento rápido. É possível listar, renomear, editar e excluir um modelo. Nomes vazios ou repetidos são recusados com mensagem junto ao campo, considerando maiúsculas, acentos e espaços extras. Excluir um modelo preserva os lançamentos criados com ele.
3. Ao escolher um modelo, o app abre a prévia editável com a data local de hoje, independentemente da data usada quando o modelo foi criado ou do mês exibido no Dashboard. O usuário pode ajustar os dados para este lançamento, sem alterar o modelo, e precisa informar um valor válido quando o campo veio vazio.
4. O formulário verifica se a conta e a categoria do modelo ainda estão ativas e compatíveis. Quando alguma foi arquivada ou removida, a prévia informa qual referência precisa ser corrigida e permite escolher uma alternativa antes de confirmar. Uma data protegida segue as regras da conciliação. Qualquer recusa mantém os dados digitados disponíveis.
5. Confirmar a prévia usa a gravação normal de Transações, cria um único lançamento e oferece **Desfazer** pelo histórico existente. Selecionar um modelo, editar a prévia ou cancelar a operação não movimenta o saldo. Dados salvos ou backups anteriores sem modelos continuam carregando, e um novo backup completo inclui os modelos.
6. Os testes verificam a persistência e o acesso pelas duas telas, prévia sem gravação, valor variável, data padrão com mês diferente no Dashboard, conta ou categoria arquivada, lançamento recusado por período fechado e desfazer sem perder o modelo.

## Fora do escopo

- Agendar ou repetir lançamentos automaticamente, inclusive por recorrência.
- Criar modelos de transferências, parcelamentos ou pagamentos de fatura.
- Sincronizar modelos entre dispositivos fora da restauração do backup.

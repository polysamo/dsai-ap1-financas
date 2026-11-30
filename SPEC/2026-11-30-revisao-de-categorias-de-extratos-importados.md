# Revisão de categorias de extratos importados (2026-11-30)

## O quê e por quê

Quando uma importação deixa vários lançamentos em **Outros**, corrigir as categorias linha a linha atrasa a revisão do mês. A pessoa poderá abrir os lançamentos que ainda precisam de categoria, revisar grupos pelo nome que aparece no extrato e aplicar a mesma categoria às linhas que confirmar.

O fluxo complementa [Tags e regras de categorização](2026-10-01-tags-e-regras.md), [Edição em lote de transações](2026-10-04-edicao-em-lote.md) e [Importação e conciliação de extrato no mesmo fluxo](2026-11-28-importacao-e-conciliacao-de-extrato.md). A revisão usa os dados importados e as categorias do próprio navegador.

## Critérios de aceitação

1. Em Transações, a ação **Revisar categorias importadas** lista receitas e despesas importadas por CSV, OFX ou QFX que ainda estão em **Outros**, com acesso ao lançamento original. É possível filtrar por conta e mês. Um acesso no resultado da importação abre a revisão limitada àquele lote. A revisão pode ser aberta novamente enquanto houver lançamentos elegíveis no lote.
2. As linhas são agrupadas por descrição normalizada e tipo, mantendo a descrição original, a data, o valor e a conta de cada lançamento visíveis. Receitas e despesas de mesma descrição ficam em grupos diferentes. Linhas sem descrição aparecem individualmente. O usuário pode selecionar um grupo e desmarcar qualquer linha antes de confirmar.
3. O app pode sugerir uma categoria ativa do tipo correto usando a regra de categorização existente ou, em sua ausência, transações já categorizadas com a mesma descrição normalizada e o mesmo tipo. A indicação explica de onde veio a sugestão. Na ausência de evidência, ou se o histórico contém categorias ativas conflitantes e não há regra aplicável, o usuário escolhe a categoria.
4. A interface mostra a categoria escolhida, a quantidade de linhas selecionadas e o que será alterado. Ao confirmar, o app pula linhas removidas ou categorizadas por outro fluxo e informa quantas foram alteradas e quantas foram puladas. Se a categoria deixar de ser válida ou nenhuma linha puder ser alterada, a gravação é recusada e a revisão permite corrigir a seleção. Uma falha de gravação mantém todas as categorias anteriores.
5. Alterar apenas a categoria é permitido em movimentos protegidos quando o lançamento continua financeiramente idêntico. Conta, data, tipo, valor, tags e marcações da conciliação são preservados. A revisão confirmada grava uma única alteração no histórico e pode ser desfeita conforme as regras atuais.
6. Para um grupo com descrição, o usuário pode abrir o formulário existente de Regras com um padrão de igualdade e os campos preenchidos. Criação e aplicação a lançamentos existentes passam pelas respectivas confirmações. Se já houver uma regra ativa que prevaleça sobre esse padrão, a interface indica a regra antes de salvar e oferece acesso para revisá-la.
7. Os testes cobrem grupos de dois tipos com a mesma descrição, ausência de descrição, sugestões conflitantes, filtros por lote, linha desmarcada, categoria arquivada, revisão de lançamento em período protegido e desfazer sem alterar a conciliação.

## Fora do escopo

- Aplicar categorias ou criar regras sem confirmação.
- Alterar valores, contas, datas, tags ou descrições na revisão.
- Classificação com serviço externo ou agrupamento por semelhança de comerciantes.

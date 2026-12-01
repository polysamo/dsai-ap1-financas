# Importação e conciliação de extrato no mesmo fluxo (2026-11-28)

## O quê e por quê

Hoje, depois de revisar e importar um extrato, o usuário precisa marcar lançamentos manualmente ou colar o mesmo extrato na tela de Conciliação. A partir da prévia de CSV, OFX ou QFX, o usuário poderá continuar direto para a conferência do saldo da conta escolhida, com as transações identificadas já marcadas no rascunho. O fechamento continua sendo uma decisão do usuário depois de revisar o resultado.

Esta SPEC complementa [Importação de CSV](2026-10-01-importacao-csv.md), [Importação de OFX](2026-10-01-importacao-ofx.md) e [Conciliação de contas](2026-10-01-reconciliacao-de-contas.md). O processamento e a gravação continuam no navegador, compatíveis com o deploy estático.

## Critérios de aceitação

1. Após a prévia, as rotas `/importar` e `/importar-ofx` oferecem **Importar e conciliar** para contas ativas que aceitam conciliação. A ação reaproveita a conta selecionada, o mapeamento, as categorias e a seleção feitas na prévia. A importação avulsa continua disponível, inclusive para contas que a aceitam sem conciliação.
2. As linhas válidas e selecionadas criam transações e ficam marcadas no rascunho. Linhas válidas deixadas de fora por serem duplicatas podem marcar lançamentos já registrados. A associação dá preferência ao FITID disponível para OFX/QFX e usa data, valor com sinal e descrição normalizada como alternativa. A comparação se restringe à conta escolhida e a associação é de uma linha para uma transação. Linhas novas desmarcadas, inválidas ou com correspondência ambígua ficam de fora. O fluxo sinaliza as linhas ambíguas para revisão manual. Transações já conciliadas permanecem no seu fechamento original.
3. Um extrato que só contém lançamentos já registrados pode abrir a conciliação sem gravar uma importação vazia quando houver correspondências para conferir. Se não houver lançamentos novos nem correspondências elegíveis, o fluxo informa o motivo e não grava alterações.
4. A importação e a atualização do rascunho são gravadas juntas. Se qualquer validação ou a gravação falhar, a prévia permanece disponível e o estado anterior fica íntegro. Quando a gravação é bem-sucedida, a tela de Conciliação abre na conta escolhida e o rascunho fica disponível após recarregar.
5. Em rascunho novo, um saldo OFX/QFX com data válida no extrato selecionado preenche a data e o saldo do banco. Para CSV ou quando esses dados estiverem incompletos, o usuário informa a data e o saldo na Conciliação. Se a conta já tiver rascunho, o fluxo avisa antes de prosseguir, preserva os campos e as marcações existentes e acrescenta as novas marcações sem duplicá-las. Os lançamentos após a data de corte não entram na conferência até o usuário escolher uma data que os inclua.
6. Na Conciliação, o usuário revisa as marcações, o saldo do banco, o saldo conciliado, a diferença e os movimentos pendentes. A ação integrada nunca fecha uma conciliação nem cria ajuste por conta própria. O fechamento, o ajuste explícito e a reabertura seguem as regras da Conciliação existente.
7. Desfazer a importação diretamente remove também as referências do lote nos rascunhos. Se algum lançamento do lote pertencer a uma conciliação fechada, o desfazer direto pede a reabertura dessa conciliação antes de remover o lote. O desfazer e refazer global reverte importação e rascunho juntos, na ordem do histórico.
8. Os testes exercitam o fluxo pelas telas de CSV e OFX, a seleção da conta ao chegar na Conciliação, a persistência do rascunho, a associação de lançamentos já registrados, ambiguidades, extratos sem novos lançamentos, preservação de rascunhos, diferença de saldo e desfazer sem deixar referências inválidas.

## Fora do escopo

- Bloqueio geral de períodos fechados nas telas de edição e lançamentos retroativos.
- Conciliação de faturas ou fechamento simultâneo de várias contas.
- Integração bancária, sincronização e armazenamento remoto.

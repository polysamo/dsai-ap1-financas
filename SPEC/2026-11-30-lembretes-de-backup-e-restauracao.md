# Lembretes de backup e restauração na abertura (2026-11-30)

## O quê e por quê

O app guarda tudo no `localStorage` do navegador, e o arquivo JSON gerado por **Exportar dados** é a única cópia dos dados fora dele. Hoje essa ação fica dentro de Configurações, nada registra quando foi o último backup e o usuário só percebe que precisa de uma cópia quando já perdeu os dados ou trocou de computador. A restauração também fica escondida no mesmo lugar, o que atrapalha justamente quem está começando em uma máquina nova.

Esta parte registra a data do último backup gerado e usa essa data para lembrar o usuário no Dashboard. O lembrete aparece quando já existe pelo menos uma conta ou transação e o último backup foi feito há mais de 30 dias ou nunca foi feito. O próprio aviso oferece **Fazer backup**, que gera o mesmo arquivo de **Exportar dados** e atualiza a data. A tela de primeiros passos do Dashboard, exibida sem contas e transações, ganha um destaque **Restaurar backup** para trazer o arquivo exportado no computador antigo pelo fluxo de importação existente.

A data fica numa chave própria do `localStorage`, `financas:backup`, no formato `{ ultimoBackup: "AAAA-MM-DD" }`, fora do `AppState`: não entra na exportação, não altera a versão do esquema e não é gravada em `financas:estado`. O registro vale apenas no navegador atual. Importar ou restaurar um arquivo não conta como backup gerado, porque a cópia veio de outro lugar.

Esta SPEC complementa [Configurações](2026-10-01-configuracoes.md), [Visão geral](2026-10-01-visao-geral.md), [Onboarding e ajuda](2026-10-01-onboarding-e-ajuda.md) e [Dashboard personalizável v2](2026-11-24-personalizacao-do-dashboard-v2.md).

## Critérios de aceitação

1. Acionar **Exportar dados** em Configurações grava em `financas:backup` a data local do dia no formato `AAAA-MM-DD`; um novo backup substitui a data anterior. O JSON baixado não contém essa chave, a versão do esquema não muda e `financas:estado` não é escrito por causa do registro.
2. Somente o backup completo em JSON conta para a data. Exportações de relatórios em CSV e outros downloads não alteram `financas:backup`. A seção Dados mostra **Último backup: dd/mm/aaaa** ou **Nenhum backup gerado** conforme o registro.
3. Com pelo menos uma conta ou transação, o Dashboard exibe um aviso de backup quando nunca houve backup gerado ou quando a data registrada está a mais de 30 dias de hoje. No caso antigo, o aviso informa a data do último backup em formato brasileiro; no caso nunca feito, informa que nenhum backup foi gerado. O aviso não depende do mês selecionado.
4. O aviso fica fora da grade de cartões personalizáveis, continua visível com todos os cartões ocultos e não aparece quando não há contas nem transações, mesmo que nunca tenha havido backup.
5. O aviso oferece a ação **Fazer backup**, operável por teclado. Acioná-la gera o mesmo arquivo JSON de **Exportar dados**, com o mesmo nome e conteúdo, registra a data do dia, remove o aviso e mostra uma confirmação de sucesso. A ação não altera dados financeiros nem cria entrada no histórico de alterações. Se a data não puder ser gravada, o arquivo ainda é baixado, o app informa a falha e o aviso permanece.
6. Um backup feito pelo Dashboard ou por Configurações atualiza imediatamente o aviso e o texto da seção Dados. A data sobrevive a recarregar a página; com 30 dias ou menos, o aviso do Dashboard não aparece. Registro com JSON inválido, formato inesperado ou data inválida é tratado como nunca feito, sem erro na tela.
7. A tela de primeiros passos mantém os passos existentes e ganha um destaque **Restaurar backup**, visualmente distinto dos passos numerados e da opção de dados de exemplo, com texto que explica que ele usa o arquivo JSON exportado no outro computador. O destaque tem nome acessível, é alcançável por teclado e não depende só de cor.
8. Acionar **Restaurar backup** abre o fluxo de importação existente, com seleção de arquivo e confirmação explícita antes de substituir o conteúdo atual. Cancelar ou escolher um arquivo inválido mantém os dados como estavam e mostra a mensagem de erro existente; concluir a restauração substitui os dados, faz a tela de primeiros passos desaparecer e exibe os dados importados no Dashboard. Restaurar não atualiza a data do último backup gerado.
9. **Apagar todos os dados** remove também `financas:backup`, junto das demais chaves com o prefixo do app. Sem dados, o Dashboard não mostra aviso, e a seção Dados volta a informar **Nenhum backup gerado**.
10. O aviso, o botão **Fazer backup** e o destaque **Restaurar backup** funcionam em 360 px sem rolagem horizontal; os estados e resultados são comunicados por texto e a mudança após gerar o backup é anunciada a tecnologias assistivas.
11. Os testes cobrem: registro da data ao exportar, exibição da data em Dados, aviso de nunca feito, aviso antigo com mais de 30 dias, ausência de aviso com 30 dias ou menos, ausência de aviso sem dados, geração de backup pelo aviso com remoção imediata, falha ao gravar a data, persistência após recarregar, registro inválido, limpeza em **Apagar todos os dados**, destaque de restauração nos primeiros passos, cancelamento, arquivo inválido, restauração bem-sucedida e restauração que não conta como backup. Também verificam que os dados financeiros e o histórico de alterações não mudam ao gerar o backup.

## Fora do escopo

- Backup automático, agendado, em nuvem ou por e-mail, e lembretes em outras telas além do Dashboard.
- Notificações push, do sistema operacional ou por e-mail.
- Dispensar, adiar ou silenciar o aviso de backup; ele permanece até um novo backup ou até os dados serem apagados.
- Histórico de backups, múltiplos arquivos, escolha de pasta ou restauração sem confirmação.
- Alterar o formato, o nome ou o conteúdo do arquivo exportado, inclusive para incluir preferências, personalização do Dashboard, onboarding ou a própria data de backup.
- Sincronizar a data de backup entre navegadores, perfis ou dispositivos.
- Tornar o limite de 30 dias configurável ou criar outras regras de antiguidade.

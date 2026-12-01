# Backup automático em pasta escolhida (2026-11-30)

## O quê e por quê

Em **Configurações → Dados → Backup**, o usuário baixa um JSON com os dados do app e pode restaurá-lo pela ação **Importar dados**. O backup automático reduz a chance de perder alterações entre downloads manuais. Depois de escolher uma pasta, o usuário passa a ter cópias atualizadas enquanto o app estiver aberto, em execução e com permissão de escrita.

O navegador controla quais pastas podem ser escolhidas e pode pedir autorização novamente entre sessões. A seleção exige uma ação do usuário em navegador compatível e em contexto seguro. **Exportar dados** oferece o download manual em qualquer estado do backup automático. [MDN — seleção de pasta](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) · [MDN — permissão de escrita](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemHandle/queryPermission)

Uma pasta local espelhada pelo Google Drive para computador pode ser escolhida nas mesmas condições de qualquer pasta. O app grava o arquivo local e o Drive para computador cuida da sincronização. [Ajuda do Google Drive — espelhamento de arquivos](https://support.google.com/drive/answer/13401938?hl=pt-BR)

Esta SPEC complementa as regras de exportação e restauração de [Visão geral](2026-10-01-visao-geral.md) e a seção Dados de [Configurações](2026-10-01-configuracoes.md).

## Critérios de aceitação

1. O backup automático começa desligado. No cartão **Backup**, o usuário pode escolher, trocar ou desvincular a pasta. A escolha abre o seletor do navegador por ação explícita. O app só ativa ou troca o destino com autorização de escrita. Se a seleção for cancelada ou a nova pasta for recusada, a configuração anterior continua valendo.
2. O cartão mostra o nome da pasta configurada, o estado do backup e, quando houver uma cópia concluída no destino atual, a data e a hora da última gravação bem-sucedida. Os controles são operáveis por teclado e as mensagens de estado e erro são acessíveis sem depender de cor.
3. A pasta é lembrada no mesmo perfil de navegador e na mesma origem. Ao recarregar ou reabrir o app, o backup volta a funcionar se a permissão de escrita estiver válida. Se a permissão estiver pendente ou revogada, o app suspende as gravações, informa o motivo e oferece uma ação explícita para reautorizar ou escolher outra pasta. Somente a configuração do backup, incluindo a referência da pasta, pode usar outro armazenamento local além de `localStorage`. Essa configuração fica fora do `AppState` e do JSON exportado. [MDN — persistência da referência a uma pasta](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API#user-visible_file_system)
4. Ao ativar o backup ou confirmar outro destino com permissão de escrita, o app tenta gravar a primeira cópia assim que houver um estado válido salvo no navegador. Depois, uma nova cópia é devida quando houver mudança no conteúdo exportável desde a última cópia e tiverem passado pelo menos 24 horas desde aquela gravação. O app verifica cópias devidas ao reabrir ou voltar a executar e enquanto permanece aberto, mesmo fora de Configurações. Depois de reautorizar, uma cópia devida é tentada sem aguardar outra mudança. O app fechado ou suspenso pelo navegador não executa cópias.
5. Cada gravação gera um novo arquivo `.json` com nome que identifica a data e hora da cópia. Cópias e outros arquivos preexistentes são preservados mesmo se houver colisão de nomes. O conteúdo segue o mesmo formato JSON versionado de **Exportar dados**, usa o último estado salvo com sucesso e pode ser restaurado por **Importar dados** após a confirmação já existente. Se os dados não puderem ser carregados, inclusive por JSON corrompido ou versão de esquema futura, o backup é suspenso e o fluxo atual de recuperação continua disponível. Abas simultâneas do mesmo perfil e origem seguem a mesma cadência de backup.
6. Quando o navegador ou o contexto não oferecer escrita em pasta, o cartão explica a indisponibilidade e mantém **Exportar dados** utilizável. Quando uma gravação falhar, por exemplo por pasta removida ou disco cheio, o cartão informa a falha, conserva o registro da última cópia bem-sucedida e oferece nova tentativa, troca de pasta e download manual. A falha do backup não impede o uso do app nem desfaz alterações já salvas no navegador. O download manual exige acionamento do usuário.
7. Desvincular a pasta ou confirmar **Apagar todos os dados** remove a configuração local de backup e impede que novas gravações comecem, inclusive as agendadas, em abas do mesmo perfil e origem. O cartão informa que as cópias já gravadas continuam na pasta. Para uma pasta espelhada, o estado do app indica somente a gravação local.
8. A verificação cobre a primeira cópia, o intervalo de 24 horas com mudanças e sem mudanças, a retomada após reabrir, a revogação e a renovação de permissão, o cancelamento da troca de pasta, a restauração pelo fluxo atual, a falha de gravação, o download manual sem suporte, a cadência com duas abas e a interrupção ao desvincular ou apagar os dados. A gravação em uma pasta escolhida deve ser conferida em um navegador com suporte à seleção de diretórios.

## Fora do escopo

- Integração direta com APIs de nuvem, login, verificação de sincronização e restauração automática.
- Criptografia dos arquivos, envio de notificações e configuração da frequência pelo usuário.
- Exclusão automática de cópias anteriores e execução de backups com o app fechado.

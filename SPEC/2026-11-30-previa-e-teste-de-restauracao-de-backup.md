# Prévia e teste de restauração de backup (2026-11-30)

## O quê e por quê

A troca de computador foi citada pelo cliente como motivo para facilitar a recuperação dos dados. A cópia pode ser antiga, estar incompleta ou pertencer a outro conjunto de contas. Antes de substituir os dados do navegador, o usuário poderá conferir o conteúdo da cópia e testar se ela é restaurável.

Esta SPEC complementa [Configurações](2026-10-01-configuracoes.md), [Lembretes de backup e restauração na abertura](2026-11-30-lembretes-de-backup-e-restauracao.md) e [Backup automático em pasta escolhida](2026-11-30-backup-automatico-em-pasta-escolhida.md). A leitura, a comparação e a restauração acontecem no navegador.

## Critérios de aceitação

1. Em **Configurações → Dados → Backup**, **Testar backup** abre o seletor de arquivos e valida se a cópia pode ser restaurada por esta versão do app. **Restaurar backup**, tanto em Configurações quanto nos primeiros passos do Dashboard, usa a mesma validação e mostra a prévia antes da confirmação. O fluxo usa os formatos já aceitos pela restauração, inclusive os backups JSON existentes.
2. A validação usa as regras da restauração, inclusive a migração dos arquivos de versões antigas suportadas. Se o formato exigir senha, ela é solicitada pelo fluxo correspondente. Arquivo inválido, senha incorreta ou versão incompatível é informado com orientação de correção. O erro impede a restauração e permite escolher ou tentar o arquivo novamente.
3. A prévia identifica o arquivo selecionado, o número de contas e de transações, o intervalo de datas com transações e a existência de fechamentos de conciliação. A data de geração do backup aparece apenas quando disponível no próprio arquivo. Quando houver dados atuais legíveis, a prévia mostra as mesmas informações para comparar. Sem dados atuais, indica que o navegador está vazio. Se o estado atual estiver corrompido, a tela informa que a comparação está indisponível e preserva a opção existente de exportar os dados brutos.
4. Testar, cancelar ou fechar a prévia não substitui dados, limpa o histórico de alterações nem atualiza a data do último backup gerado. A verificação também está disponível quando o navegador está vazio. Para tentar outro arquivo, o usuário pode sair da prévia e selecionar uma nova cópia.
5. No fluxo de restauração, a prévia permite confirmar a substituição depois de indicar quais dados serão trocados. Com dados atuais legíveis, oferece o download de uma cópia deles pelo mecanismo existente antes da confirmação. A restauração continua uma ação explícita. Se falhar ao gravar, o app informa o erro, mantém o estado atual e permite tentar novamente sem escolher o arquivo de novo.
6. Os testes cobrem arquivo antigo migrável, arquivo inválido, versão futura, estado vazio ou ilegível, teste sem alterações no armazenamento e no histórico, cópia dos dados atuais, confirmação e falha de gravação. Os formatos protegidos já aceitos seguem os mesmos cenários de prévia e restauração, incluindo senha incorreta.

## Fora do escopo

- Mesclar dois conjuntos de dados ou restaurar apenas algumas contas.
- Alterar o formato do backup ou criar um novo método de criptografia.
- Recuperar arquivos ausentes ou garantir a sincronização de cópias em nuvem.

# Backup com senha e restauração local (2026-11-30)

## O quê e por quê

O backup JSON atual é uma cópia legível de todos os dados financeiros. Quem guarda o arquivo em nuvem, pendrive ou e-mail expõe contas, transações e saldos a qualquer pessoa com acesso ao arquivo. Esta parte oferece **criptografia opcional** do backup no próprio navegador: o usuário escolhe uma senha, o arquivo sai protegido e essa senha é pedida ao restaurar. Nada é enviado a servidor e a senha não é guardada pelo app.

A ação **Exportar dados** continua gerando o JSON sem senha, exatamente como hoje. Ao lado dela, **Exportar com senha** abre um diálogo com senha e confirmação, criptografa o estado com a Web Crypto API e baixa `financas-AAAA-MM-DD-protegido.json`. A restauração, tanto em Configurações > Dados quanto no destaque **Restaurar backup** dos primeiros passos, detecta o formato pelo conteúdo: backup JSON comum continua entrando sem senha; backup protegido abre um diálogo de senha antes de qualquer substituição.

O arquivo protegido é um envelope JSON com um marcador próprio, metadados não sensíveis e os dados cifrados. A chave é derivada da senha com PBKDF2-HMAC-SHA-256 e a cifra é AES-GCM de 256 bits, com salt e IV aleatórios por exportação. A senha não entra no arquivo, no `localStorage`, no `AppState`, na URL, no histórico do navegador ou em logs.

Antes de pedir confirmação para substituir os dados atuais, o app abre e valida todo o conteúdo: no backup comum, pelo mesmo `importarJson`/migração de esquema já usado; no protegido, decifra e aplica a mesma validação ao JSON interno. Senha errada, arquivo corrompido, envelope inválido ou esquema incompatível não substituem nada.

Esta SPEC complementa [Configurações](2026-10-01-configuracoes.md), [Lembretes de backup e restauração na abertura](2026-11-30-lembretes-de-backup-e-restauracao.md) e [Visão geral](2026-10-01-visao-geral.md), usando a [Web Crypto API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API).

## Critérios de aceitação

1. A seção Dados mantém **Exportar dados** com o mesmo comportamento, nome e conteúdo JSON atuais. A ação **Exportar com senha** abre um diálogo com dois campos de senha, **Senha** e **Confirmar senha**, ambos do tipo senha; senha vazia, com menos de 8 caracteres ou diferente da confirmação é recusada junto ao campo. O diálogo avisa que, sem a senha, o backup não pode ser recuperado pelo app.
2. Ao confirmar uma senha válida, o app gera e baixa `financas-AAAA-MM-DD-protegido.json`, registra a data em `financas:backup`, fecha o diálogo e informa o sucesso. Se a gravação da data falhar, o arquivo ainda é baixado e o app informa a falha, como no backup comum.
3. O arquivo protegido é um JSON com `formato: "financas-backup-protegido"`, `versao: 1`, `cifra: "AES-GCM-256"`, `kdf: "PBKDF2-SHA-256"`, `iteracoes: 600000`, `salt` e `iv` em base64 e `dados` em base64. O salt tem 16 bytes e o IV tem 12 bytes, ambos aleatórios em cada exportação. O conteúdo cifrado é o mesmo JSON do estado usado por **Exportar dados**.
4. O envelope não contém dados financeiros legíveis, senha, chave derivada ou saldo. Exportar duas vezes com a mesma senha e o mesmo estado gera arquivos diferentes.
5. Se `crypto.subtle` não estiver disponível, o botão **Exportar com senha** fica desabilitado e o cartão informa que a criptografia não está disponível neste navegador; se a criptografia falhar durante a operação, o diálogo mostra o erro e não gera sucesso falso. Em ambos os casos a página não quebra e **Exportar dados** continua funcionando.
6. A restauração em Configurações > Dados e o **Restaurar backup** dos primeiros passos aceitam os dois formatos. Backup JSON comum segue direto para a validação e a confirmação atuais, sem pedir senha.
7. Ao escolher um arquivo protegido, o app pede a senha em diálogo modal antes de qualquer substituição. Acertar a senha decifra o conteúdo e aplica a mesma validação de JSON, migração de esquema e estrutura usada pelo backup comum; só depois o app mostra a confirmação de substituição.
8. Senha errada, arquivo corrompido ou dados adulterados mostram erro de senha ou arquivo inválido, mantêm o diálogo aberto para nova tentativa e não alteram nem confirmam a substituição dos dados atuais. Cancelar o diálogo deixa tudo como estava.
9. Backup comum inválido, JSON corrompido, esquema de estado futuro ou envelope protegido de versão futura são recusados com mensagem clara e sem confirmação de importação. Envelope com marcador conhecido, mas salt/IV de tamanho errado, iterações fora da faixa aceita ou campos ausentes, também é recusado sem tentar decifrar. O arquivo só é substituído após a confirmação explícita existente.
10. A senha digitada não é gravada em `localStorage`, `AppState`, exportação, URL, histórico ou logs, e é descartada ao fechar o diálogo. Restaurar um backup, protegido ou não, não atualiza a data do último backup gerado.
11. O botão de exportação protegida e o diálogo de senha são operáveis por teclado, têm rótulos acessíveis, mensagens de erro anunciadas e funcionam em 360 px sem rolagem horizontal. O processamento assíncrono mantém o botão ocupado/desabilitado sem bloquear o restante da página.
12. Os testes cobrem: backup comum inalterado e data registrada; envelope com os campos e parâmetros corretos; salt/IV diferentes entre exportações; ausência de conteúdo legível; regras de senha; criptografia indisponível; restauração protegida com senha correta, senha errada e arquivo adulterado; envelope com parâmetros inválidos; restauração comum sem pedir senha; ambos os pontos de restauração; validação antes da confirmação; versão futura; cancelamento; ausência de senha no armazenamento e de alteração da data do último backup ao restaurar.

## Fora do escopo

- Criptografar o `localStorage`, o `AppState` em repouso ou proteger o app com senha/PIN de abertura.
- Recuperar senha esquecida, trocar a senha de um arquivo existente ou gerenciar chaves.
- Criptografar exportações CSV/PDF, preferências, personalizações do Dashboard ou do menu.
- Backup automático, em nuvem, agendado ou por e-mail.
- Mudar o formato do backup JSON comum, o esquema de dados ou a migração existente.
- Adicionar senha ao botão **Fazer backup** do Dashboard; ele continua gerando o backup JSON comum.
- Política de força além do mínimo de 8 caracteres, medidor de senha ou autenticação de dois fatores.
- Proteção contra arquivos maliciosos fora da leitura, decifração autenticada e validação estrutural já descritas.

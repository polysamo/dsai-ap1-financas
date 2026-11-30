# Proteção contra limpeza automática do navegador (2026-11-30)

## O quê e por quê

O app guarda todo o estado no `localStorage` do navegador. Quando o espaço do dispositivo fica apertado, o navegador pode remover automaticamente os dados de sites sem armazenamento persistente, apagando contas, transações e configurações sem que o usuário tenha feito nada. A API de armazenamento persistente permite pedir ao navegador que preserve os dados deste site, reduzindo o risco de remoção automática por falta de espaço.

Esta parte solicita armazenamento persistente ao navegador e mostra em Configurações > Dados se a proteção foi concedida. O pedido é feito ao abrir o app quando o navegador oferece a API e o site ainda não está protegido. A seção Dados informa o estado atual, explica o que a proteção faz e oferece nova tentativa quando o pedido não foi concedido.

A permissão protege apenas contra a remoção automática por pressão de armazenamento. Limpar manualmente os dados do site, usar uma janela privada ou apagar os dados pelo navegador continua apagando tudo. Por isso o backup em arquivo JSON continua necessário, conforme [Lembretes de backup e restauração na abertura](2026-11-30-lembretes-de-backup-e-restauracao.md).

O estado da permissão vem de `navigator.storage.persisted()` e o pedido usa `navigator.storage.persist()`, conforme a [Storage Standard](https://storage.spec.whatwg.org/). Nenhum resultado é gravado no `localStorage`: não há nova chave, mudança no `AppState`, na versão do esquema ou no arquivo exportado.

Esta SPEC complementa [Configurações](2026-10-01-configuracoes.md) e [Visão geral](2026-10-01-visao-geral.md).

## Critérios de aceitação

1. Ao abrir o app, se `navigator.storage.persisted()` e `navigator.storage.persist()` estiverem disponíveis, o app consulta o estado atual. Se já estiver persistente, não chama `persist()` de novo e mostra **Concedido**. Se ainda não estiver, chama `persist()` uma vez e usa o valor resolvido para atualizar o estado.
2. Se a API não existir ou não expuser as duas funções, o app não lança erro e trata o estado como **Não disponível neste navegador**; o restante da aplicação continua funcionando normalmente.
3. A seção Dados, em Configurações, tem um cartão **Armazenamento persistente** com um dos estados textuais: **Verificando…** enquanto a consulta ou o pedido está em andamento, **Concedido**, **Não concedido** ou **Não disponível neste navegador**. A mudança de estado é anunciada por uma região `role="status"` e não depende só de cor.
4. O cartão explica que, quando concedida, a proteção evita a remoção automática dos dados por falta de espaço, mas que limpar os dados do site manualmente ainda apaga tudo e que o backup continua sendo necessário.
5. No estado **Não concedido**, com a API disponível, o cartão oferece o botão **Solicitar proteção**, operável por teclado. Acioná-lo chama `persist()` de novo, fica desabilitado enquanto o pedido está em andamento e atualiza o estado para **Concedido** ou **Não concedido** conforme o resultado.
6. Enquanto o estado for **Concedido**, o botão de solicitação não aparece. No estado **Não disponível neste navegador**, o cartão não oferece o botão e informa que o navegador não oferece esse recurso.
7. Se `persisted()` ou `persist()` falhar ou for rejeitado, o app não quebra: o estado vira **Não concedido**, o botão continua disponível e a página Dados segue funcional.
8. A solicitação não bloqueia a abertura nem a navegação do app; o usuário pode usar todas as telas enquanto o estado está **Verificando…**.
9. A funcionalidade não escreve no `localStorage`, não altera `financas:estado`, não muda o esquema, não altera a exportação nem o backup e não interfere em exportar, importar, carregar exemplo ou apagar tudo.
10. **Apagar todos os dados** do app continua removendo apenas as chaves do app; a permissão de armazenamento persistente pertence ao navegador e não é revogada por essa ação. O cartão continua refletindo o estado informado pelo navegador.
11. O cartão, o status e o botão funcionam em 360 px sem rolagem horizontal; os textos são legíveis e o botão tem nome acessível.
12. Os testes cobrem: pedido automático quando ainda não persistente; ausência de novo pedido quando já persistente; estados concedido, não concedido, indisponível e verificando; nova tentativa pelo botão; pedido rejeitado; ausência da API; nenhuma escrita no `localStorage` ou no estado financeiro; e atualização do status após a conclusão do pedido.

## Fora do escopo

- Garantir que os dados nunca sejam apagados; a permissão não substitui backup nem impede limpeza manual.
- Revogar a permissão pelo app, gerenciar permissões de outros sites ou alterar configurações do navegador.
- Service worker, PWA, cache offline, IndexedDB ou mudança da camada de armazenamento.
- Sincronizar dados, backups ou a permissão entre navegadores, perfis ou dispositivos.
- Avisos de armazenamento persistente no Dashboard ou em telas além de Configurações > Dados.
- Detectar mudanças feitas diretamente nas configurações do navegador enquanto o app está aberto; o estado é atualizado ao abrir o app ou ao solicitar a proteção novamente.

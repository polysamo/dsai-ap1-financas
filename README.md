# Finanças Pessoais

Aplicativo de finanças pessoais que roda só no navegador, sem backend e sem login. Os dados ficam no `localStorage`. Atividade da UFPA.

- **URL pública:** https://dsai-ap2-financas.vercel.app
- **Repositório:** https://github.com/samuel06santos/dsai-ap2-financas
- **Dupla:** Antonio Roger Sousa de Morais e Polyana dos Santos Moraes

## O que o app faz

Desfazer e refazer global, edição em lote, busca global (Ctrl+K), subcategorias, lançamento rápido por texto, calculadoras, saúde financeira, lista de desejos, eventos e viagens, beneficiários e desafios de economia, além de: contas com saldo calculado, categorias e transações com filtros, orçamento mensal e anual, metas de poupança, importação de CSV e OFX, dashboard com projeção de saldo, cartões com faturas e parcelamento, transferências, relatórios com exportação em CSV e PDF, calendário de contas a pagar e receber, fluxo de caixa diário, dívidas e empréstimos (Price e SAC), investimentos, patrimônio líquido, independência financeira, assinaturas, divisão de despesas, regras e tags, alertas, conciliação, configurações (tema escuro e ocultar valores) e ajuda com tour e atalhos de teclado.

Cada parte tem uma spec em [`SPEC/`](SPEC/) (`2026-10-01-<parte>.md`, 38 arquivos), escrita antes do código. O commit de cada parte cita a spec no trailer `Spec:`. A `dashboard-e-projecao-v2` substitui a v1, porque a projeção passou a incluir recorrências, e a `dividas-amortizacao-v2` substitui o critério 8 da spec de dívidas, porque a amortização extra passou a recalcular a tabela.

Decisões que valem para todo o app: valores em centavos inteiros, datas em `AAAA-MM-DD`, interface em pt-BR, saldo de conta sempre calculado, aportes de metas fora das transações e projeção pela média dos 3 últimos meses completos mais as recorrências.

## Stack

Vite, React 19, TypeScript, Recharts, React Router, Vitest e Testing Library. Os estilos são CSS puro, com variáveis de design em `src/styles/tokens.css`. O projeto começou em Tailwind e foi migrado para CSS puro no fim. Deploy na Vercel.

## Como rodar

```bash
npm i
npm run dev     # servidor de desenvolvimento
npm test        # testes (Vitest)
npm run build   # verificação de tipos e build de produção
```

Se o `npm test` estourar o tempo de inicialização dos workers (acontece em pastas com espaço no nome), use `npx vitest run --pool=forks --maxWorkers=2`.

## Integração contínua

O CI roda no GitHub Actions em pull requests para `main` e em cada push nessa branch. Ele usa Node.js 24, instala as dependências do lockfile com `npm ci`, executa a suíte de testes e verifica os tipos e o build de produção com `npm run build`. [Workflow](.github/workflows/ci.yml) · [Histórico de execuções](https://github.com/samuel06santos/dsai-ap2-financas/actions/workflows/ci.yml)

## Ferramentas e modelos

- Claude Code (extensão do VS Code) com o modelo Claude Sonnet 5.5 (`claude-sonnet-5-5`): specs, código, testes e commits.
- Subagentes do Claude Code, cada um num worktree git separado, escreveram as partes de calendário, dívidas, investimentos, tags e regras, configurações, ajuda, transferências, orçamento anual, assinaturas, patrimônio, OFX, independência, divisão, alertas, conciliação e fluxo de caixa, além da migração para CSS puro. Os merges, a resolução de conflitos e a verificação de tipos, testes e build foram feitos na sessão principal.
- Git e GitHub CLI para versionamento; Vercel CLI para o deploy.
- Registro da sessão em [`prompts/sessoes/`](prompts/sessoes/).

## Tamanho do código (cloc)

A meta de 100.000 linhas **não foi atingida**. O número real, medido com o comando abaixo em 2026-10-06, é de **35.572 linhas**: 24.517 de aplicação e 11.026 de testes. O total não foi inflado com código gerado em loop, dados ou duplicação; a rodada de refinamento visual desta data só poliu e corrigiu, sem inflar linhas.

```bash
cloc . --vcs=git --exclude-dir=node_modules,vendor,dist,build,prompts --exclude-lang=Markdown,JSON,YAML,CSV,Text,SVG --not-match-f='(lock|\.min\.)'
```

Total (aplicação e testes):

```
Language                     files          blank        comment           code
-------------------------------------------------------------------------------
TypeScript                     317           3160            745          31937
CSS                             130            369             37           3619
HTML                              1             0              0             16
-------------------------------------------------------------------------------
SUM:                           448           3529            782          35572
-------------------------------------------------------------------------------
```

Só a aplicação (sem `src/test`):

```
Language                     files          blank        comment           code
-------------------------------------------------------------------------------
TypeScript                     259           1952            698          20898
CSS                             130            369             37           3619
-------------------------------------------------------------------------------
SUM:                           389           2321            735          24517
-------------------------------------------------------------------------------
```

Só os testes (`src/test`):

```
Language                     files          blank        comment           code
-------------------------------------------------------------------------------
TypeScript                      57           1207             47          11026
-------------------------------------------------------------------------------
SUM:                            57           1207             47          11026
-------------------------------------------------------------------------------
```

### Comparação AP1 → AP2 (30/11/2026)

O `cloc 2.12` comparou o último commit da AP1, `7ba85e0`, de Antonio Roger, com `d560b72`, último commit publicado na `main` na verificação. [Comparação no GitHub](https://github.com/samuel06santos/dsai-ap2-financas/compare/7ba85e0...d560b72)

```bash
cloc --git --git-diff-all --diff 7ba85e0 d560b72 \
  --exclude-dir=node_modules,vendor,dist,build,prompts \
  --exclude-lang=Markdown,JSON,YAML,CSV,Text,SVG \
  --not-match-f='(lock|\.min\.|\.(ofx|qfx)$)'
```

| Linguagem | Arquivos na `main` | Linhas em branco na `main` | Comentários na `main` | Linhas de código na `main` | Adicionadas no diff | Modificadas no diff | Removidas no diff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript | 395 | 4.569 | 906 | 44.939 | 13.213 | 455 | 228 |
| CSS | 144 | 492 | 37 | 4.484 | 913 | 16 | 56 |
| XML | 1 | 0 | 0 | 55 | — | — | — |
| HTML | 1 | 0 | 0 | 16 | 0 | 0 | 0 |
| **Total** | **541** | **5.061** | **943** | **49.494** | **14.126** | **471** | **284** |

## Estado dos testes e do repositório

- 890 testes passando na última execução completa (`npx vitest run --pool=forks --maxWorkers=4`), `npx tsc --noEmit` limpo e build de produção compilando.
- 165 commits, com os trailers `Agent:` e, nas partes, `Spec:`.
- Limitações conhecidas: o PDF dos relatórios usa a impressão do navegador; as subcategorias têm só um nível.

## Uso de agentes e custo da AP2

A medição cobre as 16 sessões distintas adicionadas à `main` entre `7ba85e0` e `d560b72`. As 16 sessões registram tokens, e 3 também registram custo em dólares. [Registros de sessão](https://github.com/samuel06santos/dsai-ap2-financas/tree/d560b72/prompts/sessoes) · [Unidade de custo no OpenCode](https://opencode.ai/docs/api)

| Medida | Codex (`gpt-6.2-sol`) | OpenCode (`deepseek-flash`) |
| --- | ---: | ---: |
| Sessões | 13 | 3 |
| Tokens de entrada (`input_tokens` / `input`) | 73.904.710 | 913.564 |
| Tokens de saída (`output_tokens` / `output`) | 420.769 | 277.364 |
| Tokens de raciocínio (`reasoning_output_tokens` / `reasoning`) | 127.341 | 469.825 |
| Tokens lidos do cache (`cached_input_tokens` / `cache.read`) | 71.848.064 | 264.515.968 |
| Tokens gravados no cache (`cache_write_input_tokens` / `cache.write`) | 0 | 0 |
| Total de tokens informado pelo agente | **74.325.479** | **1.190.928** |
| Custo monetário registrado | **~US$ 152.02** | **US$ 1,378896** |

Os campos foram somados por agente. No Codex, o total é a soma da entrada e da saída, que já incluem, respectivamente, a entrada em cache e os tokens de raciocínio. O OpenCode registra entrada, saída, raciocínio e cache em campos próprios, apresentados separadamente. O valor em dólares soma o campo `cost` das três sessões do OpenCode e representa a parcela monetária registrada nos arquivos da AP2. O Custo monetário registrado do Codex é estimado com base na tabela de preços do modelo `gpt-6.2-sol` (US$ 2,00 por 1.000.000 tokens de entrada e US$ 10,00 por 1.000.000 tokens de saída).

## Relatório de revisão do código gerado na AP2

Em 30/11/2026, a revisão examinou uma amostra do diff entre o fim da AP1 (`7ba85e0`) e a `main` publicada (`d560b72`). A análise priorizou importação e conciliação, lançamentos divididos por categoria, Agenda, favoritos e backup. [Diff da entrega](https://github.com/samuel06santos/dsai-ap2-financas/compare/7ba85e0...d560b72)

Na amostra, a divisão em categorias exige que a soma em centavos corresponda ao valor do lançamento. O reajuste da Agenda revalida a operação antes da confirmação e preserva parcelas pagas. O backup criptografado limita os parâmetros de derivação da chave, e o fluxo de restauração oferece prévia antes de gravar os dados. [Divisão](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/transacoes.ts#L44) · [Agenda](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/reajusteAgenda.ts) · [Backup](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/lib/backupCriptografado.ts) · [Restauração](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/components/ImportarBackup.tsx)

| Achado confirmado | Impacto | Correção sugerida |
| --- | --- | --- |
| **Alta · Vínculo da Agenda na conversão de transferência.** A conversão pode remover um lançamento importado vinculado a uma parcela paga. [Conversão](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/transferenciasImportadas.ts#L181-L205) · [Regra de vínculo](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/vinculosAgenda.ts#L4-L9) | A parcela continua marcada como paga e fica com uma referência para um lançamento ausente. | Reaproveitar a regra de bloqueio da Agenda na sugestão e na confirmação. Cobrir o vínculo em cada lado do par com testes de regressão. |
| **Média · Referência de categoria na restauração.** O backup valida valores e soma da divisão e aceita um identificador de categoria ausente. [Validação da restauração](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/storage/storage.ts#L76-L98) · [Validação na edição](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/transacoes.ts#L44-L69) | Uma parte do lançamento pode aparecer como `Sem categoria` nos relatórios. [Resolução de nomes](https://github.com/samuel06santos/dsai-ap2-financas/blob/d560b72/src/domain/relatorios.ts#L12-L13) | Validar as referências durante a prévia e testar a compatibilidade com backups legados válidos. |

**Verificação.** A suíte completa do commit revisado passou com 1.140 testes em 82 arquivos. A execução focada passou com 64 testes em seis arquivos, incluindo dois testes temporários em uma cópia isolada que confirmaram os comportamentos descritos na tabela. Os dois achados seguem pendentes de correção. [Testes e build da `main`](https://github.com/samuel06santos/dsai-ap2-financas/actions/runs/46544351224)

**Backlog.** As cinco issues registram retrospectivamente 26 funcionalidades e uma correção. Cada item referencia a SPEC, o commit e o PR correspondentes. [#15 Importação e conciliação](https://github.com/samuel06santos/dsai-ap2-financas/issues/15) · [#16 Dashboard, navegação e cartões](https://github.com/samuel06santos/dsai-ap2-financas/issues/16) · [#17 Proteção, backup e restauração](https://github.com/samuel06santos/dsai-ap2-financas/issues/17) · [#18 Lançamentos, extrato e consultas](https://github.com/samuel06santos/dsai-ap2-financas/issues/18) · [#19 Agenda, orçamento e fechamento mensal](https://github.com/samuel06santos/dsai-ap2-financas/issues/19)

## Relatório final da AP2

Samuel Santos e Renan Vieira deram continuidade ao aplicativo de Finanças Pessoais de Antonio Roger Sousa de Morais e Polyana dos Santos Moraes. A evolução preservou o histórico, os módulos e a arquitetura do projeto, com React, TypeScript, Vite e armazenamento no navegador. A entrega de 30/11/2026 foi verificada na `main` em `d560b72`, com `7ba85e0` como referência da AP1. [Repositório original](https://github.com/polysamo/dsai-ap1-financas) · [Comparação AP1 → AP2](https://github.com/samuel06santos/dsai-ap2-financas/compare/7ba85e0...d560b72) · [Aplicação em produção](https://dsai-ap2-financas.vercel.app/)

### O que foi entregue

A conversa com o cliente orientou três prioridades. A primeira foi simplificar a importação e a conciliação de extratos, com revisão de categorias, reconhecimento de transferências e baixa de agendamentos pelo extrato. A segunda foi facilitar o acompanhamento das finanças, com um Dashboard personalizável, próxima fatura, filtros favoritos, divisão de compras entre categorias e roteiro de fechamento mensal. A terceira foi reduzir o risco de perda de dados, com lembretes, backup automático ou protegido por senha e prévia da restauração. [Entrevista com o cliente](https://github.com/samuel06santos/dsai-ap2-financas/issues/1) · [SPECs](SPEC/) · [Backlog e evidências](#relatório-de-revisão-do-código-gerado-na-ap2)

### Resultados verificados

| Indicador | Resultado da AP2 |
| --- | --- |
| Código acrescentado | 14.126 linhas adicionadas no `cloc --diff`, incluindo testes, abaixo da meta de 100.000. A duplicação medida com `jscpd` foi de 1,30%, abaixo do limite de 5%. [Medição de tamanho](#comparação-ap1--ap2-30112026) |
| Testes e CI | 1.140 testes passaram em 82 arquivos. A cobertura das linhas executáveis novas ou alteradas da aplicação foi de 93,50%, acima da meta de 70%. As oito execuções registradas do CI passaram, incluindo testes e build da `main` verificada. [GitHub Actions](https://github.com/samuel06santos/dsai-ap2-financas/actions/runs/46544351224) |
| Rastreabilidade e autoria | Os 26 commits de funcionalidade citam SPECs já registradas. Samuel e Renan respondem por 53,7% e 46,3% dos 95 commits analisados. As 16 sessões cobrem os quatro dias com commits identificados por `Agent:`. [Histórico](https://github.com/samuel06santos/dsai-ap2-financas/compare/7ba85e0...d560b72) · [Registros de sessão](https://github.com/samuel06santos/dsai-ap2-financas/tree/d560b72/prompts/sessoes) |
| Uso de agentes | As 16 sessões têm tokens. O Codex registrou 74.325.479 tokens em 13 sessões. O OpenCode registrou US$ 1,378896 em três sessões. O valor monetário do Codex está indisponível nos arquivos exportados. [Medição consolidada](#uso-de-agentes-e-custo-da-ap2) |

### Dois erros de processo e o que aprendemos

1. **Commits com agente, meta de 80% com os dois trailers.** No início, dois commits registraram `Agent:` sem `Spec:`, um ao salvar uma sessão e outro ao ajustar os arquivos ignorados pelo Git. A regra exige os dois trailers no mesmo commit, e o resultado do intervalo ficou em **57 de 95 (60,0%)**. A lição foi conferir os dois trailers no momento do commit e registrar a referência aplicável. [Commit `93c11dc`](https://github.com/samuel06santos/dsai-ap2-financas/commit/93c11dc) · [Commit `7f057b8`](https://github.com/samuel06santos/dsai-ap2-financas/commit/7f057b8)
2. **Revisão, meta de 100% dos merges via PR aprovado pela dupla.** Renan deu o aval por escrito aos PRs #10 e #11 na aba **Conversation** antes do merge. O GitHub registrou esse aval como comentário comum. Nos PRs #13 e #14, a dupla corrigiu o procedimento e a aprovação foi registrada em **Files changed → Review changes → Approve → Submit review** antes do merge. O histórico ficou em **2 de 4 merges (50%)** com aprovação formal. [Comentário no PR #10](https://github.com/samuel06santos/dsai-ap2-financas/pull/10#issuecomment-7278554265) · [Comentário no PR #11](https://github.com/samuel06santos/dsai-ap2-financas/pull/11#issuecomment-7281918887) · [Aprovação no PR #13](https://github.com/samuel06santos/dsai-ap2-financas/pull/13#pullrequestreview-6122348770) · [Aprovação no PR #14](https://github.com/samuel06santos/dsai-ap2-financas/pull/14#pullrequestreview-6122930904)

### Limites da entrega

A revisão confirmou dois pontos a corrigir, no vínculo de parcelas pagas ao converter transferências e na validação de categorias ao restaurar backups. A verificação dos cinco testes por reversão ficou pendente. O `gitleaks` retornou zero segredos no histórico revisado. O `npm audit` identificou dois alertas de severidade alta no commit `d560b72`. A atualização do Vite para `8.3.3` e do Undici para `8.12.2` zerou as vulnerabilidades na nova auditoria. Com Node.js 24, a instalação limpa, os 1.140 testes e o build passaram após a atualização. O painel de alertas do GitHub ficou sem confirmação. [Relatório de revisão](#relatório-de-revisão-do-código-gerado-na-ap2) · [SPEC do fechamento](SPEC/2026-11-30-fechamento-da-entrega-ap2.md)

## Refinamento visual e responsivo (2026-10-06)

Rodada de polimento guiada pelas specs [`2026-10-06-refinamento-visual.md`](SPEC/2026-10-06-refinamento-visual.md) e [`2026-10-06-responsivo-e-acessibilidade.md`](SPEC/2026-10-06-responsivo-e-acessibilidade.md), sem telas, campos ou comportamentos novos.

**Diagnóstico:** o app já tinha uma camada compartilhada consistente (`src/ds`, `src/styles/tokens.css`, `TituloPagina`/`PageHeader`, `EmptyState`, `Valor` com `tabular-nums` e cor semântica) usada nas 33 rotas, não só nas 8 com spec de redesenho dedicada. A varredura técnica com o Chrome DevTools MCP (console, rede, rolagem horizontal, foco e `aria-*`) em 1280/768/360px e nos dois temas, numa amostra de 14 rotas (Dashboard, Transações, Contas, Orçamento, Metas, Relatórios, Configurações, Design, Cartões, Dívidas, Investimentos, Assinaturas, Conciliação e a rota inexistente) mais o teste de foco preso em modal e a auditoria Lighthouse na home, não achou problema visual grave fora dos já corrigidos abaixo — a varredura completa das 31 rotas não foi refeita byte a byte nesta sessão porque uma sessão anterior já a tinha verificado limpa (ver "Verificado sem defeito" em `BUGS.md`).

**Telas redesenhadas por completo** (spec própria de redesenho, sessões anteriores): Dashboard, Orçamento, Beneficiários, Desafios, Eventos, Desejos, Transações, Contas.

**Telas com correção visual nesta rodada**: Cartões e Importar CSV — removidas as duas últimas cores hexadecimais fixas do app fora de `tokens.css`. As demais ~21 rotas (Conciliação, Transferências, Calendário, Fluxo, Saúde, Alertas, Orçamento anual, Regras, Investimentos, Independência, Calculadoras, Dívidas, Divisão, Patrimônio, Importar OFX, Relatórios, Configurações, Ajuda, Atalhos, Design) já estavam alinhadas aos tokens e componentes do design system na inspeção desta rodada e não precisaram de mudança visual.

**Bugs achados e corrigidos** (detalhe em `BUGS.md`): trilha e `<title>` mostravam "Página não encontrada" em Configurações/Ajuda/Atalhos (`tituloDaRota` não olhava o rodapé da navegação); `aria-controls` da sidebar gerava um id ARIA inválido com espaço e acento; favicon ausente gerava 404 em toda rota; faltava `<meta name="description">`. Lighthouse na home depois das correções: Acessibilidade 100, Boas práticas 100, SEO 100 (antes: Acessibilidade 95, SEO 82).

**Fora do escopo desta rodada** (pendente, ver `BUGS.md`): varredura de 360/768px em todas as 31 rotas com screenshot individual nesta sessão; checagem de contraste AA ponto a ponto em cada tela; revisão completa com a skill `web-design-guidelines` em todas as páginas (aplicada à camada compartilhada e a uma amostra).

## Atualização de 2026-10-06: deploy final

Nota acrescentada depois do texto acima, sem alterá-lo. Os números abaixo valem para o commit publicado.

- **Commit em produção:** `d628259` (`fix: barra de rolagem nativa da sidebar aparecia como borda preta`), publicado em https://dsai-ap1-financas.vercel.app com `vercel deploy --prod`. A produção serve a `<meta name="description">` do build novo.
- **Testes:** 893 passando em 56 arquivos (`npx vitest run --pool=forks --maxWorkers=4`), com `npx tsc --noEmit` limpo e `npm run build` compilando. É a contagem mais recente e substitui o "890" citado na seção "Estado dos testes e do repositório".
- **Commits:** 168 no repositório até este deploy. O "165" da mesma seção ficou desatualizado.
- **Correções incluídas neste deploy:** a sidebar deixava espaço vazio ao rolar telas com conteúdo longo, e a barra de rolagem nativa do Windows aparecia sem estilo, como uma borda preta entre o menu e o conteúdo.
- **Rodar a suíte em máquina lenta:** com muitos workers, o Vitest pode estourar o tempo de início dos workers e reportar falhas que não são de lógica. Numa máquina sobrecarregada, `--maxWorkers=2` fechou os 890 testes (então vigentes) em cerca de 2 minutos, sem falhas.

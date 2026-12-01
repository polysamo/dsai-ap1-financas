# Fechamento da entrega da AP2 (2026-11-30)

## O quê e por quê

O fechamento reúne a auditoria de dependências, a medição de uso dos agentes e os resultados da entrega no README. A auditoria do commit `d560b72` identificou dois alertas de severidade alta, em Vite e Undici. A atualização deve corrigir os alertas e preservar os fluxos da aplicação.

## Critérios de aceitação

1. Uma instalação limpa a partir do `package-lock.json` com Node.js 24 usa versões corrigidas de Vite e Undici. O `npm audit` retorna zero vulnerabilidades.
2. A suíte completa e o build de produção passam após a atualização. As demais dependências conservam as versões já registradas no lockfile.
3. O README reúne a medição de tokens ou custo das sessões, os achados da revisão do código gerado e o relatório final. A medição cita os registros de origem e identifica os valores monetários disponíveis.
4. O relatório final registra o recorte verificado, os resultados de testes e auditoria, os desvios de rastreabilidade dos commits e a contagem de aprovações formais de PR.

## Fora do escopo

- Alterar os fluxos ou os dados da aplicação e reescrever o histórico da `main`.
- Corrigir os achados funcionais do relatório de revisão.

## Referências

- [Integração contínua da main](2026-11-30-integracao-continua-da-main.md)
- [Registro de tokens das sessões do Codex](2026-11-30-registro-de-tokens-das-sessoes-codex.md)

# Integração contínua da main (2026-11-30)

## O quê e por quê

A AP2 avalia se a integração contínua passa no último commit de `main` e se pelo menos 80% dos builds do projeto são bem-sucedidos. As alterações destinadas à produção precisam de uma verificação reproduzível. A Vercel publica a aplicação e o GitHub registra o resultado dos testes e do build. [Issue #9](https://github.com/samuel06santos/dsai-ap2-financas/issues/9)

## Critérios de aceitação

1. O GitHub Actions executa o CI em pull requests destinados à `main` e em cada push nessa branch. O status da execução fica visível no GitHub.
2. A execução parte de uma instalação limpa conforme `package-lock.json` e roda a suíte completa, a verificação de tipos e o build de produção. Qualquer falha nesses passos faz o CI falhar.
3. O README aponta para o repositório e o deploy da AP2 e indica onde consultar as execuções do CI.
4. Arquivos locais sob `.codex/` e `.opencode/` são ignorados pelo Git.

## Fora do escopo

- Alterações no deploy da Vercel, nas regras de proteção de `main` ou nos fluxos da aplicação.

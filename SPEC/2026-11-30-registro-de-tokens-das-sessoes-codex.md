# Registro de tokens das sessões do Codex (2026-11-30)

## O quê e por quê

A AP2 pede evidência da quantidade de tokens ou do custo por sessão. Cinco registros do Codex em `prompts/sessoes/` já guardam as mensagens e a identificação da sessão, mas foram exportados antes de o fluxo guardar o uso. Os cinco arquivos devem receber os contadores disponíveis nos históricos locais correspondentes.

## Critérios de aceitação

1. Cada histórico é identificado pelo `info.id` do arquivo correspondente. O registro usa o último contador acumulado válido anterior à primeira exportação bem-sucedida identificada para a sessão.
2. O arquivo guarda o contador em `info.tokens` e o horário da medição em `info.usage_recorded_at`. O campo `total_tokens` corresponde à soma de `input_tokens` e `output_tokens`. Os contadores de cache e raciocínio seguem os valores registrados pelo Codex.
3. Os cinco arquivos continuam sendo JSON válidos e preservam seus nomes, mensagens e metadados anteriores. A inclusão dos campos é verificável em um commit próprio.

## Fora do escopo

- Estimar custos monetários, publicar os históricos brutos ou preencher registros do OpenCode.
- Alterar o exportador ou o código da aplicação.

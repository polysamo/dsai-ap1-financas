# Reconhecimento de transferências em extratos (2026-11-30)

## O quê e por quê

Ao importar os extratos de duas contas próprias, uma transferência pode entrar como despesa em uma e como receita na outra. Os saldos das contas ficam corretos, mas as despesas e receitas do mês ficam infladas. Uma revisão depois da importação permite reconhecer os dois lados e representá-los como uma transferência entre contas.

Esta SPEC estende [Transferências entre contas](2026-10-01-transferencias-entre-contas.md) e complementa [Importação e conciliação de extrato no mesmo fluxo](2026-11-28-importacao-e-conciliacao-de-extrato.md) e [Bloqueio de períodos conciliados por conta](2026-11-28-bloqueio-de-periodos-conciliados-por-conta.md).

## Critérios de aceitação

1. A tela Transferências oferece **Revisar transferências importadas**. O fluxo procura pares de transações criadas por importação com tipos opostos, o mesmo valor em centavos e a mesma data em duas contas próprias distintas, ativas e que não sejam cartões. Os dois lados precisam estar em período aberto. Ajustes de conciliação e lançamentos com outros vínculos que seriam rompidos pela troca ficam de fora.
2. A revisão mostra os dois lançamentos com data, valor, conta, descrição e origem da importação. Entre candidatos da mesma data e valor, uma linha com mais de uma contraparte possível fica marcada como ambígua, sem escolha prévia. O usuário pode selecionar o par de forma explícita. Nenhuma linha pode integrar dois pares confirmados.
3. A confirmação substitui um par por uma transferência de igual data e valor. O saldo de cada conta permanece o mesmo em qualquer data, e os valores deixam de aparecer como receita ou despesa no Dashboard, no Orçamento e nos Relatórios. A transferência fica visível nas contas de origem e destino, conforme as regras existentes.
4. No momento de gravar, o app valida se as duas linhas ainda existem e continuam elegíveis. Se um dos períodos tiver sido fechado ou o par tiver mudado, mostra o motivo e mantém os lançamentos, os rascunhos e o histórico de importação anteriores. A troca, a revisão dos vínculos de importação e a remoção de marcações dos lançamentos substituídos são gravadas juntas. Nas conferências seguintes, a transferência é incluída no cálculo pelo fluxo existente.
5. Cada transferência reconhecida mantém informação suficiente sobre as duas linhas de origem para que importar os mesmos extratos sinalize ambas como já representadas pela transferência, usando as regras atuais de identificação de CSV e OFX. Essas linhas ficam fora da seleção inicial e das sugestões de marcação de transações no rascunho da Conciliação. O histórico indica os vínculos com transferências existentes. A ação **Desfazer importação** do lote é recusada enquanto houver uma conversão associada, com explicação do vínculo. Excluir a transferência posteriormente retira os vínculos de deduplicação e preserva a exclusão dos lançamentos originais.
6. **Desfazer** a conversão pelo histórico global restaura as transações, seus vínculos com os lotes e as marcações que existiam nos rascunhos. **Refazer** restaura a transferência. Ambos seguem o limite de fechamento e reabertura já definido na SPEC de bloqueio.
7. Os testes verificam saldos iguais antes e depois da conversão, retirada dos totais de receita e despesa, pareamento ambíguo escolhido pelo usuário, períodos fechados, reimportação dos dois lados, desfazer de lote com vínculo e restauração das marcações pelo histórico global.

## Fora do escopo

- Parear lançamentos com datas ou valores diferentes, inclusive tarifas e conversão cambial.
- Reconhecer pagamentos de faturas, dividir um lançamento entre vários pares ou criar transferência se só um lado estiver registrado.
- Converter durante a importação ou por confirmação automática.

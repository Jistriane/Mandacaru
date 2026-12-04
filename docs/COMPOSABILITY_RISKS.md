# Mandacaru — riscos de composabilidade

> **Data:** 2026-12-03
> **Status:** protótipo. O grafo foi reconciliado com a implementação local em 2026-12-04; este documento não é auditoria nem comprova que os contratos implantados ou seus fluxos foram verificados independentemente.

## Escopo

Este documento cobre interações entre contratos, armazenamento/TTL, token, RPC, frontend e indexador. Não é auditoria nem prova de disponibilidade.

## Grafo de dependências

```mermaid
flowchart TD
    UI[Frontend] -->|leituras, simulação e transações| RPC[Stellar RPC]
    UI -->|conta e sequência| H[Horizon]
    UI -->|assina transação preparada| W[Carteira]
    UI -.->|descoberta opcional same-origin| I[Indexador Node]
    I -->|eventos DealCreated / CaseOpened| RPC
    I --> DB[(SQLite: eventos e checkpoints)]
    RPC --> E[escrow_core]
    RPC --> C[arbiter_court]
    RPC --> R[receipt_token]
    RPC --> P[reputation]
    RPC --> T[Token permitido]
    E <-->|open_case / resolve| C
    E -->|fund: mint bruto| R
    E -->|record| P
    C -->|record| P
    E -->|transferências| T
```

## Riscos

| ID | Risco | Impacto | Controle/validação necessária |
|---|---|---|---|
| C-01 | TTL do deal insuficiente ou estimado com premissas erradas | Deal pode ser arquivado antes de concluir | Avanço de ledger em rede de teste, limites e margem; monitorar/restaurar |
| C-02 | Estado de instância expirar/arquivar | Chamadas podem falhar até restauração | Testar TTL de instance, restore, custos e disponibilidade |
| C-03 | Casos e deals atravessarem períodos longos | Disputa pode ficar indisponível | Testar extensão de TTL do caso e do deal em todas as transições |
| C-04 | `ctg wire` repetido após locks | Falha parcial, estado divergente ou geração inutilizável | Inspecionar cada hook; aplicar somente pendentes; sem retry cego |
| C-05 | Falha em chamada escrow ↔ tribunal | Disputa ou liquidação pode reverter | Testar falhas, rollback atômico, timeout e compatibilidade de interfaces |
| C-06 | Falha em reputation durante liquidação | Pode reverter operação conforme comportamento do contrato | Confirmar comportamento no código implantado e testar; definir se deve ser best-effort |
| C-07 | Token allowlisted com decimais/semântica diferentes | Valores exibidos ou calculados incorretamente | Consultar decimais, revisar conversões e validar token permitido on-chain |
| C-08 | Recibos agregados de ativos distintos | Saldo pode parecer representar valor/custódia que não representa | Não agregar economicamente; identificar token/unidades em uma versão futura |
| C-09 | Indexador incompleto ou atrasado | Deal/caso não aparece na descoberta | Expor cobertura e atraso; leitura direta RPC; ausência não significa inexistência |
| C-10 | RPC com retenção limitada | Eventos antigos indisponíveis | Registrar ledger de origem; testar provedores e estratégia de arquivo |
| C-11 | Nova geração sem migração | Dados antigos não aparecem nos contratos novos | Não prometer continuidade; plano de migração com reconciliação e proteção contra duplicação |
| C-12 | Carteira, RPC, passphrase e IDs em redes diferentes | Simulação/envio falha ou atinge rede inesperada | Validar configuração conjunta e mostrar rede real; testar troca de conta/rede |

## Indexador

O indexador é opcional e não é fonte autoritativa do estado atual:

- usa eventos disponíveis no RPC e checkpoints locais;
- pode iniciar depois da origem e ter lacunas;
- eventos fora da retenção não são recuperados;
- listagens podem estar atrasadas em relação ao ledger;
- o estado exibido deve ser confirmado pelo RPC;
- ausência no índice não deve ser interpretada como inexistência.

Operação mínima:

1. definir corretamente ledger de origem;
2. persistir banco e checkpoints em armazenamento durável;
3. monitorar lag, erros e lacunas;
4. preservar backup e procedimento de reconstrução;
5. não expor diretamente o serviço sem proxy/autenticação apropriados;
6. alertar a UI quando a cobertura for parcial.

## TTL e restauração

Os testes offline registrados verificam lógica e limites, mas não demonstram:

- duração real das entradas na rede;
- custo de extensão/restauração;
- comportamento após arquivamento;
- disponibilidade durante uma disputa longa;
- eficácia do procedimento operacional.

Critério de saída: testar com avanço de ledger e estado representativo, incluindo deal financiado, caso aberto, falha de extensão, restore e repetição segura das operações.

## Gerações e migração

Os artefatos e a configuração local registram uma geração de 2026-12-03 e
endereços nela referenciados; que esses endereços tenham substituído os da UI
implantada ou correspondam a contratos atualmente on-chain é **[VERIFICAR]**.
Não há evidência de migração de dados das gerações anteriores; deploy novo
não é upgrade de estado.

Antes de migrar:

- inventariar deals ativos, fundos, casos e reputação;
- definir fonte autoritativa e mecanismo de reconciliação;
- preservar histórico e provas;
- impedir dupla liquidação ou claims duplicados;
- definir tratamento para disputas abertas;
- executar ensaio em ambiente isolado e obter aprovação.

## Evidência operacional local — 2026-12-04

Os seguintes testes locais passaram; eles usam o ambiente de teste do Soroban
ou mocks de frontend e não comprovam disponibilidade ou comportamento em rede:

- `cargo test -p escrow_core --lib test_dispute_ttl --target x86_64-unknown-linux-gnu`: 2 testes passaram.
- `cargo test -p arbiter_court --lib ttl --target x86_64-unknown-linux-gnu`: 3 testes passaram.
- `cargo test -p arbiter_court --lib archived_persistent --target x86_64-unknown-linux-gnu`: 1 teste passou após avanço simulado do ledger; verifica autoridade do estado, aumento de rent persistente e TTL do caso de 39.560 ledgers após a leitura. O SDK emula auto-restore; isso não testa falha de restore nem procedimento em rede.
- `npm --prefix app run test:run -- src/lib/indexer.test.ts`: 36 testes passaram, cobrindo paginação, cobertura parcial, consistência do status e leitura do estado atual via RPC mockado.
- Node.js `22.23.5` `node --test app/indexer/*.test.mjs`: 19 testes passaram; inclui replay com eventos fixture, restart, restauração de cópia SQLite fechada e rejeição de DB corrompido. Isso não valida restore de entrada Soroban arquivada nem backup online.

Uma simulação Futurenet somente leitura de `escrow_core.get_fee_bps`, com
`--send=no --cost --very-verbose`, retornou `100`, `min_resource_fee=6370`
stroops e `latest_ledger=145329` em `2026-12-04T02:57:44Z`. A resposta reportou
`cpu_insns=0` e `mem_bytes=0`; isso é evidência de uma simulação de getter,
não uma estimativa de fluxo de negócio nem uma tarifa paga.
Uma simulação posterior de `create_deal` com `--send=no` reportou
`min_resource_fee=186013` stroops e novamente `cpu_insns=0`/`mem_bytes=0`;
como cenário único com métricas de execução zeradas, não estima o fluxo completo.
Detalhes: [FUTURENET_EVIDENCE.md](FUTURENET_EVIDENCE.md).

Não há evidência de ensaio de restore em rede nem de medições repetidas e
representativas de CPU/memória/fee para fluxos de negócio, ou de execução de
arquivo e recuperação em ambiente representativo: [VERIFICAR].
Os limites e metas de SLI/SLO, limiares de alerta, retenção, responsável de
plantão e procedimento de restore permanecem [VERIFICAR]. Indicadores
candidatos, derivados dos campos atuais do indexador (ainda sem instrumentação
ou aprovação operacional):

| SLI candidato | Medida proposta | Meta/limiar |
| --- | --- | --- |
| Saúde do indexador | Estado `ready` versus `error` em `/status` | [VERIFICAR] |
| Frescor | Ledger RPC mais recente menos `coveredThrough` | [VERIFICAR] |
| Completude | `coverage` e contagem/intervalo de `gaps` | [VERIFICAR] |
| Recuperação | Resultado de restore/rebuild em ensaio controlado | [VERIFICAR] |

Alertas candidatos: estado `error`, lacunas, atraso acima do limite aprovado
ou falha de restore/rebuild. Instrumentação, limiares, roteamento e plantão:
[VERIFICAR]; estes itens não estão configurados nem aprovados.

Parâmetros operacionais ainda sem decisão: janela de medição, fórmula e fonte
de cada indicador, alvo SLO, limiares e janela de avaliação de alertas,
roteamento/escalonamento, retenção, estratégia de backup, RTO/RPO e responsável:
[VERIFICAR]. Nenhuma meta ou alerta está ativo.

### Runbook provisório — indexador

1. Conferir estado, último erro, cobertura e ledger coberto; registrar os valores observados.
2. Se a cobertura for parcial ou mudar durante a paginação, não tratar o resultado como completo; conferir os gaps e os dados atuais via RPC.
3. Se a consulta falhar, preservar o erro e seguir o fluxo RPC já existente quando o indexador estiver desabilitado; não presumir sucesso por fallback.
4. Escalar restore/arquivo e falhas de persistência ao responsável [VERIFICAR]; nenhum comando de restore ou limiar automático foi validado.

## Próximos passos

1. Reconciliar e arquivar evidências on-chain da geração atual.
2. Fazer testes em rede de TTL, restore e chamadas entre contratos.
3. Implementar monitoramento de indexador, cobertura e estado de contratos, com runbooks de falha.

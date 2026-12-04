# Mandacaru --- Arquitetura

> **Errata — revisão r4 (2026-12-01, commit analisado `6788ad0`).** Corrige afirmações deste documento que não batem com o código ou com a rede:
>
> - **Geração atual** da Futurenet é a de **2026-12-01 14:59 UTC (11:59 BRT)**: `escrow_core CBXJH4…GFUF`, `arbiter_court CBXBP4…2SR`, `receipt_token CDGVMO…SXTL`, `reputation CBHNQR…ARFM`. A "geração e" (2026-11-30 07:24 UTC) usava outros IDs (`CD733J…`, `CC5KYW…`, `CDYDFN…`, `CC5TED…`) e está superada.
> - O commit `9a31e3a` registrado em `caatinga.artifacts.json` **não está no histórico público**. HEAD público: `6788ad0` (2026-12-01 18:35 BRT). O build de `6788ad0` gera `wasmHash` diferentes dos 4 implantados [VERIFICAR]. Não afirmar "código corresponde 100% ao deploy".
> - Releitura on-chain em 2026-12-01 ~19:00 BRT: `wlocked = true` em escrow e court; `fee_bps = 100`; 1 árbitro; `ewindow = 3600`; `dtimeout = 86400`; `atokens = [XLM SAC]`; receipt `decimals = 18`; `dcounter = 0`; `ccounter = 0`.
> - Testes reais em `6788ad0`: `cargo test --workspace` **76 passaram, 1 ignorado**; fmt e clippy limpos; Vitest **130/130**. "67 pass / 3 ignored" e "28 Vitest" são registros antigos.
> - Contadores de reputação são **u32**, não 16-bit.
> - CI run `47058668192` consultado: frontend/WASM passaram; cargo audit, Property & Fuzz e Secret Scan falharam. Fuzz passou localmente após correções; `cargo audit --deny warnings` passou com DB atualizado (1597 advisories) após atualizar `pin-project-lite` para `0.2.19`; seis SBOMs CycloneDX foram gerados/validados e o workflow corrigido. O CI remoto não foi reexecutado.
> - Riscos abertos: TTL de deals assume 10 s/ledger (Futurenet ~5 s); instância do escrow sem `extend_ttl`; receipt com TTL 100/200; casos do tribunal em `instance`; `AdminConfig` sem efeito; receipt 18 decimais vs token 7. Instâncias atuais arquivam por volta de 2026-12-08 12h BRT (estimativa).
> - Revisão automatizada não substitui auditor humano antes de mainnet.

> **Estado observado — 2026-12-03 (ver [docs/DEPLOY.md](docs/DEPLOY.md)):** consultas read-only à Futurenet observaram o ledger `139909` às `19:26:05Z` (protocolo 30, hash `d1026dbacf7fb848d77b28b17f54fbbc60037c9ddfc0631ec6077d12d5e32921`). Os hashes de `contract fetch` para as quatro IDs coincidem com `caatinga.artifacts.json` e com o build reproduzido do commit público `fd0418e6fceceeac0a67d099d03bc001dd524480`. `HEAD` local é esse commit e os fontes/manifests relevantes estavam limpos, apesar de alterações documentais no worktree. `ctg status` confirmou quatro contratos deployed/bindings `fresh`; smoke passou nas quatro leituras `version()` com `futurenet-deployer`. Getters confirmaram versões `1`, receipt `Receipt`/`RCT` com 18 decimais e supply `0`, wiring bloqueado e configurações parciais de escrow/tribunal. Fetches/getters não informam sequence individual. Nenhuma transação foi enviada. Logs brutos completos de getters, fluxos de negócio, multisig, migração e uso de carteiras reais permanecem [VERIFICAR].


> **Histórico:** tabelas e registros deste documento podem estar desatualizados. Os diagramas de fluxo foram reconciliados com o código local em 2026-12-04; para a visão operacional e limites, consulte [README.md](README.md) e [STATUS.md](STATUS.md).

> **Atualização local 2026-12-02:** o código atual usa casos novos em `persistent` com leitura legada de `instance`, TTL estimado a partir de 5 s por ledger e limitado pelo máximo informado pelo host, e `lock_minter` na configuração local. Essas mudanças não foram implantadas nem verificadas on-chain. As tabelas e os registros de deploy abaixo preservam contexto histórico; consulte [README.md](README.md) para os fluxos locais.

> Escrow componível com arbitragem, token de recibo e reputação, em
> Soroban (Stellar). **Status:** protótipo; contratos **não auditados**. Não usar com fundos reais. Diagramas abaixo descrevem o código local, não comprovam que todos os fluxos estejam ativos na rede.
> **Rede-alvo:** Stellar Futurenet

## Legenda de evidência

  -------------------- ------------------------------------------------------------------------
  **\[FATO\]**         Retirado da documentação ou do README consultados
  **\[PREMISSA\]**     Decisão de projeto, a validar
  **\[TEMPORÁRIO\]**   Valor provisório, a ser definido antes de qualquer uso além da Testnet
  **\[VALIDAR\]**      Depende de checagem contra a versão exata de CLI, SDK ou protocolo
  -------------------- ------------------------------------------------------------------------

## 1. Visão geral

### 1.1 Problema

Duas partes sem confiança mútua precisam trocar valor por uma entrega. É
preciso:

-   custódia neutra;
-   resolução de disputas por terceiro autorizado;
-   prova da posição do vendedor (recibo);
-   histórico de comportamento (reputação).

### 1.2 Solução

Quatro contratos Soroban com responsabilidades separadas e chamadas
cross-contract reais. O deploy e a fiação são orquestrados pelo
**Caatinga (*****ctg*****)**, sem cópia manual de IDs.

### 1.3 Por que este desenho

-   Gera chamadas cross-contract em **ambos os sentidos** (*escrow ↔
    court*), o que exercita *ctg wire*.
-   Grafo de autorização rico: comprador, vendedor, árbitro e contratos
    como invokers.
-   Casos concretos para documentar riscos de composabilidade: upgrade,
    reentrância e TTL.

### 1.4 Fora de escopo (v1)

-   Mainnet e fundos reais.
-   Recibo transferível ou negociável.
-   Painel descentralizado de árbitros, com stake ou slashing.
-   Múltiplos tokens além de SAC/SEP-41 testados.
-   Integração fiat via anchors (SEP-24/31). Fica como evolução.

## 2. Contratos

  ----------------- ------------------------------------------------------- ----------------------------------------------------------------- ----------------------------------------------------------------
  *escrow_core*     Máquina de estados do depósito e custódia do token      Comprador, vendedor, *arbiter_court*, qualquer conta (*expire*)   token (SEP-41), *receipt_token*, *reputation*, *arbiter_court*
  *arbiter_court*   Allowlist de árbitros, abertura e decisão de disputas   *escrow_core*, árbitros, admin                                    *escrow_core.resolve*, *reputation*
  *receipt_token*   Recibo soulbound (intransferível) da posição do vendedor                    *escrow_core* (minter único)                                      ---
  *reputation*      Contadores de resultado por endereço                    *escrow_core*, *arbiter_court* (writers)                          ---
  ----------------- ------------------------------------------------------- ----------------------------------------------------------------- ----------------------------------------------------------------

### 2.1 Diagrama de componentes

```mermaid
flowchart LR
    B[Comprador] --> UI[Frontend]
    S[Vendedor] --> UI
    A[Árbitro] --> UI
    UI --> W[Carteira: assinatura]
    UI -->|leitura / envio| RPC[Stellar RPC]
    UI -->|conta / sequência| H[Horizon]
    UI -. descoberta opcional via API same-origin .-> I[Indexador]
    I -->|eventos DealCreated / CaseOpened| RPC
    I --> DB[(SQLite)]
    RPC --> E[escrow_core]
    RPC --> C[arbiter_court]
    RPC --> R[receipt_token]
    RPC --> P[reputation]
    RPC --> T[Token permitido]
    E <-->|open_case / resolve| C
    E -->|fund: cunha recibos brutos| R
    E -->|record| P
    C -->|record| P
    E -->|transferências| T
```

### 2.2 Máquina de estados do depósito

```mermaid
stateDiagram-v2
    [*] --> Created: create_deal (comprador)
    Created --> Funded: fund (comprador)
    Created --> Cancelled: cancel (comprador) ou expire (qualquer conta em/depois de expires_at; sem transferência)
    Funded --> Delivered: mark_delivered (vendedor)
    Funded --> Disputed: dispute (comprador)
    Delivered --> Disputed: dispute (comprador)
    Funded --> Refunded: expire (qualquer conta em/depois de expires_at; reembolso menos taxa)
    Delivered --> Released: release (comprador)
    Delivered --> Released: expire (qualquer conta em/depois de expires_at; vendedor menos taxa)
    Disputed --> Resolved: rule (árbitro designado, após janela; até deadline inclusive)
    Disputed --> Resolved: expire_dispute (qualquer conta após deadline; 0 bps ao vendedor)
    Released --> [*]
    Resolved --> [*]
    Refunded --> [*]
    Cancelled --> [*]
```

Estados terminais: *Released*, *Resolved*, *Refunded*, *Cancelled*.
**Nenhuma transição sai deles.**

### 2.3 Fluxo de disputa

```mermaid
sequenceDiagram
    actor B as Comprador
    actor S as Vendedor
    actor A as Árbitro designado
    actor ANY as Qualquer conta
    participant E as escrow_core
    participant T as Token
    participant R as receipt_token
    participant C as arbiter_court
    participant P as reputation
    B->>E: fund(deal_id)
    E->>T: transfer(buyer -> escrow, amount)
    E->>R: mint(seller, amount) e mint(buyer, amount)
    Note over R: recibos brutos para ambas as partes; sem queima automática na liquidação
    opt Vendedor registra entrega antes da disputa
        S->>E: mark_delivered(deal_id)
    end
    Note over B,E: disputa pode começar em Funded ou Delivered; início exige auth do comprador
    B->>E: dispute(deal_id)
    E->>C: open_case; exclui as partes e escolhe árbitro elegível
    C->>P: record(buyer, Disputed) e record(seller, Disputed)
    B->>C: submit_evidence(case_id, hash), até evidence_window_end inclusive
    S->>C: submit_evidence(case_id, hash), até evidence_window_end inclusive
    Note over B,C: conteúdo fica fora do contrato; on-chain é emitido somente o hash
    Note over C,A: rule somente depois da janela e até dispute_deadline inclusive
    alt Árbitro decide dentro do prazo
        A->>C: rule(case_id, split_bps)
        C->>P: record(árbitro, Disputed)
        C->>E: resolve(deal_id, split_bps)
    else Deadline expirou sem decisão
        ANY->>C: expire_dispute(case_id)
        C->>E: resolve(deal_id, 0 bps para vendedor)
    end
    Note over E: taxa sobre amount; split do vendedor incide sobre amount após a taxa
    E->>T: fee -> tesouraria
    E->>T: seller_share líquido -> vendedor
    E->>T: buyer_refund líquido -> comprador
    E->>P: registra Won/Lost conforme resultado para comprador e vendedor
```

### 2.4 Interfaces (esboço --- assinaturas sujeitas a ajuste na implementação)

***escrow_core***

\_\_constructor(admin, treasury, fee_bps, receipt, reputation)\
create_deal(buyer, seller, token, amount, expires_at) -\> deal_id\
cancel(deal_id) // buyer ou seller, só em Created\
fund(deal_id) // buyer.require_auth\
mark_delivered(deal_id) // seller.require_auth\
release(deal_id) // buyer.require_auth\
dispute(deal_id) // buyer ou seller; exige árbitro disponível\
resolve(deal_id, split_bps) // court.require_auth + court ==
stored_court\
expire(deal_id) // qualquer conta, após expires_at\
bind_court(court) // one-shot, admin (via ctg wire)\
lock_wiring() // admin, manual (fora do ctg wire)\
pause() / unpause() // admin (multisig)\
set_token_allowed(token, bool) // admin\
version() -\> u32

***arbiter_court***

\_\_constructor(admin, reputation, evidence_window_secs)\
bind_escrow(escrow) // one-shot, admin (via ctg wire)\
lock_wiring() // admin, manual (fora do ctg wire)\
add_arbiter(addr) / remove_arbiter(addr) // admin\
open_case(deal_id, buyer, seller, amount) -\> case_id // só escrow\
submit_evidence(case_id, evidence_hash) // parte do caso\
rule(case_id, split_bps) // árbitro designado, após a janela\
version() -\> u32

***receipt_token*** (interface parcial, soulbound)

\_\_constructor(admin, name, symbol, decimals)\
set_minter(addr) // one-shot (via ctg wire)\
mint(to, amount) // minter.require_auth\
burn(from, amount) // minter.require_auth\
transfer(\...) // soulbound: sempre reverte ("Soulbound: transfers disabled")\
balance / allowance / approve / burn_from // subconjunto de leitura e allowance; não é SEP-41 completa\
version() -\> u32

***reputation***

\_\_constructor(admin)\
add_writer(writer) // admin (via ctg wire), chamado 1x por writer\
record(caller, subject, kind) // caller.require_auth + caller ∈ writers\
get(subject) -\> Stats\
version() -\> u32

*kind ∈ {Completed, Disputed, Won, Lost}*.

### 2.5 Parâmetros provisórios

Todos os valores abaixo são **\[TEMPORÁRIOS\]**. Devem estar marcados no
código e no README, e nenhum deve ser tratado como decisão final.

  ----------------------------------- ------------------------------------------------------------- -----------------------------------------------------------
  Taxa do protocolo                   1% (*fee_bps = 100*), incidente sobre a parcela do vendedor   Destino: *treasury*
  Expiração do depósito               30 dias                                                       Definida por depósito, com teto
  Janela de evidências e votação      48 h                                                          Em *arbiter_court*
  Allowlist de árbitros               Vazia                                                         *dispute* fica **bloqueado** até haver ≥ 1 árbitro
  Designação do árbitro               *arbiters\[deal_id % n\]*                                     Determinística, sem aleatoriedade; v2 avalia alternativas
  Expiração em *Funded* sem entrega   Reembolso ao comprador
  Expiração em *Delivered* sem ação   Liberação ao vendedor                                         Política a validar com o domínio
  Recibo transferível                 Não                                                           Evita implicações de cessão de crédito; flag para v2
  Allowlist de tokens                 Vazia (só SAC testados)
  Timelock de upgrade                 48 h
  ----------------------------------- ------------------------------------------------------------- -----------------------------------------------------------

### 2.6 Implementação real vs. este desenho (revisão 2026-12-01 — geração atual; ver seção 15)

As seções 2.4, 2.5, 4 e 5 descrevem o desenho. O código no repositório (`main` = `9a31e3a`, publicado no GitHub) correspondia ao deploy da geração e na Futurenet (2026-11-30T07:24:57Z) e na Testnet. A geração atual da Futurenet (2026-12-01) usa correções ainda não commitadas (ver seção 15). Esta tabela descreve o código de `main`; as diferenças da geração atual estão na seção 15.

  Item                                   Desenho                                   Código atual (`main` = `9a31e3a`, publicado)
  -------------------------------------- ----------------------------------------- ------------------------------------------------------------------------------
  Inicialização                          *\_\_constructor* atômico                  **✅ Implementado** nos 4 contratos; `initialize()` mantido como no-op
  *cancel*                               buyer ou seller                           **✅ buyer.require_auth()**; só buyer (seller não pode cancelar)
  *dispute*                              buyer ou seller                           **✅ buyer.require_auth()**; só buyer (seller não pode disputar)
  *submit_evidence*                      parte do caso                             **✅** caller.require_auth(); hash emitido em evento `EvidenceSubmitted`
  *bind_court* / *bind_escow*            one-shot                                  **✅** com checagem `wlocked`; admin pode chamar até `lock_wiring`
  *set_minter*                           one-shot                                  `lock_minter` existe no código/configuração local; execução on-chain não comprovada
  *Deal* / *Case*                        storage persistent                        `Deal` e casos novos em `persistent`; leitura de casos legados em `instance`, conversão só em escrita bem-sucedida
  TTL                                    *extend_ttl* em todo acesso               Estimativa de 5 s/ledger, margem em disputa e teto `max_ttl`; não garante duração temporal nem restore
  Janela de evidências                   48 h                                      3600 s (1 h) no `__constructor`; 48h no desenho (D3 aberto)
  Designação do árbitro                  *arbiters\[deal_id % n\]*                 `arbiters[case_id % n]`, `case_id` começa em 0
  Taxa                                   sobre a parcela do vendedor               **Corrigido**: sobre valor total no `expire(Funded)`; sobre `amount_after_fee` no `resolve` (Opção A)
  Expiração                              30 dias com teto                          Sem teto no contrato; frontend limita 1-365 dias
  *receipt_token*                        interface parcial (não SEP-41 completa)   **Parcial por desenho (soulbound)**: `burn_from`, `approve`/`allowance` implementados; `transfer` e `transfer_from` rejeitam sempre com "Soulbound: transfers disabled". Não há `set_txenabled`
  *reputation.get*                       *Stats*                                   Tupla de quatro contadores `u32`
  *interface_id*, evento *Wired*         previstos (R1, R6)                        **✅** Evento `Wired` emitido em `lock_wiring`; sem `interface_id`
  Timelock / upgrade                     48 h                                      **Não implementado**; mudança exige redeploy
  Admin                                  multisig                                  `AdminConfig` não impõe threshold; admin usa `admin.require_auth()`. Multisig nativa da conta não verificada
  *pause*                                emergência                                Bloqueia só `create_deal` e `fund` (política documentada)

**Defeitos Altos do GitHub `main` @ `0a9fbab` (TODOS CORRIGIDOS em `9a31e3a`):**

1.  *escrow_core.release()* não gravava *Released* nem *settled = true* → **✅ CORRIGIDO** (grava antes de `settle()`)
2.  *escrow_core.get_deal()* lia `persistent["deals"]` inexistente → **✅ CORRIGIDO** (lê `(deal, deal_id)` com TTL)
3.  *settle_with_split*: `buyer_refund` podia ficar negativo → **✅ CORRIGIDO** (split sobre `amount_after_fee`, validação `split_bps <= 10000`)
4.  *create_deal* sem `buyer.require_auth()` + storage instance → **✅ CORRIGIDO** (`buyer.require_auth()` + persistent)
5.  Frontend: conta fictícia, sem `prepareTransaction` → **✅ CORRIGIDO** (`signAndSubmitHelper` com `prepareTransaction`, polling, rede configurável)

**Atualização do código local (2026-12-03; não implantada):** `escrow_core` oferece `get_fee_bps() -> u32`, `is_paused() -> bool`, `is_wiring_locked() -> bool` e `get_allowed_token_count() -> u32`. `arbiter_court` oferece `get_arbiters() -> Vec<Address>`, `get_evidence_window_secs() -> u64`, `is_wiring_locked() -> bool` e `is_escrow_bound() -> bool`. A UI consulta esses getters por RPC; os registros de deploy abaixo continuam históricos.

## 3. Ordem de deploy e fiação (Caatinga)

### 3.1 Dependências

Há um **ciclo lógico** (*escrow ↔ court*). A solução é separar:

-   **dependências de construtor** (formam um DAG);
-   **fiação pós-deploy** (resolve o ciclo, via *ctg wire*).

### 3.2 Ordem topológica de deploy

1.  *reputation*
2.  *receipt_token*
3.  *arbiter_court*
4.  *escrow_core*

Use *\_\_constructor* para inicializar o admin de forma atômica e
eliminar front-running de *init* **\[VALIDAR: suporte na versão do SDK e
da CLI\]**.

### 3.3 Fiação (*ctg wire*, one-shot)

  --- ---------------------------------------------------------- ---------------------------------------
  1   *receipt_token.set_minter(escrow_core)*                    Só o escrow emite e queima recibos
  2   *reputation.add_writer(escrow_core)* e *add_writer(arbiter_court)*  Só esses contratos escrevem reputação
  3   *arbiter_court.bind_escrow(escrow_core)*                   Court aceita *open_case* só do escrow
  4   *escrow_core.bind_court(arbiter_court)*                    Escrow aceita *resolve* só do court
  5   *escrow_core.set_token_allowed(USDC, true)*                USDC da Futurenet liberado
  6   *arbiter_court.add_arbiter(arbiter_address)*               1 árbitro adicionado
  7   *escrow_core.lock_wiring()*                                Trava fiação do escrow
  8   *arbiter_court.lock_wiring()*                              Trava fiação do court
  9   *(sem passo)* — recibo soulbound; não há `set_txenabled` nem `set_transfers_enabled`
  --- ---------------------------------------------------------- ---------------------------------------

O *ctg wire* executa **9 passos** listados acima via `postDeploy` (o config real usa `postDeploy`, não `wire`).
*lock_wiring()* existe em *escrow_core* e *arbiter_court* e **é executado como hooks 7 e 8 do `ctg wire`** (confirmado on-chain: `wlocked = true`). *bind_court* e *bind_escrow* verificam o lock (`contracts/escrow_core/src/lib.rs:353-358`; teste `test_negative_bind_court_after_lock_fails`). *set_minter* e *add_writer* não têm lock. *set_token_allowed* (USDC Futurenet) e *add_arbiter* **estão no `postDeploy`** (hooks 5 e 6).

**Estado on-chain (deploy geração e, 2026-11-30T07:24:57Z):** 9 de 9 passos aplicados via `ctg wire`. `lock_wiring` executado: `wlocked = true` em *escrow_core* e *arbiter_court* (lido via `stellar contract read`). `atokens` lista USDC da **Futurenet** (hook 6). `add_arbiter`: 1 árbitro adicionado (hook 7). `dcounter = 0`: nenhum deal criado; smoke só lê `version()`.

### 3.4 *caatinga.config.ts*

> **ESQUEMA ILUSTRATIVO.** O arquivo real (`caatinga.config.ts` na raiz)
> usa `path`, `wasm`, `dependsOn`, `postDeploy` (9 passos, incluindo os 4
> *initialize*), `smoke`, `frontend` e `networks`, com
> `defaultNetwork: "futurenet"`. Não existe a chave `wire` mostrada abaixo.

// caatinga.config.ts\
export default {\
networks: {\
testnet: { /\* rpc, passphrase --- conforme docs do Caatinga \*/ },\
},\
contracts: {\
reputation: {\
wasm: \"target/wasm32v1-none/release/reputation.wasm\",\
},\
receipt_token: {\
wasm: \"target/wasm32v1-none/release/receipt_token.wasm\",\
},\
arbiter_court: {\
wasm: \"target/wasm32v1-none/release/arbiter_court.wasm\",\
dependsOn: \[\"reputation\"\],\
},\
escrow_core: {\
wasm: \"target/wasm32v1-none/release/escrow_core.wasm\",\
dependsOn: \[\"receipt_token\", \"reputation\", \"arbiter_court\"\],\
},\
},\
wire: \[\
{ call: \"receipt_token.set_minter\", args: \[\"@escrow_core\"\] },\
{ call: \"reputation.add_writer\", args: \[\"@escrow_core\"\] },
{ call: \"reputation.add_writer\", args: \[\"@arbiter_court\"\] },\
{ call: \"arbiter_court.bind_escrow\", args: \[\"@escrow_core\"\] },\
{ call: \"escrow_core.bind_court\", args: \[\"@arbiter_court\"\] },\
\],\
};

Referências *\@contrato* resolvem a partir de *caatinga.artifacts.json*
(por rede, com *contractId* e *wasmHash*), versionado no Git. **Nenhum
ID é copiado manualmente.**

### 3.5 Comandos do ciclo

ctg doctor \--network futurenet \--source futurenet-deployer \# pré-requisitos\
stellar contract build\
ctg deploy \--network futurenet \--source futurenet-deployer \# ordem do grafo\
ctg wire \--network futurenet \--source futurenet-deployer\
ctg status \--network futurenet \# rodar 2x: validar idempotência\
ctg smoke \--network futurenet \--source futurenet-deployer

Requisitos do ambiente **\[FATO, conforme README do Caatinga\]**: Node
22+, Stellar CLI 28.0.0, Rust 1.100.0 com target *wasm32v1-none*.
Fixe as versões exatas no devcontainer. O CI fixa Rust 1.100.0 e Stellar CLI 28.0.0; o soroban-sdk 28 exige build via `stellar contract build` (CLI ≥ 25.2.0), não `cargo build`. O deploy usa `--network futurenet --source futurenet-deployer`; os scripts do `package.json` usam `testnet` e `alice` (divergência documentada).

## 4. Modelo de autorização

  ------------------------------------ -------------------------------------------- --------------------------------------------------------------------------------------
  *fund*                               *buyer.require_auth()*                       Árvore de auth inclui *token.transfer(buyer → escrow, amount)* com argumentos exatos
  *escrow → token.transfer*            Contrato *escrow_core* como invoker direto   Token exige auth do *from* (o escrow)
  *escrow → receipt.mint/burn*         *escrow_core*                                *minter.require_auth()* e *minter == stored_minter*
  *escrow/court → reputation.record*   Contrato chamador                            *caller.require_auth()* e *caller ∈ writers*
  *court → escrow.resolve*             *court*                                      *court.require_auth()* e *court == stored_court*
  *escrow → court.open_case*           *escrow_core*                                *escrow.require_auth()* e *escrow == stored_escrow*
  *rule*                               Árbitro designado                            *arbiter.require_auth()* e *arbiter == assigned(case_id)*
  *pause*, *set\_\**, upgrade          Admin                                        **Conta multisig Stellar (threshold)**, não chave única
  ------------------------------------ -------------------------------------------- --------------------------------------------------------------------------------------

Notas:

-   Para cadeias mais profundas (A → B → token em nome de A), usar
    *authorize_as_current_contract* **somente quando necessário**, e
    documentar cada uso.
-   Argumentos divergentes invalidam a autorização. Cobrir isso nos
    testes.

## 5. Armazenamento e TTL

| Dado | Storage local | Extensão local |
|---|---|---|
| Configuração dos contratos | `instance` | Configurações lidas estendem a instância; operações administrativas também a estendem |
| Deal | `persistent`, chave `(deal, deal_id)` | Em criação, leitura e mutações; estimativa baseada em `expires_at`, com teto do host |
| Caso novo | `persistent`, chave `case_id` | Estimativa até `dispute_deadline`, com margem e teto do host |
| Caso legado | `instance` | Leitura compatível; migração para `persistent` ocorre somente em escrita mutável bem-sucedida |
| Saldo/allowance do recibo | `persistent` | Estendido em acessos com os limites configurados no código |
| Estatísticas de reputação | `persistent` | Extensão definida pelo contrato; não garante restauração de entrada arquivada |

O cálculo de deal usa uma estimativa de 5 segundos por ledger; para disputas,
deal e caso recebem uma estimativa baseada no prazo retornado pelo tribunal,
com fator de margem e limite `max_ttl`. Ledgers não têm duração fixa e a
estimativa não é garantia de disponibilidade até o prazo. Custos, limites da
rede-alvo, restauração de estado arquivado e compatibilidade de upgrades
continuam sem validação on-chain. `expire(deal_id)` pode ser chamado por
qualquer conta após o prazo nos estados elegíveis; uma disputa requer o fluxo
separado de decisão/expiração do tribunal.

## 6. Riscos de composabilidade (documento exigido pelo desafio)

> Este conteúdo deve ser replicado em *docs/COMPOSABILITY_RISKS.md*.

  ----- ------------------------------- ------------------------------------------------------------------------- ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- -----------------------------------------------------------------------------
  R1    **Upgrade de dependência**      Novo wasm do *court* altera a assinatura de *resolve* e quebra o escrow   *version()* e *interface_id* em cada contrato, checados no *bind*; *wasmHash* pinado em *caatinga.artifacts.json*; timelock de upgrade \[TEMPORÁRIO 48h\]; plano de *ctg upgrade*, *migrate* e *rollback*   Teste de upgrade com wasm incompatível, que deve falhar de forma controlada
  R2    **Reentrância (stack)**         Token malicioso ou ciclo A → B → A                                        O host Soroban restringe reentrada na pilha de chamadas **\[VALIDAR no protocolo-alvo\]**. Mesmo assim: *checks-effects-interactions* (estado terminal gravado **antes** das transferências)                Teste com contrato mock reentrante, que deve reverter
  R3    **Reentrância lógica**          *resolve* ou *release* repetido em transações distintas                   Estados terminais, idempotência, flag de liquidação                                                                                                                                                         Teste de dupla liquidação
  R4    **Token arbitrário**            Token com comportamento atípico (taxas, bloqueios, falhas)                Allowlist de tokens, só SAC testados                                                                                                                                                                        Testes com SAC nativo e token custom
  R5    **Expiração de estado (TTL)**   Estado do depósito arquivado durante a vida do negócio                    *extend_ttl* em todo acesso; restore documentado                                                                                                                                                            Teste avançando o ledger
  R6    **Fiação incorreta**            Endereços trocados ou refiação maliciosa                                  One-shot, *lock_wiring*, evento *Wired*, verificação em *ctg status*                                                                                                                                        Testes negativos
  R7    **Centralização**               Admin ou árbitro único; censura ou conluio                                Admin multisig; painel de árbitros em v2; limitações documentadas                                                                                                                                           Documentado
  R8    **Acoplamento de falha**        Falha em *reputation* bloqueia liquidação de fundos                       Decisão de projeto **\[PREMISSA\]**: fundos têm prioridade. Avaliar *try\_* calls para *reputation*, com evento de falha, para que ela nunca bloqueie a liquidação                                          Teste com *reputation* falhando
  R9    **Orçamento de recursos**       *resolve* com 3 transferências + burn + records excede limites            Medição com simulação e *ctg estimate*                                                                                                                                                                      Teste de recursos no caminho mais pesado
  R10   **Divergência de versões**      SDK, CLI ou protocolo mudam o comportamento                               Versões pinadas, *Cargo.lock*, devcontainer, *ctg doctor* no CI                                                                                                                                             Gate de CI
  ----- ------------------------------- ------------------------------------------------------------------------- ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- -----------------------------------------------------------------------------

## 7. QA

Qualidade é parte da arquitetura. Cobertura de código é indicador
auxiliar, **não** prova de segurança. Nenhum conjunto de testes
substitui auditoria independente.

### 7.1 Invariantes financeiras

  ---- -------------------------------------------------------------------------------------------
  I1   Saldo do token no escrow = soma dos depósitos abertos (*Funded*, *Delivered*, *Disputed*)
  I2   Supply do recibo = soma dos depósitos financiados e não liquidados
  I3   *seller_net + fee + buyer_refund = amount*, sem resíduo
  I4   Estados terminais não transitam
  I5   *split_bps ≤ 10000*
  I6   Cada depósito é liquidado no máximo uma vez
  I7   Fiação só muda antes de *lock_wiring*
  ---- -------------------------------------------------------------------------------------------

### 7.2 Camadas de teste

  ------------------------- ---------------------------------------------------------------- --------------------------------------------------------------------------------------
  Unitários                 Lógica por contrato                                              *soroban-sdk* testutils
  Autorização               Positivos e negativos, sub-invocações                            *mock_auths* + *MockAuthInvoke*; verificar *env.auths()*
  Integração                Fluxos multi-contrato: feliz, disputa, expiração, cancelamento   testutils com os 4 contratos registrados
  Propriedades              I1--I7 sobre sequências aleatórias de operações                  *proptest*; *cargo-fuzz* se o tempo permitir
  Upgrade e migração        Wasm incompatível, preservação de estado                         Testes dedicados
  TTL                       Expiração e restore                                              Avanço de ledger no ambiente de teste
  Testnet                   Deploy, fiação, status, smoke, regressão                         *ctg smoke*, *ctg regression*, *ctg ci* **\[VALIDAR semântica na doc\]**
  Frontend                  Componentes e E2E (feliz e disputa) com carteira mockada         Vitest, Playwright
  Estática e supply chain   Lint, advisories, licenças                                       *clippy*, *cargo audit*, *cargo deny*; Scout Soroban **\[VALIDAR compatibilidade\]**
  ------------------------- ---------------------------------------------------------------- --------------------------------------------------------------------------------------

**Regra:** *mock_all_auths* fica restrito a testes de lógica pura. Os
testes de autorização **não** podem depender dele, porque ele mascara
falhas de auth.

### 7.3 Matriz de testes negativos de autorização (mínimo)

  ----------------------------------------------------- -------
  *receipt.mint* por conta ≠ minter                     Falha
  *reputation.record* por conta fora de *writers*       Falha
  *escrow.resolve* por conta ≠ court fiado              Falha
  *court.open_case* por conta ≠ escrow fiado            Falha
  *rule* por árbitro não designado                      Falha
  *rule* antes do fim da janela de evidências           Falha
  *fund* sem auth do comprador / com valor divergente   Falha
  *bind\_\** após *lock_wiring*                         Falha
  *dispute* com allowlist de árbitros vazia             Falha
  Dupla liquidação (*release* → *resolve*)              Falha
  Contrato reentrante mock                              Falha
  ----------------------------------------------------- -------

### 7.4 Quality gates (bloqueiam release)

-    *cargo fmt \--check*, *cargo clippy \-- -D warnings*, *cargo test
    \--locked* verdes
-    Todos os testes da matriz 7.3 passam
-    Cobertura representativa de propriedades: I1 e I3--I7 exercitadas; I2 não é invariante válida. Combinações adicionais e controles de autorização além dos locks ainda pendentes.
-    Build wasm reproduzível: *wasmHash* do CI = *wasmHash* local
-    Zero advisories críticos (*cargo audit*, *cargo deny*)
-    Secret scan limpo
-    *ctg doctor*, *deploy*, *wire* e *status* limpos e **idempotentes**
    em testnet limpa
-    Documento de riscos de composabilidade atualizado

## 8. DevOps e operação

### 8.1 Estrutura do repositório

mandacaru/\
├── contracts/\
│ ├── escrow_core/\
│ ├── arbiter_court/\
│ ├── receipt_token/\
│ └── reputation/\
├── caatinga.config.ts\
├── caatinga.artifacts.json \# gerado por ctg deploy, versionado\
├── app/ \# frontend React + TypeScript\
├── tests/ \# integração e invariantes\
├── docs/\
│ ├── SECURITY_REVIEW.md\
│ ├── COMPOSABILITY_RISKS.md\
│ ├── DEPLOY.md\
│ └── FRICTION_LOG.md\
├── scripts/ \# gas_benchmark.ts (bootstrap.sh e verify.sh não existem)\
├── .devcontainer/ \# Node 22, Rust 1.100.0, Stellar CLI 28.0.0\
└── .github/workflows/\
├── ci.yml\
└── deploy-testnet.yml

### 8.2 Pipelines

***ci.yml*** (PR e push)

1.  fmt, clippy, testes (*\--locked*)
2.  Build wasm e publicação do *wasmHash* como artefato
3.  *cargo audit*, *cargo deny*
4.  Secret scan
5.  SBOM (CycloneDX)
6.  Testes do frontend

***deploy-testnet.yml*** (*workflow_dispatch*, GitHub Environment
protegido)

1.  *ctg doctor*
2.  *ctg deploy*
3.  *ctg wire*
4.  *ctg status*
5.  *ctg smoke*
6.  Abre **PR** com *caatinga.artifacts.json* atualizado (sem push
    direto)

### 8.3 Segredos e identidades

-   Chave de testnet em secret do Environment; nunca no repositório nem
    em logs.
-   Gerar contas com *stellar keys generate \<nome\> \--network testnet
    \--fund*.
-   **Nunca importar ou assinar XDR de origem desconhecida.** Isso
    inclui links do Stellar Lab com XDR pré-montado.
-   Admin com conta multisig (threshold); chaves de mainnet em processo
    separado, fora do escopo da v1.

### 8.4 Observabilidade e SLOs

  -------------------- --------------------------------------------------------------------------------------------------------------------------------------------
  Health check         *ctg status* agendado (cron no Actions); falha abre issue
  Eventos              Indexar por RPC (o Horizon está em fase de descontinuação segundo a documentação Stellar); Galexie ou Hubble para histórico, se necessário
  RPC                  Provedor primário e fallback
  SLI                  Taxa de sucesso das transações do frontend; latência até confirmação
  SLO \[TEMPORÁRIO\]   Definir após a primeira semana de dados da Testnet
  -------------------- --------------------------------------------------------------------------------------------------------------------------------------------

### 8.5 Resposta a incidentes (runbook resumido)

1.  **Detectar:** alerta do health check ou relato.
2.  **Conter:** admin multisig executa *pause()* no *escrow_core*.
3.  **Avaliar:** fundos afetados, estados inconsistentes, TTL.
4.  **Corrigir:** novo wasm → timelock → *ctg upgrade*; se necessário,
    *migrate*.
5.  **Comunicar:** nota pública e registro no repositório.
6.  **Pós-mortem:** causa raiz e novo teste de regressão.

**Rollback:** a aplicação off-chain faz rollback de deploy. Contratos
exigem **upgrade de wasm ou migração**, e o estado já gravado não volta
atrás.

## 9. Frontend (resumo)

-   React + TypeScript; integração com carteira Stellar; cliente gerado
    a partir dos contratos.
-   Estados de transação explícitos: *assinatura → simulação → envio →
    inclusão → confirmação → falha*.
-   Exibir antes de assinar: valor, token, contraparte, taxa, prazo e
    consequências da disputa.
-   Mostrar claramente que o recibo é **não transferível** e o que ele
    representa (e o que não representa).
-   Estado de TTL e *expire* visíveis ao usuário.
-   Acessibilidade: contraste, navegação por teclado, mensagens de erro
    compreensíveis.

## 10. Segurança

### 10.1 Modelo de ameaças (resumo)

  -------------------------------- --------------------------------- -------------------------------------------------------------
  Roubo de fundos                  Falha de auth, dupla liquidação   Matriz 7.3, invariantes, estados terminais
  Árbitro malicioso ou conivente   Decisão enviesada                 Allowlist administrada, limitação documentada, v2 com stake
  Admin comprometido               Chave única                       Multisig, timelock, *pause*
  Token hostil                     Comportamento atípico             Allowlist de tokens
  Fiação adulterada                Front-running de bind             *\_\_constructor*, one-shot, *lock_wiring*
  Phishing de assinatura           XDR malicioso                     Simulação, exibição clara, nunca assinar XDR desconhecido
  Supply chain                     Dependência comprometida          *\--locked*, *cargo deny*, SBOM, versões pinadas
  Perda de estado                  TTL                               *extend_ttl*, restore, testes
  -------------------------------- --------------------------------- -------------------------------------------------------------

### 10.2 Limitações assumidas

-   Sem auditoria independente. Qualquer revisão assistida por IA
    **não** a substitui.
-   O árbitro é ponto de confiança; o desenho não elimina essa
    dependência.
-   Parâmetros provisórios (seção 2.5) não foram validados
    economicamente.

## 11. Entregáveis do desafio

  ---------------------------------------------- ---------------------------------------------------------
  Repositório público GitHub                     Raiz (licença e README)
  Diagrama da arquitetura                        Seções 2.1 a 2.3 deste documento
  *caatinga.config.ts* e artefatos               Raiz, *caatinga.artifacts.json* gerado por *ctg deploy*
  Deploy limpo e reproduzível                    *docs/DEPLOY.md*, testado em clone limpo
  Demo na testnet com *ctg status* consistente   Execução gravada
  Vídeo (≤ 3 min)                                Roteiro abaixo
  Registro de atrito da Caatinga                 *docs/FRICTION_LOG.md*
  Riscos de composabilidade                      *docs/COMPOSABILITY_RISKS.md* (seção 6)
  Testes de autorização entre contratos          *tests/* (matriz 7.3)
  ---------------------------------------------- ---------------------------------------------------------

### 11.1 Roteiro do vídeo (≤ 3 min)

  ------------ ------------------------------------------------------
  0:00--0:20   Problema e arquitetura (diagrama)
  0:20--1:10   *ctg deploy* multicontrato, *ctg wire*, *ctg status*
  1:10--2:20   UI: fluxo feliz e fluxo de disputa
  2:20--3:00   Testes de autorização e riscos de composabilidade
  ------------ ------------------------------------------------------

### 11.2 Template do registro de atrito (*FRICTION_LOG.md*)

  ------------ ------------------------------------
  Data         AAAA-MM-DD
  Comando      Ex.: *ctg wire \--network testnet*
  Esperado
  Obtido       Saída ou erro
  Workaround
  Severidade   Bloqueante / Alta / Média / Baixa
  Sugestão     Melhoria proposta para o Caatinga
  ------------ ------------------------------------

## 12. Plano de execução

  --------------- --------------------------------------------------------------- -------------------------------------------------------
  0\. Setup       Devcontainer, CI vazio, *ctg init*, *ctg doctor*                *ctg doctor* verde; CI passa
  1\. Contratos   *reputation*, *receipt_token*, *arbiter_court*, *escrow_core*   Compilam; testes unitários e de auth negativos verdes
  2\. Caatinga    Config, deploy em ordem, *wire*, *status*                       Deploy e wire idempotentes em testnet limpa
  3\. QA          Invariantes, upgrade, TTL, reentrância                          Todos os gates da seção 7.4 ativos
  4\. Frontend    Fluxos feliz e disputa                                          E2E verde; estados de transação claros
  5\. Entrega     Docs, friction log, vídeo, submissão                            Checklist da seção 11 completo
  --------------- --------------------------------------------------------------- -------------------------------------------------------

Ordem de implementação recomendada: *reputation* → *receipt_token* →
*arbiter_court* → *escrow_core*, escrevendo os testes negativos de
autorização **antes** do escrow.

## 13. Decisões em aberto

  ---- -------------------------------------------- -------------------------------------------------------- --------------------------------------
  D1   Falha de *reputation* bloqueia liquidação?   Bloqueia / *try\_* com evento                            Disponibilidade vs consistência (R8)
  D2   Seleção do árbitro                           Módulo determinístico / escolha das partes / admin       Viés e previsibilidade
  D3   Política de *expire* em *Delivered*          Libera ao vendedor / reembolsa / exige árbitro           Equidade
  D4   Mecanismo de upgrade                         Timelock próprio / upgrade direto via admin              Complexidade vs segurança
  D5   Modelo de recibo                             Soulbound: interface parcial com *transfer* sempre bloqueado   Compatibilidade com carteiras limitada por desenho
  ---- -------------------------------------------- -------------------------------------------------------- --------------------------------------

## 14. Referências a validar antes da submissão

-   README e CLI reference do Caatinga (schema real de config e *wire*)
-   Documentação Stellar: Soroban, autorização, TTL, constructors,
    upgrades
-   SEP-41 (token interface) — vale para o token de pagamento (SAC); o *receipt_token* implementa só um subconjunto, sem transferência
-   OpenZeppelin Wizard (Stellar): scaffold do *receipt_token*, com
    versão fixada e saída revisada

## 15. Deploy reportado — Futurenet (registros de 2026-12-03)

### 15.1 IDs e hashes registrados

`caatinga.artifacts.json` registra uma nova geração para Futurenet, com admin
`GCNCDOCC…`; os registros também dizem que a geração anterior permaneceu
separada, sem migração de dados. `contract fetch`, `ctg status`, smoke de
versão e getters read-only confirmam hashes, bindings e parte do wiring atual;
multisig, fluxos de negócio e migração continuam sem comprovação.

| Contrato | Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|-----------|----------------|
| reputation | `CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ` | `d626881be1e91e5aa5e102d4dc7ff23edfb905c9183f602a04cd6cfeb1f3229f` | [View](https://stellar.expert/explorer/futurenet/contract/CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ) |
| receipt_token | `CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE` | `6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c` | [View](https://stellar.expert/explorer/futurenet/contract/CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE) |
| arbiter_court | `CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62` | `4b9391836685e21b8b9013eca2510e935fa5afcd752f845f69cb45b82c2b963a` | [View](https://stellar.expert/explorer/futurenet/contract/CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62) |
| escrow_core | `CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3` | `17280fa56cf10142ae93a5272cf1977f03bd149fb07fdcea402e7434036f648c` | [View](https://stellar.expert/explorer/futurenet/contract/CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3) |

Os hashes acima correspondem aos valores do manifest, ao build reproduzido da
cópia pública imutável do commit `fd0418e6fceceeac0a67d099d03bc001dd524480`
e aos bytes retornados por `contract fetch`. `HEAD` local coincide com esse
commit, e os fontes/manifests relevantes estavam limpos. Os resultados de
`ctg status` e smoke de versão estão em `docs/DEPLOY.md`; getters read-only
confirmaram versões, receipt, locks e parte da configuração de escrow/tribunal,
mas não comprovam fluxos completos. Logs brutos completos de getters e migração
de dados não foram comprovados; valores de gerações anteriores não devem ser
assumidos.

- O arquivo de artefatos associa o admin `GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ` ao deploy reportado; a configuração multisig da conta não foi verificada. No código, `AdminConfig` não impõe threshold e a autorização administrativa usa `admin.require_auth()`.
- `caatinga.config.ts` contém ação `set_token_allowed` para o XLM SAC `CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT`; permissão on-chain atual: **[VERIFICAR]**.
- No código local, `receipt_token` é soulbound: `transfer` e `transfer_from` rejeitam; `burn_from` permanece disponível.

#### 15.1.1 Histórico (superado)

- Geração (b): `CBNHM4…` (reputation), `CDPAAC…` (receipt_token), `CD7IZD…` (arbiter_court), `CB4NZI…` (escrow_core, hash `21ba6c3e…`). Código local com `__constructor` e `expire_dispute`. Substituída pela (c).
- Geração (c): `CAB7UE…`, `CAMUAE…`, `CDDOCI…`, `CBZDM4…` (2026-11-29). Código local `fix/revisao-jibso-correcoes`, não publicado.
- Deploy de 05:18 UTC (gitCommit `2b487bb`): `CDHRE7…`, `CBD2SB…`, `CCWV75…`, `CCYIHD3…`. Ainda em `caatinga.artifacts.json` antigo.
- **Geração (e)**: `CC5TED…`, `CDYDFN…`, `CC5KYW…`, `CD733J…` (2026-11-30T07:24:57Z). Superada pela geração atual em 2026-12-01.

### 15.2 Grafo de Dependências

O grafo abaixo representa apenas `dependsOn` de `caatinga.config.ts` (ordem de
deploy); não representa todas as chamadas entre contratos em runtime, mostradas
no diagrama de componentes acima.

```mermaid
graph TD
    R[reputation] -->|dependsOn| AC[arbiter_court]
    RT[receipt_token] -->|dependsOn| EC[escrow_core]
    R -->|dependsOn| EC
    AC -->|dependsOn| EC
```

Ordem de deploy topológica: reputation → receipt_token → arbiter_court → escrow_core.

### 15.3 Fiação (ctg wire) — registro da geração 2026-12-01

Os quatro contratos foram inicializados via `__constructor` e a fiação foi registrada no redeploy (job `emyzemtumg`, log com `✔ Wire complete`). Isso não comprova o estado interno atual. Os valores de `escrow_core.court` e `arbiter_court.escrow` da geração anterior (2026-11-30) não se aplicam mais.

**9 hooks do `postDeploy` registrados na execução de 2026-12-01:**

1. `receipt_token.set_minter(escrow_core)`: ✅ aplicado
2. `reputation.add_writer(escrow_core)`: ✅ aplicado
3. `reputation.add_writer(arbiter_court)`: ✅ aplicado
4. `arbiter_court.bind_escrow(escrow_core)`: ✅ aplicado
5. `escrow_core.bind_court(arbiter_court)`: ✅ aplicado
6. `escrow_core.set_token_allowed(XLM SAC Futurenet `CB64D3G7…`, true)`: ✅ aplicado
7. `arbiter_court.add_arbiter(arbiter_address)`: ✅ aplicado (1 árbitro)
8. `escrow_core.lock_wiring()`: ✅ aplicado (`wlocked = true`)
9. `arbiter_court.lock_wiring()`: ✅ aplicado (`wlocked = true`)

`lock_wiring()` **faz parte do `ctg wire`** (hooks 8 e 9). `bind_court`/`bind_escrow` verificam o lock (teste `test_negative_bind_court_after_lock_fails`). `set_minter` e `add_writer` não têm lock.

A configuração local atual declara **10 hooks**, incluindo `receipt_token.lock_minter` após `set_minter`. Esse lock é irreversível; sua execução na geração registrada não está comprovada. A contagem histórica de nove hooks não deve ser apresentada como execução desse décimo passo.

### 15.4 Verificações Pós-Deploy

```bash
ctg status --network futurenet
ctg smoke --network futurenet --source futurenet-deployer
```

**Resultado (2026-11-30):** `ctg status` ✅ (4 contratos deployed, bindings `fresh`). `ctg smoke` ✅ (4 leituras de `version() = 1`). `lock_wiring` confirmado on-chain (`wlocked = true`). Nenhum deal criado (`dcounter = 0`).

### 15.5 Testes Executados (Atualizado 2026-11-30 — commit `9a31e3a`)

| Suite | Testes | Status |
|-------|--------|--------|
| reputation (unit) | 4 | ✅ Pass |
| receipt_token (unit) | 3 | ✅ Pass |
| arbiter_court (unit) | 5 | ✅ Pass |
| escrow_core (unit) | 20 | ✅ Pass |
| integration (multi-contract) | 16 | ✅ Pass |
| property (proptest) | 15 (3 ignored) | ✅ Pass |
| **Total contratos** | **67 pass, 3 ignored** | **✅ 100% dos testes executados passam** |
| Vitest (frontend) | 28 | ✅ Pass |
| Playwright E2E | 13 (3 skip) | 10 pass, 3 skip |

**Registro histórico de Quality Gates associado a `9a31e3a` (execução não verificada; não representa o CI atual):**
- `cargo fmt --check` ✅
- `cargo clippy -D warnings` ✅ (0 errors)
- `stellar contract build` ✅ (4 WASM, hashes reproduzíveis)
- `cargo audit` ✅ (5 vulns transitivas do soroban-sdk, aceitas no deny.toml)
- `cargo deny check` ✅
- Secret scan limpo
- Frontend: `npm ci`, `lint`, `tsc --noEmit`, `build`, `test:run` ✅

**CI remoto atual:** run `47058668192` falhou em cargo audit, Property & Fuzz e
Secret Scan; frontend e WASM passaram. Os harnesses de fuzz e `cargo audit`
passam localmente após correções, mas não houve reexecução remota.

### 15.6 Deploy Realizado — Testnet (2026-11-29 15:00 UTC) — Geração c

Deploy limpo na Testnet via `ctg deploy --network testnet --source alice`, seguido de `ctg wire`, `lock_wiring` manual e smoke. Esta é a geração usada para validação do fluxo completo (CI, deploy workflow, demo). **Nota**: Testnet usa geração c (hashes WASM idênticos à geração c do Futurenet), não geração e.

#### 15.6.1 Contratos Deployados (Testnet — Geração c)

| Contrato | Contract ID | WASM Hash | Stellar Expert |
|----------|-------------|-----------|----------------|
| reputation | `CDG7VMAGLS6MKW3DN6AXZ6DXU3YJ2PR5N5ALMTE3FJD3ODS5BHQVNIA4` | `83675289c315e74cdea8f0a2f29ecc43ceecafaa241ccacf1152d8c4d3b312ba` | [View](https://stellar.expert/explorer/testnet/contract/CDG7VMAGLS6MKW3DN6AXZ6DXU3YJ2PR5N5ALMTE3FJD3ODS5BHQVNIA4) |
| receipt_token | `CBOFVGXW4LBJL2S62YMZBBP6RXRNEMHRVXUAR3GSBBHQNQGGEF7UG5R6` | `f5550cbe720b50fd3d5b7e15394ab4923c7c34de82bc889f918c2687f65d8d4a` | [View](https://stellar.expert/explorer/testnet/contract/CBOFVGXW4LBJL2S62YMZBBP6RXRNEMHRVXUAR3GSBBHQNQGGEF7UG5R6) |
| arbiter_court | `CD3CE4JF6X7UNQJEYJF24YUWTETXDAXS2UG3U2DAPSHXLKFXDP7FTSQ2` | `06d8ed3867b9b3cb9d73c3063202344606f9523a785cef50cb17c5982d04ec66` | [View](https://stellar.expert/explorer/testnet/contract/CD3CE4JF6X7UNQJEYJF24YUWTETXDAXS2UG3U2DAPSHXLKFXDP7FTSQ2) |
| escrow_core | `CCETP4H5VW74IVKZLLWXMNN4H3Y524UI27LFTXF2QGYICBEBEIKMHHXK` | `1f7912bb09b6fe3f76c438878a3e027e4f143a0a69f9031abd5a0b11c8b454db` | [View](https://stellar.expert/explorer/testnet/contract/CCETP4H5VW74IVKZLLWXMNN4H3Y524UI27LFTXF2QGYICBEBEIKMHHXK) |

**Verificação Testnet (2026-11-29 15:05 UTC):**
- `ctg doctor --network testnet --source alice` ✅
- `ctg deploy --network testnet --source alice` ✅ (4 contratos)
- `ctg wire --network testnet --source alice` ✅ (9 hooks: 5 fiação + 2 lock + 2 config)
- `ctg status --network testnet` ✅ (bindings fresh, deps OK)
- `ctg smoke --network testnet --source alice` ✅ (4 reads version=1)
- Frontend `.env.local` atualizado com os 4 Contract IDs da Testnet
- Build frontend `npm run build` ✅
- Testes frontend `npm run test:run` ✅ (28 Vitest)

### 15.7 Frontend (Resumo Atual)

- React 19 + TypeScript + Vite 8
- Integração Stellar Wallets Kit + WalletConnect
- Cliente tipado manual em `app/src/lib/contracts.ts` (bindings gerados existem mas não usados)
- Rede configurável: `VITE_NETWORK`, `VITE_RPC_URL`, `VITE_NETWORK_PASSPHRASE`, `VITE_HORIZON_URL`, `VITE_USDC_TOKEN`
- Transações: `signAndSubmitHelper` com conta real via Horizon, `prepareTransaction`, polling `getTransaction`

### 15.8 Data Layer (Indexer/RPC)

- **getDealsForUser**: Soroban RPC getEvents + filtro DealCreated + fetch getDeal por ID
- **getCaseIdByDealId**: RPC getEvents filtro CaseOpened por deal_id
- **Cache**: In-memory TTL 30s + invalidação automática pós-mutação

### 15.9 Frontend Tests (Atualizado 2026-11-30)

| Suite | Testes | Status |
|-------|--------|--------|
| DealCard | 16 | ✅ Pass |
| DisputeFlow | 7 | ✅ Pass |
| contracts (RPC) | 5 | ✅ Pass |
| **Total Vitest** | **28** | **✅ 100% Pass** |
| Playwright E2E | 13 (3 skip) | 10 pass, 3 skip |

- **Build:** ✅ `npm run build` (TypeScript + Vite)
- **Lint:** ✅ `npm run lint` (oxlint, 0 warnings)
- **TypeCheck:** ✅ `npx tsc --noEmit`
- **Contratos configurados:** `.env.local` com 4 VITE_* contract IDs (Testnet para dev, Futurenet opcional); rede configurável via `VITE_NETWORK`
- **Funcionalidades (UI):** Wallet connect, create deal, fund, deliver, release, dispute, expire. `getReputation` e `getReceiptBalance` existem em `contracts.ts`, sem tela dedicada. Envio real de transação **implementado** (`signAndSubmitHelper` com `prepareTransaction`, polling, rede configurável — seção 2.6 item 5 corrigido).

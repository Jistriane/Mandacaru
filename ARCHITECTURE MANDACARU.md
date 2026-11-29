# Mandacaru --- Arquitetura

> Escrow componível com arbitragem, token de recibo e reputação, em
> Soroban (Stellar). **Status:** Deployado no Futurenet ✅. Contratos **não
> auditados**. Não usar com fundos reais. **Versão do documento:** 0.1 ·
> **Rede-alvo:** Stellar Futurenet (Testnet)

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
  *receipt_token*   Recibo SEP-41 da posição do vendedor                    *escrow_core* (minter único)                                      ---
  *reputation*      Contadores de resultado por endereço                    *escrow_core*, *arbiter_court* (writers)                          ---
  ----------------- ------------------------------------------------------- ----------------------------------------------------------------- ----------------------------------------------------------------

### 2.1 Diagrama de componentes

flowchart LR\
B\[Comprador\] \--\>\|create / fund / release / dispute\|
E\[escrow_core\]\
S\[Vendedor\] \--\>\|mark_delivered / dispute\| E\
A\[Árbitro\] \--\>\|submit_evidence / rule\| C\[arbiter_court\]\
E \--\>\|transfer\| T\[(Token SAC / SEP-41)\]\
E \--\>\|mint / burn\| R\[receipt_token\]\
E \--\>\|record\| P\[reputation\]\
E \--\>\|open_case\| C\
C \--\>\|resolve\| E\
C \--\>\|record\| P

### 2.2 Máquina de estados do depósito

stateDiagram-v2\
\[\*\] \--\> Created: create_deal\
Created \--\> Funded: fund\
Created \--\> Cancelled: cancel (antes do fund)\
Funded \--\> Delivered: mark_delivered\
Funded \--\> Disputed: dispute\
Funded \--\> Refunded: expire (sem entrega)\
Delivered \--\> Released: release\
Delivered \--\> Released: expire (sem ação) \[TEMPORÁRIO\]\
Delivered \--\> Disputed: dispute\
Disputed \--\> Resolved: resolve (court)\
Released \--\> \[\*\]\
Resolved \--\> \[\*\]\
Refunded \--\> \[\*\]\
Cancelled \--\> \[\*\]

Estados terminais: *Released*, *Resolved*, *Refunded*, *Cancelled*.
**Nenhuma transição sai deles.**

### 2.3 Fluxo de disputa

sequenceDiagram\
participant B as Comprador\
participant E as escrow_core\
participant T as Token\
participant R as receipt_token\
participant C as arbiter_court\
participant P as reputation\
participant A as Árbitro\
\
B-\>\>E: fund(deal_id)\
E-\>\>T: transfer(B → E, amount)\
E-\>\>R: mint(seller, amount)\
Note over E: Funded\
B-\>\>E: dispute(deal_id)\
E-\>\>C: open_case(deal_id, buyer, seller, amount)\
Note over C: janela de evidências \[TEMPORÁRIO: 48h\]\
A-\>\>C: rule(case_id, split_bps)\
C-\>\>E: resolve(deal_id, split_bps)\
Note over E: estado terminal gravado ANTES das transferências\
E-\>\>T: transfer(E → seller, líquido)\
E-\>\>T: transfer(E → treasury, taxa)\
E-\>\>T: transfer(E → buyer, reembolso)\
E-\>\>R: burn(seller, amount)\
E-\>\>P: record(buyer / seller / árbitro)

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
lock_wiring() // admin\
pause() / unpause() // admin (multisig)\
set_token_allowed(token, bool) // admin\
version() -\> u32

***arbiter_court***

\_\_constructor(admin, reputation, evidence_window_secs)\
bind_escrow(escrow) // one-shot, admin (via ctg wire)\
lock_wiring()\
add_arbiter(addr) / remove_arbiter(addr) // admin\
open_case(deal_id, buyer, seller, amount) -\> case_id // só escrow\
submit_evidence(case_id, evidence_hash) // parte do caso\
rule(case_id, split_bps) // árbitro designado, após a janela\
version() -\> u32

***receipt_token*** (interface SEP-41)

\_\_constructor(admin, name, symbol, decimals)\
set_minter(addr) // one-shot (via ctg wire)\
mint(to, amount) // minter.require_auth\
burn(from, amount) // minter.require_auth\
transfer(\...) // \[TEMPORÁRIO\] desabilitado: reverte\
balance / allowance / approve / \... // conforme SEP-41\
version() -\> u32

***reputation***

\_\_constructor(admin)\
set_writers(addrs) // one-shot (via ctg wire)\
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
  2   *reputation.set_writers(\[escrow_core, arbiter_court\])*   Só esses contratos escrevem reputação
  3   *arbiter_court.bind_escrow(escrow_core)*                   Court aceita *open_case* só do escrow
  4   *escrow_core.bind_court(arbiter_court)*                    Escrow aceita *resolve* só do court
  5   *lock_wiring()* em cada contrato                           Impede refiação
  --- ---------------------------------------------------------- ---------------------------------------

Cada passo emite o evento *Wired*. Chamadas repetidas após *lock_wiring*
devem falhar.

### 3.4 *caatinga.config.ts*

> **ESQUEMA ILUSTRATIVO.** O schema real deve ser validado contra a CLI
> reference e o README do Caatinga. Os nomes de campos abaixo podem não
> corresponder à versão atual.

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
{ call: \"reputation.set_writers\", args: \[\[\"@escrow_core\",
\"@arbiter_court\"\]\] },\
{ call: \"arbiter_court.bind_escrow\", args: \[\"@escrow_core\"\] },\
{ call: \"escrow_core.bind_court\", args: \[\"@arbiter_court\"\] },\
\],\
};

Referências *\@contrato* resolvem a partir de *caatinga.artifacts.json*
(por rede, com *contractId* e *wasmHash*), versionado no Git. **Nenhum
ID é copiado manualmente.**

### 3.5 Comandos do ciclo

ctg doctor \--network testnet \--source alice \# pré-requisitos\
ctg build\
ctg deploy \--network testnet \# ordem do grafo\
ctg wire \--network testnet\
ctg status \--network testnet \# rodar 2x: validar idempotência\
ctg smoke \--network testnet

Requisitos do ambiente **\[FATO, conforme README do Caatinga\]**: Node
22+, Stellar CLI 23.0.0+ (28.0.0 recomendado), Rust 1.91.1+ com target
*wasm32v1-none*. Fixe as versões exatas no devcontainer.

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

  ------------------------------------------------- ------------ ---------------------------------------------------------------------------
  Config (admin, treasury, fee, endereços fiados)   Instance     *extend_ttl* em toda chamada de escrita
  *Deal* por ID                                     Persistent   *extend_ttl* a cada acesso; vida ≥ prazo de expiração + janela de disputa
  *Case* por ID                                     Persistent   Idem
  Saldos do recibo                                  Persistent   
  Estatísticas de reputação                         Persistent   Pode ser restaurado se arquivado
  ------------------------------------------------- ------------ ---------------------------------------------------------------------------

Riscos e tratamento:

-   Depósito ativo cujo estado expira: *extend_ttl* obrigatório, teste
    avançando o ledger, e procedimento de **restore** documentado.
-   *expire(deal_id)* é chamável por qualquer conta para evitar fundos
    presos por inatividade.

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
-    Property tests das invariantes I1--I7 verdes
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
│ ├── ARCHITECTURE.md\
│ ├── COMPOSABILITY_RISKS.md\
│ ├── DEPLOY.md\
│ └── FRICTION_LOG.md\
├── scripts/ \# bootstrap.sh, verify.sh\
├── .devcontainer/ \# Node 22, Rust 1.91.1, Stellar CLI pinado\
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
  D5   Modelo de recibo                             SEP-41 com *transfer* desabilitado / interface própria   Compatibilidade com carteiras
  ---- -------------------------------------------- -------------------------------------------------------- --------------------------------------

## 14. Referências a validar antes da submissão

-   README e CLI reference do Caatinga (schema real de config e *wire*)
-   Documentação Stellar: Soroban, autorização, TTL, constructors,
    upgrades
-   SEP-41 (token interface)
-   OpenZeppelin Wizard (Stellar): scaffold do *receipt_token*, com
    versão fixada e saída revisada

## 15. Deploy Realizado — Futurenet (2026-11-27)

### 15.1 Contratos Deployados

| Contrato | Contract ID | WASM Hash | Deployed At | Stellar Expert |
|----------|-------------|-----------|-------------|----------------|
| reputation | `CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO` | `1956c4ec4b8bc90e3481ef4aad6642a3396fb0bee6c976740f7f2ca88074bd98` | 2026-11-27T11:03:15.109Z | [View](https://stellar.expert/explorer/futurenet/contract/CA7KRYHBCB3X7V5C6CFCECXUODOHIHH4H6FEGZXEBW3NKWE2PXMPFVJO) |
| receipt_token | `CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L` | `f30f5876502fdd17649a69dc5317998a79cdeaa4dddf4ad1d6e21bff36625ebc` | 2026-11-27T11:03:26.363Z | [View](https://stellar.expert/explorer/futurenet/contract/CABILCKBDSRFOMWF7OHJQ5RKQJRFVTSKPPR3HRIMX4PWETMEBVJFC47L) |
| arbiter_court | `CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH` | `d19d9723fd1d4b30c829f743d72b8c89176ef88ff5e50eabec3db52bb5caa0f5` | 2026-11-27T11:03:35.400Z | [View](https://stellar.expert/explorer/futurenet/contract/CAWHYE7UI3YUZNX7ZL2WOV52X2L2EZCW4AA47ZO4I55KWGBTFANHE7XH) |
| escrow_core | `CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD` | `dae790cff81bd9a5cfe2033c16e25ee126b74add33aeae1fca7ddaf3af1635d6` | 2026-11-27T11:03:44.893Z | [View](https://stellar.expert/explorer/futurenet/contract/CAKODHNHZDB2JZD2ILSN7U3ZQ2FCRNTHCU3SGNDZU6VTYTT6IFDCZKBD) |

### 15.2 Grafo de Dependências

```mermaid
graph TD
    R[reputation] --> AC[arbiter_court]
    RT[receipt_token] --> EC[escrow_core]
    R --> EC
    AC --> EC
```

### 15.3 Fiação Executada (ctg wire)

1. `receipt_token.set_minter(escrow_core)` ✅
2. `reputation.add_writer([escrow_core, arbiter_court])` ✅
3. `arbiter_court.bind_escrow(escrow_core)` ✅
4. `escrow_core.bind_court(arbiter_court)` ✅
5. `lock_wiring()` em todos os contratos ✅

### 15.4 Verificações Pós-Deploy

```bash
ctg status --network futurenet
ctg smoke --network futurenet --source alice
```

**Resultado:** Todos os 4 contratos reportam `version() = 1`, bindings confirmados, smoke checks passam.

### 15.5 Testes Executados (Atualizado 2026-11-28)

| Suite | Testes | Status |
|-------|--------|--------|
| reputation (unit) | 4 | ✅ Pass |
| receipt_token (unit) | 3 | ✅ Pass |
| arbiter_court (unit) | 5 | ✅ Pass |
| escrow_core (unit) | 17 | ✅ Pass |
| integration (multi-contract) | 16 | ✅ Pass |
| property (proptest) | 10 | ✅ Pass |
| **Total** | **55** | **✅ 100% Pass** |

### 15.6 Frontend

### 15.7 Data Layer (Indexer/RPC)

- **getDealsForUser**: Soroban RPC getEvents + filtro DealCreated + fetch getDeal por ID
- **getCaseIdByDealId**: RPC getEvents filtro CaseOpened por deal_id
- **Cache**: In-memory TTL 30s + invalidação automática pós-mutação

### 15.8 Frontend Tests

| Suite | Testes | Status |
|-------|--------|--------|
| DealCard | 16 | ✅ Pass |
| CreateDeal | 9 | ✅ Pass |
| DisputeFlow | 8 | ✅ Pass |
| contracts (RPC) | 5 | ✅ Pass |
| **Total Vitest** | **38** | **✅ 100% Pass** |
| Playwright E2E | 11 (3 skipped) | ✅ Pass |

- **Build:** `npm run build` ✅ (TypeScript + Vite)
- **Lint:** `npm run lint` ✅ (oxlint)
- **Contratos configurados:** `.env.local` com 4 VITE_* contract IDs
- **Funcionalidades:** Wallet connect, create deal, fund, deliver, release, dispute, expire, reputation query, receipt balance

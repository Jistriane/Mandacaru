# Links do Projeto Mandacaru

> **Resumo atual — 2026-12-03:** consultas read-only à Futurenet observaram o
> ledger `139909` (protocolo 30, `2026-12-03T19:26:05Z`, hash
> `d1026dbacf7fb848d77b28b17f54fbbc60037c9ddfc0631ec6077d12d5e32921`).
> `contract fetch` confirmou hashes iguais ao manifest e ao build público do
> commit `fd0418e6fceceeac0a67d099d03bc001dd524480`. `ctg status` confirmou
> quatro contratos deployed/bindings `fresh`; smoke com `futurenet-deployer`
> passou em quatro leituras `version()` (Node.js 22.23.5). Os getters
> confirmaram versão `1` e receipt `Receipt`/`RCT`, 18 decimais, supply `0`.
> Nenhuma transação foi enviada. `HEAD` local coincide com o commit público e
> os fontes/manifests relevantes estavam limpos.
>
> Fetches/getters não indicam sequence individual. Esta evidência não comprova
> fluxos de negócio, configuração admin/multisig, carteira real ou migração;
> logs brutos completos de getters ainda faltam. Links e claims da errata r4
> abaixo são históricos da revisão de 2026-12-01.

> **Errata histórica — revisão r4 (2026-12-01, commit analisado `6788ad0`).**
> Corrige afirmações daquela revisão que não batiam com o código ou com a rede;
> os links e claims abaixo são históricos, não estado atual:
>
> - **Geração atual** da Futurenet é a de **2026-12-01 14:59 UTC (11:59 BRT)**: `escrow_core CBXJH4…GFUF`, `arbiter_court CBXBP4…2SR`, `receipt_token CDGVMO…SXTL`, `reputation CBHNQR…ARFM`. A "geração e" (2026-11-30 07:24 UTC) usava outros IDs (`CD733J…`, `CC5KYW…`, `CDYDFN…`, `CC5TED…`) e está superada.
> - O commit `9a31e3a` registrado em `caatinga.artifacts.json` **não está no histórico público**. HEAD público: `6788ad0` (2026-12-01 18:35 BRT). O build de `6788ad0` gera `wasmHash` diferentes dos 4 implantados [VERIFICAR]. Não afirmar "código corresponde 100% ao deploy".
> - Releitura on-chain em 2026-12-01 ~19:00 BRT: `wlocked = true` em escrow e court; `fee_bps = 100`; 1 árbitro; `ewindow = 3600`; `dtimeout = 86400`; `atokens = [XLM SAC]`; receipt `decimals = 18`; `dcounter = 0`; `ccounter = 0`.
> - Testes reais em `6788ad0`: `cargo test --workspace` **76 passaram, 1 ignorado**; fmt e clippy limpos; Vitest **130/130**. "67 pass / 3 ignored" e "28 Vitest" são registros antigos.
> - Contadores de reputação são **u32**, não 16-bit.
> - Atualização local posterior: CI run `47058668192` segue falho em cargo audit, Property & Fuzz e Secret Scan; frontend e WASM passaram. `cargo audit --deny warnings` passou com DB atualizado (1597 advisories) após atualizar `pin-project-lite` para `0.2.19`; seis SBOMs CycloneDX foram gerados/validados e o workflow corrigido. O CI remoto não foi reexecutado.
> - Riscos abertos: TTL de deals assume 10 s/ledger (Futurenet ~5 s); instância do escrow sem `extend_ttl`; receipt com TTL 100/200; casos do tribunal em `instance`; `AdminConfig` sem efeito; receipt 18 decimais vs token 7. Instâncias atuais arquivam por volta de 2026-12-08 12h BRT (estimativa).
> - Revisão automatizada não substitui auditor humano antes de mainnet.


> **Histórico:** os registros de deploy e suas verificações podem estar desatualizados. Para o estado atual, consulte [README.md](README.md) e [STATUS.md](STATUS.md).

## Caatinga & Bounty
- [Caatinga Bounty Challenge](https://bounties.grantfox.xyz/events/caatinga-bounties/bounties/af4d7a66-c54c-43df-949b-e17f8272a032)
- [Caatinga GitHub](https://github.com/Dione-b/caatinga)

## Ferramentas de Desenvolvimento
- [OpenZeppelin Stellar Wizard](https://wizard.openzeppelin.com/stellar)
- [Stellar Laboratory (Account Create)](https://lab.stellar.org/account/create)
- [Stellar Developers Docs](https://developers.stellar.org/docs)
- [Stellar GitHub Docs](https://github.com/stellar/stellar-docs)
- [Stellar Skills](https://skills.stellar.org/)
- [Raven Stellar](https://raven.stellar.org/)

## Contract IDs e hashes registrados para Futurenet

**Registro de 2026-12-03:** `caatinga.artifacts.json` lista os IDs, hashes e
admin `GCNCDOCC…` abaixo. Fetches, status e smoke read-only estão confirmados;
os comandos e resultados atuais constam em `docs/DEPLOY.md`. A geração anterior
consta separadamente no histórico de artefatos; migração de dados não foi
registrada.

### reputation
- **Contract ID:** `CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ`
- **WASM Hash registrado:** `d626881be1e91e5aa5e102d4dc7ff23edfb905c9183f602a04cd6cfeb1f3229f`
- **Stellar Expert:** https://stellar.expert/explorer/futurenet/contract/CCIQKO4FCSXA5ZKYT5ZEKTR4FH75DOCCBJKTCACNS3VDLIGVGFSBEDFZ

### receipt_token
- **Contract ID:** `CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE`
- **WASM Hash registrado:** `6ec63d149da468b05e0d8bf40aefb2af63e993eb2b540f6a479d890a3067df1c`
- **Stellar Expert:** https://stellar.expert/explorer/futurenet/contract/CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE

### arbiter_court
- **Contract ID:** `CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62`
- **WASM Hash registrado:** `4b9391836685e21b8b9013eca2510e935fa5afcd752f845f69cb45b82c2b963a`
- **Stellar Expert:** https://stellar.expert/explorer/futurenet/contract/CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62

### escrow_core
- **Contract ID:** `CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3`
- **WASM Hash registrado:** `17280fa56cf10142ae93a5272cf1977f03bd149fb07fdcea402e7434036f648c`
- **Stellar Expert:** https://stellar.expert/explorer/futurenet/contract/CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3

## Frontend
- **App:** `/app` (React + TypeScript + Vite + stellar-wallet-kit)

## Arquivos de Configuração
- `caatinga.config.ts` — Configuração de deploy e fiação
- `caatinga.artifacts.json` — Artefatos gerados (IDs, hashes, timestamps)
- `app/.env.local` — Variáveis de ambiente do frontend (VITE_*); não versionado. Modelo em `app/.env.example`

## Estado on-chain (geração e, 2026-11-30 — superada)

Os itens abaixo descrevem a geração anterior. Não foram relidos na geração de 2026-12-01.

- `wlocked = true` em `escrow_core` e `arbiter_court` (confirmado via `stellar contract read`).
- Token liberado: USDC da **Futurenet** (hook 6 do `ctg wire`).
- `dcounter = 0`: nenhum deal criado.
- `admin_cfg`: 1 signer, threshold 1 (chave única, não multisig — limitação v1).
- `arbiter_court`: 1 árbitro, `dispute_deadline = 86400` (24h), `evidence_window_secs = 3600` (1h).
- `ctg status --network futurenet`: 4 contratos deployed, bindings `fresh`.
- `ctg smoke --network futurenet --source futurenet-deployer`: 4 reads `version() = 1` (passou).
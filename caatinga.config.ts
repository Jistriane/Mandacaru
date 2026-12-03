import { defineConfig } from "@caatinga/core";

export default defineConfig({
  project: "mandacaru",
  defaultNetwork: "futurenet",
  contracts: {
    reputation: {
      path: "./contracts/reputation",
      wasm: "./target/wasm32v1-none/release/reputation.wasm",
      deployArgs: { admin: "${source.address}" }
    },
    receipt_token: {
      path: "./contracts/receipt_token",
      wasm: "./target/wasm32v1-none/release/receipt_token.wasm",
      deployArgs: { admin: "${source.address}", name: "Receipt", symbol: "RCT", decimals: 18 }
    },
    arbiter_court: {
      path: "./contracts/arbiter_court",
      wasm: "./target/wasm32v1-none/release/arbiter_court.wasm",
      dependsOn: ["reputation"],
      deployArgs: { admin: "${source.address}", reputation: "${contracts.reputation.contractId}", evidence_window_secs: 3600, dispute_timeout_secs: 86400 }
    },
    escrow_core: {
      path: "./contracts/escrow_core",
      wasm: "./target/wasm32v1-none/release/escrow_core.wasm",
      dependsOn: ["receipt_token", "reputation", "arbiter_court"],
      deployArgs: { admin: "${source.address}", treasury: "${source.address}", fee_bps: 100, receipt_token: "${contracts.receipt_token.contractId}", reputation: "${contracts.reputation.contractId}" }
    }
  },
  postDeploy: [
    { contract: "receipt_token", method: "set_minter", args: { minter: "\\${contracts.escrow_core.contractId}" } },
    { contract: "receipt_token", method: "lock_minter", args: {} },
    { contract: "reputation", method: "add_writer", args: { writer: "\\${contracts.escrow_core.contractId}" } },
    { contract: "reputation", method: "add_writer", args: { writer: "\\${contracts.arbiter_court.contractId}" } },
    { contract: "arbiter_court", method: "bind_escrow", args: { escrow: "\\${contracts.escrow_core.contractId}" } },
    { contract: "escrow_core", method: "bind_court", args: { court: "\\${contracts.arbiter_court.contractId}" } },
    { contract: "escrow_core", method: "set_token_allowed", args: { token: "\\CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT", allowed: true } },
    { contract: "arbiter_court", method: "add_arbiter", args: { arbiter: "GCMF6NK66544JE7QM5S7I7M4AR5TXAWGLGAUQS2TLIOPL72WEII3K62Y" } },
    { contract: "escrow_core", method: "lock_wiring", args: {} },
    { contract: "arbiter_court", method: "lock_wiring", args: {} }
  ],
  smoke: {
    reads: [
      { contract: "reputation", method: "version", expect: { matcher: "equals", value: "1" } },
      { contract: "receipt_token", method: "version", expect: { matcher: "equals", value: "1" } },
      { contract: "arbiter_court", method: "version", expect: { matcher: "equals", value: "1" } },
      { contract: "escrow_core", method: "version", expect: { matcher: "equals", value: "1" } }
    ]
  },
  frontend: {
    framework: "vite-react",
    bindingsOutput: "./app/src/contracts/generated",
    envFile: "app/.env.local",
    env: {
      escrow_core: "VITE_ESCROW_CORE",
      arbiter_court: "VITE_ARBITER_COURT",
      receipt_token: "VITE_RECEIPT_TOKEN",
      reputation: "VITE_REPUTATION"
    }
  },
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015"
    },
    mainnet: {
      rpcUrl: "https://mainnet.sorobanrpc.com",
      networkPassphrase: "Public Global Stellar Network ; September 2015"
    },
    futurenet: {
      rpcUrl: "https://rpc-futurenet.stellar.org",
      networkPassphrase: "Test SDF Future Network ; October 2022"
    }
  }
});
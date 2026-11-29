import { defineConfig } from "@caatinga/core";

export default defineConfig({
  project: "mandacaru",
  defaultNetwork: "futurenet",
  contracts: {
    reputation: {
      path: "./contracts/reputation",
      wasm: "./target/wasm32v1-none/release/reputation.wasm"
    },
    receipt_token: {
      path: "./contracts/receipt_token",
      wasm: "./target/wasm32v1-none/release/receipt_token.wasm"
    },
    arbiter_court: {
      path: "./contracts/arbiter_court",
      wasm: "./target/wasm32v1-none/release/arbiter_court.wasm",
      dependsOn: ["reputation"]
    },
    escrow_core: {
      path: "./contracts/escrow_core",
      wasm: "./target/wasm32v1-none/release/escrow_core.wasm",
      dependsOn: ["receipt_token", "reputation", "arbiter_court"]
    }
  },
  postDeploy: [
    { contract: "reputation", method: "initialize", args: { admin: "${source.address}" } },
    { contract: "receipt_token", method: "initialize", args: { admin: "${source.address}", name: "\\Receipt", symbol: "\\RCT", decimals: 18 } },
    { contract: "arbiter_court", method: "initialize", args: { admin: "${source.address}", reputation: "${contracts.reputation.contractId}", evidence_window_secs: 3600 } },
    { contract: "escrow_core", method: "initialize", args: { admin: "${source.address}", treasury: "${source.address}", fee_bps: 100, receipt_token: "${contracts.receipt_token.contractId}", reputation: "${contracts.reputation.contractId}" } },
    { contract: "receipt_token", method: "set_minter", args: { minter: "${contracts.escrow_core.contractId}" } },
    { contract: "reputation", method: "add_writer", args: { writer: "${contracts.escrow_core.contractId}" } },
    { contract: "reputation", method: "add_writer", args: { writer: "${contracts.arbiter_court.contractId}" } },
    { contract: "arbiter_court", method: "bind_escrow", args: { escrow: "${contracts.escrow_core.contractId}" } },
    { contract: "escrow_core", method: "bind_court", args: { court: "${contracts.arbiter_court.contractId}" } }
  ],
  smoke: {
    reads: [
      { contract: "reputation", method: "version" },
      { contract: "receipt_token", method: "version" },
      { contract: "arbiter_court", method: "version" },
      { contract: "escrow_core", method: "version" }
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
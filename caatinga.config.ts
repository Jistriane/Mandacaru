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
  wire: [
    { call: "receipt_token.set_minter", args: ["@escrow_core"] },
    { call: "reputation.add_writer", args: ["@escrow_core"] },
    { call: "reputation.add_writer", args: ["@arbiter_court"] },
    { call: "arbiter_court.bind_escrow", args: ["@escrow_core"] },
    { call: "escrow_core.bind_court", args: ["@arbiter_court"] }
  ],
  smoke: {
    reads: [
      { contract: "reputation", method: "version" },
      { contract: "receipt_token", method: "version" },
      { contract: "arbiter_court", method: "version" },
      { contract: "escrow_core", method: "version" }
    ]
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
#!/usr/bin/env npx tsx
/**
 * Gas Benchmark Script for Mandacaru Contracts
 * Runs simulations against Futurenet RPC to estimate gas costs
 */

import {
  rpc,
  Address,
  nativeToScVal,
  xdr,
  BASE_FEE
} from '@stellar/stellar-sdk';

const RPC_URL = 'https://rpc-futurenet.stellar.org';
const NETWORK_PASSPHRASE = 'Test SDF Future Network ; October 2022';

// Contract IDs from caatinga.artifacts.json (Futurenet)
const CONTRACTS = {
  reputation: 'CBHNQRSZ7QZLUCNZA5LXZOCGXVSDA7HV6HZOREYBUXFQUNBDH7A4ARFM',
  receipt_token: 'CDGVMOH4UXN26AWFUPFJSBIXERMPOMZNOGKCQT4SSVR7MENAMUQUSXTL',
  arbiter_court: 'CBXBP4C5TD4KXDZLMYUR5LYLHMYPSHFWKG2CDI24HG7XUNM4ZO6GA2SR',
  escrow_core: 'CBXJH4VDOMSFA4CUCWWC6CK5CKXYURQV3OVHOGI2RYSILGHUTTGNGFUF',
};

// Test addresses - use the standard dummy account for simulation
// For read-only methods that don't require valid addresses, we can use dummy values
const TEST_BUYER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'; // Valid dummy account
const TEST_SELLER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'; // Same dummy
const _TEST_ARBITER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const TEST_TOKEN = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'; // Use account format for token param

const rpcClient = new rpc.Server(RPC_URL, { allowHttp: true });

function addressToScVal(addr: string): xdr.ScVal {
  return nativeToScVal(Address.fromString(addr), { type: 'address' });
}

function u64ToScVal(val: number | bigint): xdr.ScVal {
  return nativeToScVal(BigInt(val), { type: 'u64' });
}

function i128ToScVal(val: number | bigint | string): xdr.ScVal {
  const big = typeof val === 'string' ? BigInt(val) : BigInt(val);
  return nativeToScVal(big, { type: 'i128' });
}

function bytesN32ToScVal(hex: string): xdr.ScVal {
  const bytes = Buffer.from(hex.replace('0x', ''), 'hex');
  return nativeToScVal(bytes, { type: 'bytes' });
}

async function simulateCall(
  contractId: string,
  method: string,
  args: xdr.ScVal[],
  sourceAccount: string = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'
): Promise<{ gasUsed: number; cpuInsns: number; memBytes: number; success: boolean; error?: string }> {
  const { Contract, Account, TransactionBuilder, BASE_FEE: SDK_BASE_FEE } = await import('@stellar/stellar-sdk');

  const contract = new Contract(contractId);

  // Use the standard dummy account for simulation (same as frontend)
  const dummyAccount = new Account(sourceAccount, '0');
  const txBuilder = new TransactionBuilder(dummyAccount, {
    fee: String(SDK_BASE_FEE),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(300);

  // Build the transaction first (like frontend does)
  const transaction = txBuilder.build();

  try {
    const result = await rpcClient.simulateTransaction(transaction);

    if (rpc.Api.isSimulationError(result)) {
      return {
        gasUsed: 0,
        cpuInsns: 0,
        memBytes: 0,
        success: false,
        error: result.error,
      };
    }

    return {
      gasUsed: Number(result.minResourceFee || 0),
      cpuInsns: Number(result.cpuInsns || 0),
      memBytes: Number(result.memBytes || 0),
      success: true,
    };
  } catch (err) {
    const errorMsg = (err as Error).message;
    // Log full error for debugging
    console.error(`  [DEBUG] simulateCall error for ${contractId}.${method}:`, errorMsg);
    return {
      gasUsed: 0,
      cpuInsns: 0,
      memBytes: 0,
      success: false,
      error: errorMsg,
    };
  }
}

async function runBenchmarks() {
  console.log('Mandacaru Gas Benchmarks (Futurenet Simulation)');
  console.log('=' .repeat(60));
  console.log(`RPC: ${RPC_URL}`);
  console.log(`Network: ${NETWORK_PASSPHRASE}`);
  console.log('');

  const results: Array<{ name: string; gas: number; cpu: number; mem: number; success: boolean }> = [];

  // 1. Reputation Contract
  console.log('REPUTATION CONTRACT');
  console.log('-'.repeat(40));

  let res = await simulateCall(CONTRACTS.reputation, 'version', []);
  console.log(`  version():           ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'reputation.version', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  res = await simulateCall(CONTRACTS.reputation, 'get', [addressToScVal(TEST_BUYER)]);
  console.log(`  get(address):        ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'reputation.get', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // 2. Receipt Token Contract
  console.log('\nRECEIPT_TOKEN CONTRACT');
  console.log('-'.repeat(40));

  res = await simulateCall(CONTRACTS.receipt_token, 'version', []);
  console.log(`  version():           ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'receipt_token.version', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  res = await simulateCall(CONTRACTS.receipt_token, 'balance', [addressToScVal(TEST_SELLER)]);
  console.log(`  balance(address):    ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'receipt_token.balance', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  res = await simulateCall(CONTRACTS.receipt_token, 'total_supply', []);
  console.log(`  total_supply():      ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'receipt_token.total_supply', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // 3. Arbiter Court Contract
  console.log('\nARBITER_COURT CONTRACT');
  console.log('-'.repeat(40));

  res = await simulateCall(CONTRACTS.arbiter_court, 'version', []);
  console.log(`  version():           ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'arbiter_court.version', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  res = await simulateCall(CONTRACTS.arbiter_court, 'get_arbiters', []);
  console.log(`  get_arbiters():      ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'arbiter_court.get_arbiters', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // 4. Escrow Core Contract (main operations)
  console.log('\nESCROW_CORE CONTRACT');
  console.log('-'.repeat(40));

  res = await simulateCall(CONTRACTS.escrow_core, 'version', []);
  console.log(`  version():           ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'escrow_core.version', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // create_deal - requires valid token in allowlist, so this may fail
  const dealIdBytes = Buffer.alloc(32);
  dealIdBytes.writeUInt32BE(1, 0);
  dealIdBytes.writeBigUInt64BE(BigInt(Date.now()), 8);
  res = await simulateCall(CONTRACTS.escrow_core, 'create_deal', [
    addressToScVal(TEST_BUYER),
    addressToScVal(TEST_SELLER),
    addressToScVal(TEST_TOKEN),
    i128ToScVal(10000000), // 100 USDC (7 decimals)
    u64ToScVal(Math.floor(Date.now() / 1000) + 86400 * 30),
  ]);
  console.log(`  create_deal():       ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  if (!res.success) console.log(`    Error: ${res.error}`);
  results.push({ name: 'escrow_core.create_deal', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // get_deal (will fail for non-existent deal)
  res = await simulateCall(CONTRACTS.escrow_core, 'get_deal', [bytesN32ToScVal('0x' + dealIdBytes.toString('hex'))]);
  console.log(`  get_deal():          ${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  if (!res.success) console.log(`    Error: ${res.error}`);
  results.push({ name: 'escrow_core.get_deal', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // get_allowed_tokens
  res = await simulateCall(CONTRACTS.escrow_core, 'get_allowed_tokens', []);
  console.log(`  get_allowed_tokens():${res.success ? 'Sim' : 'Não'} Gas: ${res.gasUsed} CPU: ${res.cpuInsns} Mem: ${res.memBytes}`);
  results.push({ name: 'escrow_core.get_allowed_tokens', gas: res.gasUsed, cpu: res.cpuInsns, mem: res.memBytes, success: res.success });

  // 5. Summary
  console.log('\n' + '='.repeat(60));
  console.log('SUMMARY');
  console.log('='.repeat(60));

  const successful = results.filter(r => r.success);
  const totalGas = successful.reduce((sum, r) => sum + r.gas, 0);
  const avgGas = successful.length > 0 ? Math.round(totalGas / successful.length) : 0;
  const maxGas = successful.length > 0 ? Math.max(...successful.map(r => r.gas)) : 0;
  const minGas = successful.length > 0 ? Math.min(...successful.map(r => r.gas)) : 0;

  console.log(`Total simulations:    ${results.length}`);
  console.log(`Successful:           ${successful.length}`);
  console.log(`Failed:               ${results.length - successful.length}`);
  console.log(`Total gas (success):  ${totalGas}`);
  console.log(`Average gas:          ${avgGas}`);
  console.log(`Min gas:              ${minGas}`);
  console.log(`Max gas:              ${maxGas}`);

  // Estimate XLM cost (100 stroops = 0.00001 XLM per 1000 gas approx)
  // Actual formula: fee = gas * base_fee / 1000000 (approx)
  const estimatedFeeXLM = (totalGas * BASE_FEE) / 1_000_000_000_000; // rough estimate
  console.log(`\nEstimated total fee:  ~${estimatedFeeXLM.toFixed(6)} XLM (for all successful calls)`);

  // Per-operation estimates
  console.log('\nPER-OPERATION ESTIMATES (XLM at 100 stroops base fee):');
  for (const r of successful) {
    const fee = (r.gas * BASE_FEE) / 1_000_000_000_000;
    console.log(`  ${r.name.padEnd(35)} ${r.gas.toString().padStart(10)} gas  ~${fee.toFixed(6)} XLM`);
  }

  console.log('\nBenchmarks complete');
}

runBenchmarks().catch(console.error);
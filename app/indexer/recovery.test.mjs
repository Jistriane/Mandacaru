import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Address, Contract, xdr } from '@stellar/stellar-sdk';
import { Indexer } from './indexer.mjs';

const networkPassphrase = 'Test SDF Future Network ; October 2022';
const escrowContract = 'CCGOI74OGCL6FI6O3ICP2HVA2ZN4EXVD3UIQJI7A4BVVPAEPUEI52UM3';
const courtContract = 'CC5YXY6RRGU76ZG6UJHRCSPSZ5MJGOCKUI2OFI3HBXALHAGTFUC6EH62';
const buyer = 'GCNCDOCCVYLY23MURXOZTUBXNCEKQROQVOELJHZ4LSADXJJ6DZ3D2QRJ';
const seller = 'CDQ7FBW7KXIBGRLC4MPJURTMXY4FV4RUPWFYG25UXKEOQMIOMMZQW4WE';

function createIndexer(dbPath, events = []) {
  return new Indexer({
    dbPath,
    networkPassphrase,
    escrowContract,
    courtContract,
    originLedger: 1,
    rpc: {
      getNetwork: async () => ({ passphrase: networkPassphrase }),
      getHealth: async () => ({ status: 'healthy', oldestLedger: 1, latestLedger: 3 }),
      getEvents: async () => ({ events, oldestLedger: 1, latestLedger: 3 }),
    },
  });
}

test('restores persisted indexer events and checkpoint from a closed database copy', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mandacaru-indexer-restore-'));
  let original;
  let originalOpen = false;
  t.after(() => {
    try {
      if (originalOpen) original.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  const sourcePath = join(directory, 'source.sqlite');
  const backupPath = join(directory, 'restored.sqlite');
  const rebuildPath = join(directory, 'rebuilt.sqlite');
  const dealCreated = {
    type: 'contract',
    contractId: new Contract(escrowContract),
    id: 'event-1',
    ledger: 1,
    txHash: 'tx-hash-1',
    inSuccessfulContractCall: true,
    topic: [xdr.ScVal.scvSymbol('DealCreated')],
    value: xdr.ScVal.scvVec([
      Address.fromString(buyer).toScVal(),
      Address.fromString(seller).toScVal(),
      xdr.ScVal.scvBytes(Buffer.from('01'.repeat(32), 'hex')),
    ]),
  };
  original = createIndexer(sourcePath, [dealCreated]);
  originalOpen = true;
  await original.collect();
  const expectedStatus = original.status();
  const expectedEvents = original.events();
  original.close();
  originalOpen = false;

  copyFileSync(sourcePath, backupPath);
  const restored = createIndexer(backupPath);
  try {
    assert.deepEqual(restored.status(), expectedStatus);
    assert.deepEqual(restored.events(), expectedEvents);
  } finally {
    restored.close();
  }

  const rebuilt = createIndexer(rebuildPath, [dealCreated]);
  try {
    await rebuilt.collect();
    assert.deepEqual(rebuilt.status(), expectedStatus);
    assert.deepEqual(rebuilt.events(), expectedEvents);
  } finally {
    rebuilt.close();
  }
});

test('rejects restoring a corrupt indexer database', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mandacaru-indexer-corrupt-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const corruptPath = join(directory, 'corrupt.sqlite');
  writeFileSync(corruptPath, 'not a SQLite database');
  assert.throws(() => createIndexer(corruptPath), /not a database/i);
});

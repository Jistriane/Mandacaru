import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import dns from 'node:dns';
import { Address, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { createServer } from 'vite';
import { Indexer, startIndexerService, strictRpc } from './indexer.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const escrow = StrKey.encodeContract(Buffer.alloc(32, 1));
const court = StrKey.encodeContract(Buffer.alloc(32, 2));
const buyer = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));
const seller = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));
const arbiter = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 5));
const passphrase = 'offline integration network';
const dealId = `0x${'08'.repeat(32)}`;
const address = (value) => nativeToScVal(Address.fromString(value), { type: 'address' });
const event = (id, ledger, name, successful = true) => ({
  id, ledger, type: 'contract', txHash: `tx-${id}`, inSuccessfulContractCall: successful,
  contractId: name === 'DealCreated' ? escrow : court,
  topic: [xdr.ScVal.scvSymbol(name).toXDR('base64')],
  value: xdr.ScVal.scvVec(name === 'DealCreated'
    ? [address(buyer), address(seller), nativeToScVal(Buffer.alloc(32, 8), { type: 'bytes' })]
    : [nativeToScVal(BigInt(id), { type: 'u64' }), nativeToScVal(Buffer.alloc(32, 8), { type: 'bytes' }), address(arbiter)]).toXDR('base64'),
});

test('SQLite indexer service through opt-in Vite proxy, offline', { timeout: 30000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mandacaru-vite-indexer-'));
  const previous = {
    enabled: process.env.VITE_INDEXER_ENABLED,
    port: process.env.INDEXER_DEV_PROXY_PORT,
  };
  const connect = net.Socket.prototype.connect;
  const lookup = dns.lookup;
  let indexer;
  let service;
  let vite;
  const calls = [];
  try {
    // Block DNS names and every socket destination except numeric loopback, including
    // connections initiated by Vite or its dependencies.
    dns.lookup = (host, ...args) => {
      if (host !== '127.0.0.1' && host !== '::1' && host !== '::ffff:127.0.0.1') {
        throw new Error(`DNS forbidden in offline integration test: ${String(host)}`);
      }
      return lookup(host, ...args);
    };
    net.Socket.prototype.connect = function (...args) {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0];
      const host = typeof options === 'object' && options !== null ? options.host : args[1];
      if (host !== '127.0.0.1' && host !== '::1' && host !== '::ffff:127.0.0.1') {
        throw new Error(`Non-loopback connection forbidden: ${String(host)}`);
      }
      return connect.apply(this, args);
    };
    const rpc = strictRpc({
      getNetwork: async () => ({ passphrase }),
      getHealth: async () => ({ status: 'healthy', oldestLedger: 10, latestLedger: 30 }),
      _getEvents: async (request) => {
        calls.push(request);
        return {
          oldestLedger: 10, latestLedger: 30, cursor: 'end',
          events: [
            event('1', 12, 'DealCreated'), event('2', 13, 'DealCreated'),
            event('3', 14, 'CaseOpened'), event('4', 15, 'CaseOpened'),
            event('5', 16, 'CaseOpened', false),
          ],
        };
      },
    });
    indexer = new Indexer({
      dbPath: ':memory:', rpc, networkPassphrase: passphrase,
      escrowContract: escrow, courtContract: court, originLedger: 1, startLedger: 3,
    });
    service = await startIndexerService({
      indexer, intervalMs: 60000,
      logger: { error: (message) => { throw new Error(message); } },
    });
    assert.equal(service.address.address, '127.0.0.1');
    process.env.INDEXER_DEV_PROXY_PORT = String(service.address.port);
    process.env.VITE_INDEXER_ENABLED = 'false';
    const options = {
      root, configFile: join(root, 'vite.config.ts'), configLoader: 'runner',
      cacheDir: join(dir, 'vite-cache'), logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port: 0, watch: null, ws: false },
    };
    vite = await createServer(options);
    assert.equal(vite.config.server.proxy, undefined);
    await vite.listen();
    const disabledPort = vite.httpServer.address().port;
    const disabled = await fetch(`http://127.0.0.1:${disabledPort}/__indexer/status`, {
      headers: { accept: 'application/json' },
    });
    assert.equal(disabled.status, 404);
    await disabled.text();
    await vite.close();
    vite = undefined;

    process.env.VITE_INDEXER_ENABLED = 'true';
    vite = await createServer(options);
    await vite.listen();
    const viteAddress = vite.httpServer.address();
    assert.equal(viteAddress.address, '127.0.0.1');
    const base = `http://127.0.0.1:${viteAddress.port}/__indexer`;
    const request = async (path, init) => {
      const response = await fetch(base + path, init);
      return { response, body: await response.json() };
    };
    let status;
    for (let i = 0; i < 100; i++) {
      status = (await request('/status')).body;
      if (status.state === 'ready') break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.deepEqual(status, {
      state: 'ready', coverage: 'partial', originLedger: 1, requestedStartLedger: 3,
      coveredThrough: 30, nextLedger: 31,
      gaps: [{ from_ledger: 3, through_ledger: 9, reason: 'retention' }],
      networkPassphraseHash: createHash('sha256').update(passphrase).digest('hex'),
      escrowContract: escrow, courtContract: court, lastError: null, lastFailure: null,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].startLedger, 10);
    assert.deepEqual(calls[0].filters.map((filter) => filter.contractIds), [[escrow], [court]]);

    const first = await request(`/deals?address=${buyer}&limit=1&offset=0`);
    const second = await request(`/deals?address=${seller}&limit=1&offset=1`);
    assert.equal(first.response.status, 200);
    assert.equal(first.response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(first.body, {
      items: [{ id: '1', ledger: 12, tx_hash: 'tx-1', payload: { buyer, seller, dealId } }],
      limit: 1, offset: 0, hasMore: true, status,
    });
    assert.equal(second.body.items[0].id, '2');
    assert.equal(second.body.hasMore, false);
    assert.deepEqual(second.body.status, status);
    assert.deepEqual((await request(`/deals?address=${arbiter}`)).body.items, []);

    const cases = await request('/cases?limit=1');
    const casesNext = await request('/cases?limit=1&offset=1');
    assert.deepEqual(cases.body.items, [{
      id: '3', ledger: 14, tx_hash: 'tx-3', payload: { caseId: '3', dealId, arbiter },
    }]);
    assert.equal(cases.body.hasMore, true);
    assert.deepEqual(cases.body.status, status);
    assert.equal(casesNext.body.items[0].payload.caseId, '4');
    assert.equal(casesNext.body.hasMore, false);
    assert.deepEqual((await request(`/cases?dealId=${dealId}`)).body.items.map((row) => row.id), ['3', '4']);
    assert.deepEqual((await request('/cases?caseId=4')).body.items, casesNext.body.items);
    assert.deepEqual((await request('/cases?caseId=5')).body.items, []);
    assert.equal((await request('/cases?limit=0')).response.status, 400);
    assert.equal((await request('/status', { method: 'POST' })).response.status, 405);
  } finally {
    try {
      await vite?.close();
    } finally {
      try {
        await service?.stop();
      } finally {
        try {
          indexer?.close();
        } finally {
          net.Socket.prototype.connect = connect;
          dns.lookup = lookup;
          if (previous.enabled === undefined) delete process.env.VITE_INDEXER_ENABLED;
          else process.env.VITE_INDEXER_ENABLED = previous.enabled;
          if (previous.port === undefined) delete process.env.INDEXER_DEV_PROXY_PORT;
          else process.env.INDEXER_DEV_PROXY_PORT = previous.port;
          rmSync(dir, { recursive: true, force: true });
        }
      }
    }
  }
});

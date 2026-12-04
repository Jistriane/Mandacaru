import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Address, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { Indexer, strictRpc, createReadOnlyServer, startIndexerService } from './indexer.mjs';

const escrow = StrKey.encodeContract(Buffer.alloc(32, 1));
const court = StrKey.encodeContract(Buffer.alloc(32, 2));
const buyer = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 3));
const seller = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 4));
const arbiter = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 5));
const address = (s) => nativeToScVal(Address.fromString(s), { type: 'address' });
const bytes = (n) => nativeToScVal(Buffer.alloc(32, n), { type: 'bytes' });
const rawEvent = (id, ledger, name, successful = true) => ({
  id, ledger, type: 'contract', txHash: `tx-${id}`, inSuccessfulContractCall: successful,
  contractId: name === 'DealCreated' ? escrow : court,
  topic: [xdr.ScVal.scvSymbol(name).toXDR('base64')],
  value: xdr.ScVal.scvVec(name === 'DealCreated'
    ? [address(buyer), address(seller), bytes(8)]
    : [nativeToScVal(18446744073709551615n, { type: 'u64' }), bytes(8), address(arbiter)]).toXDR('base64'),
});
const page = (events, cursor, oldestLedger = 10, latestLedger = 30) => ({ events, cursor, oldestLedger, latestLedger });

function fixture(t, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mandacaru-indexer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const queue = [];
  const server = {
    network: 'test network', health: { status: 'healthy', oldestLedger: 10, latestLedger: 30 },
    getNetwork: async () => ({ passphrase: server.network }),
    getHealth: async () => server.health,
    _getEvents: async (req) => {
      calls.push(req);
      if (!queue.length) throw new Error('RPC unavailable');
      const item = queue.shift();
      if (item instanceof Error) throw item;
      return item;
    },
  };
  const config = {
    dbPath: join(dir, 'events.sqlite'), rpc: strictRpc(server), networkPassphrase: 'test network',
    escrowContract: escrow, courtContract: court, originLedger: 10, limit: 2, ...options,
  };
  return { calls, queue, server, config, open: () => new Indexer(config) };
}

test('paginates, decodes real XDR, persists cursor and resumes after restart without duplicates', async (t) => {
  const f = fixture(t);
  const deal = rawEvent('1', 12, 'DealCreated');
  const caseEvent = rawEvent('2', 13, 'CaseOpened');
  f.queue.push(page([deal, caseEvent], 'cursor-2'), new Error('disconnected'));
  let index = f.open();
  await assert.rejects(index.collect(), /disconnected/);
  assert.equal(index.status().cursor, 'cursor-2');
  assert.equal(index.status().state, 'error');
  assert.equal(index.status().coveredThrough, null);
  assert.equal(index.events().length, 2);
  index.close();

  f.queue.push(page([caseEvent, rawEvent('3', 15, 'DealCreated')], 'cursor-3'), page([], 'end'));
  index = f.open();
  const status = await index.collect();
  assert.equal(f.calls[0].startLedger, 10);
  assert.equal(f.calls[1].cursor, 'cursor-2');
  assert.equal(f.calls[2].cursor, 'cursor-2');
  assert.equal(f.calls[3].cursor, 'cursor-3');
  assert.equal(status.state, 'ready');
  assert.equal(status.coverage, 'from_origin');
  assert.equal(status.coveredThrough, 30);
  assert.equal(status.nextLedger, 31);
  assert.equal(index.events().length, 3);
  assert.deepEqual(index.events()[0].payload, { buyer, seller, dealId: `0x${'08'.repeat(32)}` });
  assert.deepEqual(index.events()[1].payload, { caseId: '18446744073709551615', dealId: `0x${'08'.repeat(32)}`, arbiter });
  index.close();
});

test('empty history is only reported after a valid response; subsequent collection starts at next ledger', async (t) => {
  const f = fixture(t);
  const index = f.open();
  assert.equal(index.status().coverage, 'unknown');
  f.queue.push(page([], 'end'));
  assert.equal((await index.collect()).coveredThrough, 30);
  f.server.health.latestLedger = 35;
  f.queue.push(page([rawEvent('4', 33, 'DealCreated')], 'end', 10, 35));
  assert.equal((await index.collect()).coveredThrough, 35);
  assert.equal(f.calls[1].startLedger, 31);
  index.close();
});

test('reports requested late start and retention gaps, including on resume', async (t) => {
  const f = fixture(t, { originLedger: 1, startLedger: 3 });
  f.queue.push(page([rawEvent('1', 12, 'DealCreated'), rawEvent('2', 13, 'CaseOpened')], 'c'), new Error('offline'));
  let index = f.open();
  await assert.rejects(index.collect(), /offline/);
  assert.deepEqual(index.status().gaps, [{ from_ledger: 3, through_ledger: 9, reason: 'retention' }]);
  assert.equal(index.status().coverage, 'partial');
  index.close();
  f.server.health = { status: 'healthy', oldestLedger: 20, latestLedger: 30 };
  f.queue.push(page([], 'end', 20, 30));
  index = f.open();
  const status = await index.collect();
  assert.equal(f.calls.at(-1).startLedger, 20);
  assert.deepEqual(status.gaps, [
    { from_ledger: 3, through_ledger: 9, reason: 'retention' },
    { from_ledger: 13, through_ledger: 19, reason: 'retention' },
  ]);
  assert.equal(status.coverage, 'partial');
  index.close();
});

test('a late configured start is partial even when RPC retains it', async (t) => {
  const f = fixture(t, { originLedger: 1, startLedger: 10 });
  f.queue.push(page([], 'end'));
  const index = f.open();
  assert.equal((await index.collect()).coverage, 'partial');
  index.close();
});

test('unavailable events, bad network, unhealthy RPC and moving retention never advance checkpoints', async (t) => {
  const f = fixture(t);
  const index = f.open();
  f.queue.push({ oldestLedger: 10, latestLedger: 30, cursor: 'x' });
  await assert.rejects(index.collect(), /events unavailable/);
  assert.equal(index.status().nextLedger, 10);
  assert.equal(index.status().coverage, 'unknown');
  f.server.network = 'wrong network';
  await assert.rejects(index.collect(), /network mismatch/);
  f.server.network = 'test network';
  f.server.health.status = 'unhealthy';
  await assert.rejects(index.collect(), /unhealthy/);
  f.server.health.status = 'healthy';
  f.queue.push(page([], 'x', 11, 30));
  await assert.rejects(index.collect(), /retention moved/);
  assert.equal(index.status().nextLedger, 10);
  assert.equal(index.status().coveredThrough, null);
  assert.equal(index.status().state, 'error');
  index.close();
});

test('database failure rolls back events, gap and cursor together; retry succeeds', async (t) => {
  const f = fixture(t, { originLedger: 1 });
  const index = f.open();
  index.db.exec("CREATE TRIGGER fail_second BEFORE INSERT ON events WHEN NEW.id = '2' BEGIN SELECT RAISE(ABORT, 'disk failure'); END");
  const p = page([rawEvent('1', 12, 'DealCreated'), rawEvent('2', 13, 'CaseOpened')], 'c');
  f.queue.push(p);
  await assert.rejects(index.collect(), /disk failure/);
  assert.equal(index.events().length, 0);
  assert.deepEqual(index.status().gaps, []);
  assert.equal(index.status().nextLedger, 1);
  assert.equal(index.status().cursor, null);
  index.db.exec('DROP TRIGGER fail_second');
  f.queue.push(p, page([], 'end'));
  await index.collect();
  assert.equal(index.events().length, 2);
  assert.deepEqual(index.status().gaps, [{ from_ledger: 1, through_ledger: 9, reason: 'retention' }]);
  index.close();
});

test('rejects malformed, conflicting and non-advancing pages without checkpoint movement', async (t) => {
  const f = fixture(t);
  const index = f.open();
  f.queue.push(page([{ ...rawEvent('1', 12, 'DealCreated'), value: 'bad' }], 'end'));
  await assert.rejects(index.collect());
  assert.equal(index.status().nextLedger, 10);
  const one = rawEvent('1', 12, 'DealCreated');
  f.queue.push(page([one, { ...one, txHash: 'conflict' }], 'c'));
  await assert.rejects(index.collect(), /Conflicting event ID/);
  assert.equal(index.events().length, 0);
  f.queue.push(page([one, rawEvent('2', 13, 'CaseOpened')], ''));
  await assert.rejects(index.collect(), /pagination did not advance/);
  assert.equal(index.status().cursor, null);
  index.close();
});

test('ignores events from unsuccessful calls and rejects database configuration changes', async (t) => {
  const f = fixture(t);
  const index = f.open();
  f.queue.push(page([rawEvent('1', 12, 'DealCreated', false)], 'end'));
  await index.collect();
  assert.equal(index.events().length, 0);
  index.close();
  assert.throws(() => new Indexer({ ...f.config, escrowContract: court }), /configuration mismatch/);
});

test('importing does not listen, connect or fetch', () => {
  const script = `
    import net from 'node:net';
    import dns from 'node:dns';
    const fail = () => { throw new Error('unexpected network'); };
    net.Server.prototype.listen = fail;
    net.Socket.prototype.connect = fail;
    dns.lookup = fail;
    globalThis.fetch = fail;
    await import(${JSON.stringify(new URL('./indexer.mjs', import.meta.url).href)});
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
});

test('CLI reports only known safe startup and network errors offline', (t) => {
  const f = fixture(t);
  const env = { ...process.env };
  for (const key of ['RPC_URL', 'NETWORK_PASSPHRASE', 'ESCROW_CONTRACT', 'COURT_CONTRACT',
    'ORIGIN_LEDGER', 'START_LEDGER', 'INDEXER_DB', 'INDEXER_POLL_MS', 'INDEXER_PORT']) delete env[key];
  const secret = 'private-marker';
  const setup = `
    import net from 'node:net';
    import dns from 'node:dns';
    import { Server } from ${JSON.stringify(import.meta.resolve('@stellar/stellar-sdk/rpc'))};
    const fail = () => { throw new Error('unexpected network'); };
    net.Server.prototype.listen = fail;
    net.Socket.prototype.connect = fail;
    dns.lookup = fail;
    globalThis.fetch = fail;
    Server.prototype.getNetwork = async () => {
      if (process.env.MOCK_RPC_ERROR) throw new Error(process.env.MOCK_RPC_ERROR);
      return { passphrase: 'different network' };
    };
  `;
  const preload = `data:text/javascript,${encodeURIComponent(setup)}`;
  const cli = new URL('./indexer.mjs', import.meta.url);
  const run = (overrides = {}, args = []) => spawnSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--import', preload, cli.pathname, ...args,
  ], { encoding: 'utf8', timeout: 10000, env: { ...env, ...overrides } });
  const valid = {
    RPC_URL: `https://${secret}:credential@example.invalid/${secret}`,
    INDEXER_DB: ':memory:', NETWORK_PASSPHRASE: 'test network',
    ESCROW_CONTRACT: escrow, COURT_CONTRACT: court, ORIGIN_LEDGER: '10',
  };
  const check = (result, message) => {
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.trim(), message);
    assert.doesNotMatch(result.stderr, /private-marker|credential|example\.invalid/);
  };
  check(run(), 'Indexer failed: RPC_URL and INDEXER_DB are required');
  check(run(valid, ['--bad']), 'Indexer failed: Expected --serve or no arguments');
  check(run({ ...valid, ORIGIN_LEDGER: '0' }), 'Indexer failed: Invalid indexer configuration');
  check(run(valid, ['--serve']), 'Indexer failed: INDEXER_POLL_MS and INDEXER_PORT are required');
  check(run({ ...valid, INDEXER_POLL_MS: '0', INDEXER_PORT: '1234' }, ['--serve']),
    'Indexer failed: Invalid service configuration');
  check(run(valid), 'Indexer failed: RPC network mismatch');
  check(run({ ...valid, MOCK_RPC_ERROR: `failed at ${secret} /arbitrary/path` }), 'Indexer failed');
  check(run({ ...valid, RPC_URL: `not-a-url-${secret}` }), 'Indexer failed');
  const index = f.open();
  index.close();
  check(run({ ...valid, INDEXER_DB: f.config.dbPath, ESCROW_CONTRACT: court }),
    'Indexer failed: Database configuration mismatch');
});

test('read-only HTTP filters, paginates, reports gaps and validates input', async (t) => {
  const f = fixture(t, { originLedger: 1, startLedger: 3 });
  const index = f.open();
  const server = createReadOnlyServer(index);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path, options) => {
    const response = await fetch(base + path, options);
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  try {
    const initial = await request('/status');
    assert.equal(initial.body.coverage, 'partial');
    assert.equal(initial.body.coveredThrough, null);
    f.queue.push(page([rawEvent('1', 12, 'DealCreated'), rawEvent('2', 13, 'DealCreated')], 'c'),
      page([rawEvent('3', 14, 'CaseOpened')], 'end'));
    await index.collect();
    const first = await request(`/deals?address=${buyer}&limit=1`);
    assert.equal(first.status, 200);
    assert.equal(first.body.items[0].id, '1');
    assert.equal(first.body.hasMore, true);
    assert.equal(first.body.status.coverage, 'partial');
    assert.deepEqual(first.body.status.gaps, [{ from_ledger: 3, through_ledger: 9, reason: 'retention' }]);
    assert.equal(first.body.status.coveredThrough, 30);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    const second = await request(`/deals?address=${seller}&limit=1&offset=1`);
    assert.equal(second.body.items[0].id, '2');
    assert.equal(second.body.hasMore, false);
    assert.deepEqual((await request(`/deals?address=${arbiter}`)).body.items, []);
    const dealId = `0x${'08'.repeat(32)}`;
    const byDeal = await request(`/cases?dealId=${dealId}`);
    const byId = await request('/cases?caseId=18446744073709551615');
    assert.equal(byDeal.body.items[0].payload.caseId, '18446744073709551615');
    assert.deepEqual(byId.body.items, byDeal.body.items);
    assert.deepEqual((await request('/cases?caseId=0')).body.items, []);
    const plan = index.db.prepare("EXPLAIN QUERY PLAN SELECT id FROM events WHERE name = 'CaseOpened' AND json_extract(payload, '$.dealId') = ? ORDER BY ledger, id LIMIT ? OFFSET ?")
      .all(dealId, 26, 0).map((row) => row.detail).join(' ');
    assert.match(plan, /events_case_deal/);
    for (const path of [
      '/deals', '/deals?address=bad', `/deals?address=${buyer}&limit=0`,
      `/deals?address=${buyer}&limit=101`, `/deals?address=${buyer}&offset=10001`,
      `/deals?address=${buyer}&offset=-1`, `/deals?address=${buyer}&limit=1&limit=2`,
      `/deals?address=${buyer}&extra=x`, '/cases?caseId=01',
      '/cases?caseId=18446744073709551616', '/cases?caseId=1%20OR%201%3D1',
      `/cases?dealId=${dealId}&caseId=1`, '/cases?dealId=0xdead', '/status?x=1',
    ]) assert.equal((await request(path)).status, 400, path);
    assert.equal((await request('/missing')).status, 404);
    assert.equal((await request('/deals', { method: 'POST' })).status, 405);
    assert.equal((await request('/status', { method: 'DELETE' })).status, 405);
    assert.equal((await request(`/deals?address=${'x'.repeat(2100)}`)).status, 400);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    index.close();
  }
});

test('unfiltered cases use bounded ledger/id pagination and retain case filters', async (t) => {
  const f = fixture(t);
  const index = f.open();
  const server = createReadOnlyServer(index);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (path) => {
    const response = await fetch(base + path);
    return { status: response.status, body: await response.json() };
  };
  try {
    const empty = await request('/cases');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.items, []);
    assert.equal(empty.body.limit, 25);
    assert.equal(empty.body.offset, 0);
    assert.equal(empty.body.hasMore, false);
    assert.equal(empty.body.status.coverage, 'unknown');

    f.queue.push(
      page([rawEvent('b', 12, 'CaseOpened'), rawEvent('a', 12, 'CaseOpened')], 'c1'),
      page([rawEvent('deal', 13, 'DealCreated'), rawEvent('c', 14, 'CaseOpened')], 'c2'),
      page([], 'end'),
    );
    await index.collect();
    const first = await request('/cases?limit=2');
    assert.deepEqual(first.body.items.map((row) => row.id), ['a', 'b']);
    assert.equal(first.body.hasMore, true);
    const second = await request('/cases?limit=2&offset=2');
    assert.deepEqual(second.body.items.map((row) => row.id), ['c']);
    assert.equal(second.body.hasMore, false);
    assert.deepEqual((await request('/cases?limit=2&offset=3')).body.items, []);
    assert.deepEqual((await request('/cases?caseId=18446744073709551615&limit=2')).body.items, first.body.items);
    assert.deepEqual((await request(`/cases?dealId=0x${'08'.repeat(32)}&limit=2`)).body.items, first.body.items);
    const plan = index.db.prepare("EXPLAIN QUERY PLAN SELECT id FROM events WHERE name = 'CaseOpened' ORDER BY ledger, id LIMIT ? OFFSET ?")
      .all(3, 0).map((row) => row.detail).join(' ');
    assert.match(plan, /events_cases_order/);
    assert.doesNotMatch(plan, /TEMP B-TREE/);
    for (const path of ['/cases?limit=0', '/cases?limit=101', '/cases?offset=10001',
      '/cases?offset=-1', '/cases?limit=1&limit=2', '/cases?extra=x',
      '/cases?caseId=', '/cases?dealId=', '/cases?caseId=1&dealId=0xdead']) {
      assert.equal((await request(path)).status, 400, path);
    }
    index.db.exec('DROP TABLE events');
    assert.deepEqual(await request('/cases'), { status: 500, body: { error: 'Internal server error' } });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    index.close();
  }
});

test('public identity is stable across status and listings, exposes no configuration secrets, and status is read-only', async (t) => {
  const passphrase = 'test network with private configuration marker';
  const f = fixture(t, { networkPassphrase: passphrase });
  f.server.network = passphrase;
  const index = f.open();
  const server = createReadOnlyServer(index);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const before = index.state();
    const status = await (await fetch(`${base}/status`)).json();
    const cases = await (await fetch(`${base}/cases`)).json();
    const deals = await (await fetch(`${base}/deals?address=${buyer}`)).json();
    const identity = {
      networkPassphraseHash: createHash('sha256').update(passphrase, 'utf8').digest('hex'),
      escrowContract: escrow,
      courtContract: court,
    };
    for (const result of [status, cases.status, deals.status]) {
      for (const [key, value] of Object.entries(identity)) assert.equal(result[key], value);
      assert.equal(JSON.stringify(result).includes(passphrase), false);
      assert.equal(JSON.stringify(result).includes(f.config.dbPath), false);
      assert.equal('cursor' in result, false);
      assert.equal('cursorLedger' in result, false);
    }
    assert.deepEqual(index.state(), before);
    assert.equal(f.calls.length, 0);

    f.queue.push(new Error('secret RPC_URL token'));
    await assert.rejects(index.collect(), /secret/);
    const failed = await (await fetch(`${base}/status`)).json();
    assert.equal(failed.state, 'error');
    assert.equal(failed.lastError, 'Collection failed');
    assert.equal(JSON.stringify(failed).includes('secret'), false);
    for (const [key, value] of Object.entries(identity)) assert.equal(failed[key], value);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    index.close();
  }
});

test('periodic service records sanitized errors, preserves data across restart and recovers', async (t) => {
  const f = fixture(t);
  f.queue.push(page([rawEvent('1', 12, 'DealCreated')], 'end'));
  let index = f.open();
  await index.collect();
  index.close();
  index = f.open();
  f.server.health.latestLedger = 31;
  f.queue.push(new Error('secret RPC_URL token'));
  const logs = [];
  const service = await startIndexerService({ indexer: index, intervalMs: 1000, logger: { error: (line) => logs.push(line) } });
  assert.equal(service.address.address, '127.0.0.1');
  const base = `http://127.0.0.1:${service.address.port}`;
  const waitFor = async (condition) => {
    for (let i = 0; i < 400; i++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.fail('Timed out waiting for periodic collection');
  };
  try {
    await waitFor(() => index.status().state === 'error');
    const failed = await (await fetch(`${base}/deals?address=${buyer}`)).json();
    assert.equal(failed.items.length, 1);
    assert.equal(failed.status.state, 'error');
    assert.equal(failed.status.lastError, 'Collection failed');
    assert.ok(failed.status.lastFailure.occurredAt);
    assert.equal(JSON.stringify(failed).includes('secret'), false);
    assert.equal(JSON.stringify(logs).includes('secret'), false);
    assert.ok(logs.length);
    f.queue.push(page([], 'end', 10, 31));
    await waitFor(() => index.status().state === 'ready');
    const recovered = await (await fetch(`${base}/status`)).json();
    assert.equal(recovered.lastError, null);
    assert.deepEqual(recovered.lastFailure, failed.status.lastFailure);
    assert.equal(recovered.coveredThrough, 31);
  } finally {
    await service.stop();
    index.close();
  }
  index = f.open();
  assert.equal(index.events().length, 1);
  assert.ok(index.status().lastFailure);
  index.close();
});

test('service requires valid explicit configuration and never listens on invalid options', async (t) => {
  const f = fixture(t);
  const index = f.open();
  try {
    await assert.rejects(startIndexerService({ indexer: index }), /Invalid service configuration/);
    await assert.rejects(startIndexerService({ indexer: index, intervalMs: 0 }), /Invalid service configuration/);
    await assert.rejects(startIndexerService({ indexer: index, intervalMs: 10, port: 65536 }), /Invalid service configuration/);
    assert.equal(f.calls.length, 0);
  } finally {
    index.close();
  }
});

test('known failure reasons remain visible after caught-up recovery and restart', async (t) => {
  const f = fixture(t);
  f.queue.push(page([], 'end'));
  let index = f.open();
  await index.collect();
  f.server.network = 'wrong network';
  await assert.rejects(index.collect(), /network mismatch/);
  const server = createReadOnlyServer(index);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const status = await (await fetch(`http://127.0.0.1:${server.address().port}/status`)).json();
    assert.equal(status.lastError, 'RPC network mismatch');
    assert.equal(status.lastFailure.message, 'RPC network mismatch');
    f.server.network = 'test network';
    const recovered = await index.collect();
    assert.equal(recovered.state, 'ready');
    assert.equal(recovered.lastError, null);
    assert.equal(recovered.lastFailure.reason, 'RPC network mismatch');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    index.close();
  }
  index = f.open();
  assert.equal(index.status().lastFailure.reason, 'RPC network mismatch');
  index.close();
});

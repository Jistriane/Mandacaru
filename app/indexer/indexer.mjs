import { DatabaseSync } from 'node:sqlite';
import { Address, Contract, xdr } from '@stellar/stellar-sdk';
import { Server } from '@stellar/stellar-sdk/rpc';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

// One database belongs to one network and one pair of contracts. originLedger
// must be a known lower bound for both contracts' creation, not a guess.
const integer = (n) => Number.isSafeInteger(n) && n > 0;
const topic = (name) => xdr.ScVal.scvSymbol(name).toXDR('base64');
const safeFailures = new Set([
  'RPC network mismatch', 'RPC events unavailable', 'Invalid or unhealthy RPC retention state',
  'Invalid page or retention moved during request', 'Invalid RPC event metadata',
  'Unexpected contract or topic in RPC response', 'Invalid event payload', 'Invalid deal ID',
  'Invalid event ledger ordering', 'Event pagination did not advance', 'Conflicting event ID',
  'Collection already running',
]);
const safeFailure = (message) => safeFailures.has(message) ? message : 'Collection failed';
const safeStartupFailures = new Set([
  'Expected --serve or no arguments', 'RPC_URL and INDEXER_DB are required',
  'Invalid indexer configuration', 'Database configuration mismatch',
  'INDEXER_POLL_MS and INDEXER_PORT are required', 'Invalid service configuration',
]);
const safeStartupFailure = (error) => {
  const message = error instanceof Error ? error.message : '';
  return safeStartupFailures.has(message) || safeFailures.has(message) ? message : null;
};

function decode(event, escrow, court) {
  if (!event || event.type !== 'contract' || !event.contractId ||
      typeof event.id !== 'string' || !event.id || !integer(event.ledger) ||
      typeof event.txHash !== 'string' || !event.txHash ||
      typeof event.inSuccessfulContractCall !== 'boolean' ||
      !Array.isArray(event.topic) || event.topic.length !== 1) {
    throw new Error('Invalid RPC event metadata');
  }
  const contract = event.contractId.contractId();
  const name = event.topic[0].sym().toString();
  if (!((contract === escrow && name === 'DealCreated') ||
        (contract === court && name === 'CaseOpened'))) {
    throw new Error('Unexpected contract or topic in RPC response');
  }
  const values = event.value.vec();
  if (!values || values.length !== 3) throw new Error('Invalid event payload');
  const bytes = (value) => {
    const b = value.bytes();
    if (b.length !== 32) throw new Error('Invalid deal ID');
    return `0x${Buffer.from(b).toString('hex')}`;
  };
  const address = (value) => Address.fromScAddress(value.address()).toString();
  const payload = name === 'DealCreated'
    ? { buyer: address(values[0]), seller: address(values[1]), dealId: bytes(values[2]) }
    : { caseId: values[0].u64().toString(), dealId: bytes(values[1]), arbiter: address(values[2]) };
  return { id: event.id, ledger: event.ledger, txHash: event.txHash, contract, name, payload,
    successful: event.inSuccessfulContractCall };
}

// SDK getEvents normalizes a missing events field to []; use the raw response so
// an unavailable/malformed event list can never masquerade as an empty history.
export function strictRpc(server) {
  return {
    getNetwork: () => server.getNetwork(),
    getHealth: () => server.getHealth(),
    async getEvents(request) {
      const page = await server._getEvents(request);
      if (!page || !Array.isArray(page.events)) throw new Error('RPC events unavailable');
      return {
        ...page,
        events: page.events.map((event) => ({
          ...event,
          contractId: new Contract(event.contractId),
          topic: event.topic.map((value) => xdr.ScVal.fromXDR(value, 'base64')),
          value: xdr.ScVal.fromXDR(event.value, 'base64'),
        })),
      };
    },
  };
}

export class Indexer {
  constructor({ dbPath, rpc, networkPassphrase, escrowContract, courtContract, originLedger, startLedger = originLedger, limit = 200 }) {
    if (!dbPath || !rpc || typeof networkPassphrase !== 'string' || !networkPassphrase ||
        !integer(originLedger) || !integer(startLedger) || startLedger < originLedger ||
        !integer(limit) || limit > 10000) throw new Error('Invalid indexer configuration');
    new Contract(escrowContract);
    new Contract(courtContract);
    this.rpc = rpc;
    this.limit = limit;
    this.config = { networkPassphrase, escrowContract, courtContract, originLedger, startLedger };
    this.filters = [
      { type: 'contract', contractIds: [escrowContract], topics: [[topic('DealCreated')]] },
      { type: 'contract', contractIds: [courtContract], topics: [[topic('CaseOpened')]] },
    ];
    this.db = new DatabaseSync(dbPath);
    try {
      this.db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS indexer_state (
          singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
          config TEXT NOT NULL, next_ledger INTEGER NOT NULL, cursor TEXT,
          cursor_ledger INTEGER, covered_through INTEGER, state TEXT NOT NULL,
          last_error TEXT
        );
        CREATE TABLE IF NOT EXISTS events (
          id TEXT PRIMARY KEY, ledger INTEGER NOT NULL, tx_hash TEXT NOT NULL,
          contract TEXT NOT NULL, name TEXT NOT NULL, payload TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS gaps (
          from_ledger INTEGER NOT NULL, through_ledger INTEGER NOT NULL,
          reason TEXT NOT NULL, PRIMARY KEY (from_ledger, through_ledger, reason)
        );
        CREATE TABLE IF NOT EXISTS last_collection_failure (
          singleton INTEGER PRIMARY KEY CHECK (singleton = 1), occurred_at TEXT NOT NULL, reason TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS events_deal_buyer ON events(json_extract(payload, '$.buyer'), ledger, id) WHERE name = 'DealCreated';
        CREATE INDEX IF NOT EXISTS events_deal_seller ON events(json_extract(payload, '$.seller'), ledger, id) WHERE name = 'DealCreated';
        CREATE INDEX IF NOT EXISTS events_case_deal ON events(json_extract(payload, '$.dealId'), ledger, id) WHERE name = 'CaseOpened';
        CREATE INDEX IF NOT EXISTS events_case_id ON events(json_extract(payload, '$.caseId'), ledger, id) WHERE name = 'CaseOpened';
        CREATE INDEX IF NOT EXISTS events_cases_order ON events(ledger, id) WHERE name = 'CaseOpened';
      `);
      const state = this.state();
      const config = JSON.stringify(this.config);
      if (state && state.config !== config) throw new Error('Database configuration mismatch');
      if (!state) {
        this.db.prepare("INSERT INTO indexer_state VALUES (1, ?, ?, NULL, NULL, NULL, 'not_started', NULL)").run(config, startLedger);
      }
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  state() {
    return this.db.prepare('SELECT * FROM indexer_state WHERE singleton = 1').get();
  }

  status() {
    const s = this.state();
    const gaps = this.db.prepare('SELECT from_ledger, through_ledger, reason FROM gaps ORDER BY from_ledger').all()
      .map((gap) => ({ ...gap }));
    const partial = this.config.startLedger > this.config.originLedger || gaps.length > 0;
    return {
      state: s.state, coverage: partial ? 'partial' : (s.covered_through === null ? 'unknown' : 'from_origin'),
      originLedger: this.config.originLedger, requestedStartLedger: this.config.startLedger,
      coveredThrough: s.covered_through, nextLedger: s.next_ledger,
      cursor: s.cursor, cursorLedger: s.cursor_ledger, gaps, lastError: s.last_error,
      lastFailure: this.db.prepare('SELECT occurred_at, reason FROM last_collection_failure WHERE singleton = 1').get() ?? null,
    };
  }

  queryEvents(kind, filter, limit, offset) {
    const where = kind === 'deals'
      ? "name = 'DealCreated' AND (json_extract(payload, '$.buyer') = ? OR json_extract(payload, '$.seller') = ?)"
      : filter.dealId !== undefined
        ? "name = 'CaseOpened' AND json_extract(payload, '$.dealId') = ?"
        : filter.caseId !== undefined
          ? "name = 'CaseOpened' AND json_extract(payload, '$.caseId') = ?"
          : "name = 'CaseOpened'";
    const values = kind === 'deals' ? [filter.address, filter.address]
      : filter.dealId !== undefined ? [filter.dealId]
        : filter.caseId !== undefined ? [filter.caseId] : [];
    return this.db.prepare(`SELECT id, ledger, tx_hash, payload FROM events WHERE ${where} ORDER BY ledger, id LIMIT ? OFFSET ?`)
      .all(...values, limit + 1, offset).map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
  }

  events() {
    return this.db.prepare('SELECT * FROM events ORDER BY ledger, id').all()
      .map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
  }

  async collect() {
    if (this.busy) throw new Error('Collection already running');
    this.busy = true;
    try {
      const network = await this.rpc.getNetwork();
      if (network.passphrase !== this.config.networkPassphrase) throw new Error('RPC network mismatch');
      let s = this.state();
      for (;;) {
        const health = await this.rpc.getHealth();
        if (health.status !== 'healthy' || !integer(health.oldestLedger) ||
            !integer(health.latestLedger) || health.oldestLedger > health.latestLedger) {
          throw new Error('Invalid or unhealthy RPC retention state');
        }
        const required = s.cursor ? s.cursor_ledger : s.next_ledger;
        const gap = required < health.oldestLedger
          ? { from: required, through: health.oldestLedger - 1 } : null;
        const start = gap ? health.oldestLedger : s.next_ledger;
        const cursor = gap ? null : s.cursor;
        if (!cursor && start > health.latestLedger) {
          // Already caught up; do not make an invalid future-ledger request.
          if (s.state === 'error') {
            this.db.prepare("UPDATE indexer_state SET state = ?, last_error = NULL WHERE singleton = 1")
              .run(s.covered_through === null ? 'not_started' : 'ready');
          }
          return this.status();
        }
        const page = await this.rpc.getEvents(cursor
          ? { cursor, filters: this.filters, limit: this.limit }
          : { startLedger: start, filters: this.filters, limit: this.limit });
        if (!page || !Array.isArray(page.events) || page.events.length > this.limit ||
            !integer(page.oldestLedger) || !integer(page.latestLedger) ||
            page.oldestLedger > page.latestLedger || page.oldestLedger > (cursor ? required : start) ||
            page.latestLedger < (cursor ? required : start)) {
          throw new Error('Invalid page or retention moved during request');
        }
        const decoded = page.events.map((event) => decode(event, this.config.escrowContract, this.config.courtContract));
        let previous = cursor ? required : start;
        for (const event of decoded) {
          if (event.ledger < previous || event.ledger > page.latestLedger) throw new Error('Invalid event ledger ordering');
          previous = event.ledger;
        }
        const full = decoded.length === this.limit;
        if (full && (typeof page.cursor !== 'string' || !page.cursor || page.cursor === cursor)) {
          throw new Error('Event pagination did not advance');
        }
        this.db.exec('BEGIN IMMEDIATE');
        try {
          if (gap) this.db.prepare("INSERT OR IGNORE INTO gaps VALUES (?, ?, 'retention')").run(gap.from, gap.through);
          const insert = this.db.prepare('INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?, ?, ?)');
          const existing = this.db.prepare('SELECT * FROM events WHERE id = ?');
          for (const e of decoded) {
            if (!e.successful) continue;
            const payload = JSON.stringify(e.payload);
            if (insert.run(e.id, e.ledger, e.txHash, e.contract, e.name, payload).changes === 0) {
              const old = existing.get(e.id);
              if (old.ledger !== e.ledger || old.tx_hash !== e.txHash || old.contract !== e.contract ||
                  old.name !== e.name || old.payload !== payload) throw new Error('Conflicting event ID');
            }
          }
          if (full) {
            this.db.prepare("UPDATE indexer_state SET next_ledger = ?, cursor = ?, cursor_ledger = ?, state = 'in_progress', last_error = NULL WHERE singleton = 1")
              .run(start, page.cursor, previous);
          } else {
            this.db.prepare("UPDATE indexer_state SET next_ledger = ?, cursor = NULL, cursor_ledger = NULL, covered_through = ?, state = 'ready', last_error = NULL WHERE singleton = 1")
              .run(page.latestLedger + 1, page.latestLedger);
          }
          this.db.exec('COMMIT');
        } catch (error) {
          this.db.exec('ROLLBACK');
          throw error;
        }
        s = this.state();
        if (!full) return this.status();
      }
    } catch (error) {
      this.db.prepare("UPDATE indexer_state SET state = 'error', last_error = ? WHERE singleton = 1")
        .run(String(error instanceof Error ? error.message : error));
      this.db.prepare("INSERT INTO last_collection_failure VALUES (1, ?, ?) ON CONFLICT(singleton) DO UPDATE SET occurred_at = excluded.occurred_at, reason = excluded.reason")
        .run(new Date().toISOString(), safeFailure(error instanceof Error ? error.message : ''));
      throw error;
    } finally {
      this.busy = false;
    }
  }

  close() {
    if (this.busy) throw new Error('Collection is running');
    this.db.close();
  }
}

// Only expose public contract IDs and a SHA-256 fingerprint of the network
// passphrase; RPC cursors, other configuration and raw errors may contain secrets.
function publicStatus(indexer) {
  const { state, coverage, originLedger, requestedStartLedger, coveredThrough, nextLedger, gaps, lastError, lastFailure } = indexer.status();
  return {
    state, coverage, originLedger, requestedStartLedger, coveredThrough, nextLedger, gaps,
    networkPassphraseHash: createHash('sha256').update(indexer.config.networkPassphrase, 'utf8').digest('hex'),
    escrowContract: indexer.config.escrowContract, courtContract: indexer.config.courtContract,
    lastError: lastError === null ? null : safeFailure(lastError),
    lastFailure: lastFailure === null ? null : { occurredAt: lastFailure.occurred_at, message: safeFailure(lastFailure.reason) },
  };
}

function parsePage(params, allowed) {
  for (const key of params.keys()) {
    if (!allowed.includes(key) || params.getAll(key).length !== 1) throw new Error('Invalid query parameters');
  }
  const number = (key, fallback, min, max) => {
    const value = params.get(key);
    if (value === null) return fallback;
    if (!/^(0|[1-9][0-9]*)$/.test(value)) throw new Error(`Invalid ${key}`);
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`Invalid ${key}`);
    return n;
  };
  return { limit: number('limit', 25, 1, 100), offset: number('offset', 0, 0, 10000) };
}

export function createReadOnlyServer(indexer) {
  return createServer((req, res) => {
    const send = (code, body, extra = {}) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'GET') return send(405, { error: 'Method not allowed' }, { allow: 'GET' });
    try {
      if (!req.url || req.url.length > 2048 || !req.url.startsWith('/') || req.url.startsWith('//')) {
        return send(400, { error: 'Invalid request' });
      }
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/status') {
        if ([...url.searchParams].length) return send(400, { error: 'Invalid query parameters' });
        return send(200, publicStatus(indexer));
      }
      if (url.pathname !== '/deals' && url.pathname !== '/cases') return send(404, { error: 'Not found' });
      const deals = url.pathname === '/deals';
      let filter;
      let pagination;
      try {
        pagination = parsePage(url.searchParams, deals
          ? ['address', 'limit', 'offset'] : ['dealId', 'caseId', 'limit', 'offset']);
        if (deals) {
          const value = url.searchParams.get('address');
          if (!value || Address.fromString(value).toString() !== value) throw new Error('Invalid address');
          filter = { address: value };
        } else {
          const dealId = url.searchParams.get('dealId');
          const caseId = url.searchParams.get('caseId');
          if (dealId !== null && caseId !== null) throw new Error('Provide at most one case filter');
          if (dealId !== null) {
            if (!/^0x[0-9a-f]{64}$/.test(dealId)) throw new Error('Invalid dealId');
            filter = { dealId };
          } else if (caseId !== null) {
            if (!/^(0|[1-9][0-9]{0,19})$/.test(caseId) || BigInt(caseId) > 18446744073709551615n) {
              throw new Error('Invalid caseId');
            }
            filter = { caseId };
          } else {
            filter = {};
          }
        }
      } catch {
        return send(400, { error: 'Invalid query parameters' });
      }
      const rows = indexer.queryEvents(deals ? 'deals' : 'cases', filter, pagination.limit, pagination.offset);
      const hasMore = rows.length > pagination.limit;
      return send(200, { items: rows.slice(0, pagination.limit), ...pagination, hasMore, status: publicStatus(indexer) });
    } catch {
      return send(500, { error: 'Internal server error' });
    }
  });
}

// Explicit opt-in; callers own the indexer and close it after stop().
export async function startIndexerService({ indexer, intervalMs, port = 0, logger = console }) {
  if (!indexer || !integer(intervalMs) || intervalMs > 2147483647 ||
      !Number.isInteger(port) || port < 0 || port > 65535 || typeof logger?.error !== 'function') {
    throw new Error('Invalid service configuration');
  }
  const server = createReadOnlyServer(indexer);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  let stopping = false;
  let timer;
  let running;
  const poll = () => {
    running = (async () => {
      try {
        await indexer.collect();
      } catch (error) {
        // Never log arbitrary RPC errors, which may contain secrets.
        try { logger.error(`Indexer collection failed: ${safeFailure(error instanceof Error ? error.message : '')}`); } catch { /* logging must not stop polling */ }
      } finally {
        if (!stopping) timer = setTimeout(poll, intervalMs);
      }
    })();
  };
  poll();
  let stopped;
  return {
    address: server.address(),
    stop() {
      if (!stopped) {
        stopping = true;
        clearTimeout(timer);
        stopped = Promise.all([
          new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
          running,
        ]).then(() => undefined);
      }
      return stopped;
    },
  };
}

// Explicit one-shot entry point; importing this module never contacts RPC.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let indexer;
  let service;
  try {
    const { RPC_URL, NETWORK_PASSPHRASE, ESCROW_CONTRACT, COURT_CONTRACT, ORIGIN_LEDGER, START_LEDGER, INDEXER_DB, INDEXER_POLL_MS, INDEXER_PORT } = process.env;
    if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== '--serve')) throw new Error('Expected --serve or no arguments');
    if (!RPC_URL || !INDEXER_DB) throw new Error('RPC_URL and INDEXER_DB are required');
    indexer = new Indexer({
      dbPath: INDEXER_DB, rpc: strictRpc(new Server(RPC_URL, { allowHttp: RPC_URL.startsWith('http://') })),
      networkPassphrase: NETWORK_PASSPHRASE, escrowContract: ESCROW_CONTRACT, courtContract: COURT_CONTRACT,
      originLedger: Number(ORIGIN_LEDGER), startLedger: START_LEDGER ? Number(START_LEDGER) : Number(ORIGIN_LEDGER),
    });
    if (process.argv[2] === '--serve') {
      if (!INDEXER_POLL_MS || !INDEXER_PORT) throw new Error('INDEXER_POLL_MS and INDEXER_PORT are required');
      service = await startIndexerService({ indexer, intervalMs: Number(INDEXER_POLL_MS), port: Number(INDEXER_PORT) });
      console.log(`Indexer listening on 127.0.0.1:${service.address.port}`);
      await new Promise((resolve) => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
      });
    } else {
      await indexer.collect();
      console.log(JSON.stringify(publicStatus(indexer)));
    }
  } catch (error) {
    const message = safeStartupFailure(error);
    console.error(message ? `Indexer failed: ${message}` : 'Indexer failed');
    process.exitCode = 1;
  } finally {
    await service?.stop();
    indexer?.close();
  }
}

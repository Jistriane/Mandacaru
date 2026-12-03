import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { Address, Networks, SorobanDataBuilder, StrKey, Transaction, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';

const buyer = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C';
const seller = 'GA2N63HWQKYMKSSNWZUERS3SL5J2JR2BF7MVR6OXCKWCJSPACPPLZTAZ';
const contract = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const dealId = Buffer.alloc(32, 7);
const now = 1_800_000_000;
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const addr = (s: string) => Address.fromString(s).toScVal();
const vec = (...values: xdr.ScVal[]) => xdr.ScVal.scvVec(values);
const struct = (fields: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(
  Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => new xdr.ScMapEntry({ key: sym(key), val })),
);

type State = 'Created' | 'Funded' | 'Delivered';
type Call = { method: string; args: unknown[]; contract: string };

async function setup(page: Page, state: State, expiresAt: number, failDecimals = false) {
  const calls: Call[] = [];
  const sends: Call[] = [];
  const unexpected: string[] = [];
  const decode = (encoded: string): Call => {
    const tx = new Transaction(encoded, Networks.FUTURENET);
    const op = tx.toEnvelope().v1().tx().operations()[0].body().invokeHostFunctionOp().hostFunction().invokeContract();
    return {
      method: op.functionName().toString(),
      args: op.args().map(scValToNative),
      contract: Address.fromScAddress(op.contractAddress()).toString(),
    };
  };
  const deal = struct({
    id: xdr.ScVal.scvBytes(dealId), buyer: addr(buyer), seller: addr(seller), token: addr(contract(3)),
    amount: nativeToScVal(10_000_000n, { type: 'i128' }),
    expires_at: nativeToScVal(BigInt(expiresAt), { type: 'u64' }),
    state: vec(sym(state)), court: addr(contract(2)),
    settled: xdr.ScVal.scvBool(false), split_bps: xdr.ScVal.scvVoid(),
  });

  await page.clock.setFixedTime(new Date(now * 1000));
  await page.addInitScript((address) => {
    localStorage.setItem('wallet-address', address);
    localStorage.setItem('wallet-connected', 'true');
  }, buyer);
  // Only local Vite GETs are allowed through; every RPC/account response is local.
  // The fixture also blocks WebSockets and supplies a context-level network guard.
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === 'http://127.0.0.1:5198' && req.method() === 'GET') {
      await route.continue();
      return;
    }
    if (url.origin === 'https://horizon.invalid' && req.method() === 'GET' && url.pathname === `/accounts/${buyer}`) {
      await route.fulfill({ json: { account_id: buyer, sequence: '123' } });
      return;
    }
    if (url.origin === 'https://rpc.invalid' && req.method() === 'POST') {
      try {
        const body = req.postDataJSON();
        let result: unknown;
        if (body.method === 'getHealth') {
          result = { status: 'healthy', latestLedger: 100, oldestLedger: 1, ledgerRetentionWindow: 99 };
        } else if (body.method === 'getLatestLedger') {
          result = {
            sequence: 100, hash: '00'.repeat(32), closeTime: String(now),
            headerXdr: Buffer.alloc(324).toString('base64'),
            metadataXdr: Buffer.alloc(412).toString('base64'),
          };
        } else if (body.method === 'getEvents') {
          result = {
            latestLedger: 100,
            events: [{
              id: '1', type: 'contract', ledger: 99, contractId: contract(1),
              topic: [sym('DealCreated').toXDR('base64')],
              value: vec(addr(buyer), addr(seller), xdr.ScVal.scvBytes(dealId)).toXDR('base64'),
            }],
          };
        } else if (body.method === 'simulateTransaction') {
          const call = decode(body.params.transaction);
          calls.push(call);
          const configurationGetters = ['get_fee_bps', 'is_paused', 'is_wiring_locked', 'get_allowed_token_count'];
          if (!['get_deal', 'expire', 'decimals', ...configurationGetters].includes(call.method)) {
            throw new Error(`unexpected contract method ${call.method}`);
          }
          if (configurationGetters.includes(call.method) && (call.contract !== contract(1) || call.args.length !== 0)) {
            throw new Error(`invalid ${call.method} call`);
          }
          if (call.method === 'decimals' && (call.contract !== contract(3) || call.args.length !== 0)) throw new Error('invalid decimals call');
          if (call.method === 'decimals' && failDecimals) {
            await route.fulfill({ json: { jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'RPC indisponível' } } });
            return;
          }
          const configurationValues: Record<string, xdr.ScVal> = {
            get_fee_bps: xdr.ScVal.scvU32(100),
            is_paused: xdr.ScVal.scvBool(false),
            is_wiring_locked: xdr.ScVal.scvBool(true),
            get_allowed_token_count: xdr.ScVal.scvU32(1),
          };
          const value = call.method === 'get_deal'
            ? deal
            : call.method === 'decimals'
              ? xdr.ScVal.scvU32(7)
              : configurationValues[call.method] ?? xdr.ScVal.scvVoid();
          result = {
            latestLedger: 100, minResourceFee: '100', cost: { cpuInsns: '0', memBytes: '0' },
            transactionData: new SorobanDataBuilder().build().toXDR('base64'),
            results: [{ auth: [], xdr: value.toXDR('base64') }],
          };
        } else if (body.method === 'sendTransaction') {
          sends.push(decode(body.params.transaction));
          // A rejected submission must not be presented as an on-chain success.
          result = { status: 'ERROR', hash: '00'.repeat(32), latestLedger: 100 };
        } else {
          throw new Error(`unexpected RPC method ${body.method}`);
        }
        await route.fulfill({ json: { jsonrpc: '2.0', id: body.id, result } });
      } catch (error) {
        unexpected.push(`RPC: ${String(error)}`);
        await route.abort();
      }
      return;
    }
    unexpected.push(`${req.method()} ${url.origin}${url.pathname}`);
    await route.abort();
  });
  return { calls, sends, unexpected, allowDecimals: () => { failDecimals = false; } };
}

test('recupera decimais do card após falha do RPC sem enviar transação', async ({ page }) => {
  const mock = await setup(page, 'Created', now + 1, true);
  await page.goto('/');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('10000000 unidades mínimas')).toBeVisible();
  await expect(card.getByText(/Decimais indisponíveis:/)).toBeVisible();
  await expect(card.getByRole('button', { name: 'Financiar deal' })).toBeEnabled();
  const previousCalls = mock.calls.filter(call => call.method === 'decimals').length;
  mock.allowDecimals();
  await card.getByRole('button', { name: 'Consultar decimais novamente' }).click();
  await expect(card.getByText('1.0000000 (token do deal)')).toBeVisible();
  expect(mock.calls.filter(call => call.method === 'decimals')).toHaveLength(previousCalls + 1);
  expect(mock.sends).toEqual([]);
  expect(mock.unexpected).toEqual([]);
});

for (const [state, label] of [
  ['Created', 'Criado'],
  ['Funded', 'Financiado'],
  ['Delivered', 'Entregue'],
] as const) {
  test(`${state}: tenta expirar após o prazo e mostra a rejeição do RPC`, async ({ page }) => {
    const mock = await setup(page, state, now - 1);
    await page.goto('/');
    const card = page.getByTestId('deal-card');
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(card.getByText('1.0000000 (token do deal)')).toBeVisible();
    await expect(card.getByText('Expirado', { exact: true })).toBeVisible();
    await card.getByRole('button', { name: 'Expirar deal' }).click();
    await expect(card.getByRole('alert')).toContainText('Transaction submission ERROR');
    await expect.poll(() => mock.sends.length).toBe(1);
    expect(mock.sends).toEqual([{ method: 'expire', args: [dealId], contract: contract(1) }]);
    expect(mock.calls.filter(call => call.method === 'expire')).toEqual(mock.sends);
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    expect(mock.unexpected).toEqual([]);
  });

  test(`${state}: não oferece expiração antes do prazo`, async ({ page }) => {
    const mock = await setup(page, state, now + 1);
    await page.goto('/');
    const card = page.getByTestId('deal-card');
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Expirar deal' })).toHaveCount(0);
    await expect(card.getByText('Expirado', { exact: true })).toHaveCount(0);
    expect(mock.calls.filter(call => call.method === 'expire')).toEqual([]);
    expect(mock.sends).toEqual([]);
    expect(mock.unexpected).toEqual([]);
  });
}

import { expect, test, type Page } from '@playwright/test';
import { Address, Networks, SorobanDataBuilder, StrKey, Transaction, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';

const buyer = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C';
const seller = 'GA2N63HWQKYMKSSNWZUERS3SL5J2JR2BF7MVR6OXCKWCJSPACPPLZTAZ';
const contract = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n));
const dealId = Buffer.alloc(32, 7);
const now = 1_800_000_000;
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const addr = (s: string) => Address.fromString(s).toScVal();
const vec = (...v: xdr.ScVal[]) => xdr.ScVal.scvVec(v);
const u64 = (n: number) => nativeToScVal(BigInt(n), { type: 'u64' });
const struct = (fields: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(
  Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => new xdr.ScMapEntry({ key: sym(key), val })),
);

type Call = { method: string; args: unknown[]; contract: string };
type Scenario = {
  state: 'Created' | 'Funded' | 'Disputed';
  wallet: string;
  ledgerTime: number;
  deadline: number;
  evidenceEnd: number;
};

async function setup(page: Page, scenario: Scenario) {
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
  const deal = () => struct({
    id: xdr.ScVal.scvBytes(dealId), buyer: addr(buyer), seller: addr(seller), token: addr(contract(3)),
    amount: nativeToScVal(10_000_000n, { type: 'i128' }), expires_at: u64(now + 1000),
    state: vec(sym(scenario.state)), court: addr(contract(2)),
    settled: xdr.ScVal.scvBool(false), split_bps: xdr.ScVal.scvVoid(),
  });
  const caso = () => struct({
    deal_id: xdr.ScVal.scvBytes(dealId), buyer: addr(buyer), seller: addr(seller), arbiter: addr(buyer),
    amount: nativeToScVal(10_000_000n, { type: 'i128' }), evidence_window_end: u64(scenario.evidenceEnd),
    dispute_deadline: u64(scenario.deadline), status: vec(sym('Open')), split_bps: xdr.ScVal.scvVoid(),
  });

  await page.addInitScript((address) => {
    localStorage.setItem('wallet-address', address);
    localStorage.setItem('wallet-connected', 'true');
  }, scenario.wallet);
  // Fail closed: only the Vite origin may reach the network. Every other request
  // is fulfilled locally or aborted, including malformed and unknown RPC calls.
  await page.context().route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === 'http://127.0.0.1:5197' && req.method() === 'GET') {
      await route.continue();
      return;
    }
    if (url.origin === 'https://horizon.invalid' && req.method() === 'GET' && url.pathname === `/accounts/${scenario.wallet}`) {
      await route.fulfill({ json: { account_id: scenario.wallet, sequence: '123' } });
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
            sequence: 100, hash: '00'.repeat(32), closeTime: String(scenario.ledgerTime),
            // Minimal valid all-zero XDR; the app reads closeTime from the RPC response.
            headerXdr: Buffer.alloc(324).toString('base64'),
            metadataXdr: Buffer.alloc(412).toString('base64'),
          };
        } else if (body.method === 'getEvents') {
          const court = body.params.filters[0].contractIds[0] === contract(2);
          result = {
            latestLedger: 100,
            events: [{
              id: '1', type: 'contract', ledger: 99, contractId: court ? contract(2) : contract(1),
              topic: [sym(court ? 'CaseOpened' : 'DealCreated').toXDR('base64')],
              value: (court ? vec(u64(3), xdr.ScVal.scvBytes(dealId)) : vec(addr(buyer), addr(seller), xdr.ScVal.scvBytes(dealId))).toXDR('base64'),
            }],
          };
        } else if (body.method === 'simulateTransaction') {
          const call = decode(body.params.transaction);
          calls.push(call);
          const configurationGetters = [
            'get_fee_bps', 'is_paused', 'is_wiring_locked', 'get_allowed_token_count',
            'get_arbiters', 'get_evidence_window_secs', 'is_escrow_bound',
          ];
          if (configurationGetters.includes(call.method)) {
            const courtGetter = ['get_arbiters', 'get_evidence_window_secs', 'is_escrow_bound'].includes(call.method);
            if (call.contract !== contract(courtGetter ? 2 : 1) || call.args.length !== 0) {
              throw new Error(`invalid ${call.method} call`);
            }
          }
          if (!['get_deal', 'get_case', 'cancel', 'expire_dispute', 'submit_evidence', 'rule', 'dispute', 'decimals', ...configurationGetters].includes(call.method)) {
            throw new Error(`unexpected contract method ${call.method}`);
          }
          if (call.method === 'decimals' && (call.contract !== contract(3) || call.args.length !== 0)) throw new Error('invalid decimals call');
          const configurationValues: Record<string, xdr.ScVal> = {
            get_fee_bps: xdr.ScVal.scvU32(100),
            is_paused: xdr.ScVal.scvBool(false),
            is_wiring_locked: xdr.ScVal.scvBool(true),
            get_allowed_token_count: xdr.ScVal.scvU32(1),
            get_arbiters: vec(addr(buyer)),
            get_evidence_window_secs: u64(3600),
            is_escrow_bound: xdr.ScVal.scvBool(true),
          };
          const value = configurationGetters.includes(call.method)
            ? configurationValues[call.method]
            : call.method === 'get_deal'
              ? deal()
              : call.method === 'get_case'
                ? caso()
                : call.method === 'decimals'
                  ? xdr.ScVal.scvU32(7)
                  : xdr.ScVal.scvVoid();
          result = {
            latestLedger: 100, minResourceFee: '100', cost: { cpuInsns: '0', memBytes: '0' },
            transactionData: new SorobanDataBuilder().build().toXDR('base64'),
            results: [{ auth: [], xdr: value.toXDR('base64') }],
          };
        } else if (body.method === 'sendTransaction') {
          sends.push(decode(body.params.transaction));
          // Deliberately reject, rather than invent a confirmed on-chain outcome.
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
  return { calls, sends, unexpected };
}

const initial = (state: Scenario['state']): Scenario => ({
  state, wallet: buyer, ledgerTime: now, evidenceEnd: now - 100, deadline: now - 1,
});

test('comprador tenta cancelar deal criado e vê a rejeição do RPC', async ({ page }) => {
  const mock = await setup(page, initial('Created'));
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('Criado', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Cancelar deal' }).click();
  await expect(card.getByRole('alert')).toContainText('Transaction submission ERROR');
  await expect.poll(() => mock.sends.length).toBe(1);
  expect(mock.sends[0]).toEqual({ method: 'cancel', args: [dealId], contract: contract(1) });
  expect(mock.calls.filter(c => c.method === 'cancel')).toHaveLength(1);
  expect(mock.unexpected).toEqual([]);
});

test('vendedor não pode cancelar deal criado', async ({ page }) => {
  const scenario = initial('Created');
  scenario.wallet = seller;
  const mock = await setup(page, scenario);
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('Criado', { exact: true })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Cancelar deal' })).toHaveCount(0);
  expect(mock.sends).toEqual([]);
  expect(mock.unexpected).toEqual([]);
});

test('expiração consulta caso e ledger novamente e apresenta rejeição de envio', async ({ page }) => {
  const mock = await setup(page, initial('Disputed'));
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  await page.getByRole('button', { name: 'Ver disputa' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Expirar disputa' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Transaction submission ERROR');
  expect(mock.sends).toEqual([{ method: 'expire_dispute', args: [3n], contract: contract(2) }]);
  expect(mock.calls.filter(c => c.method === 'get_case').length).toBeGreaterThanOrEqual(2);
  expect(mock.unexpected).toEqual([]);
});

test('não envia expiração quando o ledger reconsultado ainda está no prazo', async ({ page }) => {
  const scenario = initial('Disputed');
  const mock = await setup(page, scenario);
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  await page.getByRole('button', { name: 'Ver disputa' }).click();
  const dialog = page.getByRole('dialog');
  const button = dialog.getByRole('button', { name: 'Expirar disputa' });
  await expect(button).toBeVisible();
  scenario.ledgerTime = scenario.deadline;
  await button.click();
  await expect(dialog.getByRole('alert')).toContainText('Ação indisponível');
  await expect(button).toHaveCount(0);
  expect(mock.sends).toEqual([]);
  expect(mock.calls.filter(c => c.method === 'expire_dispute')).toHaveLength(0);
  expect(mock.unexpected).toEqual([]);
});

test('comprador tenta enviar evidência com ID, endereço e hash corretos e vê a rejeição', async ({ page }) => {
  const scenario = initial('Disputed');
  scenario.evidenceEnd = now + 10;
  scenario.deadline = now + 100;
  const mock = await setup(page, scenario);
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  await page.getByRole('button', { name: 'Ver disputa' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Hash da evidência').fill('ab'.repeat(32));
  await dialog.getByRole('button', { name: 'Enviar evidência' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Transaction submission ERROR');
  expect(mock.sends).toEqual([{
    method: 'submit_evidence', args: [3n, buyer, Buffer.alloc(32, 0xab)], contract: contract(2),
  }]);
  expect(mock.unexpected).toEqual([]);
});

test('árbitro tenta decidir no prazo com divisão escolhida e vê a rejeição', async ({ page }) => {
  const scenario = initial('Disputed');
  scenario.deadline = now + 100;
  const mock = await setup(page, scenario);
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  await page.getByRole('button', { name: 'Ver disputa' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('slider').fill('2500');
  await dialog.getByRole('button', { name: 'Enviar decisão' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Transaction submission ERROR');
  expect(mock.sends).toEqual([{ method: 'rule', args: [3n, 2500], contract: contract(2) }]);
  expect(mock.unexpected).toEqual([]);
});

test('comprador tenta abrir disputa de deal financiado', async ({ page }) => {
  const mock = await setup(page, initial('Funded'));
  await page.goto('http://127.0.0.1:5197/?e2e=true');
  const card = page.getByTestId('deal-card');
  await card.getByRole('button', { name: 'Abrir disputa' }).click();
  await expect(card.getByRole('alert')).toContainText('Transaction submission ERROR');
  expect(mock.sends).toEqual([{ method: 'dispute', args: [dealId], contract: contract(1) }]);
  expect(mock.unexpected).toEqual([]);
});

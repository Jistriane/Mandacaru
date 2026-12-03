import { Address, Networks, SorobanDataBuilder, StrKey, Transaction, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const buyer = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C';
const seller = 'GA2N63HWQKYMKSSNWZUERS3SL5J2JR2BF7MVR6OXCKWCJSPACPPLZTAZ';
const escrow = StrKey.encodeContract(Buffer.alloc(32, 1));
const court = StrKey.encodeContract(Buffer.alloc(32, 2));
const token = StrKey.encodeContract(Buffer.alloc(32, 3));
const dealId = Buffer.alloc(32, 7);
const sym = (value: string) => xdr.ScVal.scvSymbol(value);
const address = (value: string) => Address.fromString(value).toScVal();
const vec = (...values: xdr.ScVal[]) => xdr.ScVal.scvVec(values);
const contractCall = (encoded: string) => {
  const transaction = new Transaction(encoded, Networks.FUTURENET);
  const operation = transaction.toEnvelope().v1().tx().operations()[0]
    .body().invokeHostFunctionOp().hostFunction().invokeContract();
  return {
    method: operation.functionName().toString(),
    args: operation.args().map(scValToNative),
    contract: Address.fromScAddress(operation.contractAddress()).toString(),
  };
};

type DealState = 'Created' | 'Funded' | 'Delivered' | 'Released';
type ContractCall = ReturnType<typeof contractCall>;

async function setupMocks(page: Page, initialState: DealState, wallet: string) {
  let state = initialState;
  let pendingState: DealState | null = null;
  const calls: ContractCall[] = [];
  const sends: ContractCall[] = [];
  const unexpected: string[] = [];
  const nextState: Partial<Record<string, DealState>> = {
    fund: 'Funded',
    mark_delivered: 'Delivered',
    release: 'Released',
  };

  const dealValue = () => xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: sym('id'), val: xdr.ScVal.scvBytes(dealId) }),
    new xdr.ScMapEntry({ key: sym('buyer'), val: address(buyer) }),
    new xdr.ScMapEntry({ key: sym('seller'), val: address(seller) }),
    new xdr.ScMapEntry({ key: sym('token'), val: address(token) }),
    new xdr.ScMapEntry({ key: sym('amount'), val: nativeToScVal(10_000_000n, { type: 'i128' }) }),
    new xdr.ScMapEntry({ key: sym('expires_at'), val: nativeToScVal(BigInt(Math.floor(Date.now() / 1000) + 86_400), { type: 'u64' }) }),
    new xdr.ScMapEntry({ key: sym('state'), val: vec(sym(state)) }),
    new xdr.ScMapEntry({ key: sym('court'), val: address(court) }),
    new xdr.ScMapEntry({ key: sym('settled'), val: xdr.ScVal.scvBool(state === 'Released') }),
    new xdr.ScMapEntry({ key: sym('split_bps'), val: nativeToScVal(5_000, { type: 'u32' }) }),
  ]);

  await page.addInitScript((walletAddress) => {
    localStorage.setItem('wallet-address', walletAddress);
    localStorage.setItem('wallet-connected', 'true');
  }, wallet);

  await page.context().route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'http://127.0.0.1:5198' && request.method() === 'GET') {
      await route.continue();
      return;
    }

    if (url.origin === 'https://horizon.invalid' && request.method() === 'GET' && url.pathname === `/accounts/${wallet}`) {
      await route.fulfill({ json: { account_id: wallet, sequence: '123' } });
      return;
    }

    if (url.origin !== 'https://rpc.invalid' || request.method() !== 'POST') {
      unexpected.push(`${request.method()} ${url.origin}${url.pathname}`);
      await route.abort();
      return;
    }

    try {
      const body = request.postDataJSON();
      let result: unknown;

      switch (body.method) {
        case 'getHealth':
          result = { status: 'healthy', latestLedger: 100, oldestLedger: 1, ledgerRetentionWindow: 99 };
          break;
        case 'getLatestLedger':
          result = {
            sequence: 100,
            hash: '00'.repeat(32),
            closeTime: String(Math.floor(Date.now() / 1000)),
            headerXdr: Buffer.alloc(324).toString('base64'),
            metadataXdr: Buffer.alloc(412).toString('base64'),
          };
          break;
        case 'getEvents':
          result = {
            latestLedger: 100,
            events: [{
              id: '1',
              type: 'contract',
              ledger: 99,
              contractId: escrow,
              topic: [sym('DealCreated').toXDR('base64')],
              value: vec(address(buyer), address(seller), xdr.ScVal.scvBytes(dealId)).toXDR('base64'),
            }],
          };
          break;
        case 'simulateTransaction': {
          const call = contractCall(body.params.transaction);
          calls.push(call);
          let retval: xdr.ScVal;
          const configurationGetter = ['get_fee_bps', 'is_paused', 'is_wiring_locked', 'get_allowed_token_count'].includes(call.method);
          if (configurationGetter && (call.contract !== escrow || call.args.length !== 0)) {
            throw new Error(`invalid ${call.method} call`);
          }
          if (call.method === 'get_fee_bps') {
            retval = xdr.ScVal.scvU32(100);
          } else if (call.method === 'is_paused') {
            retval = xdr.ScVal.scvBool(false);
          } else if (call.method === 'is_wiring_locked') {
            retval = xdr.ScVal.scvBool(true);
          } else if (call.method === 'get_allowed_token_count') {
            retval = xdr.ScVal.scvU32(1);
          } else if (call.method === 'get_deal' && call.contract === escrow) {
            retval = dealValue();
          } else if (call.method === 'decimals' && call.contract === token) {
            retval = xdr.ScVal.scvU32(7);
          } else if (call.method === 'fund' && call.contract === escrow && state === 'Created') {
            retval = xdr.ScVal.scvVoid();
          } else if (call.method === 'mark_delivered' && call.contract === escrow && state === 'Funded') {
            retval = xdr.ScVal.scvVoid();
          } else if (call.method === 'release' && call.contract === escrow && state === 'Delivered') {
            retval = xdr.ScVal.scvVoid();
          } else {
            throw new Error(`unexpected contract call ${call.contract}.${call.method} in ${state}`);
          }
          result = {
            latestLedger: 100,
            minResourceFee: '100',
            cost: { cpuInsns: '0', memBytes: '0' },
            transactionData: new SorobanDataBuilder().build().toXDR('base64'),
            results: [{ auth: [], xdr: retval.toXDR('base64') }],
          };
          break;
        }
        case 'sendTransaction': {
          const call = contractCall(body.params.transaction);
          sends.push(call);
          pendingState = nextState[call.method] ?? null;
          if (call.contract !== escrow || !pendingState) throw new Error(`unexpected submitted call ${call.contract}.${call.method}`);
          result = {
            status: 'PENDING',
            hash: 'ab'.repeat(32),
            latestLedger: 100,
            errorResultXdr: null,
            diagnosticEventsXdr: null,
          };
          break;
        }
        case 'getTransaction':
          if (pendingState) state = pendingState;
          pendingState = null;
          result = {
            status: 'SUCCESS',
            hash: 'ab'.repeat(32),
            ledger: 100,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            feeCharged: '100',
            envelopeXdr: '',
            resultXdr: '',
            resultMetaXdr: '',
          };
          break;
        default:
          throw new Error(`unexpected RPC method ${body.method}`);
      }

      await route.fulfill({ json: { jsonrpc: '2.0', id: body.id, result } });
    } catch (error) {
      unexpected.push(`RPC: ${String(error)}`);
      await route.abort();
    }
  });

  return { calls, sends, unexpected };
}

test('mock RPC aborta requisições não reconhecidas', async ({ page }) => {
  await setupMocks(page, 'Created', buyer);
  await page.goto('/?e2e=true');

  const results = await page.evaluate(async () => {
    const attempt = async (init?: RequestInit) => {
      try {
        await fetch('https://rpc.invalid/', { ...init, mode: 'no-cors' });
        return 'fulfilled';
      } catch {
        return 'aborted';
      }
    };
    return [
      await attempt(),
      await attempt({ method: 'POST', body: 'invalid json' }),
      await attempt({ method: 'POST', body: JSON.stringify({ method: 'unknown', id: 1 }) }),
      await attempt({ method: 'POST', body: JSON.stringify({ method: 'getHealth', id: 1 }) }),
    ];
  });

  expect(results).toEqual(['aborted', 'aborted', 'aborted', 'fulfilled']);
});

test('comprador financia deal criado e a interface reflete a confirmação mockada', async ({ page }) => {
  const mock = await setupMocks(page, 'Created', buyer);
  await page.goto('/?e2e=true');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('Criado', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Financiar deal' }).click();
  await expect(card.getByText('Financiado', { exact: true })).toBeVisible();
  await expect.poll(() => mock.sends.length).toBe(1);
  expect(mock.sends[0]).toMatchObject({ method: 'fund', contract: escrow });
  expect(mock.unexpected).toEqual([]);
});

test('vendedor registra entrega do deal financiado e a interface reflete a confirmação mockada', async ({ page }) => {
  const mock = await setupMocks(page, 'Funded', seller);
  await page.goto('/?e2e=true');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('Financiado', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Marcar como entregue' }).click();
  await expect(card.getByText('Entregue', { exact: true })).toBeVisible();
  await expect.poll(() => mock.sends.length).toBe(1);
  expect(mock.sends[0]).toMatchObject({ method: 'mark_delivered', contract: escrow });
  expect(mock.unexpected).toEqual([]);
});

test('comprador libera fundos de um deal entregue e a interface reflete a confirmação mockada', async ({ page }) => {
  const mock = await setupMocks(page, 'Delivered', buyer);
  await page.goto('/?e2e=true');
  const card = page.getByTestId('deal-card');
  await expect(card.getByText('Entregue', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Liberar fundos' }).click();
  await expect(card.getByText('Liberado', { exact: true })).toBeVisible();
  await expect.poll(() => mock.sends.length).toBe(1);
  expect(mock.sends[0]).toMatchObject({ method: 'release', contract: escrow });
  expect(mock.unexpected).toEqual([]);
});

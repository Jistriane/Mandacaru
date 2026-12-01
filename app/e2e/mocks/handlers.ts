// MSW handlers for E2E tests - Mocking Soroban RPC and Horizon
import { http, HttpResponse, delay } from 'msw';

// Mock contract IDs for testing
export const MOCK_CONTRACT_IDS = {
  escrow_core: 'CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  arbiter_court: 'CYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY',
  receipt_token: 'CZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ',
  reputation: 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
};

// Mock addresses
export const MOCK_BUYER = 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
export const MOCK_SELLER = 'GYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYYY';
export const MOCK_TOKEN = 'GZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ';

// Mock deal IDs
export const MOCK_DEAL_ID_1 = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
export const MOCK_DEAL_ID_2 = '0x0223456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

// Helper to create a successful simulateTransaction response
function createSimulateSuccess(retval: unknown) {
  return {
    result: {
      retval,
      auth: [],
      cost: '100000',
    },
    latestLedger: 123456,
    latestLedgerCloseTime: Date.now(),
  };
}

// Helper to create a successful sendTransaction response
function createSendSuccess(hash: string) {
  return {
    status: 'PENDING',
    hash,
    latestLedger: 123456,
    errorResultXdr: null,
    diagnosticEventsXdr: null,
  };
}

// Helper to create a successful getTransaction response
function createGetTransactionSuccess(status: 'SUCCESS' | 'FAILED' = 'SUCCESS') {
  return {
    status,
    hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    ledger: 123456,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    feeCharged: '100',
    envelopeXdr: '',
    resultXdr: '',
    resultMetaXdr: '',
  };
}

// RPC endpoint handlers
export const rpcHandlers = [
  // simulateTransaction
  http.post('https://rpc-futurenet.stellar.org', async ({ request }) => {
    const body = await request.json();
    const method = body.method;

    // Small delay to simulate network
    await delay(10);

    switch (method) {
      case 'simulateTransaction': {
        const params = body.params;
        const txXdr = params[0];

        // Parse the XDR to determine what contract call this is
        // For simplicity, we'll check if it contains certain method names
        // In a real scenario, you'd parse the XDR properly

        if (txXdr.includes('create_deal')) {
          // Return a mock deal ID (32 bytes)
          const dealIdBytes = Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex');
          return HttpResponse.json(createSimulateSuccess({
            bytes: Array.from(dealIdBytes),
          }));
        }

        if (txXdr.includes('get_deal')) {
          // Return mock deal data
          return HttpResponse.json(createSimulateSuccess({
            vec: [
              // deal id (bytes32)
              { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
              // buyer
              { address: MOCK_BUYER },
              // seller
              { address: MOCK_SELLER },
              // token
              { address: MOCK_TOKEN },
              // amount (i128)
              { i128: '10000000' },
              // expires_at (u64)
              { u64: String(Math.floor(Date.now() / 1000) + 86400) }, // +1 day
              // state (enum: Funded)
              { sym: 'Funded' },
              // court
              { address: MOCK_CONTRACT_IDS.arbiter_court },
              // settled (bool)
              { bool: false },
              // split_bps (option<u32>)
              { u32: 5000 },
            ],
          }));
        }

        if (txXdr.includes('balance')) {
          return HttpResponse.json(createSimulateSuccess({ i128: '5000000' }));
        }

        if (txXdr.includes('total_supply')) {
          return HttpResponse.json(createSimulateSuccess({ i128: '10000000' }));
        }

        if (txXdr.includes('get')) { // reputation get
          return HttpResponse.json(createSimulateSuccess({
            vec: [
              { u32: '5' },  // completed
              { u32: '1' },  // disputed
              { u32: '3' },  // won
              { u32: '2' },  // lost
            ],
          }));
        }

        if (txXdr.includes('get_case')) {
          return HttpResponse.json(createSimulateSuccess({
            vec: [
              // deal_id
              { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
              // buyer
              { address: MOCK_BUYER },
              // seller
              { address: MOCK_SELLER },
              // amount
              { i128: '10000000' },
              // arbiter
              { address: MOCK_BUYER },
              // evidence_window_end
              { u64: String(Math.floor(Date.now() / 1000) + 86400) },
              // status (0 = Open)
              { u32: '0' },
              // split_bps (option)
              { u32: '5000' },
            ],
          }));
        }

        // Default success for any other simulation
        return HttpResponse.json(createSimulateSuccess({ void: true }));
      }

      case 'sendTransaction': {
        return HttpResponse.json(createSendSuccess('abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'));
      }

      case 'getTransaction': {
        return HttpResponse.json(createGetTransactionSuccess('SUCCESS'));
      }

      case 'getEvents': {
        // Return mock DealCreated events
        return HttpResponse.json({
          events: [
            {
              id: 'event-1',
              type: 'contract',
              ledger: 123456,
              contractId: MOCK_CONTRACT_IDS.escrow_core,
              topic: [
                { sym: 'DealCreated' },
              ],
              value: {
                vec: [
                  { address: MOCK_BUYER },
                  { address: MOCK_SELLER },
                  { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
                ],
              },
            },
            {
              id: 'event-2',
              type: 'contract',
              ledger: 123457,
              contractId: MOCK_CONTRACT_IDS.escrow_core,
              topic: [
                { sym: 'DealCreated' },
              ],
              value: {
                vec: [
                  { address: MOCK_SELLER },
                  { address: MOCK_BUYER },
                  { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_2.replace('0x', ''), 'hex')) },
                ],
              },
            },
          ],
          latestLedger: 123458,
        });
      }

      case 'getLatestLedger': {
        return HttpResponse.json({
          sequence: 123458,
          hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
          closeTime: Date.now(),
        });
      }

      default: {
        // Log unhandled methods for debugging
        console.log('Unhandled RPC method:', method);
        return HttpResponse.json({ error: 'Method not mocked', method }, { status: 404 });
      }
    }
  }),

  // Horizon endpoints for account loading
  http.get('https://horizon-futurenet.stellar.org/accounts/:address', ({ params }) => {
    const address = params.address as string;
    return HttpResponse.json({
      id: address,
      account_id: address,
      sequence: '1234567890',
      subentry_count: 0,
      thresholds: {
        low_threshold: 0,
        med_threshold: 0,
        high_threshold: 0,
      },
      flags: {
        auth_required: false,
        auth_revocable: false,
      },
      balances: [
        {
          balance: '10000000.0000000',
          buying_liquidity: '0.0000000',
          selling_liquidity: '0.0000000',
          asset_type: 'native',
        },
      ],
      signers: [
        {
          weight: 1,
          key: address,
          type: 'ed25519_public_key',
        },
      ],
      data: {},
      paging_token: '',
    });
  }),

  // Horizon transaction submission (if needed)
  http.post('https://horizon-futurenet.stellar.org/transactions', () => {
    return HttpResponse.json({
      hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      ledger: 123456,
      created_at: new Date().toISOString(),
      source_account: MOCK_BUYER,
      source_account_sequence: '1234567890',
      fee_charged: 100,
      operation_count: 1,
      envelope_xdr: '',
      result_xdr: '',
      result_meta_xdr: '',
      fee_meta_xdr: '',
      memo: null,
      signatures: [],
      valid_after: '1970-01-01T00:00:00Z',
      valid_before: '2030-01-01T00:00:00Z',
    });
  }),
];

// Handler for expired deal scenario
export const expiredDealHandlers = [
  http.post('https://rpc-futurenet.stellar.org', async ({ request }) => {
    const body = await request.json();
    const method = body.method;

    await delay(10);

    if (method === 'simulateTransaction') {
      const params = body.params;
      const txXdr = params[0];

      if (txXdr.includes('get_deal')) {
        // Return expired deal (Created state, past expiry)
        return HttpResponse.json(createSimulateSuccess({
          vec: [
            { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
            { address: MOCK_BUYER },
            { address: MOCK_SELLER },
            { address: MOCK_TOKEN },
            { i128: '10000000' },
            { u64: String(Math.floor(Date.now() / 1000) - 86400) }, // -1 day (expired)
            { sym: 'Created' }, // Still in Created state
            { address: MOCK_CONTRACT_IDS.arbiter_court },
            { bool: false },
            { u32: 5000 },
          ],
        }));
      }

      if (txXdr.includes('create_deal')) {
        const dealIdBytes = Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex');
        return HttpResponse.json(createSimulateSuccess({
          bytes: Array.from(dealIdBytes),
        }));
      }
    }

    if (method === 'sendTransaction') {
      return HttpResponse.json(createSendSuccess('abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'));
    }

    if (method === 'getTransaction') {
      return HttpResponse.json(createGetTransactionSuccess('SUCCESS'));
    }

    if (method === 'getEvents') {
      return HttpResponse.json({
        events: [],
        latestLedger: 123458,
      });
    }

    return HttpResponse.json({ error: 'Method not mocked' }, { status: 404 });
  }),

  http.get('https://horizon-futurenet.stellar.org/accounts/:address', ({ params }) => {
    const address = params.address as string;
    return HttpResponse.json({
      id: address,
      account_id: address,
      sequence: '1234567890',
      subentry_count: 0,
      thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
      flags: { auth_required: false, auth_revocable: false },
      balances: [{ balance: '10000000.0000000', buying_liquidity: '0.0000000', selling_liquidity: '0.0000000', asset_type: 'native' }],
      signers: [{ weight: 1, key: address, type: 'ed25519_public_key' }],
      data: {},
      paging_token: '',
    });
  }),
];

// Handler for dispute flow scenario
export const disputeFlowHandlers = [
  http.post('https://rpc-futurenet.stellar.org', async ({ request }) => {
    const body = await request.json();
    const method = body.method;

    await delay(10);

    if (method === 'simulateTransaction') {
      const params = body.params;
      const txXdr = params[0];

      if (txXdr.includes('get_deal')) {
        // Return disputed deal
        return HttpResponse.json(createSimulateSuccess({
          vec: [
            { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
            { address: MOCK_BUYER },
            { address: MOCK_SELLER },
            { address: MOCK_TOKEN },
            { i128: '10000000' },
            { u64: String(Math.floor(Date.now() / 1000) + 86400) },
            { sym: 'Disputed' },
            { address: MOCK_CONTRACT_IDS.arbiter_court },
            { bool: false },
            { u32: 5000 },
          ],
        }));
      }

      if (txXdr.includes('get_case')) {
        return HttpResponse.json(createSimulateSuccess({
          vec: [
            { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
            { address: MOCK_BUYER },
            { address: MOCK_SELLER },
            { i128: '10000000' },
            { address: MOCK_BUYER }, // arbiter
            { u64: String(Math.floor(Date.now() / 1000) + 86400) },
            { u32: '0' }, // Open
            { u32: '5000' },
          ],
        }));
      }

      if (txXdr.includes('create_deal')) {
        const dealIdBytes = Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex');
        return HttpResponse.json(createSimulateSuccess({
          bytes: Array.from(dealIdBytes),
        }));
      }

      if (txXdr.includes('balance')) {
        return HttpResponse.json(createSimulateSuccess({ i128: '5000000' }));
      }

      if (txXdr.includes('total_supply')) {
        return HttpResponse.json(createSimulateSuccess({ i128: '10000000' }));
      }

      if (txXdr.includes('get')) {
        return HttpResponse.json(createSimulateSuccess({
          vec: [{ u32: '5' }, { u32: '1' }, { u32: '3' }, { u32: '2' }],
        }));
      }
    }

    if (method === 'sendTransaction') {
      return HttpResponse.json(createSendSuccess('abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'));
    }

    if (method === 'getTransaction') {
      return HttpResponse.json(createGetTransactionSuccess('SUCCESS'));
    }

    if (method === 'getEvents') {
      return HttpResponse.json({
        events: [
          {
            id: 'event-1',
            type: 'contract',
            ledger: 123456,
            contractId: MOCK_CONTRACT_IDS.escrow_core,
            topic: [{ sym: 'DealCreated' }],
            value: {
              vec: [
                { address: MOCK_BUYER },
                { address: MOCK_SELLER },
                { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
              ],
            },
          },
          {
            id: 'event-2',
            type: 'contract',
            ledger: 123457,
            contractId: MOCK_CONTRACT_IDS.arbiter_court,
            topic: [{ sym: 'CaseOpened' }],
            value: {
              vec: [
                { u64: '1' },
                { bytes: Array.from(Buffer.from(MOCK_DEAL_ID_1.replace('0x', ''), 'hex')) },
                { address: MOCK_BUYER },
                { address: MOCK_SELLER },
              ],
            },
          },
        ],
        latestLedger: 123458,
      });
    }

    return HttpResponse.json({ error: 'Method not mocked' }, { status: 404 });
  }),

  http.get('https://horizon-futurenet.stellar.org/accounts/:address', ({ params }) => {
    const address = params.address as string;
    return HttpResponse.json({
      id: address,
      account_id: address,
      sequence: '1234567890',
      subentry_count: 0,
      thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
      flags: { auth_required: false, auth_revocable: false },
      balances: [{ balance: '10000000.0000000', buying_liquidity: '0.0000000', selling_liquidity: '0.0000000', asset_type: 'native' }],
      signers: [{ weight: 1, key: address, type: 'ed25519_public_key' }],
      data: {},
      paging_token: '',
    });
  }),
];
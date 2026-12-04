import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Address, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

const mocks = vi.hoisted(() => ({
  simulate: vi.fn(),
  submit: vi.fn(),
  getEvents: vi.fn(),
  getHealth: vi.fn(),
}));

vi.mock('./stellar', async () => {
  const { Api } = await import('@stellar/stellar-sdk/rpc');
  return {
    simulateTransaction: mocks.simulate,
    signAndSubmitHelper: mocks.submit,
    getRpc: () => ({ getEvents: mocks.getEvents, getHealth: mocks.getHealth }),
    SorobanRpcApi: Api,
  };
});

const account = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C';
const contractId = 'CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT';
const id = 'ab'.repeat(32);
const addr = (s: string) => new Address(s).toScVal();
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const vec = (...items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
const ok = (retval: xdr.ScVal) => ({ _parsed: true, result: { retval, auth: [] } });
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => new xdr.ScMapEntry({ key: sym(key), val })));

describe('contract flows with real SDK XDR', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { setContractAddresses } = await import('./contracts');
    setContractAddresses({ escrow_core: contractId, arbiter_court: contractId, receipt_token: contractId, reputation: contractId });
  });

  it('uses the confirmed create return value, never a speculative simulation ID', async () => {
    const { createDeal } = await import('./contracts');
    mocks.submit.mockResolvedValue({ txHash: 'hash', returnValue: nativeToScVal(Buffer.from(id, 'hex'), { type: 'bytes' }) });
    expect(await createDeal(account, account, contractId, '100', 1000, vi.fn(), account)).toBe(`0x${id}`);
    expect(mocks.simulate).not.toHaveBeenCalled();
    mocks.submit.mockResolvedValue({ txHash: 'hash' });
    await expect(createDeal(account, account, contractId, '100', 1000, vi.fn(), account)).rejects.toThrow('hash');
  });

  it('decodes actual enum vectors and option values without silently inventing states', async () => {
    const { getDeal } = await import('./contracts');
    const fields = {
      id: nativeToScVal(Buffer.from(id, 'hex'), { type: 'bytes' }),
      buyer: addr(account), seller: addr(account), token: addr(contractId),
      amount: nativeToScVal(42n, { type: 'i128' }), expires_at: nativeToScVal(100n, { type: 'u64' }),
      court: xdr.ScVal.scvVoid(), settled: xdr.ScVal.scvBool(false),
      split_bps: xdr.ScVal.scvVoid(), state: vec(sym('Funded')),
    };
    mocks.simulate.mockResolvedValue(ok(struct(fields)));
    expect(await getDeal(id)).toMatchObject({ state: { Funded: null }, split_bps: null, amount: '42' });
    mocks.simulate.mockResolvedValue(ok(struct({ ...fields, split_bps: nativeToScVal(0, { type: 'u32' }), state: vec(sym('Resolved')) })));
    expect(await getDeal(id)).toMatchObject({ state: { Resolved: null }, split_bps: 0 });
    mocks.simulate.mockResolvedValue(ok(struct({ ...fields, state: vec(sym('Unknown')) })));
    await expect(getDeal(id)).rejects.toThrow('Invalid deal state');
    await expect(getDeal('deadbeef')).rejects.toThrow('32 bytes');
  });

  it('encodes submit_evidence with caller between case ID and hash', async () => {
    const { submitEvidence } = await import('./contracts');
    mocks.submit.mockResolvedValue({});
    await submitEvidence(3, id, vi.fn(), account);
    const builder = mocks.submit.mock.calls[0][0];
    const op = builder.operations[0];
    const args = op.body().invokeHostFunctionOp().hostFunction().invokeContract().args();
    const decodedArgs = args.map((arg: xdr.ScVal) => scValToNative(arg));
    expect(decodedArgs.slice(0, 2)).toEqual([3n, account]);
    expect(Array.from(decodedArgs[2])).toEqual(Array.from(Buffer.from(id, 'hex')));
    await expect(submitEvidence(Number.MAX_SAFE_INTEGER + 1, id, vi.fn(), account)).rejects.toThrow('safe non-negative');
  });

  it('encodes cancel and expire_dispute with their real single-argument interfaces', async () => {
    const { cancelDeal, expireDispute } = await import('./contracts');
    const signer = vi.fn();
    mocks.submit.mockResolvedValue({});
    await cancelDeal(id, signer, account);
    await expireDispute(0, signer, account);
    const calls = mocks.submit.mock.calls.map(([builder]) =>
      builder.operations[0].body().invokeHostFunctionOp().hostFunction().invokeContract());
    expect(calls.map(call => String(call.functionName()))).toEqual(['cancel', 'expire_dispute']);
    expect(calls.map(call => call.args().map((arg: xdr.ScVal) => {
      const value = scValToNative(arg);
      return typeof value === 'bigint' ? value : Array.from(value);
    }))).toEqual([[Array.from(Buffer.from(id, 'hex'))], [0n]]);
    expect(mocks.submit.mock.calls.map(([, address, sign]) => [address, sign])).toEqual([[account, signer], [account, signer]]);
    await expect(expireDispute(Number.MAX_SAFE_INTEGER + 1, signer, account)).rejects.toThrow('safe non-negative');
    mocks.submit.mockRejectedValueOnce(new Error('confirmation unknown'));
    await expect(cancelDeal(id, signer, account)).rejects.toThrow('confirmation unknown');
  });

  it('decodes case status and preserves zero split', async () => {
    const { getCase } = await import('./contracts');
    const fields = {
      deal_id: nativeToScVal(Buffer.from(id, 'hex'), { type: 'bytes' }),
      buyer: addr(account), seller: addr(account), arbiter: addr(account),
      amount: nativeToScVal(42n, { type: 'i128' }),
      evidence_window_end: nativeToScVal(100n, { type: 'u64' }),
      dispute_deadline: nativeToScVal(200n, { type: 'u64' }),
      status: vec(sym('Ruled')), split_bps: nativeToScVal(0, { type: 'u32' }),
    };
    mocks.simulate.mockResolvedValue(ok(struct(fields)));
    expect(await getCase(1)).toMatchObject({ deal_id: `0x${id}`, status: 'Ruled', split_bps: 0, dispute_deadline: '200' });
    mocks.simulate.mockResolvedValue(ok(struct({ ...fields, status: vec(sym('Unknown')) })));
    await expect(getCase(1)).rejects.toThrow('Invalid case status');
  });

  it('reads contract configuration without inventing values or coercing malformed XDR', async () => {
    const { getArbiterCourtConfiguration, getEscrowConfiguration } = await import('./contracts');
    mocks.simulate
      .mockResolvedValueOnce(ok(xdr.ScVal.scvU32(100)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvBool(false)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvBool(true)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvU32(1)));
    await expect(getEscrowConfiguration()).resolves.toEqual({
      feeBps: 100, paused: false, wiringLocked: true, allowedTokenCount: 1,
    });

    mocks.simulate
      .mockResolvedValueOnce(ok(vec(addr(account), addr(contractId))))
      .mockResolvedValueOnce(ok(nativeToScVal(3600n, { type: 'u64' })))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvBool(true)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvBool(true)));
    await expect(getArbiterCourtConfiguration()).resolves.toEqual({
      arbiters: [account, contractId], evidenceWindowSecs: 3600, wiringLocked: true, escrowBound: true,
    });

    mocks.simulate
      .mockResolvedValueOnce(ok(xdr.ScVal.scvU32(100)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvU32(0)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvBool(true)))
      .mockResolvedValueOnce(ok(xdr.ScVal.scvU32(1)));
    await expect(getEscrowConfiguration()).rejects.toThrow('Invalid paused');
  });

  it('invalidates cached lists after confirmed mutations and address changes', async () => {
    const { getDealsForUser, fundDeal, cancelDeal, expireDispute, setContractAddresses } = await import('./contracts');
    mocks.getHealth.mockResolvedValue({ oldestLedger: 100 });
    mocks.getEvents.mockResolvedValue({ events: [], cursor: '' });
    await getDealsForUser(account);
    await getDealsForUser(account);
    expect(mocks.getEvents).toHaveBeenCalledTimes(1);
    mocks.submit.mockResolvedValue({});
    await fundDeal(id, vi.fn(), account);
    await getDealsForUser(account);
    expect(mocks.getEvents).toHaveBeenCalledTimes(2);
    await cancelDeal(id, vi.fn(), account);
    await getDealsForUser(account);
    await expireDispute(0, vi.fn(), account);
    await getDealsForUser(account);
    expect(mocks.getEvents).toHaveBeenCalledTimes(4);
    setContractAddresses({ escrow_core: contractId, arbiter_court: contractId, receipt_token: contractId, reputation: contractId });
    await getDealsForUser(account);
    expect(mocks.getEvents).toHaveBeenCalledTimes(5);
    mocks.getEvents.mockRejectedValueOnce(new Error('unavailable'));
    setContractAddresses({ escrow_core: contractId, arbiter_court: contractId, receipt_token: contractId, reputation: contractId });
    await expect(getDealsForUser(account)).rejects.toThrow('unavailable');
  });

  it('propagates simulation errors rather than reporting zero or a missing deal', async () => {
    const { getDeal, getReceiptBalance, getReputation } = await import('./contracts');
    mocks.simulate.mockResolvedValue({ _parsed: true, error: 'RPC failure' });
    await expect(getDeal(id)).rejects.toThrow('RPC failure');
    await expect(getReceiptBalance(account)).rejects.toThrow('RPC failure');
    await expect(getReputation(account)).rejects.toThrow('RPC failure');
  });

  it('consulta decimals no contrato informado e valida XDR, restauração e limites', async () => {
    const { getTokenDecimals } = await import('./contracts');
    for (const decimals of [0, 6, 7, 18, 255]) {
      mocks.simulate.mockResolvedValueOnce(ok(xdr.ScVal.scvU32(decimals)));
      expect(await getTokenDecimals(contractId)).toBe(decimals);
    }
    const call = mocks.simulate.mock.calls[0][0].operations[0].body().invokeHostFunctionOp().hostFunction().invokeContract();
    expect(Address.fromScAddress(call.contractAddress()).toString()).toBe(contractId);
    expect(String(call.functionName())).toBe('decimals');
    expect(call.args()).toHaveLength(0);
    mocks.simulate.mockResolvedValueOnce(ok(xdr.ScVal.scvU32(4294967295)));
    await expect(getTokenDecimals(contractId)).rejects.toThrow('não suportados');
    mocks.simulate.mockResolvedValueOnce(ok(xdr.ScVal.scvI32(7)));
    await expect(getTokenDecimals(contractId)).rejects.toThrow('inválida');
    mocks.simulate.mockResolvedValueOnce({ _parsed: true });
    await expect(getTokenDecimals(contractId)).rejects.toThrow('no value');
    mocks.simulate.mockResolvedValueOnce({ _parsed: true, error: 'falha RPC' });
    await expect(getTokenDecimals(contractId)).rejects.toThrow('falha RPC');
    mocks.simulate.mockResolvedValueOnce({ _parsed: true, transactionData: {}, restorePreamble: { transactionData: {} } });
    await expect(getTokenDecimals(contractId)).rejects.toThrow('restoration');
    mocks.simulate.mockRejectedValueOnce(new Error('rede indisponível'));
    await expect(getTokenDecimals(contractId)).rejects.toThrow('rede indisponível');
  });

  it('paginates retained events and reads the case ID without precision loss', async () => {
    const { getCaseIdByDealId } = await import('./contracts');
    const event = (caseId: bigint, dealId: string) => ({
      type: 'contract', topic: [sym('CaseOpened')],
      value: vec(nativeToScVal(caseId, { type: 'u64' }), nativeToScVal(Buffer.from(dealId, 'hex'), { type: 'bytes' }), addr(account)),
    });
    mocks.getHealth.mockResolvedValue({ oldestLedger: 40000 });
    mocks.getEvents.mockResolvedValueOnce({ events: Array.from({ length: 200 }, () => event(1n, 'cd'.repeat(32))), cursor: 'next' })
      .mockResolvedValueOnce({ events: [event(7n, id)], cursor: 'last' });
    expect(await getCaseIdByDealId(`0x${id.toUpperCase()}`)).toBe(7);
    expect(mocks.getEvents.mock.calls[0][0]).toMatchObject({ startLedger: 40000 });
    expect(mocks.getEvents.mock.calls[1][0]).toMatchObject({ cursor: 'next' });
    mocks.getEvents.mockResolvedValueOnce({ events: [event(9007199254740992n, id)] });
    await expect(getCaseIdByDealId(id)).rejects.toThrow('safe integer');
  });
});

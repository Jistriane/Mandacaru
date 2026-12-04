import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Account, Contract, Transaction, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';

vi.mock('@stellar/stellar-sdk/rpc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@stellar/stellar-sdk/rpc')>();
  return { ...actual, assembleTransaction: vi.fn((tx) => ({ build: () => tx })) };
});

import { getHorizon, getRpc, signAndSubmitHelper } from './stellar';
import { NETWORK_PASSPHRASE } from './network';

const address = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C';
const contract = new Contract('CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT');
const tx = () => new TransactionBuilder(new Account(address, '0'), { fee: '100', networkPassphrase: NETWORK_PASSPHRASE })
  .addOperation(contract.call('version')).setTimeout(300);
const sign = vi.fn(async (signedTxXdr: string, _options?: { networkPassphrase?: string; accountToSign?: string }) => ({ signedTxXdr }));
const rpc = getRpc();
const horizon = getHorizon();

describe('transaction submission', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    sign.mockClear();
    vi.spyOn(horizon, 'loadAccount').mockResolvedValue(new Account(address, '123') as never);
    vi.spyOn(rpc, 'simulateTransaction').mockResolvedValue({ _parsed: true } as never);
    vi.spyOn(rpc, 'sendTransaction').mockRejectedValue(new Error('Unexpected send'));
    vi.spyOn(rpc, 'getTransaction').mockRejectedValue(new Error('Unexpected poll'));
  });

  it('signs the simulated transaction with the real sequence and waits for success', async () => {
    vi.spyOn(rpc, 'sendTransaction').mockResolvedValue({ status: 'PENDING', hash: 'abc' } as never);
    vi.spyOn(rpc, 'getTransaction').mockResolvedValue({ status: 'SUCCESS', txHash: 'abc', returnValue: xdr.ScVal.scvU32(7) } as never);
    const result = await signAndSubmitHelper(tx(), address, sign);
    expect(result.returnValue?.u32()).toBe(7);
    expect(sign.mock.calls[0][1]).toEqual({ accountToSign: address, networkPassphrase: NETWORK_PASSPHRASE });
    expect(rpc.getTransaction).toHaveBeenCalledWith('abc');
    expect((vi.mocked(rpc.simulateTransaction).mock.calls[0][0] as Transaction).sequence).toBe('124');
  });

  it.each(['ERROR', 'TRY_AGAIN_LATER'] as const)('rejects submission status %s', async (status) => {
    vi.spyOn(rpc, 'sendTransaction').mockResolvedValue({ status, hash: 'abc' } as never);
    await expect(signAndSubmitHelper(tx(), address, sign)).rejects.toThrow(status);
  });

  it('polls duplicate submissions and rejects confirmed failures', async () => {
    vi.spyOn(rpc, 'sendTransaction').mockResolvedValue({ status: 'DUPLICATE', hash: 'abc' } as never);
    vi.spyOn(rpc, 'getTransaction').mockResolvedValue({ status: 'FAILED', resultXdr: { toXDR: () => 'error-xdr' } } as never);
    await expect(signAndSubmitHelper(tx(), address, sign)).rejects.toThrow('Transaction failed (hash: abc): error-xdr');
  });

  it('reports an unknown outcome on polling timeout', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(rpc.sendTransaction).mockResolvedValue({ status: 'PENDING', hash: 'abc' } as never);
      vi.mocked(rpc.getTransaction).mockResolvedValue({ status: 'NOT_FOUND' } as never);
      const promise = signAndSubmitHelper(tx(), address, sign);
      const assertion = expect(promise).rejects.toThrow('confirmation unknown after polling timeout (hash: abc)');
      await vi.runAllTimersAsync();
      await assertion;
      expect(rpc.getTransaction).toHaveBeenCalledTimes(30);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects simulation failures and restoration requirements before signing', async () => {
    vi.mocked(rpc.simulateTransaction).mockResolvedValueOnce({ _parsed: true, error: 'bad auth' } as never)
      .mockResolvedValueOnce({ _parsed: true, transactionData: {}, restorePreamble: { transactionData: {} } } as never);
    await expect(signAndSubmitHelper(tx(), address, sign)).rejects.toThrow('bad auth');
    await expect(signAndSubmitHelper(tx(), address, sign)).rejects.toThrow('restoration');
    expect(sign).not.toHaveBeenCalled();
  });

  it('does not send if the signing callback rejects', async () => {
    const rejectSign = vi.fn().mockRejectedValue(new Error('Carteira alterada'));
    await expect(signAndSubmitHelper(tx(), address, rejectSign)).rejects.toThrow('Carteira alterada');
    expect(rpc.sendTransaction).not.toHaveBeenCalled();
    expect(rpc.getTransaction).not.toHaveBeenCalled();
  });

  it.each(['operação', 'sequência', 'taxa'])('não envia transação retornada com %s alterada', async (field) => {
    const signAltered = async (encoded: string) => {
      const envelope = xdr.TransactionEnvelope.fromXDR(encoded, 'base64');
      const body = envelope.v1().tx();
      if (field === 'operação') body.operations()[0].body().invokeHostFunctionOp().hostFunction().invokeContract().functionName('different');
      if (field === 'sequência') body.seqNum(xdr.Int64.fromString('125'));
      if (field === 'taxa') body.fee(body.fee() + 100);
      return { signedTxXdr: envelope.toXDR('base64') };
    };
    await expect(signAndSubmitHelper(tx(), address, signAltered))
      .rejects.toThrow('transação diferente da preparada');
    expect(rpc.sendTransaction).not.toHaveBeenCalled();
    expect(rpc.getTransaction).not.toHaveBeenCalled();
  });

  it('aceita assinatura simulada adicionada ao corpo preparado', async () => {
    vi.mocked(rpc.sendTransaction).mockResolvedValue({ status: 'PENDING', hash: 'abc' } as never);
    vi.mocked(rpc.getTransaction).mockResolvedValue({ status: 'SUCCESS', txHash: 'abc' } as never);
    await signAndSubmitHelper(tx(), address, async (encoded) => {
      const envelope = xdr.TransactionEnvelope.fromXDR(encoded, 'base64');
      envelope.v1().signatures([new xdr.DecoratedSignature({ hint: Buffer.alloc(4), signature: Buffer.alloc(64) })]);
      return { signedTxXdr: envelope.toXDR('base64') };
    });
    expect(vi.mocked(rpc.sendTransaction).mock.calls[0][0].signatures).toHaveLength(1);
  });

  it('não envia XDR inválido retornado pela carteira', async () => {
    await expect(signAndSubmitHelper(tx(), address, async () => ({ signedTxXdr: 'inválido' }))).rejects.toThrow();
    expect(rpc.sendTransaction).not.toHaveBeenCalled();
  });
});

import { AssembledTransaction } from '@stellar/stellar-sdk/contract';
import { rpc } from '@stellar/stellar-sdk';
import { afterEach, expect, it, vi } from 'vitest';
import { Client } from './src/index';

afterEach(() => vi.restoreAllMocks());

it('expõe e prepara lock_minter offline sem criar transação', async () => {
  const build = vi.spyOn(AssembledTransaction, 'build')
    .mockRejectedValue(new Error('montagem interceptada'));
  const client = new Client({
    contractId: '',
    networkPassphrase: '',
    rpcUrl: 'http://127.0.0.1:1',
    server: new rpc.Server('http://127.0.0.1:1', { allowHttp: true }),
  });
  const func = client.spec.getFunc('lock_minter');

  expect(func.name().toString()).toBe('lock_minter');
  expect(func.inputs()).toHaveLength(0);
  expect(func.outputs()).toHaveLength(0);
  expect(client.spec.funcArgsToScVals('lock_minter', {})).toEqual([]);
  expect(typeof client.lock_minter).toBe('function');
  await expect(client.lock_minter({ simulate: false })).rejects.toThrow('montagem interceptada');
  expect(build).toHaveBeenCalledOnce();
  expect(build).toHaveBeenCalledWith(expect.objectContaining({
    method: 'lock_minter',
    args: undefined,
    simulate: false,
  }));
});

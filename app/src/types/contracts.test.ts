import { Networks, StrKey } from '@stellar/stellar-sdk';
import { Buffer } from 'buffer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatAmount, parseAmount, MAX_I128 } from './contracts';

const fallback = 'CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT';
const explicitToken = StrKey.encodeContract(Buffer.alloc(32, 3));

async function tokenFor(network: string, passphrase: string, token = '') {
  vi.stubEnv('VITE_NETWORK', network);
  vi.stubEnv('VITE_NETWORK_PASSPHRASE', passphrase);
  vi.stubEnv('VITE_USDC_TOKEN', token);
  vi.resetModules();
  return (await import('./contracts')).TOKENS.usdc;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('configuração do token', () => {
  it('usa o SAC padrão na Futurenet padrão', async () => {
    expect(await tokenFor('', '')).toBe(fallback);
    expect(await tokenFor('futurenet', Networks.FUTURENET)).toBe(fallback);
  });

  describe('conversão exata de quantias', () => {
    it.each([[0, '42', 42n], [6, '1.000001', 1000001n], [7, '1.0000001', 10000001n],
      [18, '0.000000000000000001', 1n], [30, '0.000000000000000000000000000001', 1n]] as const)(
      'converte %s casas', (decimals, text, amount) => {
        expect(parseAmount(text, decimals)).toBe(amount);
        expect(formatAmount(amount, decimals)).toBe(text);
      });
    it('limita decimais e i128 sem arredondar ou truncar', () => {
      expect(parseAmount(MAX_I128.toString(), 0)).toBe(MAX_I128);
      expect(() => parseAmount((MAX_I128 + 1n).toString(), 0)).toThrow('limite');
      expect(() => parseAmount('1.0', 0)).toThrow('0 casas');
      expect(() => parseAmount('1.0000001', 6)).toThrow('6 casas');
      expect(() => parseAmount('1e3', 7)).toThrow('válido');
      expect(() => formatAmount(1n, 4294967295)).toThrow('não suportados');
      expect(formatAmount(-1n, 6)).toBe('-0.000001');
      expect(parseAmount(`0.${'0'.repeat(254)}1`, 255)).toBe(1n);
    });
  });

  it('não escolhe token na Testnet sem configuração explícita', async () => {
    expect(await tokenFor('testnet', Networks.TESTNET)).toBe('');
  });

  it('não usa fallback quando nome e passphrase divergem', async () => {
    expect(await tokenFor('futurenet', Networks.TESTNET)).toBe('');
    expect(await tokenFor('testnet', Networks.FUTURENET)).toBe('');
  });

  it('prioriza token explícito em outra rede e na Futurenet', async () => {
    expect(await tokenFor('testnet', Networks.TESTNET, explicitToken)).toBe(explicitToken);
    expect(await tokenFor('futurenet', Networks.FUTURENET, explicitToken)).toBe(explicitToken);
    expect(await tokenFor('futurenet', Networks.FUTURENET, 'inválido')).toBe('inválido');
  });
});

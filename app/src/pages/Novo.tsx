import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { StrKey } from '@stellar/stellar-sdk';
import { formatAmount, parseAmount, TOKENS } from '../types/contracts';
import { useWalletContext } from '../lib/stellar';
import { createDeal, isContractsConfigured } from '../lib/contracts';
import { NETWORK_PASSPHRASE } from '../lib/network';

const DIAS_MAXIMOS = 365;

const ETAPAS = ['Partes', 'Valor e token', 'Prazo', 'Revisão'] as const;

const classeInput =
  'w-full rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2.5 text-sm text-white placeholder:text-[#4b5563] focus:border-[#e5a00d] focus:outline-none';

function endereçoValido(valor: string): boolean {
  return StrKey.isValidEd25519PublicKey(valor);
}

export default function Novo() {
  const navigate = useNavigate();
  const { address, signTransaction } = useWalletContext();
  const contratosProntos = isContractsConfigured();

  const [etapa, setEtapa] = useState(0);
  const [comprador, setComprador] = useState('');
  const [vendedor, setVendedor] = useState('');
  const [valor, setValor] = useState('');
  const token = TOKENS.usdc;
  const [dias, setDias] = useState('30');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const compradorPreenchido = comprador || address || '';

  const erroPartes = useMemo(() => {
    if (!compradorPreenchido) return 'Informe o comprador.';
    if (!endereçoValido(compradorPreenchido)) return 'Endereço do comprador inválido. Informe uma chave pública Stellar válida (G...).';
    if (!vendedor) return 'Informe o vendedor.';
    if (!endereçoValido(vendedor)) return 'Endereço do vendedor inválido. Informe uma chave pública Stellar válida (G...).';
    if (vendedor === compradorPreenchido) return 'Comprador e vendedor precisam ser diferentes.';
    return null;
  }, [compradorPreenchido, vendedor]);

  const erroValor = useMemo(() => {
    if (!valor) return 'Informe o valor.';
    if (!/^\d+(\.\d{1,7})?$/.test(valor)) return 'Informe um valor decimal com até 7 casas.';
    if (parseAmount(valor) <= 0n) return 'O valor precisa ser positivo.';
    if (parseAmount(valor) > (2n ** 127n - 1n)) return 'Valor acima do limite do contrato.';
    return null;
  }, [valor]);

  const diasNumero = Number(dias);
  const erroPrazo =
    !Number.isInteger(diasNumero) || diasNumero < 1 || diasNumero > DIAS_MAXIMOS
      ? `Use um número inteiro entre 1 e ${DIAS_MAXIMOS} dias.`
      : null;

  const previa = useMemo(() => {
    if (erroValor) return null;
    return parseAmount(valor);
  }, [valor, erroValor]);

  const erroDaEtapa = [erroPartes, erroValor, erroPrazo, null][etapa];

  function avancar() {
    setErro(null);
    if (erroDaEtapa) {
      setErro(erroDaEtapa);
      return;
    }
    setEtapa((e) => Math.min(e + 1, ETAPAS.length - 1));
  }

  async function publicar() {
    setErro(null);
    if (!contratosProntos) {
      setErro('Contratos não configurados. Defina as variáveis VITE_* após o deploy.');
      return;
    }
    if (!address) {
      setErro('Conecte a carteira para criar o escrow.');
      return;
    }
    if (address !== compradorPreenchido) {
      setErro('A carteira conectada precisa ser a do comprador para autorizar a criação.');
      return;
    }
    if (erroPrazo) {
      setErro(erroPrazo);
      return;
    }
    setEnviando(true);
    try {
      const expiraEm = Math.floor(Date.now() / 1000) + diasNumero * 86400;
      const dealId = await createDeal(
        compradorPreenchido,
        vendedor,
        token,
        parseAmount(valor).toString(),
        expiraEm,
        async (xdr: string) => {
          const resultado = await signTransaction(xdr, {
            networkPassphrase: NETWORK_PASSPHRASE,
            accountToSign: address,
          });
          return { signedTxXdr: resultado.signedTxXdr };
        },
        address,
      );
      navigate(`/deals/${encodeURIComponent(dealId)}`);
    } catch (err) {
      setErro('Falha ao criar o deal: ' + (err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[620px] py-10">
      <h1 className="text-2xl font-semibold text-white">Novo escrow</h1>
      <p className="mt-1 text-sm text-[#9ca3af]">
        Chama escrow_core.create_deal. O depósito acontece depois, com fund, assinado pelo comprador.
      </p>

      <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Etapas">
        {ETAPAS.map((rotulo, indice) => {
          const ativa = indice === etapa;
          return (
            <li
              key={rotulo}
              aria-current={ativa ? 'step' : undefined}
              className={`rounded-md border px-3 py-2 text-sm ${
                ativa
                  ? 'border-[#e5a00d] bg-[#2a2210] text-[#e5a00d]'
                  : 'border-[#1f2a25] bg-[#111815] text-[#9ca3af]'
              }`}
            >
              {indice + 1}. {rotulo}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 rounded-lg border border-[#1f2a25] bg-[#111815] p-6">
        {erro && (
          <div role="alert" className="mb-4 rounded-md border border-[#7f1d1d] bg-[#2a1212] px-3 py-2 text-sm text-[#fca5a5]">
            {erro}
          </div>
        )}

        {etapa === 0 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="comprador" className="block text-sm text-white">Comprador (buyer)</label>
              <input
                id="comprador"
                className={`${classeInput} mt-2`}
                value={comprador}
                placeholder={address ?? 'G...'}
                onChange={(e) => setComprador(e.target.value.trim())}
              />
              <p className="mt-1 text-xs text-[#9ca3af]">Quem deposita, libera ou disputa. Sugerido: a carteira conectada.</p>
            </div>
            <div>
              <label htmlFor="vendedor" className="block text-sm text-white">Vendedor (seller)</label>
              <input
                id="vendedor"
                className={`${classeInput} mt-2`}
                value={vendedor}
                placeholder="G..."
                onChange={(e) => setVendedor(e.target.value.trim())}
              />
              <p className="mt-1 text-xs text-[#9ca3af]">Quem marca a entrega e recebe na liberação.</p>
            </div>
          </div>
        )}

        {etapa === 1 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="valor" className="block text-sm text-white">Valor do token</label>
              <input
                id="valor"
                type="number"
                min="0"
                step="0.0000001"
                className={`${classeInput} mt-2`}
                value={valor}
                placeholder="100.00"
                onChange={(e) => setValor(e.target.value)}
              />
              <p className="mt-1 text-xs text-[#9ca3af]">A interface usa 7 casas decimais, sem consultar os decimais do token. Confirme se correspondem antes de criar o deal.</p>
            </div>
            <div>
              <span className="block text-sm text-white">Token</span>
              <p className="mt-2 rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2.5 text-sm text-[#9ca3af]">
                Token configurado: <span className="break-all font-mono">{token}</span>
              </p>
              <p className="mt-1 text-xs text-[#9ca3af]">O token precisa estar permitido no escrow_core.</p>
            </div>
          </div>
        )}

        {etapa === 2 && (
          <div>
            <label htmlFor="dias" className="block text-sm text-white">Prazo (dias)</label>
            <input
              id="dias"
              type="number"
              min="1"
              max={DIAS_MAXIMOS}
              className={`${classeInput} mt-2`}
              value={dias}
              onChange={(e) => setDias(e.target.value)}
            />
            <p className="mt-1 text-xs text-[#9ca3af]">
              {erroPrazo ?? `O deal expira após ${diasNumero} dia(s).`}
            </p>
          </div>
        )}

        {etapa === 3 && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2">
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Comprador</dt>
                <dd className="break-all font-mono text-white">{compradorPreenchido}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Vendedor</dt>
                <dd className="break-all font-mono text-white">{vendedor}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Prazo</dt>
                <dd className="text-white">{diasNumero} dia(s)</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Valor bruto</dt>
                <dd className="font-mono text-white">{previa !== null ? formatAmount(previa) : '-'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Taxa efetiva</dt>
                <dd className="text-[#e5a00d]">Não disponível</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#9ca3af]">Líquido efetivo ao vendedor</dt>
                <dd className="text-white">Não disponível</dd>
              </div>
            </dl>
            <p className="text-xs text-[#9ca3af]">A taxa efetiva depende da configuração do contrato e não é consultada nesta prévia; por isso, o líquido efetivo também não está disponível. Confirme o token e seus decimais antes de criar.</p>
            {address && address !== compradorPreenchido && (
              <p className="text-xs text-[#e5a00d]">Conecte a carteira do comprador para autorizar a criação.</p>
            )}
            {!contratosProntos && (
              <p className="text-xs text-[#e5a00d]">Contratos não configurados neste ambiente.</p>
            )}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-[#1f2a25] pt-4">
          <button
            type="button"
            disabled={etapa === 0 || enviando}
            onClick={() => {
              setErro(null);
              setEtapa((e) => Math.max(e - 1, 0));
            }}
            className="rounded-md border border-[#1f2a25] px-4 py-2 text-sm text-[#9ca3af] disabled:opacity-40"
          >
            Voltar
          </button>
          {etapa < ETAPAS.length - 1 ? (
            <button
              type="button"
              onClick={avancar}
              className="rounded-md bg-[#1f6b3a] px-5 py-2 text-sm font-medium text-white hover:bg-[#25803f]"
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              disabled={enviando || !contratosProntos || !address || address !== compradorPreenchido}
              onClick={publicar}
              className="rounded-md bg-[#e5a00d] px-5 py-2 text-sm font-semibold text-[#0b0f0d] disabled:opacity-60"
            >
              {enviando ? 'Criando...' : 'Criar escrow'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

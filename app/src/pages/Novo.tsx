import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { StrKey } from '@stellar/stellar-sdk';
import { formatAmount, parseAmount, TOKENS } from '../types/contracts';
import { useWalletContext } from '../lib/stellar';
import { createDeal, getTokenDecimals, isContractsConfigured } from '../lib/contracts';
import { useTokenDecimals } from '../lib/useTokenDecimals';
import { useWalletChangeGuard } from '../lib/useWalletChangeGuard';
import { NETWORK_PASSPHRASE } from '../lib/network';

const DIAS_MAXIMOS = 365;

const ETAPAS = ['Partes', 'Valor e token', 'Prazo', 'Revisão'] as const;

const classeInput =
  'w-full rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2.5 text-sm text-white placeholder:text-[#4b5563] focus:border-[#e5a00d] focus:outline-none';

function endereçoValido(valor: string): boolean {
  return StrKey.isValidEd25519PublicKey(valor);
}

function erroDoToken(token: string): string | null {
  if (!token) return 'Token não configurado. Defina VITE_USDC_TOKEN para esta rede.';
  if (!StrKey.isValidContract(token)) return 'ID do token inválido. Informe um ID de contrato Stellar válido (C...) em VITE_USDC_TOKEN.';
  return null;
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
  const erroToken = erroDoToken(token);
  const { metadata, retry, fail } = useTokenDecimals(token, !erroToken);
  const decimals = metadata.status === 'ready' ? metadata.decimals : null;
  const [dias, setDias] = useState('30');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentouAvancarPartes, setTentouAvancarPartes] = useState(false);
  const montado = useRef(false);
  const geracaoToken = useRef(0);
  const iniciarVerificacaoCarteira = useWalletChangeGuard(address);

  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  useEffect(() => () => { geracaoToken.current++; }, [token]);

  const compradorPreenchido = comprador || address || '';

  const erroCompradorCampo = !compradorPreenchido
    ? 'Informe o comprador.'
    : !endereçoValido(compradorPreenchido)
      ? 'Chave pública Stellar inválida (G...). Confira o endereço e o checksum.'
      : null;
  const erroVendedorCampo = !vendedor
    ? 'Informe o vendedor.'
    : !endereçoValido(vendedor)
      ? 'Chave pública Stellar inválida (G...). Confira o endereço e o checksum.'
      : null;

  const erroPartes = useMemo(() => {
    if (!compradorPreenchido) return erroCompradorCampo;
    if (!endereçoValido(compradorPreenchido)) return `Endereço do comprador inválido. ${erroCompradorCampo}`;
    if (!vendedor) return erroVendedorCampo;
    if (!endereçoValido(vendedor)) return `Endereço do vendedor inválido. ${erroVendedorCampo}`;
    if (vendedor === compradorPreenchido) return 'Comprador e vendedor precisam ser diferentes.';
    return null;
  }, [compradorPreenchido, erroCompradorCampo, erroVendedorCampo, vendedor]);

  const erroValor = useMemo(() => {
    if (!valor) return 'Informe o valor.';
    if (decimals === null) return 'Decimais do token indisponíveis.';
    try {
      if (parseAmount(valor, decimals) <= 0n) return 'O valor precisa ser positivo.';
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }, [valor, decimals]);

  const diasNumero = Number(dias);
  const erroPrazo =
    !Number.isInteger(diasNumero) || diasNumero < 1 || diasNumero > DIAS_MAXIMOS
      ? `Use um número inteiro entre 1 e ${DIAS_MAXIMOS} dias.`
      : null;

  const previa = useMemo(() => {
    if (erroValor || decimals === null) return null;
    return parseAmount(valor, decimals);
  }, [valor, erroValor, decimals]);

  const erroMetadados = metadata.status === 'loading' ? 'Consultando decimais do token.'
    : metadata.status === 'error' ? `Falha ao consultar decimais: ${metadata.error}` : null;
  const erroDaEtapa = [erroPartes, erroToken ?? erroMetadados ?? erroValor, erroToken ?? erroMetadados ?? erroValor ?? erroPrazo, null][etapa];

  function avancar() {
    setErro(null);
    if (etapa === 0) setTentouAvancarPartes(true);
    if (erroDaEtapa) {
      setErro(erroDaEtapa);
      return;
    }
    setEtapa((e) => Math.min(e + 1, ETAPAS.length - 1));
  }

  async function publicar() {
    setErro(null);
    const tokenParaPublicar = TOKENS.usdc;
    const erroTokenAtual = erroDoToken(tokenParaPublicar);
    if (erroTokenAtual) {
      setErro(erroTokenAtual);
      return;
    }
    if (tokenParaPublicar !== token || decimals === null || erroMetadados || erroValor || erroPartes) {
      setErro(erroPartes ?? erroMetadados ?? erroValor ?? 'Token alterado. Consulte os decimais novamente.');
      return;
    }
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
    const geracaoInicial = geracaoToken.current;
    const verificarCarteira = iniciarVerificacaoCarteira();
    try {
      let decimalsAtuais: number;
      try {
        decimalsAtuais = await getTokenDecimals(tokenParaPublicar);
      } catch (error) {
        if (!montado.current) return;
        verificarCarteira();
        if (geracaoToken.current !== geracaoInicial || TOKENS.usdc !== tokenParaPublicar) {
          throw new Error('Token alterado. Consulte os decimais novamente.');
        }
        const mensagem = error instanceof Error ? error.message : String(error);
        fail(mensagem);
        throw new Error(`Falha ao consultar decimais: ${mensagem}`);
      }
      if (!montado.current) return;
      verificarCarteira();
      if (geracaoToken.current !== geracaoInicial || TOKENS.usdc !== tokenParaPublicar) throw new Error('Token alterado. Consulte os decimais novamente.');
      if (decimalsAtuais !== decimals) {
        fail('Decimais alterados desde a revisão. Consulte novamente e revise o valor.');
        throw new Error('Decimais alterados desde a revisão. Consulte novamente e revise o valor.');
      }
      const quantidade = parseAmount(valor, decimalsAtuais);
      if (quantidade <= 0n) throw new Error('O valor precisa ser positivo.');
      const expiraEm = Math.floor(Date.now() / 1000) + diasNumero * 86400;
      const dealId = await createDeal(
        compradorPreenchido,
        vendedor,
        tokenParaPublicar,
        quantidade.toString(),
        expiraEm,
        async (xdr: string) => {
          verificarCarteira();
          const resultado = await signTransaction(xdr, {
            networkPassphrase: NETWORK_PASSPHRASE,
            accountToSign: address,
          });
          verificarCarteira();
          return { signedTxXdr: resultado.signedTxXdr };
        },
        address,
      );
      if (montado.current) navigate(`/deals/${encodeURIComponent(dealId)}`);
    } catch (err) {
      if (montado.current) setErro('Falha ao criar o deal: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      if (montado.current) setEnviando(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[620px] py-10">
      <p className="text-xs tracking-widest text-[#e5a00d]">ESCROW_CORE · CREATE_DEAL</p>
      <h1 className="mt-2 text-3xl font-semibold text-white">Novo escrow</h1>
      <p className="mt-1 text-sm text-[#9ca3af]">
        Chama escrow_core.create_deal. O depósito acontece depois, com fund, assinado pelo comprador.
      </p>

      <ol className="stepper-compact mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Etapas">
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
                className={`${classeInput} mt-2 ${tentouAvancarPartes && erroCompradorCampo ? 'border-[#ef4444]' : ''}`}
                value={comprador}
                placeholder={address ?? 'G...'}
                aria-invalid={Boolean(tentouAvancarPartes && erroCompradorCampo)}
                aria-describedby={tentouAvancarPartes && erroCompradorCampo ? 'comprador-erro comprador-ajuda' : 'comprador-ajuda'}
                onChange={(e) => { setComprador(e.target.value.trim()); setErro(null); }}
              />
              {tentouAvancarPartes && erroCompradorCampo && (
                <p id="comprador-erro" className="mt-1 text-sm text-[#fca5a5]">{erroCompradorCampo}</p>
              )}
              <p id="comprador-ajuda" className="mt-1 text-xs text-[#9ca3af]">Quem deposita, libera ou disputa. Sugerido: a carteira conectada.</p>
            </div>
            <div>
              <label htmlFor="vendedor" className="block text-sm text-white">Vendedor (seller)</label>
              <input
                id="vendedor"
                className={`${classeInput} mt-2 ${tentouAvancarPartes && erroVendedorCampo ? 'border-[#ef4444]' : ''}`}
                value={vendedor}
                placeholder="G..."
                aria-invalid={Boolean(tentouAvancarPartes && erroVendedorCampo)}
                aria-describedby={tentouAvancarPartes && erroVendedorCampo ? 'vendedor-erro vendedor-ajuda' : 'vendedor-ajuda'}
                onChange={(e) => { setVendedor(e.target.value.trim()); setErro(null); }}
              />
              {tentouAvancarPartes && erroVendedorCampo && (
                <p id="vendedor-erro" className="mt-1 text-sm text-[#fca5a5]">{erroVendedorCampo}</p>
              )}
              <p id="vendedor-ajuda" className="mt-1 text-xs text-[#9ca3af]">Quem marca a entrega e recebe na liberação.</p>
            </div>
          </div>
        )}

        {etapa === 1 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="valor" className="block text-sm text-white">Valor do token</label>
              <input
                id="valor"
                type="text"
                inputMode="decimal"
                className={`${classeInput} mt-2`}
                value={valor}
                placeholder="100.00"
                onChange={(e) => setValor(e.target.value)}
              />
              <p className="mt-1 text-xs text-[#9ca3af]">{decimals === null ? 'Decimais ainda não disponíveis.' : `Decimais consultados: ${decimals}.`}</p>
            </div>
            <div>
              <span className="block text-sm text-white">Token</span>
              <p className="mt-2 rounded-md border border-[#1f2a25] bg-[#0b0f0d] px-3 py-2.5 text-sm text-[#9ca3af]">
                Token configurado: <span className="break-all font-mono">{token || 'Não configurado'}</span>
              </p>
              {erroToken && <p className="mt-1 text-xs text-[#fca5a5]">{erroToken}</p>}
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
                <dd className="font-mono text-white">{previa !== null && decimals !== null ? formatAmount(previa, decimals) : '-'}</dd>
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
            <p className="text-xs text-[#9ca3af]">A taxa efetiva depende da configuração do contrato e não é consultada nesta prévia; por isso, o líquido efetivo também não está disponível. A consulta não comprova rede, permissão no escrow ou imutabilidade do token.</p>
            {address && address !== compradorPreenchido && (
              <p className="text-xs text-[#e5a00d]">Conecte a carteira do comprador para autorizar a criação.</p>
            )}
            {!contratosProntos && (
              <p className="text-xs text-[#e5a00d]">Contratos não configurados neste ambiente.</p>
            )}
            {erroToken && <p className="text-xs text-[#fca5a5]">{erroToken}</p>}
          </div>
        )}

        {etapa >= 1 && !erroToken && erroMetadados && (
          <div className="mt-4 text-xs text-[#fca5a5]">
            <p>{erroMetadados}</p>
            {metadata.status === 'error' && <button type="button" onClick={() => { setErro(null); retry(); }} disabled={enviando}>Tentar novamente</button>}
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
              disabled={etapa >= 1 && !erroToken && metadata.status === 'loading'}
              className="rounded-md bg-[#e5a00d] px-5 py-2 text-sm font-semibold text-[#0b0f0d] hover:brightness-110"
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              disabled={enviando || !contratosProntos || !address || address !== compradorPreenchido || !!erroToken || !!erroMetadados || !!erroValor || !!erroPartes || !!erroPrazo}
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

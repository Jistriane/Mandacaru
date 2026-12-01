import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { discoverCaseByDeal, discoverCases, discoverDeals } from './indexer'

const mocks = vi.hoisted(() => ({
  getDeal: vi.fn(), getCase: vi.fn(), getDealsForUser: vi.fn(), getLatestLedger: vi.fn(),
}))
vi.mock('./contracts', () => ({
  ...mocks,
  CONTRACT_IDS: { escrow_core: 'escrow', arbiter_court: 'court' },
}))
vi.mock('./network', () => ({ NETWORK_PASSPHRASE: 'test network' }))
vi.mock('./stellar', () => ({ getRpc: () => ({ getLatestLedger: mocks.getLatestLedger }) }))

const user = 'GCNJURJXVXSSXQ32S3OEEEMKVGE7EB3MV46CUIVUP46I5DWAT5ZHGJ3C'
const hash = '00'.repeat(32)
const status = () => ({
  state: 'ready', coverage: 'from_origin', originLedger: 1, requestedStartLedger: 1,
  coveredThrough: 100, nextLedger: 101, gaps: [], lastError: null, lastFailure: null,
  networkPassphraseHash: hash, escrowContract: 'escrow', courtContract: 'court',
})
const id = (n: number) => `0x${n.toString(16).padStart(64, '0')}`
const dealRow = (n: number) => ({
  id: `event${n}`, ledger: 5, tx_hash: `tx${n}`,
  payload: { dealId: id(n), buyer: user, seller: user },
})
const caseRow = (n: number) => ({
  id: `event${n}`, ledger: 5, tx_hash: `tx${n}`,
  payload: { caseId: String(n), dealId: id(n), arbiter: user },
})
const page = (items: unknown[], offset = 0, hasMore = false, s: unknown = status()) => ({
  items, limit: 100, offset, hasMore, status: s,
})
function respond(handler: (path: string) => unknown) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true, json: async () => handler(url),
  })))
}

beforeEach(() => {
  vi.stubEnv('VITE_INDEXER_ENABLED', 'true')
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn(async () => new Uint8Array(32).buffer) } })
  mocks.getDeal.mockReset()
  mocks.getCase.mockReset()
  mocks.getDealsForUser.mockReset()
  mocks.getLatestLedger.mockReset().mockResolvedValue({ sequence: 100 })
})

describe('busca de caso por deal no índice', () => {
  it.each([0, 7])('usa filtro por deal e confirma caso %i no RPC', async n => {
    const row = caseRow(n)
    respond(path => path.endsWith('/status') ? status() : page([row]))
    mocks.getCase.mockResolvedValue({ deal_id: id(n), arbiter: user, status: 'Open' })
    const result = await discoverCaseByDeal(id(n).toUpperCase().replace('0X', '0x'))
    expect(result.id).toBe(n)
    expect(mocks.getCase).toHaveBeenCalledWith(n)
    const path = String(vi.mocked(fetch).mock.calls[1][0])
    expect(new URL(path, 'http://localhost').searchParams.get('dealId')).toBe(id(n))
    expect(vi.mocked(fetch).mock.calls).toHaveLength(3)
  })

  it('aceita caso validado no RPC com cobertura parcial e índice atrasado', async () => {
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 2,
      gaps: [{ from_ledger: 2, through_ledger: 4, reason: 'retention' }] }
    respond(path => path.endsWith('/status') ? partial : page([caseRow(0)], 0, false, partial))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    const value = { deal_id: id(0), arbiter: user, status: 'Open' }
    mocks.getCase.mockResolvedValue(value)
    expect(await discoverCaseByDeal(id(0))).toEqual({
      id: 0, value, rpcLedger: 101,
      coverage: { coverage: 'partial', originLedger: 1, requestedStartLedger: 2, coveredThrough: 100, gaps: partial.gaps },
    })
    expect(mocks.getCase).toHaveBeenCalledWith(0)
  })

  it('aceita caso validado com índice completo mas atrasado', async () => {
    respond(path => path.endsWith('/status') ? status() : page([caseRow(0)]))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    mocks.getCase.mockResolvedValue({ deal_id: id(0), arbiter: user })
    const result = await discoverCaseByDeal(id(0))
    expect(result.coverage.coverage).toBe('from_origin')
    expect(result.rpcLedger).toBe(101)
    expect(mocks.getCase).toHaveBeenCalledWith(0)
  })

  it('informa ausência, parcialidade, atraso e alternativa por ID sem fallback', async () => {
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 10,
      gaps: [{ from_ledger: 20, through_ledger: 30, reason: 'retention' }] }
    respond(path => path.endsWith('/status') ? partial : page([], 0, false, partial))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow(
      /Caso ausente.*índice parcial.*ledger 100.*Início tardio.*20–30.*Índice atrasado.*101.*ID no Tribunal/i,
    )
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('informa ausência em índice atrasado ou atualizado sem fallback', async () => {
    respond(path => path.endsWith('/status') ? status() : page([]))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow(/Caso ausente.*ledger 100.*Índice atrasado.*101.*ID no Tribunal/)
    mocks.getLatestLedger.mockResolvedValue({ sequence: 100 })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow(/Caso ausente.*ledger 100.*ID no Tribunal/)
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('rejeita múltiplos casos e IDs repetidos', async () => {
    const other = { ...caseRow(1), payload: { ...caseRow(1).payload, dealId: id(0) } }
    respond(path => path.endsWith('/status') ? status() : page([caseRow(0), other]))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('Casos duplicados')
    respond(path => path.endsWith('/status') ? status() : page([caseRow(0), { ...caseRow(0), id: 'outro' }]))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('duplicado')
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('rejeita duplicidade mesmo com cobertura parcial e atraso', async () => {
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 2 }
    const other = { ...caseRow(1), payload: { ...caseRow(1).payload, dealId: id(0) } }
    respond(path => path.endsWith('/status') ? partial : page([caseRow(0), other], 0, false, partial))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('Casos duplicados')
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('rejeita erro, rede incorreta, filtro violado e RPC incompatível', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('offline')
    respond(() => ({ ...status(), networkPassphraseHash: 'wrong' }))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('incompatíveis')
    respond(path => path.endsWith('/status') ? status() : page([caseRow(1)]))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('não corresponde')
    respond(path => path.endsWith('/status') ? status() : page([caseRow(0)]))
    mocks.getCase.mockResolvedValue({ deal_id: id(0), arbiter: 'incorreto' })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('incompatível no RPC')
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 2 }
    respond(path => path.endsWith('/status') ? partial : page([caseRow(0)], 0, false, partial))
    mocks.getLatestLedger.mockResolvedValue({ sequence: 101 })
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('incompatível no RPC')
  })

  it('verifica paginação e mudanças de cobertura na busca filtrada', async () => {
    respond(path => path.endsWith('/status') ? status() : page([], 0, true))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('Paginação inválida')
    respond(path => path.endsWith('/status') ? status()
      : page([], 0, false, { ...status(), coveredThrough: 101, nextLedger: 102 }))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('mudou durante a consulta')
  })

  it('mantém filtro nas páginas e detecta duplicidade entre elas', async () => {
    const rows = Array.from({ length: 100 }, (_, n) => ({
      ...caseRow(n), payload: { ...caseRow(n).payload, dealId: id(0) },
    }))
    const last = { ...caseRow(100), payload: { ...caseRow(100).payload, dealId: id(0) } }
    respond(path => path.endsWith('/status') ? status()
      : path.includes('offset=0') ? page(rows, 0, true) : page([last], 100))
    await expect(discoverCaseByDeal(id(0))).rejects.toThrow('Casos duplicados')
    const paths = vi.mocked(fetch).mock.calls.map(([path]) => String(path)).filter(path => path.includes('/cases?'))
    expect(paths).toHaveLength(2)
    expect(paths.every(path => new URL(path, 'http://localhost').searchParams.get('dealId') === id(0))).toBe(true)
    expect(mocks.getCase).not.toHaveBeenCalled()
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('indexador opcional', () => {
  it('descobre deals por endereço e lê seu estado atual no RPC', async () => {
    respond(path => path.endsWith('/status') ? status() : page([dealRow(1)]))
    mocks.getDeal.mockResolvedValue({ id: id(1), buyer: user, seller: user, state: { Funded: null } })
    const result = await discoverDeals(user)
    expect(result.coverage?.coveredThrough).toBe(100)
    expect(result.deals[0].state).toEqual({ Funded: null })
    expect(mocks.getDeal).toHaveBeenCalledWith(id(1))
    expect(vi.mocked(fetch).mock.calls[1][0]).toContain(`address=${user}`)
    expect(mocks.getDealsForUser).not.toHaveBeenCalled()
  })

  it('percorre páginas de casos preservando IDs reais e consulta o RPC', async () => {
    const rows = Array.from({ length: 100 }, (_, i) => caseRow(i + 10))
    respond(path => path.endsWith('/status') ? status()
      : path.includes('offset=0') ? page(rows, 0, true) : page([caseRow(500)], 100))
    mocks.getCase.mockImplementation(async (n: number) => ({ deal_id: id(n), arbiter: user, status: 'Open' }))
    const result = await discoverCases()
    expect(result.cases).toHaveLength(101)
    expect(result.cases[100].id).toBe(500)
    expect(mocks.getCase).toHaveBeenCalledWith(500)
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('offset=100'))).toBe(true)
  })

  it.each([
    ['rede', { networkPassphraseHash: 'wrong' }],
    ['escrow', { escrowContract: 'wrong' }],
    ['tribunal', { courtContract: 'wrong' }],
  ])('rejeita incompatibilidade de %s antes de consultar eventos', async (_, change) => {
    respond(() => ({ ...status(), ...change }))
    await expect(discoverCases()).rejects.toThrow('incompatíveis')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    { state: 'error', lastError: 'RPC events unavailable' },
    { state: 'not_started', coveredThrough: null },
    { state: 'in_progress' },
    { coverage: 'partial' },
    { gaps: [{ from_ledger: 1 }] },
    { coverage: 'partial', requestedStartLedger: 0 },
    { coverage: 'partial', gaps: [{ from_ledger: 3, through_ledger: 101, reason: 'retention' }] },
    { coverage: 'partial', gaps: [{ from_ledger: 3, through_ledger: 2, reason: 'retention' }] },
    { coverage: 'partial', gaps: [{ from_ledger: 3, through_ledger: 4, reason: 'unknown' }] },
    { coverage: 'from_origin', requestedStartLedger: 3 },
    { coverage: 'unknown' },
  ])('rejeita índice não pronto ou cobertura inválida %#', async change => {
    respond(() => ({ ...status(), ...change }))
    await expect(discoverCases()).rejects.toThrow(/não pronto|Cobertura inválida/)
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('aceita índice parcial pronto com lacuna e lê os deals atuais', async () => {
    const partial = { ...status(), coverage: 'partial', gaps: [{ from_ledger: 1, through_ledger: 4, reason: 'retention' }] }
    respond(path => path.endsWith('/status') ? partial : page([dealRow(1)], 0, false, partial))
    mocks.getDeal.mockResolvedValue({ id: id(1), buyer: user, seller: user })
    const result = await discoverDeals(user)
    expect(result.deals).toHaveLength(1)
    expect(result.coverage).toEqual({ coverage: 'partial', originLedger: 1, requestedStartLedger: 1,
      coveredThrough: 100, gaps: partial.gaps })
    expect(mocks.getDeal).toHaveBeenCalledWith(id(1))
  })

  it('aceita início tardio e preserva cobertura em lista vazia', async () => {
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 10 }
    respond(path => path.endsWith('/status') ? partial : page([], 0, false, partial))
    const result = await discoverCases()
    expect(result.cases).toEqual([])
    expect(result.coverage).toEqual({ coverage: 'partial', originLedger: 1, requestedStartLedger: 10,
      coveredThrough: 100, gaps: [] })
  })

  it('rejeita mudança de cobertura entre páginas sem consultar RPC', async () => {
    const partial = { ...status(), coverage: 'partial', gaps: [{ from_ledger: 1, through_ledger: 2, reason: 'retention' }] }
    const changed = { ...partial, gaps: [{ from_ledger: 1, through_ledger: 3, reason: 'retention' }] }
    respond(path => path.endsWith('/status') ? partial
      : path.includes('offset=0') ? page(Array.from({ length: 100 }, (_, i) => caseRow(i)), 0, true, partial)
        : page([], 100, false, changed))
    await expect(discoverCases()).rejects.toThrow('mudou durante a consulta')
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('rejeita mudança de cobertura no status final', async () => {
    const partial = { ...status(), coverage: 'partial', requestedStartLedger: 2 }
    let statusCalls = 0
    respond(path => path.endsWith('/status') ? (++statusCalls === 1 ? partial : status()) : page([], 0, false, partial))
    await expect(discoverCases()).rejects.toThrow('mudou durante a consulta')
  })

  it('rejeita status alterado ou inválido na página', async () => {
    respond(path => path.endsWith('/status') ? status() : page([], 0, false, { ...status(), coveredThrough: 101, nextLedger: 102 }))
    await expect(discoverCases()).rejects.toThrow('mudou durante a consulta')
  })

  it('rejeita respostas malformadas, IDs inseguros e casos ausentes no RPC', async () => {
    respond(path => path.endsWith('/status') ? status() : page([{ ...caseRow(1), payload: { ...caseRow(1).payload, caseId: '9007199254740992' } }]))
    await expect(discoverCases()).rejects.toThrow('ID fora do limite seguro')
    respond(path => path.endsWith('/status') ? status() : page([{ ...dealRow(1), ledger: 101 }]))
    await expect(discoverDeals(user)).rejects.toThrow('Evento inválido')
    respond(path => path.endsWith('/status') ? status() : page([caseRow(1)]))
    mocks.getCase.mockResolvedValue(null)
    await expect(discoverCases()).rejects.toThrow('indisponível ou incompatível no RPC')
  })

  it('rejeita paginação truncada e não lê dados parciais no RPC', async () => {
    respond(path => {
      if (path.endsWith('/status')) return status()
      const offset = Number(new URL(path, 'http://localhost').searchParams.get('offset'))
      return page(Array.from({ length: 100 }, (_, i) => caseRow(offset + i)), offset, true)
    })
    await expect(discoverCases()).rejects.toThrow('Limite de paginação')
    expect(mocks.getCase).not.toHaveBeenCalled()
  })

  it('propaga falhas de transporte, páginas e RPC sem fallback', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    await expect(discoverDeals(user)).rejects.toThrow('offline')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }))
    await expect(discoverDeals(user)).rejects.toThrow('HTTP 503')
    respond(path => path.endsWith('/status') ? status() : page([], 0, true))
    await expect(discoverDeals(user)).rejects.toThrow('Paginação inválida')
    respond(path => path.endsWith('/status') ? status() : page([dealRow(1)]))
    mocks.getDeal.mockRejectedValue(new Error('RPC offline'))
    await expect(discoverDeals(user)).rejects.toThrow('RPC offline')
    expect(mocks.getDealsForUser).not.toHaveBeenCalled()
  })

  it('mantém a descoberta RPC existente quando desabilitado', async () => {
    vi.stubEnv('VITE_INDEXER_ENABLED', 'false')
    mocks.getDealsForUser.mockResolvedValue([{ id: 'existing' }])
    vi.stubGlobal('fetch', vi.fn())
    expect(await discoverDeals(user)).toEqual({ deals: [{ id: 'existing' }], coverage: null })
    expect(mocks.getDealsForUser).toHaveBeenCalledWith(user)
    expect(fetch).not.toHaveBeenCalled()
  })
})

import { Address } from '@stellar/stellar-sdk'
import { CONTRACT_IDS, getCase, getDeal, getDealsForUser } from './contracts'
import { NETWORK_PASSPHRASE } from './network'
import { getRpc } from './stellar'
import type { Case, Deal } from '../types/contracts'

// The endpoint is deliberately same-origin; production must provide a reverse proxy.
const BASE = '/__indexer'
const LIMIT = 100
const MAX_OFFSET = 10000
export const indexerEnabled = () => import.meta.env.VITE_INDEXER_ENABLED === 'true'

type ObjectValue = Record<string, unknown>
export type IndexCoverage = {
  coverage: 'from_origin' | 'partial'
  originLedger: number
  requestedStartLedger: number
  coveredThrough: number
  gaps: { from_ledger: number; through_ledger: number; reason: 'retention' }[]
}
type DealEvent = { dealId: string; buyer: string; seller: string }
type CaseEvent = { caseId: number; dealId: string; arbiter: string }

const object = (value: unknown): ObjectValue => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Resposta inválida do indexador')
  return value as ObjectValue
}
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const dealId = (value: unknown): value is string => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value)
function address(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try { return Address.fromString(value).toString() === value } catch { return false }
}

async function json(path: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(`${BASE}${path}`, { cache: 'no-store', signal: controller.signal })
    if (!response.ok) throw new Error(`Indexador indisponível (HTTP ${response.status})`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

async function networkHash(): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(NETWORK_PASSPHRASE))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function status(value: unknown, hash: string): IndexCoverage {
  const s = object(value)
  if (!CONTRACT_IDS.escrow_core || !CONTRACT_IDS.arbiter_court ||
      s.networkPassphraseHash !== hash || s.escrowContract !== CONTRACT_IDS.escrow_core ||
      s.courtContract !== CONTRACT_IDS.arbiter_court) {
    throw new Error('Rede ou contratos do indexador incompatíveis')
  }
  if (s.state !== 'ready' || (s.coverage !== 'from_origin' && s.coverage !== 'partial') || s.lastError !== null ||
      !Array.isArray(s.gaps) || !positive(s.originLedger) || !positive(s.requestedStartLedger) ||
      s.requestedStartLedger < s.originLedger ||
      !positive(s.coveredThrough) || s.coveredThrough < s.requestedStartLedger ||
      !positive(s.nextLedger) || s.nextLedger !== s.coveredThrough + 1) {
    throw new Error('Indexador não pronto ou com cobertura inválida')
  }
  const { requestedStartLedger, coveredThrough } = s
  const gaps: IndexCoverage['gaps'] = s.gaps.map(raw => {
    const gap = object(raw)
    if (!positive(gap.from_ledger) || !positive(gap.through_ledger) ||
        gap.from_ledger < requestedStartLedger || gap.through_ledger < gap.from_ledger ||
        gap.through_ledger > coveredThrough || gap.reason !== 'retention') {
      throw new Error('Cobertura inválida do indexador')
    }
    return { from_ledger: gap.from_ledger, through_ledger: gap.through_ledger, reason: gap.reason }
  })
  if ((s.coverage === 'partial') !== (s.requestedStartLedger > s.originLedger || gaps.length > 0)) {
    throw new Error('Cobertura inválida do indexador')
  }
  if (s.lastFailure !== null) {
    const failure = object(s.lastFailure)
    if (!text(failure.occurredAt) || !text(failure.message)) throw new Error('Status inválido do indexador')
  }
  return { coverage: s.coverage, coveredThrough: s.coveredThrough, originLedger: s.originLedger,
    requestedStartLedger: s.requestedStartLedger, gaps }
}

function sameStatus(value: unknown, hash: string, initial: IndexCoverage): void {
  const current = status(value, hash)
  if (JSON.stringify(current) !== JSON.stringify(initial)) {
    throw new Error('Cobertura do indexador mudou durante a consulta')
  }
}

function coverageDescription(coverage: IndexCoverage): string {
  const end = `até o ledger ${coverage.coveredThrough}; eventos posteriores podem não estar incluídos.`
  if (coverage.coverage === 'from_origin') return `Índice desde a origem ${end}`
  const late = coverage.requestedStartLedger > coverage.originLedger
    ? ` Início tardio no ledger ${coverage.requestedStartLedger} (origem: ${coverage.originLedger}); ledgers anteriores não foram indexados.` : ''
  const gaps = coverage.gaps.length
    ? ` Lacunas por retenção nos ledgers ${coverage.gaps.map(gap => `${gap.from_ledger}–${gap.through_ledger}`).join(', ')}.` : ''
  return `Atenção: índice parcial ${end}${late}${gaps} Deals ou casos podem estar ausentes.`
}

export function coverageMessage(coverage: IndexCoverage): string {
  return `${coverageDescription(coverage)} Estado atual consultado no RPC.`
}

async function events(kind: 'deals', filter: string): Promise<{ items: DealEvent[]; coverage: IndexCoverage }>
async function events(kind: 'cases', filter?: string): Promise<{ items: CaseEvent[]; coverage: IndexCoverage }>
async function events(kind: 'deals' | 'cases', filter?: string): Promise<{ items: (DealEvent | CaseEvent)[]; coverage: IndexCoverage }> {
  const hash = await networkHash()
  const initial = status(await json('/status'), hash)
  const items: (DealEvent | CaseEvent)[] = []
  const ids = new Set<string>()
  const eventIds = new Set<string>()
  for (let offset = 0; offset <= MAX_OFFSET; offset += LIMIT) {
    const params = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) })
    if (kind === 'deals' && filter) params.set('address', filter)
    if (kind === 'cases' && filter) params.set('dealId', filter)
    const page = object(await json(`/${kind}?${params}`))
    sameStatus(page.status, hash, initial)
    if (page.limit !== LIMIT || page.offset !== offset || typeof page.hasMore !== 'boolean' ||
        !Array.isArray(page.items) || page.items.length > LIMIT ||
        (page.hasMore && page.items.length !== LIMIT)) throw new Error('Paginação inválida do indexador')
    for (const raw of page.items) {
      const row = object(raw)
      const payload = object(row.payload)
      if (!text(row.id) || eventIds.has(row.id) || !positive(row.ledger) ||
          row.ledger < initial.requestedStartLedger || row.ledger > initial.coveredThrough || !text(row.tx_hash) ||
          !dealId(payload.dealId)) throw new Error('Evento inválido do indexador')
      eventIds.add(row.id)
      if (kind === 'deals') {
        if (!address(payload.buyer) || !address(payload.seller) ||
            (payload.buyer !== filter && payload.seller !== filter) || ids.has(payload.dealId)) {
          throw new Error('Deal inválido no indexador')
        }
        ids.add(payload.dealId)
        items.push({ dealId: payload.dealId, buyer: payload.buyer, seller: payload.seller })
      } else {
        if (typeof payload.caseId !== 'string' || !/^(0|[1-9][0-9]*)$/.test(payload.caseId) ||
            !Number.isSafeInteger(Number(payload.caseId)) || !address(payload.arbiter)) {
          throw new Error('Caso inválido ou ID fora do limite seguro no indexador')
        }
        if (ids.has(payload.caseId)) throw new Error('ID de caso duplicado no indexador')
        if (filter && payload.dealId !== filter) throw new Error('Caso do indexador não corresponde ao deal consultado')
        ids.add(payload.caseId)
        items.push({ caseId: Number(payload.caseId), dealId: payload.dealId, arbiter: payload.arbiter })
      }
    }
    if (!page.hasMore) {
      sameStatus(await json('/status'), hash, initial)
      return { items, coverage: initial }
    }
    if (offset === MAX_OFFSET) throw new Error('Limite de paginação do indexador atingido')
  }
  throw new Error('Limite de paginação do indexador atingido')
}

export async function discoverDeals(user: string): Promise<{ deals: Deal[]; coverage: IndexCoverage | null }> {
  if (!indexerEnabled()) return { deals: await getDealsForUser(user), coverage: null }
  const result = await events('deals', user)
  const deals: Deal[] = []
  for (const event of result.items) {
    const deal = await getDeal(event.dealId)
    if (!deal || deal.id !== event.dealId || deal.buyer !== event.buyer || deal.seller !== event.seller) {
      throw new Error('Deal do índice indisponível ou incompatível no RPC')
    }
    deals.push(deal)
  }
  return { deals: deals.reverse(), coverage: result.coverage }
}

export async function discoverCases(): Promise<{ cases: { id: number; value: Case }[]; coverage: IndexCoverage }> {
  const result = await events('cases')
  const cases: { id: number; value: Case }[] = []
  for (const event of result.items) {
    const value = await getCase(event.caseId)
    if (!value || value.deal_id !== event.dealId || value.arbiter !== event.arbiter) {
      throw new Error('Caso do índice indisponível ou incompatível no RPC')
    }
    cases.push({ id: event.caseId, value })
  }
  return { cases, coverage: result.coverage }
}

export async function discoverCaseByDeal(deal: string): Promise<{ id: number; value: Case; coverage: IndexCoverage; rpcLedger: number }> {
  const normalized = deal.toLowerCase()
  if (!dealId(normalized)) throw new Error('ID do deal inválido')
  const { sequence } = await getRpc().getLatestLedger()
  if (!positive(sequence)) throw new Error('Ledger atual inválido no RPC')
  const result = await events('cases', normalized)
  if (result.items.length > 1) throw new Error('Casos duplicados para o deal no indexador')
  const event = result.items[0]
  if (!event) {
    const lag = result.coverage.coveredThrough < sequence
      ? ` Índice atrasado: RPC no ledger ${sequence}.` : ''
    throw new Error(`Caso ausente no indexador. ${coverageDescription(result.coverage)}${lag} Consulte pelo ID no Tribunal.`)
  }
  const value = await getCase(event.caseId)
  if (!value || value.deal_id !== event.dealId || value.arbiter !== event.arbiter) {
    throw new Error('Caso do índice indisponível ou incompatível no RPC')
  }
  return { id: event.caseId, value, coverage: result.coverage, rpcLedger: sequence }
}

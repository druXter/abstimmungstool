import { afterEach, describe, expect, it, vi } from 'vitest'

// next/server (after) und Prisma braucht hier nichts - nur die reinen Funktionen.
vi.mock('../../app/lib/prisma', () => ({ prisma: {} }))
vi.mock('next/server', () => ({ after: () => {} }))

const { linkedTickerIds, parseTickerLinks, parseTickerPayload, parseTickerViewUrl, plainText, tickerConfig, voteClosedEvent, voteDeletedEvents, voteOpenedEvent } =
  await import('../../app/lib/ticker')
const { decide } = await import('../../app/lib/majority')

const TICKER = 'https://ticker.example.test'
const AT = new Date('2026-12-11T18:00:00Z')

afterEach(() => vi.unstubAllEnvs())

describe('Live-Ticker: Einrichtung und Links', () => {
  it('nur mit Secret (mind. 32 Zeichen) und Adresse', () => {
    vi.stubEnv('TICKER_SECRET', 'x'.repeat(31))
    vi.stubEnv('TICKER_BASE_URL', TICKER)
    expect(tickerConfig()).toBeNull()
    vi.stubEnv('TICKER_SECRET', 'x'.repeat(32))
    expect(tickerConfig()).toEqual({ secret: 'x'.repeat(32), origin: TICKER })
    vi.stubEnv('TICKER_BASE_URL', 'ftp://ticker.example.test')
    expect(tickerConfig()).toBeNull()
  })

  it('Ticker-Links aus der Verwaltung, doppelte einmal, Fremdes abgelehnt', () => {
    expect(parseTickerLinks(`${TICKER}/admin/ticker/cmticker00001/quellen\n\n${TICKER}/admin/ticker/cmticker00001`, TICKER)).toEqual({ ids: ['cmticker00001'] })
    expect(parseTickerLinks('https://boese.example/admin/ticker/cmticker00001', TICKER)).toEqual({ invalid: 'https://boese.example/admin/ticker/cmticker00001' })
    expect(linkedTickerIds({ tickerIds: ['cmticker00001', '../x', 7] })).toEqual(['cmticker00001'])
    expect(linkedTickerIds(null)).toEqual([])
  })

  it('Spalte auf der Tafel: Adresse oder Tafel-Link des Tickers', () => {
    vi.stubEnv('TICKER_BASE_URL', TICKER)
    expect(parseTickerViewUrl('')).toBeNull()
    expect(parseTickerViewUrl(`${TICKER}/stupa-live`)).toBe(`${TICKER}/stupa-live`)
    expect(parseTickerViewUrl(`${TICKER}/stupa-live/tafel?k=geheim-1234`)).toBe(`${TICKER}/stupa-live?k=geheim-1234`)
    expect(parseTickerViewUrl(`${TICKER}/stupa-live/embed?k=geheim-1234`)).toBeUndefined()
    expect(parseTickerViewUrl(`${TICKER}/admin/ticker/cmticker00001`)).toBeUndefined()
    expect(parseTickerViewUrl(`https://boese.example/stupa-live`)).toBeUndefined()
    expect(parseTickerViewUrl(`${TICKER}/Stupa`)).toBeUndefined()
  })
})

describe('Live-Ticker: Ereignisse', () => {
  it('Abstimmung geöffnet, gelöscht', () => {
    expect(voteOpenedEvent({ id: 'cmpoll1', title: 'Antrag 3', secretBallot: true }, AT)).toEqual({ ref: 'poll:cmpoll1:opened', at: AT, kind: 'vote-opened', data: { title: 'Antrag 3', secret: true } })
    expect(voteDeletedEvents('cmpoll1', AT).map(e => [e.ref, e.kind])).toEqual([['poll:cmpoll1:opened', 'retract'], ['poll:cmpoll1:closed', 'retract']])
  })

  it('Ergebnis nur als Summen, Regel als kurzer Text, Ausgang nach der Regel', () => {
    const options = [{ id: 'o1', label: 'Ja', votes: 24, score: 24, names: ['Anna'] }, { id: 'o2', label: 'Nein', votes: 3, score: 3 }, { id: 'o3', label: 'Enthaltung', votes: 2, score: 2 }]
    const verdict = decide('ABSOLUTE_PRESENT', { yes: 24, no: 3, abstain: 2 }, { present: 31, members: null, quorumMet: true })
    const event = voteClosedEvent({ id: 'cmpoll1', title: 'Antrag 3' }, { voters: 29, options }, verdict, AT)
    expect(event).toEqual({
      ref: 'poll:cmpoll1:closed', at: AT, kind: 'vote-closed',
      data: { title: 'Antrag 3', options: [{ label: 'Ja', votes: 24 }, { label: 'Nein', votes: 3 }, { label: 'Enthaltung', votes: 2 }], voters: 29, rule: 'absolute Mehrheit der Anwesenden', outcome: 'adopted' }
    })
    expect(JSON.stringify(event)).not.toContain('Anna')
    const unknown = decide('ABSOLUTE_PRESENT', { yes: 1, no: 0, abstain: 0 }, { present: null, members: null, quorumMet: null, quorum: 5 })
    expect(voteClosedEvent({ id: 'p', title: 'A' }, { voters: 1, options }, unknown, AT).data).toMatchObject({ outcome: 'undetermined' })
    expect(voteClosedEvent({ id: 'p', title: 'Wahl' }, { voters: 1, options }, null, AT).data).toMatchObject({ rule: null, outcome: null })
  })
})

describe('Live-Ticker: Spalte auf der Tafel', () => {
  it('Markdown wird schlichter Text', () => {
    expect(plainText('**Pause** bis [19:30](https://x.test) \\_jetzt\\_')).toBe('Pause bis 19:30 _jetzt_')
    expect(plainText('- Punkt *eins*\n- Punkt `zwei`')).toBe('Punkt eins Punkt zwei')
    expect(plainText('\u0000 3\u0000')).toBe('3')
  })

  it('nur die drei neuesten Beiträge, jedes Feld geprüft', () => {
    const post = (id: string, body: string, extra: object = {}) => ({ id, body, at: '2026-12-11T18:00:00Z', author: 'AB', important: false, image: null, match: null, score: null, ...extra })
    const column = parseTickerPayload({
      ticker: { title: 'StuPa live' },
      posts: [post('a', '**A**'), post('b', '', { image: { alt: 'Saal' } }), post('c', 'Tor', { match: { left: 'Rot', right: 'Blau' }, score: [1, 0] }), post('d', 'D')]
    })
    expect(column?.title).toBe('StuPa live')
    expect(column?.posts.map(p => p.text)).toEqual(['A', '📷 Saal', 'Rot 1:0 Blau – Tor'])
    expect(parseTickerPayload({ ticker: { title: 'x' }, posts: [{ id: 'a' }] })).toBeNull()
    expect(parseTickerPayload({ posts: [] })).toBeNull()
  })
})

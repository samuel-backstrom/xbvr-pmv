import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { favouriteActresses, additionalFavouriteBoost } from '../src/lib/discovery-favourites'
import { rankDiscovery } from '../src/lib/discovery-ranked'
import { similarRecommendations } from '../src/lib/discovery-similar'
import type { Scene } from '../src/api/client'

const actor = (id: number, name: string, favourite = true) => ({ id, name, favourite }) as Scene['cast'][number]
const scene = (id: number, cast: Scene['cast']): Scene => ({ id, title: `Scene ${id}`, scene_id: String(id), studio: 'Studio', site: 'Site', cast, tags: [{ id: 1, name: 'teasing', count: 4 }], cover_url: '', release_date_text: '2026-01-01', added_date: '' } as Scene)
const categories = [{ names: ['teasing'], groups: [['teasing']], scenes: 3 }]

test('multiple distinct favourites improve ranking without duplicate inflation', () => {
  const alice = actor(1, 'Alice'), beth = actor(2, 'Beth')
  const single = scene(1, [alice]), multiple = scene(2, [alice, beth])
  const profile = { categories, favouriteSites: new Set<string>(), oldActresses: new Set<string>(), oldSites: new Set<string>(), stats: null }
  const favourites = rankDiscovery([single, multiple], profile, Date.parse('2026-10-30'))[1]
  assert.deepEqual(favourites.map(item => item.id), [2, 1])
  assert.match(favourites[0].reason, /Alice and Beth/)
  assert.deepEqual(favouriteActresses([alice, alice, beth]), ['Alice', 'Beth'])
  assert.equal(additionalFavouriteBoost(1), 0)
  assert.equal(additionalFavouriteBoost(2), 4)
  assert.equal(additionalFavouriteBoost(20), 8)
  const noOtherSignal = { ...multiple, tags: [] }
  assert.equal(rankDiscovery([noOtherSignal], profile, Date.parse('2026-10-30'))[1].length, 0)
})

test('similar-scene ranking boosts additional favourites without weakening match requirements', async () => {
  const alice = actor(1, 'Alice'), beth = actor(2, 'Beth')
  const seed = { ...scene(10, [alice]), favourite: true }
  const candidates = [scene(1, [alice]), scene(2, [alice, beth])]
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ scenes: candidates, results: candidates.length }), { status: 200 })
  try {
    const results = await similarRecommendations([seed], categories, false)
    assert.deepEqual(results.map(item => item.id), [2, 1])
    assert.match(results[0].reason, /Alice/)
    assert.match(results[0].reason, /Beth/)
  } finally { globalThis.fetch = original }
})

test('favourite site drives ranking and reasons even when studio differs', () => {
  const first = { ...scene(101, []), site: 'My Site', studio: 'Other Studio', release_date_text: '2026-10-29' }
  const other = { ...scene(102, []), site: 'Other Site', studio: 'My Site', release_date_text: '2026-10-29' }
  const profile = { categories, favouriteSites: new Set(['My Site']), oldActresses: new Set<string>(), oldSites: new Set<string>(), stats: null }
  const groups = rankDiscovery([first, other], profile, Date.parse('2026-10-30'))
  assert.deepEqual(groups[0].map(item => item.id), [101])
  assert.match(groups[0][0].reason, /My Site/)
  assert.equal(groups[0][0].diversitySite, 'My Site')
})

test('similar scene queries use the site', async () => {
  const requests: any[] = []
  const original = globalThis.fetch
  globalThis.fetch = async (_url, init) => { requests.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ scenes: [], results: 0 }), { status: 200 }) }
  try {
    await similarRecommendations([{ ...scene(10, []), site: 'Wanted Site', studio: 'Other Studio' }], [], false)
    assert.ok(requests.some(request => request.sites?.includes('Wanted Site')))
    assert.ok(requests.every(request => !request.studios))
  } finally { globalThis.fetch = original }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame } from '../src/game.js'
import { dist, rooms, seals, stations, treasures, walkable } from '../src/map.js'

const noop = () => {}
const start = () => createGame({ play: noop, mood: noop }, noop, noop, noop)

// Advance the real game clock without the renderer. Bound every wait so a stuck
// route reports the player's location instead of hanging the test process.
function until(game, done, label, { slash = false, seconds = 30, hz = 30 } = {}) {
  const p = game.player
  for (let frame = 0; frame < seconds * hz && !done(); frame++) {
    if (game.mode !== 'play') break
    game.update(1 / hz, null, slash)
    assert.ok(walkable(p.x, p.z, game.broken.size === 3), 'left the walkable map')
  }
  assert.ok(done(), label + ' failed at ' + [p.x, p.z] + ' in mode ' + game.mode)
}

test('click routes respect the eclipse gate, including when two seals are broken', () => {
  const g = start()
  g.foes.length = 0
  g.broken.add(0).add(1)
  const throne = rooms.at(-1)
  g.command(throne)
  until(g, () => !g.target, 'approach gate')
  assert.equal(g.nearby()?.gate, true)
  g.interact()
  assert.equal(g.broken.size, 2)
  g.broken.add(2)
  g.command(throne)
  until(g, () => !g.target, 'cross gate')
  assert.ok(dist(g.player, throne) < .25)
})

test('each side aisle holds one permanent relic, also reachable at low frame rates', () => {
  const g=start()
  g.foes.length=0
  for(const t of treasures){
    g.command(t,null,t)
    until(g,()=>g.found.has(t),t.name,{hz:15})
    g.interact()
  }
  assert.equal(g.player.max,164)
  assert.equal(g.found.size,3)
  g.use(1)
  assert.equal(g.player.ward,5)
})

test('battle fear triggers both indicators, and an assisted change clears them', () => {
  const g = start()
  const p = g.player
  g.command(seals[0])
  until(g, () => p.wet, 'bladder indicator')
  assert.equal(p.soiled, false)
  until(g, () => p.soiled, 'bowel indicator')
  g.equip(1)
  assert.equal(p.brief, 0, 'a used brief requires a changing station')
  g.startChange(1, true)
  assert.equal(p.changing, false, 'cannot change in the field')
  g.command(stations[0], null, stations[0])
  until(g, () => g.mode === 'station', 'return to changing station')
  g.startChange(1, true)
  g.update(1 / 30)
  assert.ok(g.squire.changing && p.changing)
  until(g, () => !p.changing, 'assisted change', { seconds: 2 })
  assert.equal(p.brief, 1)
  assert.equal(p.fear, 0)
  assert.ok(!p.wet && !p.soiled && !g.squire.changing)
  g.equip(2)
  assert.equal(p.brief, 2)
})

test('defeat restores the latest station checkpoint and preserves earned upgrades', () => {
  const g=start()
  g.command(stations[0],null,stations[0])
  until(g,()=>g.mode==='station','first station')
  g.startChange(2,true)
  until(g,()=>!g.player.changing,'change')
  const checkpoint={x:g.player.x,z:g.player.z}
  g.broken.add(0).add(1).add(2)
  g.found.add(treasures[1])
  g.command(rooms.at(-1))
  until(g,()=>g.mode==='dead','defeat',{seconds:60})
  g.respawn()
  assert.equal(g.mode,'play')
  assert.equal(dist(checkpoint,g.player),0)
  assert.equal(g.player.hp,g.player.max)
  assert.equal(g.player.brief,2)
  assert.equal(g.broken.size,3)
  assert.equal(g.found.size,1)
  assert.ok(!g.player.wet&&!g.player.soiled)
  assert.ok(walkable(g.squire.x,g.squire.z,true))
})

test('clear all seals, change at each outpost, and defeat the Prelate with Aldric', () => {
  const g = start()
  const p = g.player
  for (const [i, seal] of seals.entries()) {
    g.command(seal, null, seal)
    until(g, () => !g.target, 'reach seal ' + i)
    until(g, () => g.foes.every(f => f.guard !== i || f.hp === 0),
      'clear guards ' + i, { slash: true })
    if (!g.broken.has(i)) g.interact()
    assert.ok(g.broken.has(i))

    const station = stations[i + 1]
    g.command(station, null, station)
    until(g, () => g.mode === 'station', 'reach station ' + i)
    const assisted = i !== 1
    g.startChange(i, assisted)
    g.update(1 / 30)
    assert.equal(g.squire.changing, assisted)
    until(g, () => !p.changing, 'finish change', { seconds: 4 })
    assert.equal(p.brief, i)
    assert.equal(p.hp, p.max)
    assert.equal(g.potions, 3)
  }
  const boss = g.foes.find(f => f.boss)
  g.command(null, boss)
  until(g, () => dist(p, boss) < 5, 'approach Prelate')
  g.use(2)
  g.use(1)
  until(g, () => g.mode === 'won', 'defeat Prelate')
  assert.equal(boss.hp, 0)
  assert.ok(g.aid > g.damage && g.damage > 0, 'Aldric should deal most of the damage')
})

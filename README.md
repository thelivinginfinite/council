# Vesperfall · The Hollow Choir

An original single-player Three.js action RPG chapter. Xenaria III leads the Teutonic Knights into a cathedral suspended over a frozen abyss. Her squire Aldric hits harder than she does. Keep him close, draw out the Hollow Choir and break the three seals guarding the Prelate.

## Play

Open [dist/Vesperfall.html](dist/Vesperfall.html) in a current desktop browser with WebGL 2 and hardware acceleration enabled. The standalone build includes the art, fonts, game and audio synthesis. Sound starts on the first key or pointer input.

The map shows the seals in gold, enemies in red, nearby relics in violet and changing stations in turquoise. Select a destination to travel there. Defeat the guardians in each wing, interact with its astrolabe and go through the eclipse gate in the Choir Steps. Each seal raises maximum health by 15. Optional relics grant permanent bonuses for this expedition.

| Input | Action |
| --- | --- |
| WASD or arrow keys | Move relative to the screen |
| Click ground, enemy or object | Walk, pursue and attack, or walk up and interact |
| Space or right click | Slash. Hold Space to repeat |
| Shift | Dodge |
| Q | Holy ward clears 35 fear and temporarily blocks damage |
| E | Order Aldric to use Hammerfall |
| R | Stun nearby enemies with Astral nova |
| 1 | Drink an elixir |
| F | Interact with a nearby station, seal or relic |
| I | Open the paper doll and select a brief. Drag the model to rotate |
| M | Open the cathedral map |
| Scroll wheel | Zoom |
| P | Toggle sound |
| Escape | Pause, see the controls or close a panel |

## Fear and care

Enemies and incoming damage raise fear. Xenaria trembles under pressure. A bladder accident at 55 fear lights the cyan gem on her belt and cape. A bowel accident at 90 lights the amber gem. The lower-left display reports both states. Fear fades after combat, but used briefs continue to affect movement until changed.

Clean briefs can be swapped in the inventory. Visit a turquoise cross to change a used brief, heal and restock elixirs. Choose a solo change or let Aldric assist in half the time. Station scenes remain fully armored.

| Brief | Effect | Movement loss per lit gem |
| --- | --- | --- |
| Ivory Vigil | 25% shorter dodge cooldown | 10% |
| Azure Bulwark | High absorbency, 2% slower base movement | 2% |
| Amethyst Veil | 28% less fear gain | 13% |

Death returns you to the last seal or station you used. Reloading the page starts a new expedition. Progress is held in memory.

## Development

Use Node.js 22.12 or newer and npm. Run the following in the repository root.

```sh
npm ci
npm run dev
npm test
npm run build
node tests/offline.mjs
```

The build produces a conventional Vite site and the self-contained `dist/Vesperfall.html`. The optional offline browser smoke test uses Chrome on Windows by default. Set `CHROME_PATH` to a Chromium executable on other systems.

The game uses procedural rigs, instanced architecture, custom shaders, browser-synthesized audio and locally bundled Cinzel and EB Garamond fonts. [ART.md](ART.md) records the prompts and saved paths for the three generated textures. The standalone file includes Three.js and font license texts.

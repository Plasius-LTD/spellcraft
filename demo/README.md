# Demo

Build the package and run:

```bash
npm run build
node demo/example.mjs
```

The demo prints a sample spellcraft access state and package metadata.

## Independent native world-effect consumer

`world-effects-native-consumer.mjs` qualifies the candidate's actual ESM and
CJS entry points separately. Copy it into a disposable npm consumer containing
the packed candidate and the released `@plasius/game-runtime@0.3.0`,
`@plasius/gpu-world-generator@0.2.0`, `@plasius/gpu-physics@0.2.0`,
`@plasius/gpu-model-renderer@0.9.0`, and `@plasius/gpu-model-voxel@0.2.0`.
Supply the previously admitted private MCC fixture's `catalog.json` and
`assets/` directory (hash-addressed original PVOX, associated credits and
licenses); it validates every raw and packed digest before using those assets.
No asset or player data is bundled with this package. The isolated fixture uses
synthetic actor grants and rates, not game authorization. Run
`node world-effects-native-consumer.mjs`. The receipt covers actual native
contact, finite vitality, swept voxel movement on anchor cancellation/expiry,
native occlusion-aware perception, and a lost-ACK save/reopen per effect.

## Independent native material/fluid world-effect consumer

Copy `material-fluid-native-host.ts`, `material-fluid-native-consumer.mjs`,
`material-fluid-gpu-browser.mjs`, `material-fluid-gpu.html` and
`material-fluid-gpu-proof.mjs` into the same disposable consumer described
above. In addition to the listed native packages, install exact published
`@plasius/game-inventory@0.1.0`, `@plasius/gpu-fluid@0.3.0` and
`@plasius/game-audio-spatial@0.3.2`. Run
`node material-fluid-native-consumer.mjs` and
`SPELLCRAFT_ENTRY=cjs node material-fluid-native-consumer.mjs` with Node24.
The actual inventory and boundary/volume ports prepare the projection before
the Spellcraft checker validates it, and the synthetic host CAS accepts both
together. Four lost-ACK restart trials cover place, salvage, water draw and
release. Native collision, acoustic and water surface/transport outcomes are
checked against actual geometry, not a placeholder state.

With local esbuild, Playwright and physical Chrome WebGPU, additionally run
`esbuild material-fluid-gpu-browser.mjs --bundle --platform=browser --format=esm --target=es2022 --outfile=gpu-bundle.mjs`
then `node material-fluid-gpu-proof.mjs`. Set PLAYWRIGHT_MODULE to a local
Playwright module if necessary. The browser fetches only the local fixture,
with real adapter and published GPU transport vs CPU equality.

## Independent spatial and dynamic burn-zone consumer

Copy `spatial-zone-native-consumer.mjs` into the same disposable native
consumer with admitted PVOX manifest/assets, actual packed candidate and the
previously listed released packages including `@plasius/game-audio-spatial`.
Run `node spatial-zone-native-consumer.mjs`; it tests both actual ESM and
CJS entries. The repulsion plan comes from published swept collision and
native body geometry, silence uses the actual game-audio-spatial direct path
and actual voxel obstacles, and entrant/exit native PVOX contact feeds the
actual Spellcraft material engine. Three independent Game Runtime lost ACK
saves per module entry reopen exact actor/body/field state. Use the inherited
material/fluid consumer and physical GPU probe independently to confirm
that the current stacked package does not change finite flow contracts.

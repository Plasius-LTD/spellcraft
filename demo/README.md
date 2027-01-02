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

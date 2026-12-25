# Shared Animation Clips (`/assets/animations/`)

Drop separate retargetable humanoid animation files (`.glb` or `.fbx`) here to drive every character in `src/data/characters.ts`:

- `idle.glb` (or `idle.fbx`)
- `walk.glb`
- `jump.glb`
- `crouch.glb`
- `block.glb`
- `lightPunch.glb`
- `heavyPunch.glb`
- `kick.glb`
- `hitStun.glb`
- `ko.glb`
- `taunt.glb` (optional — plays on intro/victory!)

> Per-character overrides can be set in `src/data/characters.ts` under `animations: { kick: '/assets/animations/karthik_kick.fbx' }`.
> Embedded clips inside a character's own `.glb` (if named `idle`, `walk`, `punch`, `kick`, etc.) are also discovered automatically.
> Root XZ translation is stripped during retargeting and vertical hip translation is scaled by `targetHipHeight / sourceHipHeight` to keep fighters locked to the fighting lane without floating or sliding.

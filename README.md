# SINGLES — 3D South Indian School Bathroom Fighter

A browser-based 2.5D one-on-one fighting game built with **Three.js + Vite + TypeScript**, set inside a late-afternoon South Indian school washroom where two students settle a "singles" fight.

Inspired by **Shadow Fight** (crisp silhouettes, snappy feel, hit-stop) and **Tekken 8** (dynamic camera polish, skewed HUD with damage trails).

---

## Key Features

- **GLB Rigged Character Pipeline** (`src/entities/characterLoader.ts`, `src/data/characters.ts`):
  - `GLTFLoader` configured with local **`DRACOLoader`** (`/decoders/draco/`), **`MeshoptDecoder`**, **`KTX2Loader`** (`/decoders/basis/`), and **`FBXLoader`** for separate FBX animations.
  - Auto-normalizes scale (`targetHeight * scale`), centers X/Z pivot, and shifts `box.min.y === 0` so every model stands flush on the wet floor.
  - Safe `SkeletonUtils.clone` allows P1 & P2 to select the same character.
  - Graceful **procedural fallback fighter** whenever a `.glb` file is missing or fails to decode.
- **Animation Retargeting** (`src/systems/animationRetargeter.ts`):
  - Fuzzy canonical bone-name mapper supporting **Mixamo**, **Ready Player Me**, **Blender Rigify**, **Unity Humanoid**, and **Unreal Mannequin** skeletons (plus per-character overrides).
  - Proportional hip height scaling, XZ root-motion stripping, smooth cross-fades, walk-speed matching (anti-foot-slide), and attack frame-data playback sync.
- **Bone-Attached Hitboxes & Hurtboxes** (`src/systems/boneBoxes.ts`):
  - Multi-segment hurtboxes (head, torso, legs) and active attack hitboxes (`lightPunch` → lead hand, `heavyPunch` → rear hand, `kick` → foot) attached to the live skeleton bones.
- **Physical Materials & Facial Morph Targets** (`src/entities/materialUpgrader.ts`):
  - Upgrades PBR materials to **`MeshPhysicalMaterial`**: skin sheen/subsurface warmth, wet cornea eyes (`clearcoat: 1.0`, `ior: 1.44`), fabric cotton sheen, alpha-tested anisotropic hair.
  - Auto-discovers facial blendshapes for **hit**, **KO**, **taunt**, and natural periodic **eye blinks**.
- **Character Select, Camera Presets & Debug Tools**:
  - Roster-driven **Character Select** screen (`KARTHIK`, `VIKRAM`, `ARJUN`) with live `GLB` / `FALLBACK` badges.
  - **5 Camera Presets** (`C` key): `DYNAMIC`, `SIDE 2.5D`, `CLOSE-UP`, `LOW ANGLE`, `WIDE`.
  - **Debug Overlays**: `H` Hitbox/Hurtbox/Pushbox wireframes · `V` Character wireframe · `B` Skeleton view (`SkeletonHelper`).
  - Live **FPS & triangle count** telemetry badge + periodic console logging.
- **South Indian School Bathroom Arena**: Real-time `Reflector` wet terrazzo floor, glazed teal dado tiles, weathered lime-plaster upper walls, 3 stalls (one ajar), granite washbasins with a real-time `Reflector` wall mirror, bucket & mug prop, and a single high barred window casting a golden afternoon sunbeam with dust motes.

---

## Drop-In GLB Models & Animations

- Place rigged models in **`public/assets/characters/`** (`karthik.glb`, `vikram.glb`, `arjun.glb`) — see [public/assets/characters/README.md](public/assets/characters/README.md).
- Place shared animation clips (`.glb` or `.fbx`) in **`public/assets/animations/`** (`idle.glb`, `walk.glb`, `lightPunch.glb`, `heavyPunch.glb`, `kick.glb`, `block.glb`, `hitStun.glb`, `ko.glb`, `taunt.glb`) — see [public/assets/animations/README.md](public/assets/animations/README.md).
- Configure roster entries, scales, bone overrides, morph maps, and material settings in `src/data/characters.ts`.

---

## Controls

| Action | Player 1 (Keyboard) | Player 2 (Keyboard) | Gamepad (Standard) |
| :--- | :--- | :--- | :--- |
| Move Left / Right | `A` / `D` | `←` / `→` | D-pad / Left Stick |
| Block | Hold `Back` or `Space` | Hold `Back` or `Right Shift` | Hold `Back` or `LB`/`RB`/`LT`/`RT` |
| Jump | `W` | `↑` | D-pad Up / Stick Up |
| Crouch | `S` | `↓` | D-pad Down / Stick Down |
| Light Punch (Jab) | `J` | `,` or `Numpad 1` | `X` / `Square` |
| Heavy Punch | `K` | `.` or `Numpad 2` | `Y` / `Triangle` |
| Kick | `L` | `/` or `Numpad 3` | `A` / `B` / `Cross` / `Circle` |

**Tools & Debug Keys:**
- `C` — Cycle camera presets (`DYNAMIC` / `SIDE 2.5D` / `CLOSE-UP` / `LOW ANGLE` / `WIDE`)
- `H` — Toggle bone-attached hitbox (red), hurtboxes (green), and pushbox (yellow)
- `V` — Toggle character wireframe
- `B` — Toggle `SkeletonHelper` bone view
- `M` — Mute / unmute procedural Web Audio SFX
- `Esc` / `P` — Pause / resume
- `R` — Quick rematch

---

## Running & Testing

```bash
npm install
npm run dev       # Start Vite dev server
npm test          # Run all unit tests (Node 22.6+ native test runner)
npm run typecheck # Run TypeScript strict type checking
npm run build     # Type-check and build production bundle to dist/
```

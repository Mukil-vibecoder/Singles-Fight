# Character Models (`/assets/characters/`)

Drop rigged humanoid `.glb` files here matching the `modelPath` entries in `src/data/characters.ts`:

- `karthik.glb`
- `vikram.glb`
- `arjun.glb`

### Recommended Export Spec
- Format: **glTF Binary (`.glb`)** — supports **DRACO**, **Meshopt**, and **KTX2** Basis Universal textures out of the box (local decoders in `/decoders/`).
- Skeleton: Standard humanoid rig (**Mixamo**, **Ready Player Me**, **Blender Rigify**, **Unity Humanoid**, or **Unreal Mannequin**). Bone names are auto-mapped and retargeted by `src/systems/animationRetargeter.ts`.
- Pose: T-pose or A-pose rest frame facing **`+Z`** (or set `facingOffsetY` in `src/data/characters.ts`).
- Scale & Pivot: Auto-normalized to `targetHeight * scale` meters and shifted so `box.min.y === 0` at the feet midpoint.
- Optional Facial Morph Targets: ARKit / Ready Player Me / Blender names (`eyeBlinkLeft`, `eyeBlinkRight`, `jawOpen`, `browDownLeft`, `browInnerUp`, `mouthFrownLeft`, `mouthSmileLeft`, etc.) automatically drive **hit**, **KO**, **taunt**, and **blink** expressions.
- Missing files cleanly fall back to the built-in articulated procedural fighter with no crash.

### Optional Compression (`gltf-transform`)
```bash
npx @gltf-transform/cli optimize input.glb karthik.glb --compress draco --texture-compress ktx2
```

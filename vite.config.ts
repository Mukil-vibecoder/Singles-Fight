import { defineConfig, type Plugin } from 'vite';

/**
 * Fixes Three.js r170 FBXLoader crash:
 * "TypeError: Cannot read properties of undefined (reading 'a')"
 * when an exported FBX contains an empty LayerElementNormal[0] node without a .Normals array.
 * (Missing normals are automatically computed by Three.js via computeVertexNormals().)
 */
function fbxEmptyNormalsFix(): Plugin {
  const TARGET = 'if ( geoNode.LayerElementNormal ) {';
  const REPLACEMENT =
    'if ( geoNode.LayerElementNormal && geoNode.LayerElementNormal[ 0 ] && geoNode.LayerElementNormal[ 0 ].Normals ) {';

  return {
    name: 'fbx-empty-normals-fix',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/');
      if (!normalized.includes('loaders/FBXLoader.js')) return null;
      if (!code.includes(TARGET)) return null;
      return {
        code: code.replace(TARGET, REPLACEMENT),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [fbxEmptyNormalsFix()],
  optimizeDeps: {
    exclude: ['three/examples/jsm/loaders/FBXLoader.js'],
  },
  server: {
    port: 5173,
    open: false,
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});

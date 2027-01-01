// Bundles tests/test_<name>.ts and runs it: node tests/run.cjs parser
const { buildSync } = require('esbuild');
const name = process.argv[2];
const outfile = `dist-tests/test_${name}.cjs`;
buildSync({
  entryPoints: [`tests/test_${name}.ts`], bundle: true, platform: 'node', outfile, logLevel: 'warning', loader: { '.wasm': 'empty' },
  // Stores read localStorage while loading, which Node does not have.
  banner: { js: 'globalThis.localStorage = { getItem: () => null, setItem() {} };' },
});
require(`../${outfile}`);

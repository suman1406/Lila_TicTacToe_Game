const resolve = require('@rollup/plugin-node-resolve');
const commonjs = require('@rollup/plugin-commonjs');
const json = require('@rollup/plugin-json');
const { babel } = require('@rollup/plugin-babel');
const typescript = require('@rollup/plugin-typescript');

const extensions = ['.mjs', '.js', '.ts', '.json'];

module.exports = {
  input: './src/main.ts',
  output: {
    file: 'build/index.js',
    banner: 'var exports = {};'
  },
  plugins: [
    resolve({ extensions }),
    typescript(),
    json(),
    commonjs({ extensions }),
    babel({
      extensions,
      babelHelpers: 'bundled'
    })
  ],
  external: ['nakama-runtime']
};

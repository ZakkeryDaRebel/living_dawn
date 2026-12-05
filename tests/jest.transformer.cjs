const { createTransformer } = require('@swc/jest')

const swcTransformer = createTransformer({
  jsc: {
    parser: { syntax: 'typescript', tsx: true },
    transform: { react: { runtime: 'automatic' } },
    target: 'es2022',
  },
  module: { type: 'commonjs' },
})

module.exports = {
  process(source, filename, options) {
    // Vite evaluates import.meta.env; Jest runs the same source as CommonJS.
    // Map that Vite expression to environment values initialized by jest.setup.
    const jestSource = source.replace(/\bimport\.meta\.env\b/g, 'process.env')
    return swcTransformer.process(jestSource, filename, options)
  },
}

module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.ts', '<rootDir>/tests/**/*.test.tsx'],
  transform: {
    '^.+/src/model/SupabaseService\\.ts$': '<rootDir>/tests/jest.transformer.cjs',
    '^.+\\.[tj]sx?$': ['@swc/jest', {
      jsc: {
        parser: { syntax: 'typescript', tsx: true },
        transform: { react: { runtime: 'automatic' } },
        target: 'es2022',
      },
      module: { type: 'commonjs' },
    }],
  },
  moduleNameMapper: {
    '^https://esm\\.sh/@supabase/supabase-js@2$': '<rootDir>/tests/edge/supabaseClientMock.ts',
    '\\.(css)$': '<rootDir>/tests/styleMock.cjs',
  },
  setupFilesAfterEnv: ['<rootDir>/tests/jest.setup.ts'],
  collectCoverageFrom: [
    '<rootDir>/src/**/*.{ts,tsx}',
    '!<rootDir>/src/**/*.d.ts',
    '<rootDir>/supabase/functions/**/*.ts',
  ],
  coverageThreshold: {
    global: { lines: 80.1, branches: 80.1 },
    './supabase/functions/_shared/**/*.ts': { lines: 90, branches: 70 },
    './supabase/functions/ask-living-dawn/index.ts': { lines: 90, branches: 58 },
    './supabase/functions/delete-account/index.ts': { lines: 90, branches: 70 },
    './supabase/functions/embed-blog-post/index.ts': { lines: 90, branches: 68 },
  },
  clearMocks: true,
}

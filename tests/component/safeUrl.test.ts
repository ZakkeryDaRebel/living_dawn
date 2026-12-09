import { safeNavigationUrl } from '../../src/component/safeUrl'

describe('safeNavigationUrl', () => {
  it.each(['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', '//evil.example/path', '/\\\\evil.example/path'])('rejects unsafe or protocol-relative URL %s', (url) => {
    expect(safeNavigationUrl(url)).toBeNull()
  })

  it('allows HTTPS URLs and same-site paths', () => {
    expect(safeNavigationUrl('https://example.test/article')).toBe('https://example.test/article')
    expect(safeNavigationUrl('/#services')).toBe('/#services')
  })

  it('only allows mail links when explicitly enabled', () => {
    expect(safeNavigationUrl('mailto:hello@example.test')).toBeNull()
    expect(safeNavigationUrl('mailto:hello@example.test', true)).toBe('mailto:hello@example.test')
  })
})

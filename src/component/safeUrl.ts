export function safeNavigationUrl(value: string, allowMailto = false): string | null {
  const candidate = value.trim()
  if (!candidate || candidate.startsWith('//')) return null
  if (candidate.startsWith('#')) return candidate
  if (candidate.startsWith('/')) {
    try {
      return new URL(candidate, 'https://living-dawn.invalid').origin === 'https://living-dawn.invalid' ? candidate : null
    } catch {
      return null
    }
  }
  try {
    const url = new URL(candidate)
    const allowedProtocols = allowMailto ? ['https:', 'http:', 'mailto:'] : ['https:', 'http:']
    return allowedProtocols.includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

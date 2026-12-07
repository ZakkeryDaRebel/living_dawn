import { splitMarkdownParagraphs } from '../../src/model/MarkdownParagraphs'

describe('splitMarkdownParagraphs', () => {
  it('returns trimmed paragraphs in order and normalizes Windows line endings', () => {
    expect(splitMarkdownParagraphs('  First paragraph.\r\n\r\nSecond paragraph.\r\n\r\n  Third paragraph.  ')).toEqual([
      'First paragraph.', 'Second paragraph.', 'Third paragraph.',
    ])
  })

  it('ignores repeated blank lines and empty input', () => {
    expect(splitMarkdownParagraphs('\n\nOnly one paragraph.\n \n\nStill one paragraph.\n\n')).toEqual([
      'Only one paragraph.', 'Still one paragraph.',
    ])
    expect(splitMarkdownParagraphs(' \r\n \n ')).toEqual([])
  })
})

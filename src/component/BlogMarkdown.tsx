import type { ReactNode } from 'react'

function safeLink(value: string): string | null {
  try {
    const url = new URL(value)
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

function inlineMarkdown(text: string): ReactNode[] {
  const token = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`/g
  const result: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0
  while ((match = token.exec(text)) !== null) {
    if (match.index > lastIndex) result.push(text.slice(lastIndex, match.index))
    if (match[1] !== undefined) {
      const href = safeLink(match[2])
      result.push(href ? <a key={key++} href={href} rel="noreferrer">{match[1]}</a> : match[1])
    } else if (match[3] !== undefined || match[4] !== undefined) {
      result.push(<strong key={key++}>{match[3] ?? match[4]}</strong>)
    } else if (match[5] !== undefined || match[6] !== undefined) {
      result.push(<em key={key++}>{match[5] ?? match[6]}</em>)
    } else {
      result.push(<code key={key++}>{match[7]}</code>)
    }
    lastIndex = token.lastIndex
  }
  if (lastIndex < text.length) result.push(text.slice(lastIndex))
  return result
}

type Block = { kind: 'text' | 'code'; text: string }

function markdownBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let paragraph: string[] = []
  let code: string[] = []
  let inCode = false
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'text', text: paragraph.join('\n').trim() })
    paragraph = []
  }
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        blocks.push({ kind: 'code', text: code.join('\n') })
        code = []
        inCode = false
      } else {
        flushParagraph()
        inCode = true
      }
    } else if (inCode) code.push(line)
    else if (!line.trim()) flushParagraph()
    else paragraph.push(line)
  }
  if (inCode) blocks.push({ kind: 'code', text: code.join('\n') })
  flushParagraph()
  return blocks
}

export function BlogMarkdown({ markdown }: { markdown: string }) {
  return <div className="blog-markdown">{markdownBlocks(markdown).map((block, index) => {
    if (block.kind === 'code') return <pre key={index}><code>{block.text}</code></pre>
    const heading = block.text.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      const content = inlineMarkdown(heading[2])
      if (level === 1) return <h2 key={index}>{content}</h2>
      if (level === 2) return <h3 key={index}>{content}</h3>
      return <h4 key={index}>{content}</h4>
    }
    if (block.text.startsWith('> ')) return <blockquote key={index}>{inlineMarkdown(block.text.slice(2).replace(/\n> ?/g, ' '))}</blockquote>
    const lines = block.text.split('\n')
    const unordered = lines.every((line) => /^\s*[-*+]\s+/.test(line))
    const ordered = lines.every((line) => /^\s*\d+\.\s+/.test(line))
    if (unordered || ordered) {
      const List = ordered ? 'ol' : 'ul'
      return <List key={index}>{lines.map((line, lineIndex) => <li key={lineIndex}>{inlineMarkdown(line.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, ''))}</li>)}</List>
    }
    return <p key={index}>{inlineMarkdown(block.text.replace(/\n/g, ' '))}</p>
  })}</div>
}

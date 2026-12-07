/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { BlogMarkdown } from '../../src/component/BlogMarkdown'

describe('BlogMarkdown', () => {
  it('renders headings, paragraphs, inline formatting, and safe links as React content', () => {
    render(<BlogMarkdown markdown={'# Start here\n\nA **gentle** *practice* with `breath`. [Read more](https://example.test/story).'} />)

    expect(screen.getByRole('heading', { name: 'Start here' })).toBeInTheDocument()
    expect(screen.getByText('gentle').tagName).toBe('STRONG')
    expect(screen.getByText('practice').tagName).toBe('EM')
    expect(screen.getByText('breath').tagName).toBe('CODE')
    expect(screen.getByRole('link', { name: 'Read more' })).toHaveAttribute('href', 'https://example.test/story')
  })

  it('renders lists, quotes, code blocks, and headings of different levels', () => {
    render(<BlogMarkdown markdown={'## A section\n\n### A note\n\n#### A detail\n\n> A quiet reminder.\n\n- one\n- two\n\n1. first\n2. second\n\n```\ncode <safe>\n```'} />)

    expect(screen.getByRole('heading', { level: 3, name: 'A section' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'A note' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 4, name: 'A detail' })).toBeInTheDocument()
    expect(screen.getByText('A quiet reminder.').closest('blockquote')).toBeInTheDocument()
    expect(screen.getByText('one').closest('ul')).toBeInTheDocument()
    expect(screen.getByText('first').closest('ol')).toBeInTheDocument()
    expect(screen.getByText('code <safe>')).toBeInTheDocument()
  })

  it('does not turn unsafe link protocols or raw HTML into executable markup', () => {
    const { container } = render(<BlogMarkdown markdown={'[bad](javascript:alert(1)) <img src=x onerror=alert(1)>'} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.querySelector('img')).not.toBeInTheDocument()
    expect(container.querySelector('.blog-markdown')).toHaveTextContent('bad')
    expect(screen.getByText(/<img src=x onerror=alert/)).toBeInTheDocument()
  })

  it('renders empty content and unfinished fenced code safely', () => {
    const { rerender, container } = render(<BlogMarkdown markdown="" />)
    expect(container.querySelector('.blog-markdown')).toBeEmptyDOMElement()
    rerender(<BlogMarkdown markdown={'```ts\nconst calm = true'} />)
    expect(screen.getByText('const calm = true')).toBeInTheDocument()
  })
})

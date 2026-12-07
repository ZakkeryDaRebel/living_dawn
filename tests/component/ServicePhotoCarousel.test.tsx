/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ServicePhotoCarousel } from '../../src/component/ServicePhotoCarousel'

const photos = [
  { path: 'service/one.jpg', url: 'https://images.test/one.jpg' },
  { path: 'service/two.jpg', url: 'https://images.test/two.jpg' },
]

describe('ServicePhotoCarousel', () => {
  afterEach(() => jest.useRealTimers())

  it('omits the carousel for no photos and displays a single photo without navigation', () => {
    const empty = render(<ServicePhotoCarousel photos={[]} serviceName="Yoga" />)
    expect(empty.container.firstChild).toBeNull()
    empty.unmount()

    render(<ServicePhotoCarousel photos={[photos[0]]} serviceName="Yoga" />)
    expect(screen.getByRole('img', { name: 'Yoga, photo 1 of 1' })).toHaveAttribute('src', photos[0].url)
    expect(screen.queryByRole('button', { name: /photo/ })).not.toBeInTheDocument()
  })

  it('cycles with controls, dots, image clicks, and the ten-second timer', () => {
    jest.useFakeTimers()
    render(<ServicePhotoCarousel photos={photos} serviceName="Yoga" />)
    expect(screen.getByRole('img', { name: 'Yoga, photo 1 of 2' })).toHaveAttribute('src', photos[0].url)
    fireEvent.click(screen.getByRole('button', { name: 'Previous Yoga photo' }))
    expect(screen.getByRole('img', { name: 'Yoga, photo 2 of 2' })).toHaveAttribute('src', photos[1].url)
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 1' }))
    expect(screen.getByRole('img', { name: 'Yoga, photo 1 of 2' })).toHaveAttribute('src', photos[0].url)
    fireEvent.click(screen.getByRole('img', { name: 'Yoga, photo 1 of 2' }))
    expect(screen.getByRole('img', { name: 'Yoga, photo 2 of 2' })).toHaveAttribute('src', photos[1].url)
    act(() => { jest.advanceTimersByTime(10_000) })
    expect(screen.getByRole('img', { name: 'Yoga, photo 1 of 2' })).toHaveAttribute('src', photos[0].url)
  })
})

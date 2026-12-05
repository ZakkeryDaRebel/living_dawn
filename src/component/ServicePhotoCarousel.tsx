import { useEffect, useState } from 'react'
import type { ServicePhoto } from '../model/types'

export function ServicePhotoCarousel({ photos, serviceName }: { photos: ServicePhoto[]; serviceName: string }) {
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (photos.length < 2) return
    const timer = window.setInterval(() => setActiveIndex((current) => (current + 1) % photos.length), 10_000)
    return () => window.clearInterval(timer)
  }, [photos.length])

  if (!photos.length) return null
  const move = (step: number) => setActiveIndex((current) => (current + step + photos.length) % photos.length)
  const activePhoto = photos[activeIndex]

  return <div className="service-photo-carousel" aria-label={`${serviceName} photos`}>
    <img src={activePhoto.url} alt={`${serviceName}, photo ${activeIndex + 1} of ${photos.length}`} onClick={() => photos.length > 1 && move(1)} />
    {photos.length > 1 && <>
      <button type="button" className="carousel-arrow carousel-previous" aria-label={`Previous ${serviceName} photo`} onClick={() => move(-1)}>‹</button>
      <button type="button" className="carousel-arrow carousel-next" aria-label={`Next ${serviceName} photo`} onClick={() => move(1)}>›</button>
      <div className="carousel-dots" aria-label="Choose a photo">{photos.map((photo, index) => <button type="button" key={photo.path} className={index === activeIndex ? 'active' : ''} aria-label={`Show photo ${index + 1}`} aria-current={index === activeIndex ? 'true' : undefined} onClick={() => setActiveIndex(index)} />)}</div>
    </>}
  </div>
}

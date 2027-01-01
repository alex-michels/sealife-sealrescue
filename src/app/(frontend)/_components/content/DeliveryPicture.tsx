'use client'

import { useState, type ImgHTMLAttributes } from 'react'

type Props = {
  image: Pick<
    ImgHTMLAttributes<HTMLImageElement>,
    'alt' | 'src' | 'srcSet' | 'sizes' | 'className' | 'width' | 'height'
  >
  sources: { type: string; srcSet: string }[]
}

/** Native picture selection considers support, not a network failure. Retry locally once. */
export function DeliveryPicture({ image, sources }: Props) {
  const [offline, setOffline] = useState(false)
  if (offline) {
    // eslint-disable-next-line @next/next/no-img-element -- same-origin emergency fallback
    return <img {...image} alt={image.alt} loading="lazy" />
  }
  return (
    <picture className="contents">
      {sources.map((source) => (
        <source key={source.type} {...source} sizes={image.sizes} />
      ))}

      <img {...image} alt={image.alt} loading="lazy" onError={() => setOffline(true)} />
    </picture>
  )
}

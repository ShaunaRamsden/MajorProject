import { useEffect, useState } from 'react'

type LoadPhoto = () => Promise<Blob | undefined>
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

export function ProfileAvatar({ displayName, loadPhoto }: { displayName: string; loadPhoto?: LoadPhoto }) {
  const [photo, setPhoto] = useState<{ source: string; name: string; loader: LoadPhoto }>()
  const initials = displayName.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]?.toLocaleUpperCase('en-GB')).join('')
  const source = photo?.loader === loadPhoto && photo?.name === displayName ? photo.source : undefined

  useEffect(() => {
    if (!loadPhoto) return
    let active = true
    let url: string | undefined
    void Promise.resolve().then(loadPhoto).then((image) => {
      if (!active || !image?.size || image.size > 5 * 1024 * 1024 || !imageTypes.has(image.type)) return
      url = URL.createObjectURL(image)
      setPhoto({ source: url, name: displayName, loader: loadPhoto })
    }).catch(() => {
      // Photo availability is independent of workspace access.
    })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [displayName, loadPhoto])

  return (
    <div className="avatar" aria-label={displayName} role="img" title={displayName}>
      {source ? <img src={source} alt="" onError={() => setPhoto(undefined)} /> : initials}
    </div>
  )
}

import { Office365UsersService } from '../generated/services/Office365UsersService'

function imageType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png'
}

export async function loadAccountPhoto(id: string) {
  const result = await Office365UsersService.UserPhoto_V2(id)
  if (!result.success) return
  const data: unknown = result.data
  if (data instanceof Blob) return data
  const content = typeof data === 'object' && data !== null && '$content' in data ? data.$content : data
  if (typeof content !== 'string') return
  const base64 = content.replace(/^data:image\/(?:jpeg|png);base64,/i, '')
  if (base64.length > 7_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return
  const bytes = Uint8Array.from(atob(base64), (value) => value.charCodeAt(0))
  const type = imageType(bytes)
  if (type) return new Blob([bytes], { type })
}

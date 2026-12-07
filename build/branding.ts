import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import type { Plugin } from 'vite'

const assetNames = { logoLight: 'logo-light', logoDark: 'logo-dark', banner: 'banner', header: 'header' } as const
type Asset = keyof typeof assetNames
const moduleId = 'virtual:apsi-brand'
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const imageChunks = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS'])

export function stripPngMetadata(image: Buffer): Buffer {
  const invalid = () => new Error('The supplied brand asset is not a supported PNG image.')
  if (!image.subarray(0, 8).equals(pngSignature)) throw invalid()
  const chunks: Uint8Array[] = [pngSignature]
  let offset = 8
  let hasPixels = false

  while (offset + 12 <= image.length) {
    const size = image.readUInt32BE(offset)
    const type = image.toString('ascii', offset + 4, offset + 8)
    const next = offset + size + 12
    if (next > image.length || !/^[A-Za-z]{4}$/.test(type)) throw invalid()
    if (offset === 8 && (type !== 'IHDR' || size !== 13)) throw invalid()
    if (type === 'IHDR') {
      if (offset !== 8 || !image.readUInt32BE(offset + 8) || !image.readUInt32BE(offset + 12) ||
          image.readUInt32BE(offset + 8) > 4096 || image.readUInt32BE(offset + 12) > 4096) throw invalid()
    }
    if (type === 'IDAT') hasPixels = true
    if (imageChunks.has(type)) chunks.push(image.subarray(offset, next))
    else if (/^[A-Z]/.test(type)) throw invalid()

    if (type === 'IEND') {
      if (size !== 0 || !hasPixels) throw invalid()
      return Buffer.concat(chunks)
    }
    offset = next
  }

  throw invalid()
}

function readBrandAssets(root: string): [Asset, Buffer][] {
  const configFile = resolve(root, process.env.APSI_BRAND_CONFIG ?? '.branding.local.json')
  try {
    const config: unknown = JSON.parse(readFileSync(configFile, 'utf8'))
    if (typeof config !== 'object' || config === null || Array.isArray(config)) throw new Error()
    const assets = config as Partial<Record<Asset, unknown>>
    if (typeof assets.logoLight !== 'string' ||
        Object.keys(assets).some((key) => !Object.hasOwn(assetNames, key))) throw new Error()

    const images: [Asset, Buffer][] = []
    for (const key of Object.keys(assetNames) as Asset[]) {
      const file = assets[key]
      if (file === undefined) continue
      if (typeof file !== 'string' || !file.trim()) throw new Error()
      const source = realpathSync(resolve(dirname(configFile), file))
      const location = relative(realpathSync(root), source)
      if (!isAbsolute(location) && location !== '..' && !location.startsWith(`..${sep}`)) throw new Error()
      const fileInfo = statSync(source)
      if (!fileInfo.isFile() || fileInfo.size > 8 * 1024 * 1024) throw new Error()
      images.push([key, stripPngMetadata(readFileSync(source))])
    }
    return images
  } catch {
    throw new Error('Private branding needs a local JSON configuration with an approved PNG logo outside the repository and optional PNG dark logo, banner and header images. Each image must fit within 4096 × 4096 pixels and 8 MiB.')
  }
}

export function brandingPlugin({ privateBrand, dev, root }: { privateBrand: boolean; dev: boolean; root: string }): Plugin {
  const assets = privateBrand ? readBrandAssets(root) : []
  return {
    name: 'apsi-branding',
    resolveId(id) {
      return id === moduleId ? `\0${moduleId}` : undefined
    },
    load(id) {
      if (id !== `\0${moduleId}`) return
      const entries = assets.map(([key, bytes]) => {
        if (dev) return `${key}: 'data:image/png;base64,${bytes.toString('base64')}'`
        const reference = this.emitFile({ type: 'asset', fileName: `assets/brand-${assetNames[key]}.png`, source: bytes })
        return `${key}: import.meta.ROLLUP_FILE_URL_${reference}`
      })
      return `export default { ${entries.join(', ')} }`
    },
  }
}

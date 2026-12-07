import { afterEach, expect, it, vi } from 'vitest'
import { brandingPlugin, stripPngMetadata } from '../../build/branding'

const sample = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a43kAAAAASUVORK5CYII=', 'base64')

afterEach(() => vi.unstubAllEnvs())

it('discards non-visual PNG chunks and appended bytes', () => {
  const label = Buffer.from('Author\0Local metadata')
  const header = Buffer.alloc(8)
  header.writeUInt32BE(label.length)
  header.write('tEXt', 4)
  const input = Buffer.concat([sample.subarray(0, 33), header, label, Buffer.alloc(4), sample.subarray(33), label])
  expect(stripPngMetadata(input)).toEqual(sample)
  expect(() => stripPngMetadata(input.subarray(0, 40))).toThrow('supported PNG')
})

it('keeps local configuration optional for a standard build and requires it for private mode', () => {
  vi.stubEnv('APSI_BRAND_CONFIG', '/missing-apsi-brand-test.json')
  expect(() => brandingPlugin({ privateBrand: false, dev: false, root: process.cwd() })).not.toThrow()
  expect(() => brandingPlugin({ privateBrand: true, dev: false, root: process.cwd() })).toThrow('Private branding needs a local JSON configuration')
})

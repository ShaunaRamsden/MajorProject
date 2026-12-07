import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ProfileAvatar } from '../components/ProfileAvatar'

it('displays an account photo, restores initials for an invalid image and releases its URL', async () => {
  const create = vi.fn(() => 'blob:example-photo')
  const revoke = vi.fn()
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }))
  try {
    const loadPhoto = async () => new Blob(['test image'], { type: 'image/png' })
    const view = render(<ProfileAvatar displayName="Example Learner" loadPhoto={loadPhoto} />)
    const avatar = screen.getByRole('img', { name: 'Example Learner' })
    expect(avatar.textContent).toBe('EL')
    await act(async () => {})
    const image = within(avatar).getByAltText('')
    expect(image.getAttribute('src')).toBe('blob:example-photo')
    fireEvent.error(image)
    expect(avatar.textContent).toBe('EL')
    view.unmount()
    expect(revoke).toHaveBeenCalledWith('blob:example-photo')
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps the account initials when a photo cannot be loaded', async () => {
  const loadPhoto = vi.fn().mockRejectedValue(new Error('Unavailable'))
  render(<ProfileAvatar displayName="Example User" loadPhoto={loadPhoto} />)
  await act(async () => {})
  expect(screen.getByRole('img', { name: 'Example User' }).textContent).toBe('EU')
})

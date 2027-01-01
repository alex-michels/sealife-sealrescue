// @vitest-environment jsdom

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GameDetail from '@/app/(frontend)/[site]/[locale]/games/[slug]/page'

// CI starts with an empty CMS. Exercise the real page and player, supplying only the game record.
vi.mock('@/app/(frontend)/_components/content/getGames', () => ({
  findGameBySlug: async (locale: string, slug: string) => ({
    slug,
    title: locale === 'ru' ? 'Тюль-Охотник' : 'Seal The Hunter',
    embed:
      slug === 'seal-the-hunter'
        ? '/games/seal-hunt-v1/index.html'
        : '/games/seal-run-v1/index.html',
    excerpt: 'Catch fish in 60 seconds.',
    how: 'Arrow keys',
  }),
}))

afterEach(cleanup)

async function openGame(locale: string, slug = 'seal-the-hunter', s?: string | string[]) {
  const params = Promise.resolve({ site: 'sealife', locale, slug })
  const searchParams = Promise.resolve({ s, lang: 'de', game: 'untrusted', seed: '1' })
  return render(await GameDetail({ params, searchParams }))
}

describe('SH-15 · embedded Seal The Hunter', () => {
  it.each([
    ['ru', 'Тюль-Охотник', 'Развернуть', 'Свернуть'],
    ['en', 'Seal The Hunter', 'Expand', 'Exit'],
  ])(
    'keeps the %s round mounted through expansion and dismissal',
    async (locale, title, expand, exit) => {
      const page = await openGame(locale)
      const dialog = page.getByRole('dialog', { name: title }) as HTMLDialogElement
      const frame = page.getByTitle(title) as HTMLIFrameElement
      const src = `/games/seal-hunt-v1/index.html?lang=${locale}&game=seal-the-hunter`
      expect(frame.getAttribute('src')).toBe(src)
      expect(frame.getAttribute('loading')).toBe('lazy')
      expect(frame.compareDocumentPosition(page.getByText('Arrow keys'))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      )

      // jsdom does not implement the dialog top layer. The browser provides these methods.
      dialog.close = vi.fn()
      dialog.show = vi.fn()
      dialog.showModal = vi.fn()
      const toggle = page.getByRole('button', { name: expand })
      const game = frame.contentWindow!
      game.addEventListener('keydown', (event) => event.preventDefault(), { once: true })
      fireEvent.click(toggle)
      expect(dialog.showModal).toHaveBeenCalledOnce()
      expect(page.getByRole('button', { name: exit }).getAttribute('aria-expanded')).toBe('true')
      expect(page.getByTitle(title)).toBe(frame)
      fireEvent.keyDown(game, { key: 'Escape' })
      fireEvent.keyDown(game, { key: 'Escape', repeat: true })
      expect(dialog.show).not.toHaveBeenCalled()
      fireEvent.keyDown(game, { key: 'Escape' })
      expect(dialog.show).toHaveBeenCalledOnce()
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(page.getByTitle(title)).toBe(frame)
      expect(frame.getAttribute('src')).toBe(src)
      fireEvent.click(toggle)
      fireEvent(dialog, new Event('cancel', { cancelable: true }))
      expect(dialog.show).toHaveBeenCalledTimes(2)
      expect(page.getByTitle(title)).toBe(frame)
    },
  )

  it.each(['0', '21', '188'])(
    'forwards the single challenge score %s to the localized frame',
    async (s) => {
      const page = await openGame('ru', 'seal-the-hunter', s)
      expect(page.container.querySelector('iframe')?.getAttribute('src')).toBe(
        `/games/seal-hunt-v1/index.html?lang=ru&game=seal-the-hunter&s=${s}`,
      )
    },
  )

  it.each([['189'], ['-1'], ['01'], ['4&lang=ru'], [['4', '5']]])(
    'ignores malformed or repeated challenge values (%j)',
    async (s) => {
      const page = await openGame('en', 'seal-the-hunter', s)
      expect(page.container.querySelector('iframe')?.getAttribute('src')).toBe(
        '/games/seal-hunt-v1/index.html?lang=en&game=seal-the-hunter',
      )
    },
  )

  it('EU-05 · does not mount a game record with an unreviewed slug', async () => {
    const page = await openGame('en', 'unknown')
    expect(page.container.querySelector('iframe')).toBeNull()
    expect(page.getByText('This game is currently unavailable.')).toBeTruthy()
  })

  it('leaves other games in their original inline frame', async () => {
    const page = await openGame('en', 'seal-run', '45')
    expect(page.queryByRole('dialog')).toBeNull()
    expect(page.container.querySelector('iframe')?.getAttribute('src')).toBe(
      '/games/seal-run-v1/index.html?lang=en&game=seal-run',
    )
  })
})

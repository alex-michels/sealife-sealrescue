import { test, expect, type Page } from '@playwright/test'

/**
 * BIO-01..BIO-06 — safety contract of the public «found a seal» guidance.
 *
 * Порядок блоков важен. Сначала объясняем нормальное поведение, затем запреты и причины позвонить.
 */

const BASE = 'http://localhost:3000'
const url = (locale: string) => `${BASE}/${locale}/what-to-do?site=sealrescue`

/** Вертикальная позиция первого совпадения текста — для проверки порядка блоков. */
async function topOf(page: Page, text: RegExp) {
  const box = await page.getByText(text).first().boundingBox()
  expect(box, `не найден блок: ${text}`).not.toBeNull()
  return box!.y
}

test.describe('«Нашёл тюленя» — контракт безопасности (RU)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(url('ru'))
  })

  test('главное сообщение: тюлень на берегу обычно в порядке, одиночество не доказывает, что детёныша бросили', async ({
    page,
  }) => {
    const lead = page.getByText(/одинокий детёныш не обязательно брошен/i)
    await expect(lead).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Источники' })).toContainText(
      'Машинный перевод',
    )
    await expect(page.getByText(/люди рядом могут помешать ей вернуться/i)).toBeVisible()
  })

  test('есть запрет возвращать тюленя в воду', async ({ page }) => {
    await expect(page.getByText(/не сталкивайте и не относите тюленя в воду/i)).toBeVisible()
    await expect(page.getByText(/не поливайте водой и не накрывайте/i)).toBeVisible()
    await expect(page.getByText(/не кормите и не поите/i)).toBeVisible()
    await expect(page.getByText(/не перевозите сами/i)).toBeVisible()
  })

  test('есть предупреждение про укусы и зоонозы — защита читателя, а не только животного', async ({
    page,
  }) => {
    const bite = page.getByText(/может сильно укусить/i)
    await expect(bite).toBeVisible()
    await expect(page.getByText(/передача инфекций.*промойте рану водой с мылом/i)).toBeVisible()
  })

  test('вместо пустого «оцените состояние» — наблюдаемые признаки', async ({ page }) => {
    await expect(page.getByText(/видна рана или кровь/i)).toBeVisible()
    await expect(page.getByText(/запутался в сети, леске или пластике/i)).toBeVisible()
    await expect(page.getByText(/тяжёлое, шумное дыхание/i)).toBeVisible()
    await expect(page.getByText(/густая слизь/i)).toBeVisible()
    await expect(page.getByText(/выступают рёбра/i)).toBeVisible()
    await expect(page.getByText(/не будите его и не проверяйте реакцию/i)).toBeVisible()
    await expect(page.getByText(/одиноком детёныше.*не подходя для осмотра/i)).toBeVisible()
  })

  test('у дистанции есть числовой порог, а не только «зависит от страны»', async ({ page }) => {
    await expect(page.getByText(/не ближе 100 метров/i).first()).toBeVisible()
  })

  test('порядок: «обычно норма» стоит ВЫШЕ блока запретов и признаков', async ({ page }) => {
    const normal = await topOf(page, /одинокий детёныш не обязательно брошен/i)
    const never = await topOf(page, /Чего нельзя делать/i)
    const signs = await topOf(page, /Когда звонить спасателям/i)
    expect(normal).toBeLessThan(never)
    expect(never).toBeLessThan(signs)
  })

  test('настоящие инструкции НЕ помечены плашкой демо-данных', async ({ page }) => {
    // Подписывать реальные указания по безопасности выдумкой опаснее, чем не показывать их.
    await expect(page.getByText(/демо|demo|образц/i)).toHaveCount(0)
  })
})

test.describe('«Нашёл тюленя» — контракт безопасности (EN)', () => {
  test('английская версия несёт те же три обязательных сообщения', async ({ page }) => {
    await page.goto(url('en'))
    await expect(page.getByText(/pup on its own is not necessarily abandoned/i)).toBeVisible()
    await expect(page.getByText(/Never push or carry a seal into the water/i)).toBeVisible()
    await expect(page.getByText(/pups can inflict serious bites/i)).toBeVisible()
    const sources = page.getByRole('complementary', { name: 'Sources' })
    await expect(sources.getByRole('link', { name: 'Seal Rescue Ireland' })).toHaveAttribute(
      'href',
      'https://www.sealrescueireland.org/what-we-do/rescue/',
    )
    await expect(sources).toContainText('Facts checked by an agent')
    await expect(sources).not.toContainText('Machine translation')
    await expect(page.getByText(/at least 100 metres/i).first()).toBeVisible()
  })
})

test.describe('rescue-квест учит правильному (BIO-01/BIO-05)', () => {
  /** Ответить и перейти к следующему сценарию (после выбора появляется «Дальше →»). */
  async function answer(page: Page, option: RegExp) {
    await page.getByRole('button', { name: option }).click()
    await page.getByRole('button', { name: /Дальше →|Итог →/ }).click()
  }

  test('«забрать одинокого детёныша» — неверный ответ, «оставить» — верный', async ({ page }) => {
    await page.goto(`${BASE}/ru/rescue-quest?site=sealrescue`)
    await expect(page.getByText(/демо|demo|образц/i)).toHaveCount(0)

    await answer(page, /Держать дистанцию, убрать собак/i)

    await page.getByRole('button', { name: /Забрать — он брошен/i }).click()
    await expect(page.getByText(/одинокий детёныш не обязательно брошен/i)).toBeVisible()
    await expect(page.getByText(/люди рядом могут помешать ей вернуться/i)).toBeVisible()
    await page.getByRole('button', { name: /Оставить и наблюдать издалека/i }).click()
    await expect(page.getByText(/отойдите подальше, чтобы мать могла вернуться/i)).toBeVisible()
  })

  test('при клинических признаках наблюдения НЕДОСТАТОЧНО — надо звонить', async ({ page }) => {
    await page.goto(`${BASE}/ru/rescue-quest?site=sealrescue`)

    // Доходим до клинического сценария верными ответами: дистанция → детёныш → спящий тюлень.
    await answer(page, /Держать дистанцию, убрать собак/i)
    await answer(page, /Оставить и наблюдать издалека/i)
    await answer(page, /Не мешать/i)

    // Сценарий с раной и тяжёлым дыханием: «наблюдать» здесь — НЕВЕРНО.
    await page.getByRole('button', { name: /Наблюдать издалека и подождать/i }).click()
    await expect(page.getByText(/Здесь наблюдения мало/i)).toBeVisible()
    await expect(page.getByText(/позвоните в центр, не приближаясь/i)).toBeVisible()
  })

  test('EN — все пять шагов, переход в каталог и повторный запуск', async ({ page }) => {
    await page.goto(`${BASE}/en/rescue-quest?site=sealrescue`)
    for (const option of [
      /Keep distance, move dogs away/i,
      /Leave it and watch/i,
      /Leave it be/i,
      /Call a centre/i,
      /Keep your distance and move people/i,
    ]) {
      await page.getByRole('button', { name: option }).click()
      await expect(page.getByRole('status').filter({ hasText: /^Right\./ })).toBeVisible()
      await page.getByRole('button', { name: /Next →|See result →/ }).press('Enter')
      await expect(page.locator('main h2[tabindex]')).toBeFocused()
    }
    await expect(page.getByRole('link', { name: /Open center directory/i })).toHaveAttribute(
      'href',
      '/en/rescue-centers',
    )
    await page.getByRole('button', { name: /Start over/i }).press('Enter')
    await expect(page.locator('main h2[tabindex]')).toBeFocused()
    await expect(page.getByRole('heading', { name: /A seal is alone/i })).toBeVisible()
  })
})

import type { Locale } from '../i18n/config'
import { both, evidence, quiz, quest, verified } from './coast'
import {
  notices,
  products,
  termsNotice,
  immediateNotice,
  type Launch,
  type Product,
  price,
} from './config'
import type { Access, Offer, OrderBook } from './orders'
import type { BotAPI } from './api'

type Button = { text: string; callback_data: string } | { text: string; url: string }
type Mode = 'quiz' | 'quest'

export function privateChat(
  user: number,
  lang: Locale,
  api: BotAPI,
  book: OrderBook,
  launch: Launch | null,
) {
  const tr = (en: string, ru: string) => both(en, ru)[lang]
  const tap = (text: string, action: string): Button => ({
    text,
    callback_data: lang + ':' + action,
  })
  const back = tap(tr('Menu', 'Меню'), 'menu')
  const send = async (text: string, buttons: Button[] = [back], paid = false) => {
    await api.call('sendMessage', {
      chat_id: user,
      text,
      protect_content: paid,
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: buttons.map((b) => [b]) },
    })
  }
  const paused = () =>
    send(
      tr(
        'Currently closed. Use /paysupport for an existing purchase.',
        'Сейчас недоступно. Для помощи с покупкой выберите /paysupport.',
      ),
    )
  const support = async () => {
    if (!launch?.support) return paused()
    const { channel, post } = launch.support
    await send(
      tr(
        'Optional support for SeaLife.Info, for adults only. Send a Star reaction on this channel post. No purchase or unlock. Your name may appear in the list of supporters. Check the visibility option in Telegram first.',
        'Добровольная поддержка «Тюлень.Инфо» для совершеннолетних. На пост канала можно отправить платную реакцию Stars. За неё нет награды или товара. Ваше имя может появиться в списке участников. Сначала проверьте настройки видимости в Telegram.',
      ) +
        '\n\n' +
        notices(lang),
      [
        {
          text: tr('See the post', 'Посмотреть пост'),
          url: 'https://t.me/' + channel + '/' + post,
        },
        back,
      ],
    )
  }
  const menu = () =>
    send(
      tr(
        'SeaLife.Info · The field notebook\nChoose a free quiz or return to a purchase. We never need your name, phone or email. Send only commands. /help',
        'Тюлень.Инфо · Полевой блокнот\nВыберите бесплатный квиз или вернитесь к покупке. Имя, телефон и почту указывать не нужно. Отправляйте только команды. /help',
      ) +
        '\n\n' +
        notices(lang),
      [
        ...(launch ? [tap(tr('Free quiz', 'Бесплатный квиз'), 'quiz')] : []),
        ...(launch?.support
          ? [tap(tr('Support with Stars · 18+', 'Поддержать звёздами · 18+'), 'donate')]
          : []),
        ...(api.classroom
          ? [tap(tr('Teacher kit · 18+', 'Набор для учителя · 18+'), 'classroom')]
          : []),
        tap(tr('The soaked logbook · 18+', 'Промокший журнал · 18+'), 'quest'),
        tap(tr('Help and payments', 'Помощь и оплата'), 'help'),
        lang === 'en'
          ? { text: 'Русский', callback_data: 'ru:menu' }
          : { text: 'English', callback_data: 'en:menu' },
      ],
    )
  const help = () =>
    send(
      tr(
        'Use /en or /ru to switch languages. /quiz is free. Use /quest for the quest or /classroom for the teacher kit. For help, refunds, or privacy requests, use the operator contact in the legal notice and the purchase reference from your confirmation. Never send payment credentials or personal details here.',
        'Выбор языка через /ru или /en. Бесплатный квиз открывает /quiz. Квест открывает /quest, набор для учителя открывает /classroom. По вопросам доступа, возврата или персональных данных используйте контакт оператора на странице правовой информации. Для покупки укажите её номер из подтверждения. Не присылайте сюда реквизиты или личные данные.',
      ) +
        '\n\n' +
        notices(lang),
    )
  const play = async (mode: Mode, step: number, chosen?: number, first?: string) => {
    const cards = mode === 'quiz' ? quiz : quest
    const card = cards[step]
    if (!card) return
    if (mode === 'quiz' && !launch) return paused()
    if (mode === 'quest') {
      const access = await book.access(user, mode)
      if (!access || (!access.delivered && access.ref !== first)) return paused()
    }
    const stamp =
      tr('AI-assisted · checked ', 'При участии ИИ · проверено ') +
      verified.checkedAt +
      tr(' · confidence ', ' · уверенность ') +
      verified.confidence
    if (chosen === undefined) {
      await send(
        `${step + 1} / ${cards.length}\n\n${card.question[lang]}\n\n${stamp}`,
        [...card.options.map((option, i) => tap(option[lang], mode + ':' + step + ':' + i)), back],
        mode === 'quest',
      )
      return
    }
    const match = chosen === card.answer
    const win = step === cards.length - 1
    const lead = match ? tr('That fits!', 'Совпало!') : tr('Another clue', 'Ещё одна подсказка')
    const last =
      win && match
        ? '\n\n' +
          (mode === 'quiz'
            ? tr('Notebook complete!', 'Блокнот заполнен!')
            : tr(
                'All four entries recovered. The logbook is yours again.',
                'Все четыре записи восстановлены. Журнал снова у вас.',
              ))
        : ''
    await send(
      [lead, card.detail[lang], evidence[card.source], stamp + last].join('\n\n'),
      [
        ...(match && win
          ? []
          : [
              tap(
                match ? tr('Next', 'Дальше') : tr('Try again', 'Попробовать ещё раз'),
                mode + ':' + (match ? step + 1 : step),
              ),
            ]),
        back,
      ],
      mode === 'quest',
    )
  }
  const deliver = async (access: Access) => {
    if (!access.delivered) {
      const terms = await book.agreement(user, access.ref)
      await api.file(
        user,
        'SeaLife-' + access.ref + '.txt',
        new Blob([terms], { type: 'text/plain;charset=utf-8' }),
      )
    }
    // Recheck the entitlement after sending the durable contract.
    const current = await book.access(user, access.product)
    if (!current || current.ref !== access.ref) throw Error('Payment requires review')
    if (current.product === 'classroom') {
      if (!api.classroom || api.classroom.revision !== current.edition) {
        await paused()
        return
      }
      for (const file of api.classroom.files[lang]) await api.file(user, file.name, file.blob)
    } else if (current.product === 'quest') await play('quest', 0, undefined, current.ref)
    else throw Error('Unknown product')
    if (!current.delivered) await book.delivered(user, current.ref)
  }
  const open = async (product: Product) => {
    const access = await book.access(user, product)
    if (access) return deliver(access)
    if (!launch || !price(launch, product)) return paused()
    const offer = await book.offer(user, lang, product, launch)
    if (!offer) return paused()
    await send(
      [
        products[product].title[lang],
        products[product].description[lang],
        tr('One payment, total ', 'Один платёж, всего ') + offer.stars + ' XTR',
        notices(lang),
        termsNotice[lang],
      ].join('\n\n'),
      [
        tap(tr('I am 18+ and agree', 'Мне есть 18, я согласен с условиями'), 'agree:' + offer.ref),
        back,
      ],
    )
  }
  const invoice = async (offer: Offer) => {
    const item = products[offer.product]
    const title = item.title[offer.lang]
    await api.call('sendInvoice', {
      chat_id: user,
      title,
      description: item.description[offer.lang],
      payload: offer.ref,
      start_parameter: offer.product,
      protect_content: true,
      currency: 'XTR',
      provider_token: '',
      prices: [{ label: title, amount: offer.stars }],
    })
  }
  const action = async (name: string) => {
    if (name === 'menu' || name === 'start') return menu()
    if (name === 'donate' || name === 'start support') return support()
    if (['help', 'support', 'paysupport', 'terms', 'privacy'].includes(name)) return help()
    if (name === 'quiz') return play('quiz', 0)
    if (name === 'classroom' || name === 'start classroom') return open('classroom')
    if (name === 'quest' || name === 'start quest') return open('quest')
    const guess = /^(quiz|quest):([0-9])(?::([01]))?$/.exec(name)
    if (guess)
      return play(
        guess[1] === 'quiz' ? 'quiz' : 'quest',
        Number(guess[2]),
        guess[3] === undefined ? undefined : Number(guess[3]),
      )
    const step = /^(agree|now):([a-f0-9]{32})$/.exec(name)
    if (step && launch) {
      const ref = step[2]
      if (step[1] === 'agree') {
        const offer = await book.terms(user, ref, launch, lang)
        if (!offer || offer.lang !== lang) return paused()
        return send(immediateNotice[lang], [
          tap(tr('I agree, show invoice', 'Согласен, показать счёт'), 'now:' + ref),
          back,
        ])
      }
      const offer = await book.consent(user, ref, launch, lang)
      if (!offer || offer.lang !== lang) return paused()
      return invoice(offer)
    }
    return help()
  }
  return { action, deliver }
}

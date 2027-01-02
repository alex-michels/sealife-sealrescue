import { legalHref } from '../site/legal'
import { isLocale, type Locale } from './config'

// ACC-T11 is an offline copy review. No form, player record, token or delivery adapter.
export const registrationTextVersion = '2027-01-02.1'
const copy = {
  en: {
    title: 'Create a SeaLife.Info account',
    anonymous: 'Keep playing without an account',
    username: 'Public username',
    email: 'Email address for signing in',
    submit: 'Send a sign-in link',
    agreement: ['I accept the ', 'Terms of Use', ' and have read the ', 'Privacy Policy'],
    age: 'I am 16 or older.',
    newsletter: 'Send me occasional SeaLife news by email. You can unsubscribe anytime.',
    hint: 'To subscribe, confirm in a separate email. You can create an account without subscribing.',
    account: {
      subject: 'Confirm your email address for SeaLife.Info',
      body: 'Confirm that this email address is yours to finish creating your account.',
      action: 'Confirm my email address',
      ignore: 'If you did not request an account, ignore this email.',
    },
    subscription: {
      subject: 'Confirm your SeaLife newsletter subscription',
      body: 'Confirm to receive SeaLife news. You can unsubscribe using the link in any newsletter.',
      action: 'Subscribe to SeaLife news',
      ignore: 'If you did not request this, ignore this email. You will not be subscribed.',
    },
  },
  ru: {
    title: 'Создать аккаунт на «Тюлень.Инфо»',
    anonymous: 'Продолжить игру без аккаунта',
    username: 'Имя, которое увидят другие игроки',
    email: 'Электронная почта для входа',
    submit: 'Получить ссылку для входа',
    agreement: [
      'Я принимаю ',
      'Условия использования',
      ' и ознакомился(-ась) с ',
      'Политикой конфиденциальности',
    ],
    age: 'Мне 16 лет или больше.',
    newsletter: 'Присылайте мне новости SeaLife на email. Отписаться можно в любой момент.',
    hint: 'Для подписки нужно подтверждение в отдельном письме. Аккаунт можно создать без подписки.',
    account: {
      subject: 'Подтвердите адрес почты для «Тюлень.Инфо»',
      body: 'Подтвердите, что адрес ваш, чтобы завершить регистрацию.',
      action: 'Подтвердить адрес почты',
      ignore: 'Если вы не создавали аккаунт, проигнорируйте это письмо.',
    },
    subscription: {
      subject: 'Подтвердите подписку на новости SeaLife',
      body: 'Подтвердите подписку, чтобы получать новости SeaLife. Отписаться можно по ссылке в каждом выпуске.',
      action: 'Подписаться на новости SeaLife',
      ignore: 'Если вы не запрашивали подписку, проигнорируйте письмо. Подписка не включится.',
    },
  },
} as const satisfies Record<Locale, object>

export function registrationScreen(locale: Locale) {
  if (!isLocale(locale)) throw new RangeError('Unsupported registration locale')
  const t = copy[locale]
  const [start, terms, middle, privacy] = t.agreement
  return {
    textVersion: registrationTextVersion,
    locale,
    title: t.title,
    anonymous: t.anonymous,
    username: t.username,
    email: t.email,
    submit: t.submit,
    terms: {
      required: true,
      checked: false,
      label: [
        start,
        { text: terms, href: legalHref(locale, 'terms') },
        middle,
        { text: privacy, href: legalHref(locale, 'privacy') },
        '.',
      ],
    },
    age: { required: true, checked: false, label: t.age },
    newsletter: {
      required: false,
      checked: false,
      label: t.newsletter,
      hint: t.hint,
      method: 'double-opt-in',
    },
  } as const
}

/** Use the actual whole-minute lifetime from the issuer. Never interpolate a token or recipient. */
export function registrationMessage(
  locale: Locale,
  purpose: 'account' | 'subscription',
  minutes: number,
) {
  if (!isLocale(locale) || (purpose !== 'account' && purpose !== 'subscription'))
    throw new RangeError('Unsupported registration message')
  if (!Number.isSafeInteger(minutes) || minutes < 1) throw new RangeError('Invalid link lifetime')
  const plural = new Intl.PluralRules(locale).select(minutes)
  const unit = plural === 'one' ? 'минуту' : plural === 'few' ? 'минуты' : 'минут'
  const expiry =
    locale === 'ru'
      ? `Ссылка действует ${minutes} ${unit}. Ею можно воспользоваться один раз. Не пересылайте её.`
      : `This link expires in ${minutes} ${plural === 'one' ? 'minute' : 'minutes'}. Use it once and do not forward it.`
  return {
    textVersion: registrationTextVersion,
    locale,
    purpose,
    ...copy[locale][purpose],
    expiry,
  } as const
}

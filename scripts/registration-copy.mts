import {
  registrationMessage,
  registrationScreen,
  registrationTextVersion,
} from '../src/i18n/registration'
import { defaultLocale, targetLocales } from '../src/i18n/config'

// ACC-T11. Print a reproducible text record for review. No transport or environment variables.
const lines = [
  '# ACC-T11 · Регистрация и подписка',
  '',
  'Редакция `' +
    registrationTextVersion +
    '` для проверки перед запуском. Регистрация и рассылка выключены.',
  'Все отметки по умолчанию сняты. В письмах показаны подписи кнопок без действующих ссылок.',
  'Срок в 15 минут приведён для примера. Его задаёт сервис, выпустивший ссылку.',
]

for (const locale of [defaultLocale, ...targetLocales]) {
  const view = registrationScreen(locale)
  const [start, terms, middle, privacy, end] = view.terms.label
  const [required, optional] =
    locale === 'en' ? ['Required', 'Optional'] : ['Обязательно', 'По желанию']
  const mark = (item: { checked: boolean; required: boolean }) =>
    (item.checked ? '☑ ' : '☐ ') + (item.required ? required : optional) + ' — '
  lines.push(
    '',
    '## ' + locale.toUpperCase(),
    '',
    '### ' + view.title,
    '',
    '- ' + view.username,
    '- ' + view.email,
    '- ' +
      mark(view.terms) +
      start +
      '**' +
      terms.text +
      '**' +
      middle +
      '**' +
      privacy.text +
      '**' +
      end,
    '- ' + mark(view.age) + view.age.label,
    '- ' + mark(view.newsletter) + view.newsletter.label + ' ' + view.newsletter.hint,
    '',
    '**' + view.submit + '** · ' + view.anonymous,
    '',
    '`' + terms.href + '` · `' + privacy.href + '`',
    '',
    locale === 'en' ? 'Newsletter text record' : 'Запись для сверки версии текста рассылки',
    '',
    '```json',
    JSON.stringify({ locale, textVersion: view.textVersion, method: view.newsletter.method }),
    '```',
  )
  for (const purpose of ['account', 'subscription'] as const) {
    const message = registrationMessage(locale, purpose, 15)
    lines.push(
      '',
      '### ' + message.subject,
      '',
      message.body,
      '',
      '**' + message.action + '**',
      '',
      message.expiry,
      '',
      message.ignore,
    )
  }
}
process.stdout.write(lines.join('\n') + '\n')

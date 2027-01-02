import type { Locale } from './config'

const en = {
  heading: 'Report content or appeal a decision',
  intro:
    'The editors review reports about both sites. Include the public page and describe the problem. For a reply, contact the operator through the legal notice.',
  appeal: 'Ask for a second review',
  appealHint:
    'Describe the decision, its date and the reasons for reconsideration. Another editor should review it where possible.',
  location: 'Public page URL',
  locationHint:
    'Use an https link to sealife.info or sealrescue.info without tracking parameters, private details or sign-in links.',
  invalidLocation:
    'Enter the public page address on one of our two sites without query parameters.',
  statement: 'I believe the information I provided is accurate and complete.',
  urgent: 'This form is for the editors. For urgent help, see',
  advice: 'what to do if you find a seal',
  privacy: 'We collect no email — anywhere, not even to reply (data minimisation).',
  type: 'What would you like to do?',
  correction: 'Correct an error',
  new_center: 'Suggest a center',
  report: 'Report harmful or illegal content',
  related: 'Center',
  nick: 'TG/VK handle (optional)',
  nickHint: 'Only if you want to be contacted. We do not ask for email.',
  message: 'Message',
  correctionHint:
    'Include the page link or center name, the error and a source for the correction.',
  newCenterHint: 'Include the name, country and official website of the center.',
  reportHint: 'Identify the exact passage or image and explain why it may be harmful or unlawful.',
  avoid: 'Please leave out email addresses and personal details.',
  submit: 'Send for moderation',
  sending: 'Sending…',
  sent: 'Thank you. Your message is in the pre-moderation queue for an editor.',
  invalidHandle:
    'Enter a TG/VK handle or leave this field blank. Use letters A–Z, digits, dot, underscore or hyphen.',
  invalidMessage: 'Enter a message without email addresses or the @ symbol.',
  limited: 'Too many attempts. Please wait a minute and try again.',
  failed: 'Your submission could not be confirmed. Please try again later.',
  unavailable: 'This form is temporarily unavailable. You can still contact the operator.',
  verify: 'Load Cloudflare Turnstile to verify this submission',
  verifyHint:
    'This connects your browser to Cloudflare for spam protection. You can also use the operator contact below.',
  verifying: 'Waiting for verification…',
  verificationError: 'Verification failed. Please reload the verification widget and try again.',
  contactHint: 'For a reply, use the operator contact',
  contactLink: 'in the legal notice',
}

const ru: typeof en = {
  heading: 'Сообщить о материале или обжаловать решение',
  intro:
    'Редакция рассматривает обращения по обоим сайтам. Приложите ссылку на страницу и опишите проблему. Если нужен ответ, свяжитесь с оператором через правовую информацию.',
  appeal: 'Попросить о повторной проверке',
  appealHint:
    'Укажите решение, дату и причины пересмотра. По возможности обращение проверит другой редактор.',
  location: 'Ссылка на общедоступную страницу',
  locationHint:
    'Нужна ссылка https на sealife.info или sealrescue.info без параметров отслеживания, личных данных и ссылок для входа.',
  invalidLocation: 'Укажите публичный адрес на одном из двух сайтов без параметров запроса.',
  statement: 'Считаю приведённые сведения точными и полными.',
  urgent: 'Эту форму читает редакция. Если помощь нужна срочно, узнайте,',
  advice: 'что делать, если вы нашли тюленя',
  privacy: 'Мы не собираем email — нигде, даже ради ответа (минимизация данных).',
  type: 'Что вы хотите сделать?',
  correction: 'Сообщить об ошибке',
  new_center: 'Предложить центр',
  report: 'Пожаловаться на опасный или незаконный материал',
  related: 'Центр',
  nick: 'Ник в TG/VK (необязательно)',
  nickHint: 'Только если хотите, чтобы с вами связались. Email не запрашиваем.',
  message: 'Сообщение',
  correctionHint:
    'Укажите ссылку на страницу или название центра, опишите ошибку и приведите источник.',
  newCenterHint: 'Укажите название, страну и официальный сайт центра.',
  reportHint:
    'Укажите фрагмент текста или изображение и объясните, в чём вы видите опасность или нарушение.',
  avoid: 'Не указывайте адреса электронной почты и личные данные.',
  submit: 'Отправить на модерацию',
  sending: 'Отправляем…',
  sent: 'Спасибо! Заявка поступила в очередь на премодерацию. Её проверит редактор.',
  invalidHandle:
    'Введите ник в TG/VK или оставьте поле пустым. Допустимы латинские буквы, цифры, точка, дефис и подчёркивание.',
  invalidMessage: 'Введите сообщение без адресов электронной почты и символа @.',
  limited: 'Слишком много попыток. Подождите минуту и попробуйте снова.',
  failed: 'Не удалось подтвердить отправку. Попробуйте позже.',
  unavailable: 'Форма временно недоступна. Вы по-прежнему можете связаться с оператором.',
  verify: 'Загрузить Cloudflare Turnstile для проверки заявки',
  verifyHint:
    'Для защиты от спама браузер подключится к Cloudflare. Можно также обратиться к оператору по ссылке ниже.',
  verifying: 'Ждём результата проверки…',
  verificationError: 'Проверка не удалась. Загрузите виджет ещё раз и повторите отправку.',
  contactHint: 'Нужен ответ? Контакт оператора —',
  contactLink: 'в правовой информации',
}

export const reportCopy: Record<Locale, typeof en> = { en, ru }

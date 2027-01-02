import { niche } from '../site/niche'
import { defaultLocale, type Locale } from './config'

/**
 * Строки интерфейса фронтенда. Контент (статьи/мемы) хранится в Payload и
 * переводится заранее; здесь только статичные подписи UI.
 * Бренд и tagline у каждого сайта свои — см. `src/site/config.ts`.
 *
 * При добавлении локали TypeScript потребует заполнить все ключи — намеренно,
 * чтобы перевод интерфейса не забыли.
 */
type UIKey =
  // sealife
  | 'latest'
  | 'empty'
  | 'aiGenerated'
  // provenance-шкала (EU-11 / AI Act Art. 50). `aiGenerated` выше — устаревшая общая метка,
  // остаётся запасной для записей, у которых группа `provenance` ещё не заполнена.
  | 'provTitle'
  | 'provAiAssisted'
  | 'provAiTranslated'
  | 'provAiChecked'
  | 'provSourceVerified'
  | 'provHumanReviewed'
  | 'language'
  | 'crossRescue'
  | 'crossRescueCta'
  | 'crossRescueCurious'
  | 'crossRescueCuriousCta'
  | 'backHome'
  | 'errorLife'
  | 'errorRescue'
  | 'retry'
  | 'loading'
  | 'questResult'
  | 'questRestart'
  | 'filters'
  | 'resultsCount'
  | 'mapToggle'
  | 'mapHide'
  | 'mapLabel'
  | 'call'
  | 'website'
  | 'route'
  | 'reportIssue'
  | 'suggestCenter'
  | 'emptyRescue'
  | 'emptyFilter'
  | 'resetFilters'
  | 'languages'
  | 'otherLanguage'
  | 'sources'
  | 'country'
  | 'score'
  | 'verifyFirst'
  | 'socialLink'
  | 'region'
  | 'withPhone'
  | 'withEmergency'
  | 'emergencyPhone'
  | 'operatingHours'
  | 'serviceArea'
  | 'dispatchOnly'
  | 'operatorType'
  | 'operatorGovernment'
  | 'operatorNgo'
  | 'operatorOther'
  | 'websiteBroken'
  | 'fieldVerified'
  | 'fieldUnverified'
  | 'applyFilters'
  // 404 (микрокопия различается по сайту — бриф §7)
  | 'notFoundTitle'
  | 'notFoundBodyLife'
  | 'notFoundBodyRescue'
  // bento-хаб главной sealife (M1-T05). Порядок слотов — §6a брифа.
  | 'bentoToday'
  | 'sectionsAll'
  | 'quizOfDay'
  | 'memeOfDay'
  | 'gamePick'
  | 'newsLatest'
  | 'speciesHub'
  // Пустые состояния плиток: у каждой своя строка (§8 — пустой экран приглашает к действию,
  // а пять одинаковых «пусто» читаются как сломанная страница).
  | 'bentoFactEmpty'
  | 'bentoQuizSoon'
  | 'bentoQuizEmpty'
  | 'bentoMemeEmpty'
  | 'bentoGameEmpty'
  | 'bentoNewsEmpty'
  | 'bentoSpeciesEmpty'
  | 'bentoOpen'
  // Квизы (M1-T10): раздел переехал с выдуманных данных на Payload.
  | 'quizQuestions'
  | 'quizSubmit'
  | 'quizResult'
  | 'quizRetry'
  | 'quizCorrect'
  | 'quizYours'
  | 'quizUnanswered'
  | 'quizUnscorable'
  | 'quizNoQuestions'
  | 'filterAll'
  | 'filterByTopic'
  | 'factOfDay'
  | 'speciesRange'
  | 'speciesLength'
  | 'speciesConservation'
  // sealrescue — инструкции «нашёл тюленя» (BIO-01..BIO-06, аудит 2026-07-26).
  // Порядок в UI намеренный: сначала «обычно норма», потом что делать, потом чего НЕ делать,
  // и только потом признаки, по которым звонить. Если начать с шагов, читатель считает, что
  // вмешаться надо всегда, — а изъятие здоровых детёнышей и есть главный реальный вред.
  | 'guidanceEdition'
  | 'rescueHeadline'
  | 'rescueNormal'
  | 'rescueDoTitle'
  | 'rescueStep1'
  | 'rescueStep2'
  | 'rescueStep3'
  | 'rescueStep4'
  | 'rescueNeverTitle'
  | 'rescueNever1'
  | 'rescueNever2'
  | 'rescueNever3'
  | 'rescueNever4'
  | 'rescueBite'
  | 'rescueSignsTitle'
  | 'rescueSign1'
  | 'rescueSign2'
  | 'rescueSign3'
  | 'rescueSign4'
  | 'rescueSign5'
  | 'rescueSign6'
  | 'rescueSign7'
  | 'rescueDistance'
  | 'rescueCta'
  | 'centersTitle'
  | 'crossLife'
  | 'crossLifeCta'
  // согласие на аналитику / cookie
  | 'consentTitle'
  | 'consentText'
  | 'consentMore'
  | 'consentAccept'
  | 'consentDecline'
  | 'footerCookies'
  | 'cookiesTitle'
  | 'cookiesIntro'
  | 'cookiesPlausible'
  | 'cookiesWithdraw'
  | 'cookiesStatusLabel'
  | 'cookiesGranted'
  | 'cookiesDenied'
  | 'cookiesNone'
  | 'cookiesEnable'
  | 'cookiesDisable'
  | 'cookiesUnavailable'
  | 'cookiesPreviousGrant'
  | 'cookiesRejectAll'

const dict: Record<Locale, Record<UIKey, string>> = {
  ru: {
    ...niche.crossLinks.ru,
    errorLife: 'Что-то утонуло. Перезагрузим?',
    errorRescue: 'Не удалось загрузить данные. Обновите страницу.',
    retry: 'Обновить',
    loading: 'Загружаем…',
    questResult: 'Итог',
    questRestart: 'Пройти заново',
    filters: 'Статус проверки',
    resultsCount: 'Найдено',
    mapToggle: 'Показать на карте',
    mapHide: 'Скрыть карту',
    mapLabel: 'Центры с указанными координатами',
    call: 'Позвонить',
    website: 'Сайт',
    route: 'Маршрут',
    reportIssue: 'Сообщить об ошибке',
    suggestCenter: 'Предложить центр',
    emptyRescue:
      'В каталоге пока нет опубликованных центров. Если вы знаете местный центр, предложите его для проверки.',
    emptyFilter: 'Нет центров с такими параметрами.',
    resetFilters: 'Показать все центры',
    languages: 'Языки общения',
    otherLanguage: 'Другой',
    sources: 'Источники',
    country: 'Страна',
    score: 'Оценка достоверности данных',
    verifyFirst: 'Контакты требуют проверки. Уточните данные у местной службы спасения животных.',
    socialLink: 'Соцсеть',
    region: 'Регион',
    withPhone: 'Есть телефон',
    withEmergency: 'Есть экстренная линия',
    emergencyPhone: 'Экстренная линия',
    operatingHours: 'Часы работы',
    serviceArea: 'Зона обслуживания',
    dispatchOnly: 'Не привозите животное в центр. Специалисты выезжают сами.',
    operatorType: 'Тип организации',
    operatorGovernment: 'Государственная служба',
    operatorNgo: 'Негосударственная организация',
    operatorOther: 'Другая организация',
    websiteBroken: 'Ссылка на сайт не работает',
    fieldVerified: 'Подтверждено',
    fieldUnverified: 'Не подтверждено',
    applyFilters: 'Применить',
    latest: 'Свежее',
    empty: 'Тут пока тихо, как тюлень после обеда.',
    aiGenerated: 'Подготовлено с участием AI.',
    provTitle: 'Происхождение материала',
    provAiAssisted: 'Черновик готовил AI',
    provAiTranslated: 'Машинный перевод',
    provAiChecked: 'Факты сверял агент',
    provSourceVerified: 'Источники подтверждены',
    provHumanReviewed: 'Проверено человеком',
    language: 'Язык',
    backHome: '← На главную',
    notFoundTitle: 'Страница не найдена',
    notFoundBodyLife: 'Эта страница уплыла — или её никогда и не было.',
    notFoundBodyRescue:
      'Такой страницы нет. Проверьте адрес или вернитесь на главную — там есть инструкция «нашёл тюленя» и список разделов.',
    bentoToday: 'Сегодня',
    sectionsAll: 'Все разделы',
    quizOfDay: 'Квиз дня',
    memeOfDay: 'Мем дня',
    gamePick: 'Во что поиграть',
    newsLatest: 'Последняя новость',
    speciesHub: 'Тюленепедия',
    bentoFactEmpty: 'Факты ещё досыпаются в тюленепедию.',
    bentoQuizSoon: 'Квизы ещё на подходе — готовим вопросы.',
    bentoQuizEmpty: 'Квизы ещё не опубликованы.',
    bentoMemeEmpty: 'Мемы ещё сохнут на камне.',
    bentoGameEmpty: 'Игры чинят ласты.',
    bentoNewsEmpty: 'Новостей нет — у ластоногих всё спокойно.',
    bentoSpeciesEmpty: 'Тюленепедия ещё набирает виды.',
    bentoOpen: 'Открыть раздел',
    quizQuestions: 'Вопросов',
    quizSubmit: 'Проверить',
    quizResult: 'Результат',
    quizRetry: 'Пройти заново',
    quizCorrect: 'Верно',
    quizYours: 'Ваш ответ',
    quizUnanswered: 'Вы не ответили на этот вопрос.',
    quizUnscorable: 'Вопрос не оценивался: у него не отмечен единственный верный вариант.',
    quizNoQuestions: 'Вопросы этого квиза ещё не переведены на этот язык.',
    filterAll: 'Все',
    filterByTopic: 'Фильтр по теме',
    factOfDay: 'Факт дня',
    speciesRange: 'Ареал',
    speciesLength: 'Размер',
    speciesConservation: 'Охранный статус',
    guidanceEdition: 'Источники исходной версии от 15 декабря 2026 года',
    rescueHeadline: 'Нашёл тюленя на берегу?',
    rescueNormal:
      'Тюлени отдыхают и линяют на берегу. Одинокий детёныш не обязательно брошен. У некоторых видов мать уходит за кормом. Люди рядом могут помешать ей вернуться.',
    rescueDoTitle: 'Что делать',
    rescueStep1:
      'Оставайтесь не ближе 100 метров. Если местные правила требуют большей дистанции, отойдите дальше.',
    rescueStep2: 'Уведите детей и собак. Держите собаку на поводке.',
    rescueStep3: 'Соблюдайте тишину. Не окружайте животное. Для фото используйте зум.',
    rescueStep4:
      'При травме, запутывании или затруднённом дыхании сразу звоните спасателям. Сообщите точное место. Если сомневаетесь, позвоните за советом.',
    rescueNeverTitle: 'Чего нельзя делать',
    rescueNever1:
      'Не сталкивайте и не относите тюленя в воду. Детёныш может выбиться из сил и утонуть.',
    rescueNever2: 'Не поливайте водой и не накрывайте.',
    rescueNever3: 'Не кормите и не поите.',
    rescueNever4: 'Не перевозите сами. Дождитесь указаний спасателей.',
    rescueBite:
      'Не трогайте тюленя. Даже детёныш может сильно укусить. При контакте возможна передача инфекций. Если вас укусили, промойте рану водой с мылом и обратитесь за медицинской помощью.',
    rescueSignsTitle: 'Когда звонить спасателям',
    rescueSign1: 'Видна рана или кровь.',
    rescueSign2: 'Тюлень запутался в сети, леске или пластике. Не пытайтесь освободить его сами.',
    rescueSign3: 'Слышно тяжёлое, шумное дыхание или кашель.',
    rescueSign4:
      'Из глаз или носа идёт густая слизь. Влажное пятно у глаз само по себе бывает нормой.',
    rescueSign5: 'Выступают рёбра или кости таза, кожа свисает складками.',
    rescueSign6:
      'Тюлень выглядит обессиленным и почти не реагирует на происходящее. Возможно, он спит. Не будите его и не проверяйте реакцию.',
    rescueSign7:
      'Вы беспокоитесь об одиноком детёныше, который выглядит совсем маленьким. Позвоните за советом, не подходя для осмотра.',
    rescueDistance: 'Если тюлень следит за вами или беспокоится, отойдите ещё дальше.',
    rescueCta: 'Открыть каталог центров →',
    centersTitle: 'Центры реабилитации',
    consentTitle: 'Согласие на аналитику',
    consentText:
      'Разрешить аналитику Plausible без cookie для подсчёта посещений? При подсчёте используются адрес страницы, IP-адрес и сведения о браузере.',
    consentMore: 'Подробнее',
    consentAccept: 'Принять',
    consentDecline: 'Отклонить',
    footerCookies: 'Настройки cookie',
    cookiesTitle: 'Аналитика и cookie',
    cookiesIntro:
      'С вашего разрешения Plausible измеряет посещаемость сайта без аналитических cookie. Сервис получает адрес страницы и использует IP-адрес и сведения о браузере для подсчёта посетителей за день.',
    cookiesPlausible:
      'Скрипт загружается только после согласия. Ваш выбор хранится в cookie sl-consent до 180 дней.',
    cookiesWithdraw: 'Изменить решение или отозвать согласие можно ниже в любой момент.',
    cookiesStatusLabel: 'Текущий выбор:',
    cookiesGranted: 'аналитика включена',
    cookiesDenied: 'аналитика отключена',
    cookiesNone: 'не задан',
    cookiesEnable: 'Включить аналитику',
    cookiesDisable: 'Отключить аналитику',
    cookiesUnavailable: 'На этом сайте аналитика отключена. Скрипт Plausible не загружается.',
    cookiesPreviousGrant: 'Сохранено прежнее разрешение. Его можно отозвать ниже.',
    cookiesRejectAll: 'Отклонить всё',
  },
  en: {
    ...niche.crossLinks.en,
    errorLife: 'Something sank. Reload?',
    errorRescue: 'Couldn’t load the data. Refresh the page.',
    retry: 'Reload',
    loading: 'Loading…',
    questResult: 'Result',
    questRestart: 'Start over',
    filters: 'Verification status',
    resultsCount: 'Results',
    mapToggle: 'Show on map',
    mapHide: 'Hide map',
    mapLabel: 'Centers with coordinates',
    call: 'Call',
    website: 'Website',
    route: 'Directions',
    reportIssue: 'Report an issue',
    suggestCenter: 'Suggest a center',
    emptyRescue:
      'No centers have been published yet. If you know a local center, suggest it for review.',
    emptyFilter: 'No centers match these filters.',
    resetFilters: 'Show all centers',
    languages: 'Languages',
    otherLanguage: 'Other',
    sources: 'Sources',
    country: 'Country',
    score: 'Data confidence score',
    verifyFirst:
      'The contact details need checking. Confirm them with a local wildlife rescue service.',
    socialLink: 'Social profile',
    region: 'Region',
    withPhone: 'Has phone',
    withEmergency: 'Has emergency line',
    emergencyPhone: 'Emergency line',
    operatingHours: 'Operating hours',
    serviceArea: 'Service area',
    dispatchOnly: 'Do not bring the animal to the center. The team travels to the animal.',
    operatorType: 'Operator',
    operatorGovernment: 'Government service',
    operatorNgo: 'Non-governmental organization',
    operatorOther: 'Other organization',
    websiteBroken: 'Website link is broken',
    fieldVerified: 'Verified',
    fieldUnverified: 'Unverified',
    applyFilters: 'Apply',
    latest: 'Latest',
    empty: 'Quiet here — like a seal after lunch.',
    aiGenerated: 'Prepared with AI assistance.',
    provTitle: 'Content provenance',
    provAiAssisted: 'Draft written by AI',
    provAiTranslated: 'Machine translation',
    provAiChecked: 'Facts checked by an agent',
    provSourceVerified: 'Sources verified',
    provHumanReviewed: 'Reviewed by a human',
    language: 'Language',
    backHome: '← Home',
    notFoundTitle: 'Page not found',
    notFoundBodyLife: 'This page swam away — or maybe it never existed.',
    notFoundBodyRescue:
      'This page does not exist. Check the address or return to the start page — it has the "found a seal" guide and all sections.',
    bentoToday: 'Today',
    sectionsAll: 'All sections',
    quizOfDay: 'Quiz of the day',
    memeOfDay: 'Meme of the day',
    gamePick: 'Something to play',
    newsLatest: 'Latest news',
    speciesHub: 'Seal-pedia',
    bentoFactEmpty: 'Facts are still trickling into the seal-pedia.',
    bentoQuizSoon: 'Quizzes are on their way — questions in the making.',
    bentoQuizEmpty: 'No quizzes published yet.',
    bentoMemeEmpty: 'The memes are still drying on a rock.',
    bentoGameEmpty: 'The games are fixing their flippers.',
    bentoNewsEmpty: 'No news — all quiet on the pinniped front.',
    bentoSpeciesEmpty: 'The seal-pedia is still collecting species.',
    bentoOpen: 'Open section',
    quizQuestions: 'Questions',
    quizSubmit: 'Check answers',
    quizResult: 'Result',
    quizRetry: 'Try again',
    quizCorrect: 'Correct',
    quizYours: 'Your answer',
    quizUnanswered: 'You left this question unanswered.',
    quizUnscorable: 'Not scored: this question has no single correct option marked.',
    quizNoQuestions: 'The questions of this quiz are not translated into this language yet.',
    filterAll: 'All',
    filterByTopic: 'Filter by topic',
    factOfDay: 'Fact of the day',
    speciesRange: 'Range',
    speciesLength: 'Size',
    speciesConservation: 'Conservation status',
    guidanceEdition: 'Sources for the original guidance of 15 December 2026',
    rescueHeadline: 'Found a seal on the beach?',
    rescueNormal:
      'Seals rest and moult on land. A pup on its own is not necessarily abandoned. In some species the mother leaves to feed. People nearby can keep her from returning.',
    rescueDoTitle: 'What to do',
    rescueStep1:
      'Stay at least 100 metres away. Keep further back wherever local rules require it.',
    rescueStep2: 'Move children and dogs away. Keep dogs on a lead.',
    rescueStep3: 'Keep quiet. Give the seal space. Use zoom for photos.',
    rescueStep4:
      'Call local rescuers immediately if the seal is injured, entangled or struggling to breathe. Give the exact location. If unsure, call for advice.',
    rescueNeverTitle: 'What to avoid',
    rescueNever1:
      'Never push or carry a seal into the water. A pup could become exhausted and drown.',
    rescueNever2: 'Do not pour water on it or cover it.',
    rescueNever3: 'Do not offer food or water.',
    rescueNever4: 'Do not transport it yourself. Wait for instructions from rescuers.',
    rescueBite:
      'Do not touch the seal. Even pups can inflict serious bites. Contact can spread infections. If bitten, wash the wound with soap and water and seek medical care.',
    rescueSignsTitle: 'When to call rescuers',
    rescueSign1: 'You see a wound or blood.',
    rescueSign2:
      'The seal is caught in netting, fishing line or plastic. Do not try to free it yourself.',
    rescueSign3: 'You hear laboured, noisy breathing or coughing.',
    rescueSign4:
      'Thick mucus is coming from the eyes or nose. A wet patch by the eyes alone can be normal.',
    rescueSign5: 'Ribs or hip bones stick out and the skin hangs in loose folds.',
    rescueSign6:
      'The seal appears weak and barely reacts to its surroundings. It might be asleep. Do not wake it or test its reactions.',
    rescueSign7:
      'You are concerned about a very young pup on its own. Call for advice without approaching to examine it.',
    rescueDistance: 'If the seal watches you or seems disturbed, move further away.',
    rescueCta: 'Open center directory →',
    centersTitle: 'Rehabilitation centers',
    consentTitle: 'Analytics consent',
    consentText:
      'Allow Plausible to count visits without analytics cookies? It uses the page address, your IP address and browser information.',
    consentMore: 'Learn more',
    consentAccept: 'Accept',
    consentDecline: 'Decline',
    footerCookies: 'Cookie settings',
    cookiesTitle: 'Analytics & cookies',
    cookiesIntro:
      'With your permission, Plausible measures traffic without analytics cookies. It receives the page address and uses your IP address and browser information to count visitors each day.',
    cookiesPlausible:
      'The script loads only after you agree. The sl-consent cookie stores your choice for up to 180 days.',
    cookiesWithdraw: 'You can change your choice or withdraw consent below at any time.',
    cookiesStatusLabel: 'Current choice:',
    cookiesGranted: 'analytics enabled',
    cookiesDenied: 'analytics disabled',
    cookiesNone: 'not set',
    cookiesEnable: 'Enable analytics',
    cookiesDisable: 'Disable analytics',
    cookiesUnavailable: 'Analytics is off on this site. The Plausible script does not load.',
    cookiesPreviousGrant: 'Your previous permission is still saved. You can withdraw it below.',
    cookiesRejectAll: 'Reject all',
  },
}

// Последний рубеж — словарь ИСХОДНОЙ локали (CR-14: en). Пропущенный ключ должен деградировать
// в язык, на котором строки пишутся, иначе английскому читателю молча покажут русский текст.
export const t = (locale: Locale, key: UIKey): string =>
  dict[locale]?.[key] ?? dict[defaultLocale][key]

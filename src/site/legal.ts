/**
 * Legal-документы (M0-T13 / EU-07). Локализованы на всех контент-локалях (RU/EN/DE);
 * slug общий (`legal-notice`/`privacy`/`cookies`/`terms`), на DE заголовки/подписи
 * немецкие (Impressum/Datenschutz). German/EU legal pages обязательны всегда.
 *
 * ⚠️ ВСЁ НИЖЕ — ПЛЕЙСХОЛДЕРЫ. Заменить `[…]` на реальные данные оператора
 * (имя, ladungsfähige Anschrift, email, USt-IdNr, §18-ответственный) и пройти
 * юридическую проверку (IT-/Datenschutzrecht) перед публичным запуском.
 * Орган надзора — ULD Schleswig-Holstein. OS-Plattform-ссылку НЕ ставить.
 */
import type { LegalSlug } from './legalRoutes'

export type LegalLang = 'ru' | 'en' | 'de'

/** Ссылки в футере — фиксированный allowlist на язык страницы (DE-ссылки только на /de). */
export const legalNav: Record<LegalLang, Array<{ slug: LegalSlug; label: string }>> = {
  ru: [
    { slug: 'legal-notice', label: 'Правовая информация' },
    { slug: 'privacy', label: 'Конфиденциальность' },
    { slug: 'cookies', label: 'Cookie' },
    { slug: 'terms', label: 'Условия' },
  ],
  en: [
    { slug: 'legal-notice', label: 'Legal notice' },
    { slug: 'privacy', label: 'Privacy' },
    { slug: 'cookies', label: 'Cookies' },
    { slug: 'terms', label: 'Terms' },
  ],
  // Slug общий для локалей; на DE подписи немецкие (Impressum/Datenschutz).
  de: [
    { slug: 'legal-notice', label: 'Impressum' },
    { slug: 'privacy', label: 'Datenschutz' },
    { slug: 'cookies', label: 'Cookies' },
    { slug: 'terms', label: 'Nutzungsbedingungen' },
  ],
}

export const legalHref = (lang: LegalLang, slug: string): string => `/${lang}/${slug}`

/** Виден на каждой legal-странице — placeholder-контент нельзя выдавать за финальный. */
export const draftNote: Record<LegalLang, string> = {
  ru: 'Черновик: шаблон с плейсхолдерами. До публичного запуска заменить данные оператора и пройти юридическую проверку.',
  en: 'Draft: placeholder template. Operator data must be filled in and legally reviewed before public launch.',
  de: 'Entwurf: Platzhalter-Vorlage. Betreiberdaten sind einzusetzen und vor Veröffentlichung rechtlich zu prüfen.',
}

export type LegalSection = { heading?: string; paragraphs: string[] }
export type LegalDoc = { title: string; updated: string; sections: LegalSection[] }

export type LegalDocKey = 'legalNotice' | 'privacy' | 'terms'

const UPDATED = '2026-06-21'

export const legalDocs: Record<LegalDocKey, Record<LegalLang, LegalDoc>> = {
  legalNotice: {
    ru: {
      title: 'Правовая информация',
      updated: UPDATED,
      sections: [
        { heading: 'Оператор', paragraphs: ['[Имя или название]', '[Улица, дом]', '[Индекс, город], Германия'] },
        {
          heading: 'Контакт',
          paragraphs: [
            'E-Mail: [email@example.org]',
            'Это контактная точка оператора (в т.ч. point of contact по DSA), а не сбор данных пользователей.',
          ],
        },
        { heading: 'НДС-номер (USt-IdNr.)', paragraphs: ['[DE… — если присвоен; иначе удалить раздел]'] },
        {
          heading: 'Ответственный за редакционный контент',
          paragraphs: ['Verantwortlich i.S.d. § 18 Abs. 2 MStV: [Имя], адрес — как выше.'],
        },
      ],
    },
    en: {
      title: 'Legal notice',
      updated: UPDATED,
      sections: [
        { heading: 'Operator', paragraphs: ['[Name or company]', '[Street, no.]', '[Postcode, city], Germany'] },
        {
          heading: 'Contact',
          paragraphs: [
            'E-mail: [email@example.org]',
            "This is the operator's contact point (incl. DSA point of contact), not a collection of user data.",
          ],
        },
        { heading: 'VAT ID (USt-IdNr.)', paragraphs: ['[DE… — if assigned; otherwise remove this section]'] },
        {
          heading: 'Responsible for editorial content',
          paragraphs: ['Verantwortlich i.S.d. § 18 Abs. 2 MStV: [Name], address as above.'],
        },
      ],
    },
    de: {
      title: 'Impressum',
      updated: UPDATED,
      sections: [
        { heading: 'Angaben gemäß § 5 DDG', paragraphs: ['[Name oder Firma]', '[Straße, Nr.]', '[PLZ, Ort], Deutschland'] },
        { heading: 'Kontakt', paragraphs: ['E-Mail: [email@example.org]'] },
        { heading: 'Umsatzsteuer-ID', paragraphs: ['[DE… — falls vorhanden; sonst Abschnitt entfernen]'] },
        {
          heading: 'Redaktionell Verantwortlicher',
          paragraphs: ['Verantwortlich i.S.d. § 18 Abs. 2 MStV: [Name], Anschrift wie oben.'],
        },
      ],
    },
  },

  privacy: {
    ru: {
      title: 'Политика конфиденциальности',
      updated: UPDATED,
      sections: [
        { heading: 'Контролёр', paragraphs: ['Оператор — см. «Правовую информацию». Запросы: [email@example.org].'] },
        {
          heading: 'Минимизация данных',
          paragraphs: [
            'У публичных пользователей мы НЕ собираем email — нигде, в том числе в формах обратной связи. Реакции анонимны, личных кабинетов нет.',
          ],
        },
        {
          heading: 'Получатели / суб-процессоры',
          paragraphs: [
            'Хостинг БД: Neon (Postgres, регион EU/Франкфурт). Аналитика: Plausible (без cookies, только после согласия). [CDN/хранилище — добавить при подключении.]',
          ],
        },
        { heading: 'Сроки хранения', paragraphs: ['Технические логи — минимально необходимый срок. [Уточнить.]'] },
        {
          heading: 'Ваши права',
          paragraphs: [
            'Доступ, исправление, удаление, ограничение, переносимость, возражение, отзыв согласия. Запрос — на контакт оператора из «Правовой информации».',
          ],
        },
        {
          heading: 'Надзорный орган',
          paragraphs: [
            'ULD — Unabhängiges Landeszentrum für Datenschutz Schleswig-Holstein, Kiel (datenschutzzentrum.de).',
          ],
        },
      ],
    },
    en: {
      title: 'Privacy policy',
      updated: UPDATED,
      sections: [
        { heading: 'Controller', paragraphs: ['Operator — see the legal notice. Requests: [email@example.org].'] },
        {
          heading: 'Data minimisation',
          paragraphs: [
            'We do NOT collect email from public users — anywhere, including contact forms. Reactions are anonymous; there are no user accounts.',
          ],
        },
        {
          heading: 'Recipients / sub-processors',
          paragraphs: [
            'Database hosting: Neon (Postgres, EU/Frankfurt region). Analytics: Plausible (no cookies, only after consent). [CDN/storage — add once configured.]',
          ],
        },
        { heading: 'Retention', paragraphs: ['Technical logs — for the minimum necessary period. [Specify.]'] },
        {
          heading: 'Your rights',
          paragraphs: [
            'Access, rectification, erasure, restriction, portability, objection, withdrawal of consent. Send requests to the operator contact in the legal notice.',
          ],
        },
        {
          heading: 'Supervisory authority',
          paragraphs: [
            'ULD — Unabhängiges Landeszentrum für Datenschutz Schleswig-Holstein, Kiel (datenschutzzentrum.de).',
          ],
        },
      ],
    },
    de: {
      title: 'Datenschutzerklärung',
      updated: UPDATED,
      sections: [
        { heading: 'Verantwortlicher', paragraphs: ['Betreiber — siehe Impressum. Anfragen: [email@example.org].'] },
        {
          heading: 'Datenminimierung',
          paragraphs: [
            'Von öffentlichen Nutzern erheben wir KEINE E-Mail — auch nicht in Kontaktformularen. Reaktionen sind anonym; es gibt keine Nutzerkonten.',
          ],
        },
        {
          heading: 'Empfänger / Auftragsverarbeiter',
          paragraphs: [
            'Datenbank-Hosting: Neon (Postgres, Region EU/Frankfurt). Analyse: Plausible (ohne Cookies, nur nach Einwilligung). [CDN/Speicher — bei Nutzung ergänzen.]',
          ],
        },
        { heading: 'Speicherdauer', paragraphs: ['Technische Logs — nur so lange wie nötig. [Konkretisieren.]'] },
        {
          heading: 'Ihre Rechte',
          paragraphs: [
            'Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch, Widerruf der Einwilligung. Anfragen an den Kontakt im Impressum.',
          ],
        },
        {
          heading: 'Aufsichtsbehörde',
          paragraphs: [
            'ULD — Unabhängiges Landeszentrum für Datenschutz Schleswig-Holstein, Kiel (datenschutzzentrum.de).',
          ],
        },
      ],
    },
  },

  terms: {
    ru: {
      title: 'Условия использования',
      updated: UPDATED,
      sections: [
        { heading: 'Назначение', paragraphs: ['Контент носит информационный характер. [Минимальные условия для MVP — расширить перед монетизацией/UGC.]'] },
        {
          heading: 'Спасение тюленей',
          paragraphs: [
            'Rescue-информация — общие ориентиры, а не замена помощи специалистов. В экстренной ситуации обращайтесь в официальные центры/службы.',
          ],
        },
        { heading: 'Ответственность', paragraphs: ['Без гарантий точности/доступности. За внешние ссылки отвечают их владельцы.'] },
      ],
    },
    en: {
      title: 'Terms of use',
      updated: UPDATED,
      sections: [
        { heading: 'Purpose', paragraphs: ['Content is for information only. [Minimal MVP terms — expand before monetisation/UGC.]'] },
        {
          heading: 'Seal rescue',
          paragraphs: [
            'Rescue information is general guidance, not a substitute for professional help. In an emergency, contact official centers/authorities.',
          ],
        },
        { heading: 'Liability', paragraphs: ['No warranty of accuracy/availability. External links are the responsibility of their owners.'] },
      ],
    },
    de: {
      title: 'Nutzungsbedingungen',
      updated: UPDATED,
      sections: [
        { heading: 'Zweck', paragraphs: ['Inhalte dienen der Information. [Minimale MVP-Bedingungen — vor Monetarisierung/UGC erweitern.]'] },
        {
          heading: 'Robbenrettung',
          paragraphs: [
            'Rettungsinformationen sind allgemeine Hinweise, kein Ersatz für fachliche Hilfe. Im Notfall offizielle Stellen/Zentren kontaktieren.',
          ],
        },
        { heading: 'Haftung', paragraphs: ['Keine Gewähr für Richtigkeit/Verfügbarkeit. Für externe Links haften deren Betreiber.'] },
      ],
    },
  },
}


// SR-13: additive storage disclosure; existing German legal text is retained.
const sealRunStorage: Record<LegalLang, string[]> = {
 ru: [
  'Seal Run: тренировочный режим работает без аккаунта и таблицы результатов. Состояние заплыва и тренировочные очки живут только в памяти вкладки.',
  'Только после явного изменения настройки в localStorage сохраняются seal_run_lang (ru/en), seal_run_sound (звук) и seal_run_motion (уменьшенное движение). Они остаются до удаления данных сайта. Очки, очередь отправки и идентификатор игрока там не хранятся.',
  'При запуске «Экспедиции недели» сервер устанавливает функциональный cookie seal_run_player: случайный подписанный идентификатор, HttpOnly, SameSite=Lax, путь /api/leaderboard, срок 7 дней. Он нужен для одной анонимной записи и личного рекорда недели. Его можно удалить в настройках браузера; после удаления прежний рекорд не связывается с новым игроком. Email не запрашивается.',
  'На сервере хранятся псевдоним, недельный ключ игрока и лучший результат: очки, дистанция, рыба, жизни, главы и длительность. Публичная таблица показывает псевдоним и результат. Старые сезоны удаляются при последующих отправках; предусмотрен часовой переходный период для заплывов через границу недели. Данные не используются для рекламы.',
  'После запуска игры service worker кэширует только её файлы для офлайн-тренировки. API и результаты не кэшируются. Кэш удаляется вместе с данными сайта.'
 ],
 en: [
  'Seal Run practice works without an account or leaderboard. The current swim and practice scores exist only in this tab’s memory.',
  'Only an explicit settings change writes seal_run_lang (ru/en), seal_run_sound (sound) or seal_run_motion (reduced motion) to localStorage. They remain until site data is cleared. Scores, submission queues and player identity are not stored there.',
  'Starting the Weekly expedition sets the functional seal_run_player cookie: a random signed identifier, HttpOnly, SameSite=Lax, path /api/leaderboard, valid for 7 days. It supports one anonymous entry and a personal weekly best. You can remove it in your browser settings; a new identity will not be linked to the previous best. No email is requested.',
  'The server stores a pseudonym, weekly player key and best result: score, distance, fish, lives, chapters and duration. The public board shows the pseudonym and result. Old seasons are removed on later submissions, with a one-hour grace period for swims crossing the weekly boundary. The data is not used for advertising.',
  'After play starts, a service worker caches only game files for offline practice. APIs and scores are never cached. Clearing site data removes this cache.'
 ],
 de: [
  'Das Training in Seal Run funktioniert ohne Konto und Rangliste. Der laufende Versuch und Trainingspunkte befinden sich nur im Arbeitsspeicher dieses Tabs.',
  'Erst nach einer ausdrücklichen Änderung werden seal_run_lang (ru/en), seal_run_sound (Ton) oder seal_run_motion (reduzierte Bewegung) im localStorage gespeichert. Diese Einstellungen bleiben bis zum Löschen der Websitedaten erhalten. Punktestände, Übertragungswarteschlangen und Spielerkennungen werden dort nicht gespeichert.',
  'Beim Start der Wochenexpedition setzt der Server das funktionale Cookie seal_run_player: eine zufällige signierte Kennung, HttpOnly, SameSite=Lax, Pfad /api/leaderboard, Laufzeit 7 Tage. Es ermöglicht einen anonymen Eintrag und den persönlichen Wochenrekord. Sie können es in den Browsereinstellungen löschen; eine neue Kennung wird nicht mit dem vorherigen Rekord verknüpft. Eine E-Mail-Adresse wird nicht abgefragt.',
  'Der Server speichert ein Pseudonym, einen wöchentlichen Spielerschlüssel und das beste Ergebnis: Punkte, Distanz, Fische, Leben, Kapitel und Dauer. Die öffentliche Rangliste zeigt Pseudonym und Ergebnis. Frühere Saisons werden bei späteren Einreichungen gelöscht; für Versuche über den Wochenwechsel gilt eine Übergangsfrist von einer Stunde. Die Daten werden nicht für Werbung verwendet.',
  'Nach dem Spielstart speichert ein Service Worker ausschließlich Spieldateien für das Offline-Training. APIs und Ergebnisse werden nicht zwischengespeichert. Der Cache wird mit den Websitedaten gelöscht.'
 ]
}
for (const locale of ['ru', 'en', 'de'] as const) {
 legalDocs.privacy[locale].sections.push({ heading: 'Seal Run', paragraphs: sealRunStorage[locale] })
 legalDocs.privacy[locale].updated = '2026-09-10'
}

// SH-15. Both launch modes use the same leaderboard and static file cache.
const sealHunterStorage: Record<LegalLang, LegalSection> = {
  ru: {
    heading: 'Тюль-Охотник',
    paragraphs: [
      'Играть можно без аккаунта и адреса электронной почты. По окончании онлайн-раунда игра автоматически отправляет результат на сервер. В открытом рейтинге видны ваш игровой псевдоним, место и лучший счёт за неделю. Офлайн-результаты остаются в памяти вкладки и позже не отправляются.',
      'При запуске онлайн-раунда сервер устанавливает cookie seal_hunt_player со случайным подписанным идентификатором. Он связывает повторные попытки с вашим рекордом до понедельника, 00:00 UTC. Cookie действует для /api/leaderboard (HttpOnly, SameSite=Lax). Если удалить его в браузере, новая попытка не будет связана с прежней записью. Просмотр рейтинга сам по себе cookie не создаёт.',
      'Сервер хранит псевдоним, недельный ключ игрока, лучший счёт и длительность раунда. После смены недели прежняя доска сохраняется минимум 30 минут для завершения начатых раундов. Затем сервер удаляет старые записи при последующих отправках. Для ограничения частоты запросов сервер временно обрабатывает IP-адрес в памяти и не записывает его в таблицу результатов.',
      'Только при явном выборе языка или изменении звука игра записывает seal_hunt_lang или seal_hunt_sound в localStorage. При открытии игры браузер может сохранить файлы игры для работы без сети. В этот кэш не попадают результаты, ответы API и параметры ссылок. Очистка данных сайта удаляет настройки и кэш.',
      'Если вы делитесь вызовом, ссылка содержит язык игры и счёт за этот раунд. Получатель увидит этот счёт.',
    ],
  },
  en: {
    heading: 'Seal The Hunter',
    paragraphs: [
      'You can play without an account or email address. When an online round ends, the game automatically sends your result to the server. The public leaderboard shows your game alias, rank and best score for the week. Offline results stay in this tab’s memory and are never uploaded later.',
      'Starting an online round sets the seal_hunt_player cookie. Its random signed identifier links repeat attempts to your weekly best until Monday at 00:00 UTC. The cookie is limited to /api/leaderboard (HttpOnly, SameSite=Lax). If you delete it in your browser, new attempts will no longer link to the previous entry. Viewing the leaderboard alone does not set this cookie.',
      'The server stores your game alias, weekly player key, best score and round duration. After the weekly reset, the previous board stays available for at least 30 minutes to let players finish rounds already in progress. Later score submissions trigger removal of old records. The server temporarily processes your IP address in memory to limit requests and does not store it in the scores table.',
      'Only choosing a language or changing the sound setting writes seal_hunt_lang or seal_hunt_sound to localStorage. When you open the game, your browser may cache game files for offline play. This cache excludes results, API responses and link parameters. Clearing site data removes these settings and the cache.',
      'When you share a challenge, the link includes the game language and your score for that round. The recipient can see that score.',
    ],
  },
  de: {
    heading: 'Seal The Hunter',
    paragraphs: [
      'Sie können ohne Konto und ohne E-Mail-Adresse spielen. Am Ende einer Online-Runde übermittelt das Spiel Ihr Ergebnis automatisch an den Server. Die öffentliche Rangliste zeigt Ihr Pseudonym, Ihren Rang und Ihre höchste Punktzahl der Woche. Offline-Ergebnisse bleiben im Arbeitsspeicher dieses Tabs und werden auch später nicht übermittelt.',
      'Beim Start einer Online-Runde setzt der Server das Cookie seal_hunt_player. Die zufällige, signierte Kennung ordnet weitere Versuche bis Montag um 00:00 Uhr UTC Ihrem Wochenrekord zu. Das Cookie gilt nur für /api/leaderboard (HttpOnly, SameSite=Lax). Wenn Sie es im Browser löschen, werden neue Versuche dem bisherigen Eintrag nicht mehr zugeordnet. Beim bloßen Aufruf der Rangliste wird dieses Cookie nicht gesetzt.',
      'Der Server speichert Ihr Pseudonym, einen wöchentlichen Spielerschlüssel, Ihre höchste Punktzahl und die Rundendauer. Nach dem Wochenwechsel bleibt die bisherige Rangliste mindestens 30 Minuten erhalten, damit laufende Runden noch gewertet werden können. Weitere Ergebnisübermittlungen lösen anschließend die Löschung alter Einträge aus. Zur Begrenzung der Anfragen verarbeitet der Server Ihre IP-Adresse vorübergehend im Arbeitsspeicher. Sie wird nicht in der Ergebnistabelle gespeichert.',
      'Erst wenn Sie die Sprache wählen oder die Toneinstellung ändern, speichert das Spiel seal_hunt_lang oder seal_hunt_sound im localStorage. Beim Öffnen des Spiels kann Ihr Browser Spieldateien für den Offline-Betrieb zwischenspeichern. Ergebnisse, API-Antworten und URL-Parameter gelangen nicht in diesen Cache. Beim Löschen der Websitedaten werden auch diese Einstellungen und der Cache entfernt.',
      'Wenn Sie eine Herausforderung teilen, enthält der Link die Spielsprache und Ihre Punktzahl für diese Runde. Wer den Link erhält, kann diese Punktzahl sehen.',
    ],
  },
}

for (const locale of ['ru', 'en', 'de'] as const) {
  legalDocs.privacy[locale].sections.push(sealHunterStorage[locale])
  legalDocs.privacy[locale].updated = '2026-12-16'
}

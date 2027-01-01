import type { RouteLocale } from '@/i18n/config'

export const consentLogNotice: Record<RouteLocale, { heading: string; paragraphs: string[] }> = {
  ru: {
    heading: 'Журнал настроек',
    paragraphs: [
      'Для учёта выбора сервер записывает день по UTC, сайт, язык интерфейса, версию условий, функцию, способ выбора и решение. Запись не содержит адреса страницы, IP, cookie или идентификатора посетителя. Настройки на устройстве остаются раздельными.',
      'Срок хранения составляет 180 календарных дней. Просроченные записи удаляются порциями при следующих решениях. Отказ и отзыв на устройстве действуют сразу, включая случаи, когда сервер недоступен.',
    ],
  },
  en: {
    heading: 'Preference log',
    paragraphs: [
      'To record your choice the server stores the UTC day, site, interface language, notice version, feature, control used and decision. The log contains no page URL, IP address, cookie or visitor ID. Preferences stay separate on your device.',
      'The retention period is 180 calendar days. Expired entries are removed in batches when new choices are recorded. Declining or withdrawing takes effect on your device immediately, even if the server is unavailable.',
    ],
  },
  de: {
    heading: 'Protokoll der Einstellungen',
    paragraphs: [
      'Zur Dokumentation Ihrer Auswahl speichert der Server den Tag in UTC, die Website, die Sprache der Oberfläche, die Version des Hinweises, die Funktion, das Bedienelement und die Entscheidung. Das Protokoll enthält keine Seitenadresse, IP-Adresse, Cookies oder Besucherkennung. Die Einstellungen auf Ihrem Gerät bleiben getrennt.',
      'Die Aufbewahrungsfrist beträgt 180 Kalendertage. Abgelaufene Einträge werden bei weiteren Entscheidungen schrittweise gelöscht. Ablehnung und Widerruf wirken auf Ihrem Gerät sofort, auch wenn der Server nicht erreichbar ist.',
    ],
  },
}

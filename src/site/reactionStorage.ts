import type { RouteLocale } from '@/i18n/config'

// Additional SeaLife disclosure. The existing legal texts remain intact.
export const reactionStorage: Record<RouteLocale, { heading: string; paragraphs: string[] }> = {
  ru: {
    heading: 'Реакции на материалы',
    paragraphs: [
      'Можно оставить реакцию без аккаунта. Сервер хранит общий счётчик для каждой реакции на материал. Для ограничения частоты запросов он временно группирует их по сети. Ключи групп меняются каждую минуту. IP-адреса в таблицу реакций не записываются.',
      'По умолчанию кнопки запоминают нажатия только на открытой странице. Если вы включите запоминание на устройстве, браузер сохранит до 100 отметок в localStorage (sl-reaction-memory). В каждой отметке есть номер материала, символ реакции и срок действия. Выбор хранится отдельно от аналитики в cookie sl-reaction-consent до 30 дней.',
      'Снять отметки на устройстве можно под материалом или в настройках cookie. Общие счётчики при этом сохранятся. После истечения согласия сайт перестаёт читать отметки. Удалить оставшиеся данные можно в браузере. При следующем включении список очищается.',
    ],
  },
  en: {
    heading: 'Reactions to posts',
    paragraphs: [
      'You can react without an account. The server stores a total for each reaction on a post. To limit repeated requests it briefly groups requests by network and rotates the keys every minute. Reaction records contain no IP addresses.',
      'By default, buttons remember clicks only on the open page. If you enable memory on this device, the browser saves up to 100 marks in localStorage (sl-reaction-memory). Each mark contains a post number, an emoji and an expiry time. A separate cookie, sl-reaction-consent, stores your choice for up to 30 days independently of analytics.',
      'Turn memory off below a post or in Cookie settings to clear the marks on this device. The public totals stay the same. When consent expires, the site stops reading these marks. You can clear any remaining data in your browser. Enabling memory again clears the old list.',
    ],
  },
  de: {
    heading: 'Reaktionen auf Beiträge',
    paragraphs: [
      'Sie können ohne Konto reagieren. Der Server speichert die Summe je Beitrag und Reaktion. Zur Begrenzung der Anfragen werden diese vorübergehend nach Netzwerk gruppiert. Die Gruppenschlüssel wechseln jede Minute. In der Reaktionstabelle werden keine IP-Adressen gespeichert.',
      'Standardmäßig werden Klicks nur auf der geöffneten Seite vorgemerkt. Wenn Sie die Speicherung auf diesem Gerät aktivieren, speichert der Browser bis zu 100 Markierungen in localStorage (sl-reaction-memory). Jede enthält Beitragsnummer, Emoji und Ablaufzeit. Das separate Cookie sl-reaction-consent speichert Ihre Auswahl unabhängig von der Analyse für bis zu 30 Tage.',
      'Sie können die Speicherung unter einem Beitrag oder in den Cookie-Einstellungen deaktivieren und so die Markierungen auf dem Gerät löschen. Die öffentlichen Zähler bleiben erhalten. Nach Ablauf der Einwilligung liest die Website die Markierungen nicht mehr aus. Verbleibende Daten können Sie im Browser löschen. Bei erneuter Aktivierung wird die bisherige Liste gelöscht.',
    ],
  },
}

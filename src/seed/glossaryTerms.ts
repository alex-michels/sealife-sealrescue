import type { ConservationAssessmentSeed, SpeciesSeed } from './m1SeedData'

/**
 * Стартовый набор глоссария/TM. Пополняется в админке; здесь — посевные данные.
 * `note` — на русском (исходная локаль); en-перевод термина — в `en`.
 *
 * `variants` — локализованные: отдельные списки для ru и en (поле variants в схеме
 * стало localized). У варианта может быть свой тег `category`; пусто = тег записи.
 *
 * BIO-10 / BIO-13. В сиде указываем глобальную оценку вида. Ссылки, даты сверки, ограничения
 * и разбор расхождений с прежними заметками — в docs/migrations/BIO-13-glossary-conservation.md.
 *
 * ## Терминология haul-out (BIO-12)
 * «Лежбище»/«rookery» — про ушастых тюленей и птиц. У настоящих тюленей место выхода на
 * берег по-английски haul-out, по-русски «залёжка». Правило нужно агенту-переводчику
 * (M3-T02), поэтому оно живёт в заметках терминов, а не только в ревью.
 */
type Category = 'term' | 'slang' | 'meme'

export type VariantSeed = { value: string; category?: Category }

export type GlossarySeed = {
  source: string
  en: string
  category: Category
  note?: string
  variants?: { ru?: VariantSeed[]; en?: VariantSeed[] }
  doNotTranslate?: boolean
  conservationStatus?: SpeciesSeed['conservationStatus']
  conservationAssessment?: ConservationAssessmentSeed
}

function iucn(
  assessedEntity: string,
  conservationStatus: NonNullable<SpeciesSeed['conservationStatus']>,
  assessmentYear: number,
  assessmentPath: `${number}/${number}`,
) {
  return {
    conservationStatus,
    conservationAssessment: {
      scope: 'species',
      assessedEntity,
      assessmentYear,
      listingSystem: 'iucn',
      sourceUrl: `https://www.iucnredlist.org/species/${assessmentPath}`,
    } satisfies ConservationAssessmentSeed,
  }
}

export const glossaryTerms: GlossarySeed[] = [
  // — Термины —
  { source: 'тюлень', en: 'seal', category: 'term' },
  { source: 'морской котик', en: 'fur seal', category: 'term' },
  { source: 'морской лев', en: 'sea lion', category: 'term' },
  {
    source: 'морской слон',
    en: 'elephant seal',
    category: 'term',
    note: 'Род Mirounga (сем. Phocidae): северный и южный морские слоны — крупнейшие ластоногие.',
  },
  { source: 'ластоногие', en: 'pinnipeds', category: 'term' },
  {
    source: 'лежбище',
    en: 'haul-out',
    category: 'term',
    variants: { en: [{ value: 'pupping beach' }] },
    note: 'Ловушка перевода: rookery в английском — про УШАСТЫХ тюленей (котики, сивучи) и птичьи колонии, для фоцид так писать нельзя. Настоящие тюлени: haul-out, а если речь именно о размножении — pupping beach. По-русски о фоцидах точнее «залёжка».',
  },
  {
    source: 'залёжка',
    en: 'haul-out',
    category: 'term',
    variants: { en: [{ value: 'haul-out site' }, { value: 'hauling-out site' }] },
    note: 'Место, где настоящие тюлени выходят из воды отдыхать и линять. Правильное слово для фоцид (в отличие от «лежбища»/rookery, которые про ушастых и птиц).',
  },
  {
    source: 'детёныш тюленя',
    en: 'seal pup',
    category: 'term',
    variants: {
      ru: [{ value: 'тюль-малыш', category: 'slang' }],
      en: [{ value: 'seal baby' }],
    },
  },
  {
    source: 'белёк',
    en: 'whitecoat (seal pup)',
    category: 'term',
    note: 'Новорождённый тюленёнок в белой эмбриональной шубке (лануго).',
  },
  {
    source: 'нерпа',
    en: '(Baikal/ringed) seal',
    category: 'term',
    note: 'Уточнять вид: байкальская нерпа = Baikal seal, кольчатая = ringed seal.',
  },

  // — Семейства и группы (таксономия по Society for Marine Mammalogy; 34 совр. вида) —
  {
    source: 'настоящие тюлени',
    en: 'true seals',
    category: 'term',
    variants: { ru: [{ value: 'безухие тюлени' }], en: [{ value: 'earless seals' }] },
    note: 'Сем. Phocidae. Без наружных ушных раковин; на суше передвигаются гусеницеобразно. 18 видов.',
  },
  {
    source: 'ушастые тюлени',
    en: 'eared seals',
    category: 'term',
    note: 'Сем. Otariidae: морские львы и морские котики. С наружными ушными раковинами; опираются на ласты. 15 видов.',
  },
  {
    source: 'морж',
    en: 'walrus',
    category: 'term',
    note: 'Odobenus rosmarus, сем. Odobenidae (моржовые) — единственный современный вид семейства.',
    ...iucn('Odobenus rosmarus', 'VU', 2025, '15106/272356023'),
  },

  // — Виды: ушастые тюлени (Otariidae) — морские котики —
  {
    source: 'северный морской котик',
    en: 'northern fur seal',
    category: 'term',
    note: 'Callorhinus ursinus, сем. Otariidae.',
    ...iucn('Callorhinus ursinus', 'VU', 2015, '3590/45224953'),
  },
  {
    source: 'южноамериканский морской котик',
    en: 'South American fur seal',
    category: 'term',
    note: 'Arctocephalus australis, сем. Otariidae.',
    ...iucn('Arctocephalus australis', 'LC', 2016, '2055/45223529'),
  },
  {
    source: 'новозеландский морской котик',
    en: 'New Zealand fur seal',
    category: 'term',
    note: 'Arctocephalus forsteri, сем. Otariidae.',
    ...iucn('Arctocephalus forsteri', 'LC', 2014, '41664/45230026'),
  },
  {
    source: 'галапагосский морской котик',
    en: 'Galápagos fur seal',
    category: 'term',
    note: 'Arctocephalus galapagoensis, сем. Otariidae.',
    ...iucn('Arctocephalus galapagoensis', 'EN', 2014, '2057/45223722'),
  },
  {
    source: 'кергеленский морской котик',
    en: 'Antarctic fur seal',
    category: 'term',
    variants: { ru: [{ value: 'антарктический морской котик' }] },
    note: 'Arctocephalus gazella, сем. Otariidae.',
    ...iucn('Arctocephalus gazella', 'EN', 2026, '2058/293563664'),
  },
  {
    source: 'фернандесский морской котик',
    en: 'Juan Fernández fur seal',
    category: 'term',
    variants: { ru: [{ value: 'морской котик Хуан-Фернандеса' }] },
    note: 'Arctocephalus philippii, сем. Otariidae.',
    ...iucn('Arctocephalus philippii', 'LC', 2014, '2059/61953525'),
  },
  {
    source: 'капский морской котик',
    en: 'Cape fur seal',
    category: 'term',
    variants: {
      ru: [{ value: 'южноафриканский морской котик' }, { value: 'бурый морской котик' }],
      en: [{ value: 'brown fur seal' }],
    },
    note: 'Arctocephalus pusillus, сем. Otariidae.',
    ...iucn('Arctocephalus pusillus', 'LC', 2015, '2060/45224212'),
  },
  {
    source: 'гуадалупский морской котик',
    en: 'Guadalupe fur seal',
    category: 'term',
    note: 'Arctocephalus townsendi, сем. Otariidae.',
    ...iucn('Arctocephalus townsendi', 'LC', 2014, '2061/45224420'),
  },
  {
    source: 'субантарктический морской котик',
    en: 'Subantarctic fur seal',
    category: 'term',
    variants: { ru: [{ value: 'субтропический морской котик' }] },
    note: 'Arctocephalus tropicalis, сем. Otariidae.',
    ...iucn('Arctocephalus tropicalis', 'LC', 2014, '2062/45224547'),
  },

  // — Виды: ушастые тюлени (Otariidae) — морские львы —
  {
    source: 'сивуч',
    en: 'Steller sea lion',
    category: 'term',
    variants: {
      ru: [{ value: 'морской лев Стеллера' }, { value: 'северный морской лев' }],
      en: [{ value: 'northern sea lion' }],
    },
    note: 'Eumetopias jubatus, сем. Otariidae — крупнейший из ушастых тюленей.',
    ...iucn('Eumetopias jubatus', 'NT', 2016, '8239/45225749'),
  },
  {
    source: 'австралийский морской лев',
    en: 'Australian sea lion',
    category: 'term',
    note: 'Neophoca cinerea, сем. Otariidae.',
    ...iucn('Neophoca cinerea', 'EN', 2014, '14549/45228341'),
  },
  {
    source: 'южный морской лев',
    en: 'South American sea lion',
    category: 'term',
    variants: { ru: [{ value: 'южноамериканский морской лев' }] },
    note: 'Otaria flavescens, сем. Otariidae. В указанной оценке IUCN использовано имя Otaria byronia.',
    ...iucn('Otaria byronia', 'LC', 2015, '41665/61948292'),
  },
  {
    source: 'новозеландский морской лев',
    en: 'New Zealand sea lion',
    category: 'term',
    variants: { en: [{ value: "Hooker's sea lion" }] },
    note: 'Phocarctos hookeri, сем. Otariidae.',
    ...iucn('Phocarctos hookeri', 'EN', 2014, '17026/1306343'),
  },
  {
    source: 'калифорнийский морской лев',
    en: 'California sea lion',
    category: 'term',
    note: 'Zalophus californianus, сем. Otariidae.',
    ...iucn('Zalophus californianus', 'LC', 2014, '41666/45230310'),
  },
  {
    source: 'галапагосский морской лев',
    en: 'Galápagos sea lion',
    category: 'term',
    note: 'Zalophus wollebaeki, сем. Otariidae.',
    ...iucn('Zalophus wollebaeki', 'EN', 2014, '41668/45230540'),
  },

  // — Виды: настоящие тюлени (Phocidae) —
  {
    source: 'обыкновенный тюлень',
    en: 'harbour seal',
    category: 'term',
    variants: {
      ru: [{ value: 'пёстрая нерпа' }],
      en: [{ value: 'harbor seal' }, { value: 'common seal' }],
    },
    note: 'Phoca vitulina, сем. Phocidae. Чаще всего встречается людям на побережье.',
    ...iucn('Phoca vitulina', 'LC', 2016, '17013/45229114'),
  },
  {
    source: 'ларга',
    en: 'spotted seal',
    category: 'term',
    variants: { ru: [{ value: 'пятнистый тюлень' }], en: [{ value: 'largha seal' }] },
    note: 'Phoca largha, сем. Phocidae.',
    ...iucn('Phoca largha', 'LC', 2015, '17023/45229806'),
  },
  {
    source: 'кольчатая нерпа',
    en: 'ringed seal',
    category: 'term',
    note: 'Pusa hispida, сем. Phocidae. Делает снежные норы для детёнышей.',
    ...iucn('Pusa hispida', 'LC', 2016, '41672/45231341'),
  },
  {
    source: 'байкальская нерпа',
    en: 'Baikal seal',
    category: 'term',
    variants: { en: [{ value: 'nerpa' }] },
    note: 'Pusa sibirica, сем. Phocidae — единственный исключительно пресноводный тюлень.',
    ...iucn('Pusa sibirica', 'LC', 2015, '41676/45231738'),
  },
  {
    source: 'каспийская нерпа',
    en: 'Caspian seal',
    category: 'term',
    note: 'Pusa caspica, сем. Phocidae.',
    ...iucn('Pusa caspica', 'EN', 2015, '41669/45230700'),
  },
  {
    source: 'серый тюлень',
    en: 'grey seal',
    category: 'term',
    variants: {
      ru: [{ value: 'длинномордый тюлень' }, { value: 'тевяк' }],
      en: [{ value: 'gray seal' }],
    },
    note: 'Halichoerus grypus, сем. Phocidae. Имя — греческое: hali- «море» + choiros «свинья» + grypos «крючконосый», т.е. «морская свинья с крючковатым носом». «Тевяк» и «лошадиная морда» — народные прозвища, не перевод.',
    ...iucn('Halichoerus grypus', 'LC', 2016, '9660/45226042'),
  },
  {
    source: 'морской заяц',
    en: 'bearded seal',
    category: 'term',
    variants: { ru: [{ value: 'лахтак' }] },
    note: 'Erignathus barbatus, сем. Phocidae. Категория Threatened по US ESA относится к берингийской и охотской популяциям (DPS).',
    ...iucn('Erignathus barbatus', 'NT', 2024, '8010/279175908'),
  },
  {
    source: 'хохлач',
    en: 'hooded seal',
    category: 'term',
    variants: { ru: [{ value: 'тюлень-хохлач' }] },
    note: 'Cystophora cristata, сем. Phocidae.',
    ...iucn('Cystophora cristata', 'EN', 2025, '6204/279892432'),
  },
  {
    source: 'гренландский тюлень',
    en: 'harp seal',
    category: 'term',
    variants: { ru: [{ value: 'лысун' }] },
    note: 'Pagophilus groenlandicus, сем. Phocidae. Детёныш в белом эмбриональном мехе — белёк.',
    ...iucn('Pagophilus groenlandicus', 'NT', 2024, '41671/280391816'),
  },
  {
    source: 'крылатка',
    en: 'ribbon seal',
    category: 'term',
    variants: { ru: [{ value: 'полосатый тюлень' }] },
    note: 'Histriophoca fasciata, сем. Phocidae.',
    ...iucn('Histriophoca fasciata', 'LC', 2015, '41670/45230946'),
  },
  {
    source: 'морской леопард',
    en: 'leopard seal',
    category: 'term',
    note: 'Hydrurga leptonyx, сем. Phocidae — крупный антарктический хищник.',
    ...iucn('Hydrurga leptonyx', 'LC', 2015, '10340/45226422'),
  },
  {
    source: 'тюлень Уэдделла',
    en: 'Weddell seal',
    category: 'term',
    note: 'Leptonychotes weddellii, сем. Phocidae.',
    ...iucn('Leptonychotes weddellii', 'LC', 2014, '11696/45226713'),
  },
  {
    source: 'тюлень-крабоед',
    en: 'crabeater seal',
    category: 'term',
    note: 'Lobodon carcinophaga (= carcinophagus), сем. Phocidae — самый многочисленный тюлень планеты.',
    ...iucn('Lobodon carcinophaga', 'LC', 2014, '12246/45226918'),
  },
  {
    source: 'тюлень Росса',
    en: 'Ross seal',
    category: 'term',
    note: 'Ommatophoca rossii, сем. Phocidae.',
    ...iucn('Ommatophoca rossii', 'LC', 2014, '15269/45228952'),
  },
  {
    source: 'северный морской слон',
    en: 'northern elephant seal',
    category: 'term',
    note: 'Mirounga angustirostris, сем. Phocidae.',
    ...iucn('Mirounga angustirostris', 'LC', 2014, '13581/45227116'),
  },
  {
    source: 'южный морской слон',
    en: 'southern elephant seal',
    category: 'term',
    note: 'Mirounga leonina, сем. Phocidae — крупнейший из ластоногих.',
    ...iucn('Mirounga leonina', 'VU', 2026, '13583/95970952'),
  },
  {
    source: 'тюлень-монах',
    en: 'Mediterranean monk seal',
    category: 'term',
    variants: {
      ru: [{ value: 'средиземноморский тюлень-монах' }, { value: 'белобрюхий тюлень' }],
    },
    note: 'Monachus monachus, сем. Phocidae — один из редчайших тюленей.',
    ...iucn('Monachus monachus', 'VU', 2023, '13653/238637039'),
  },
  {
    source: 'гавайский тюлень-монах',
    en: 'Hawaiian monk seal',
    category: 'term',
    note: 'Neomonachus schauinslandi, сем. Phocidae. По оценке NOAA, около 1600 особей. В США вид имеет отдельный статус Endangered по ESA.',
    ...iucn('Neomonachus schauinslandi', 'VU', 2024, '13654/272355581'),
  },

  // — Анатомия и биология —
  {
    source: 'вибриссы',
    en: 'vibrissae',
    category: 'term',
    variants: { ru: [{ value: 'усы' }], en: [{ value: 'whiskers' }] },
    note: 'Чувствительные усы: улавливают гидродинамический след добычи даже в темноте/мутной воде.',
  },
  {
    source: 'ласт',
    en: 'flipper',
    category: 'term',
    note: 'Видоизменённая конечность ластоногих для плавания.',
  },
  {
    source: 'подкожный жир',
    en: 'blubber',
    category: 'term',
    variants: { ru: [{ value: 'ворвань' }] },
    note: 'Толстый слой жира под кожей: теплоизоляция, плавучесть и запас энергии.',
  },
  {
    source: 'линька',
    en: 'moult',
    category: 'term',
    variants: { en: [{ value: 'molt' }] },
    note: 'Сезонная смена шёрстного покрова (у некоторых видов — катастрофическая линька с эпидермисом).',
  },
  {
    source: 'лануго',
    en: 'lanugo',
    category: 'term',
    note: 'Первичный эмбриональный мех детёныша (белая шубка белька у ряда видов).',
  },
  {
    source: 'бивни',
    en: 'tusks',
    category: 'term',
    note: 'Удлинённые верхние клыки моржа (Odobenus rosmarus).',
  },
  {
    source: 'секач',
    en: 'bull (adult male)',
    category: 'term',
    note: 'Крупный взрослый самец (особенно у морских котиков, львов, моржей).',
  },
  {
    source: 'гарем',
    en: 'harem',
    category: 'term',
    note: 'Группа самок вокруг одного самца-секача в сезон размножения (у полигамных видов).',
  },
  {
    source: 'зависание столбиком',
    en: 'bottling',
    category: 'term',
    variants: { ru: [{ value: 'столбик' }] },
    note: 'Сон или отдых тюленя вертикально у поверхности: над водой только нос. «Бутылкование» — сырая калька с bottling, в русском тексте её не использовать. Для очевидца это норма, а не тонущее животное.',
  },
  {
    source: 'однополушарный сон',
    en: 'unihemispheric sleep',
    category: 'term',
    variants: { ru: [{ value: 'сон одним полушарием' }] },
    note: 'Признак УШАСТЫХ (Otariidae): котик спит в воде на боку, гребя одним ластом, половина мозга бодрствует. Настоящие тюлени (Phocidae) спят двуполушарно — на дне, в дрейфовом погружении, на задержке дыхания. Не приписывать фоцидам (BIO-08).',
  },
  {
    source: 'дрейфовое погружение',
    en: 'drift dive',
    category: 'term',
    note: 'Погружение, в котором тюлень перестаёт грести и пассивно опускается, — во время него фоциды спят. У северных морских слонов на глубине зарегистрированы обе фазы сна.',
  },
  {
    source: 'реабилитация тюленей',
    en: 'seal rehabilitation',
    category: 'term',
    note: 'Выхаживание ослабленных/осиротевших тюленей с последующим возвращением в дикую природу.',
  },

  // — Сленг «тюль-» —
  {
    source: 'реабилитационный тюль-центр',
    en: 'seal rescue center',
    category: 'slang',
    note: 'Каламбур «тюль-»: реабилитационный центр для тюленей. На en — нейтральное seal rescue center.',
  },
  {
    source: 'тюль-',
    en: 'seal- (prefix wordplay)',
    category: 'slang',
    variants: {
      ru: [
        { value: 'тюль-нос', category: 'slang' },
        { value: 'тюласты', category: 'slang' },
        { value: 'тюласточки', category: 'slang' },
        { value: 'тюль-ласты', category: 'slang' },
      ],
    },
    note: 'Приставка-каламбур: добавляется к чему угодно для «тюленьего» оттенка. тюль-нос = нос тюленя; тюль-ласты/тюласты/тюласточки = уменьш. от тюленьих ласт. На английский передаётся по смыслу, дословно не переводится.',
  },

  // — Мем —
  {
    source: 'жрун',
    en: 'chonky seal / chonker',
    category: 'meme',
    note: 'Очень толстый молодой тюлень, отъевшийся на материнском молоке: либо толстый белёк, либо недавно перелинявший детёныш, сменивший белую шубку на серую.',
  },
]

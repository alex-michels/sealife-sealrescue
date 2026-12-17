// theme.js — игровая палитра на основе бренд-токенов «Foggy Coastal Utility»
// (DESIGN_BRIEF §2a). Игра — это отдельный подводный «мир» в iframe, поэтому держим
// один связный тёмный underwater-набор: холодная teal-вода + ТЁПЛЫЙ тюлень (pebble,
// «шкура»), чтобы сцена не уходила в моно-холод. Один тёплый акцент — buoy (приз).
//
// Принцип современного флэт-арта: ограниченная согласованная палитра, 2–3 тона на объект
// (база/тень/блик), чистые силуэты, мало «шумных» штрихов.

// — Бренд-примитивы (как в DESIGN_BRIEF)
const FOG = '#EDF1F3';
const INK = '#15303A';
const BALTIC = '#1E5B5B';
const AZURE = '#2C6A8F';
const AZURE_BRIGHT = '#3E7FA6';
const AZURE_SOFT = '#DDEBF3';
const PEBBLE = '#A99C8C';
const SANDBANK = '#E7D9C0';
const BUOY = '#EE5A36';

export const PALETTE = {
  brand: { FOG, INK, BALTIC, AZURE, AZURE_BRIGHT, AZURE_SOFT, PEBBLE, SANDBANK, BUOY },

  // — Вода: поверхность (светлее) → дно (почти ink). Якорь — baltic.
  water: {
    surface: '#3C7C97', // подсвеченная поверхность (azure-bright светлее)
    mid: BALTIC,
    deep: '#123E48',
    floor: '#0B2832', // самый низ + цвет letterbox-полей
  },
  // Sunlit shallows, distant reef and the tide pool in front of the kelp.
  cove: {
    glint: '#e5fff7', surface: '#56eced', shaft: '#85f7ff',
    blue: '#096593', twilight: '#072856', abyss: '#041c36',
    shelf: '#07445f', ledge: '#286e78', moss: '#42aaa1',
    stone: '#14445b', shade: '#071e36', fan: '#e6956e', rose: '#a35566',
  },
  kelp: ['#19524E', '#236B5F', '#2C7E68'], // baltic-зелёные водоросли (тёмное→светлее)
  rock: 'rgba(18,40,48,0.55)',
  seabed: 'rgba(12,32,40,0.6)',

  // — Тюлень: окрас «серки» (молодой тюлень после линьки белька) — серебристо-серый
  // с контршейдингом (тёмная спина → светлый живот) и тёмными крапинами (Phoca vitulina).
  seal: {
    web: '#33495D', // перепонка заднего ласта
    flipper: '#728792', // рельеф пальцев
    back: '#5C6970', // спина — тёмный сланцево-серый (dorsal)
    body: '#98A4A9', // основной светло-серый (серка)
    belly: '#DDE3E4', // серебристый живот (ventral)
    rim: '#EAEEEF', // мягкий контровой блик
    spot: 'rgba(58,70,76,0.42)', // тёмные крапины
    claw: '#1B2A30', // тёмные когти на передних ластах
    dark: INK, // глаз, нос
    whisker: 'rgba(237,241,243,0.9)',
  },

  // Countershading, reflected light and the flash of colour on a turning fin.
  fish: {
    ink: '#07243C', pearl: '#FAFFF9',
    silver: { back: '#1756AE', body: '#66C6FF', belly: '#E8FFFF', fin: '#3A93E2', eye: '#14274B' },
    steel: { back: '#373B92', body: '#8EADFF', belly: '#EFFBFF', fin: '#B0C7FF', eye: '#191C49' },
    teal: { back: '#066363', body: '#36DDAC', belly: '#DBFFF2', fin: '#5BE8C3', eye: INK },
    pale: { back: '#427B9F', body: '#ADF0FD', belly: '#FFFCED', fin: '#FFCD63', eye: INK },
    coral: { back: '#C23517', body: '#FF9222', belly: '#FFF199', fin: '#FF6032', eye: '#461D26' },
    sand: { back: '#97543B', body: '#ECA25A', belly: '#FFF0BA', fin: '#EE8949', eye: '#422B31' },
    squid: { back: '#912D62', body: '#FF6982', belly: '#FFD4AC', fin: '#FCA59E', eye: '#32193F' },
    star: { back: '#B33040', body: '#FF775A', belly: '#FFD08B', fin: '#FFEBBB' },
    // ⚡ молниевая звезда (SH-13): электрический жёлто-белый + голубоватое свечение — единственная
    // «светящаяся» схема, читается и силуэтом (зигзаг-лучи), и цветом
    lightning: { back: '#E8B64A', body: '#FFE87A', belly: '#FFF6D8', eye: INK, glow: '#FFF4C2', spark: '#CFF0FF' },
  },
  highlight: 'rgba(237,241,243,0.9)', // блик на глазу
};

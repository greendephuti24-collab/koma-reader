import type {
  Chapter,
  ComicItem,
  ComicPage,
  ComicSourceAdapter,
  ComicSourceConfig,
} from '../types/comic';

const SAMPLE_PAGES = [
  './assets/pages/page-01.jpg',
  './assets/pages/page-02.jpg',
  './assets/pages/page-03.jpg',
];

export const DEMO_SOURCE_CONFIG: ComicSourceConfig = {
  id: 'koma-kurasi',
  name: 'Koma Kurasi (Contoh)',
  kind: 'local-demo',
  baseUrl: 'local://koma-kurasi',
  language: 'ID',
  description:
    'Katalog contoh bawaan dengan ilustrasi lokal untuk menguji dashboard dan mode baca sebelum Anda memasukkan sumber pribadi.',
  enabled: true,
  builtin: true,
};

function makeChapters(
  prefix: string,
  entries: Array<{ num: number; title: string; date: string }>
): Chapter[] {
  return entries.map((entry) => ({
    id: `${prefix}-ch-${entry.num}`,
    number: entry.num,
    title: entry.title,
    publishedAt: entry.date,
    pageCount: SAMPLE_PAGES.length,
    pages: SAMPLE_PAGES,
  }));
}

const DEMO_COMICS: ComicItem[] = [
  {
    id: 'senja-di-gang-kyoto',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Senja di Gang Kyoto',
    author: 'Haruto Aoyama',
    cover: './assets/covers/senja-kyoto.jpg',
    status: 'ongoing',
    genres: ['Slice of Life', 'Ketenangan', 'Drama'],
    synopsis:
      'Setiap petang di musim gugur, Riku menyusuri gang-gang kayu tua di Kyoto dengan sepeda tuanya untuk mengantar buku catatan bekas. Di balik lentera kertas yang mulai menyala, ia menemukan cerita kecil dari orang-orang yang singgah sejenak.',
    updatedAt: '2 jam lalu',
    latestChapterNumber: 14,
    chapters: makeChapters('kyoto', [
      { num: 14, title: 'Lentera Setelah Gerimis', date: '22 Des 2026' },
      { num: 13, title: 'Secangkir Kopi Sebelum Pulang', date: '18 Des 2026' },
      { num: 12, title: 'Daun Maple di Stang Sepeda', date: '11 Des 2026' },
      { num: 11, title: 'Toko Buku di Sudut Kanal', date: '4 Des 2026' },
    ]),
  },
  {
    id: 'menara-kabut-utara',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Menara Kabut Utara',
    author: 'Sora & Kenji',
    cover: './assets/covers/menara-kabut.jpg',
    status: 'ongoing',
    genres: ['Fantasi', 'Petualangan', 'Misteri'],
    synopsis:
      'Sebuah observatorium batu melayang di atas lembah pegunungan yang tak pernah lepas dari kabut. Seorang pengembara tanpa nama membawa kompas tua menuju menara itu untuk mencari peta langit yang hilang seratus tahun silam.',
    updatedAt: '5 jam lalu',
    latestChapterNumber: 28,
    chapters: makeChapters('menara', [
      { num: 28, title: 'Cincin Astrolab yang Berputar', date: '21 Des 2026' },
      { num: 27, title: 'Jembatan di Atas Awan', date: '15 Des 2026' },
      { num: 26, title: 'Catatan Penjaga Lembah', date: '9 Des 2026' },
    ]),
  },
  {
    id: 'kedai-tengah-malam',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Kedai Tengah Malam',
    author: 'Mina Takahashi',
    cover: './assets/covers/kedai-malam.jpg',
    status: 'ongoing',
    genres: ['Slice of Life', 'Kuliner', 'Seinen'],
    synopsis:
      'Buka pukul sebelas malam hingga fajar menyingsing, kedai kayu sempit di gang hujan ini hanya menyajikan dua menu: semangkuk kuah hangat dan seduhan kopi pelan. Tempat pulang bagi jiwa-jiwa yang belum ingin tidur.',
    updatedAt: 'Kemarin',
    latestChapterNumber: 19,
    chapters: makeChapters('kedai', [
      { num: 19, title: 'Hujan Pertama di Desember', date: '20 Des 2026' },
      { num: 18, title: 'Kursi Pojok Dekat Jendela', date: '13 Des 2026' },
      { num: 17, title: 'Aroma Biji Sangrai Lama', date: '6 Des 2026' },
    ]),
  },
  {
    id: 'orbit-sunyi',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Orbit Sunyi',
    author: 'Nadia Pramesti',
    cover: './assets/covers/orbit-sunyi.jpg',
    status: 'completed',
    genres: ['Sci-Fi', 'Drama', 'Ketenangan'],
    synopsis:
      'Di orbit rendah yang sunyi, sebuah rumah kaca botani melingkari bumi untuk menjaga benih tanaman terakhir. Sebagai satu-satunya teknisi yang berjaga musim ini, Arga merawat daun-daun hijau sambil menulis surat ke permukaan.',
    updatedAt: '3 hari lalu',
    latestChapterNumber: 12,
    chapters: makeChapters('orbit', [
      { num: 12, title: 'Panen di Bawah Horizon (Tamat)', date: '19 Des 2026' },
      { num: 11, title: 'Cahaya Pagi dari Kubah Kaca', date: '12 Des 2026' },
      { num: 10, title: 'Sinyal Lemah dari Selatan', date: '5 Des 2026' },
    ]),
  },
  {
    id: 'pedang-bambu-fajar',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Pedang Bambu Fajar',
    author: 'Lin Chen',
    cover: './assets/covers/pedang-bambu.jpg',
    status: 'ongoing',
    genres: ['Aksi', 'Wuxia', 'Sejarah'],
    synopsis:
      'Di puncak hutan bambu yang diselimuti embun pagi, seorang pendekar pengembara memilih berjalan tanpa nama demi mengembalikan pusaka gulungan tinta yang dicuri dari perguruan tua di pegunungan timur.',
    updatedAt: '4 hari lalu',
    latestChapterNumber: 41,
    chapters: makeChapters('bambu', [
      { num: 41, title: 'Angin di Pucuk Bambu', date: '17 Des 2026' },
      { num: 40, title: 'Tiga Goresan Tinta Hitam', date: '10 Des 2026' },
      { num: 39, title: 'Penginapan di Kaki Bukit', date: '3 Des 2026' },
    ]),
  },
  {
    id: 'catatan-stasiun-hujan',
    sourceId: DEMO_SOURCE_CONFIG.id,
    sourceName: DEMO_SOURCE_CONFIG.name,
    title: 'Catatan Stasiun Hujan',
    author: 'Yuki & Raka',
    cover: './assets/covers/catatan-hujan.jpg',
    status: 'completed',
    genres: ['Romansa', 'Slice of Life', 'Drama'],
    synopsis:
      'Dua penumpang yang selalu menunggu kereta pesisir paling sore berbagi payung bening ketika hujan turun tiba-tiba. Percakapan singkat di peron kecil menghadap laut perlahan mengubah rutinitas mereka.',
    updatedAt: '1 minggu lalu',
    latestChapterNumber: 9,
    chapters: makeChapters('hujan', [
      { num: 9, title: 'Kereta Terakhir Menuju Teluk (Tamat)', date: '14 Des 2026' },
      { num: 8, title: 'Suara Ombak di Peron Dua', date: '7 Des 2026' },
      { num: 7, title: 'Payung Bening di Bangku Kayu', date: '30 Nov 2026' },
    ]),
  },
];

export function createDemoAdapter(config: ComicSourceConfig = DEMO_SOURCE_CONFIG): ComicSourceAdapter {
  return {
    config,
    async getCatalog(): Promise<ComicItem[]> {
      return DEMO_COMICS.map((item) => ({
        ...item,
        sourceId: config.id,
        sourceName: config.name,
      }));
    },
    async getChapterPages(_comic: ComicItem, chapter: Chapter): Promise<ComicPage[]> {
      const urls = chapter.pages && chapter.pages.length > 0 ? chapter.pages : SAMPLE_PAGES;
      return urls.map((url, idx) => ({
        index: idx,
        url,
        alt: `${chapter.title} — Halaman ${idx + 1}`,
      }));
    },
  };
}

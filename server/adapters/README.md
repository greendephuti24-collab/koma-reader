# Modular Source Adapters — Koma

Folder ini disiapkan untuk adapter backend saat Anda menambahkan situs komik, API, atau scraper kustom.

## Format JSON Feed Bawaan
Anda sudah dapat langsung menempelkan URL JSON feed melalui tab **Sumber** di dashboard dengan struktur berikut:

```json
{
  "name": "Nama Sumber Anda",
  "language": "ID",
  "comics": [
    {
      "id": "slug-komik",
      "title": "Judul Komik",
      "author": "Nama Pengarang",
      "cover": "https://contoh.com/cover.jpg",
      "status": "ongoing",
      "genres": ["Slice of Life", "Drama"],
      "synopsis": "Ringkasan cerita komik...",
      "chapters": [
        {
          "id": "ch-1",
          "number": 1,
          "title": "Bab 1 — Pembuka",
          "publishedAt": "2026-12-01",
          "pages": [
            "https://contoh.com/ch1/01.jpg",
            "https://contoh.com/ch1/02.jpg"
          ]
        }
      ]
    }
  ]
}
```

## Menambahkan Sumber Website / Scraper Baru
Saat Anda memberikan URL situs komik nanti, kita tinggal menambahkan satu file adapter baru yang mengimplementasikan antarmuka `ComicSourceAdapter` (`getCatalog`, `search`, `getComicDetail`, `getChapterPages`) lalu mendaftarkannya ke `src/sources/registry.ts` dan (jika perlu parsing HTML) endpoint Express di `server/index.mjs`.

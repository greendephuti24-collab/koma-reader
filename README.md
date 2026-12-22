# Koma — Ruang Baca Komik

Dashboard baca komik bergaya **glassmorphism** yang tenang, **anti-slop**, ramah mata, dan nyaman digunakan di **HP maupun tablet**, dilengkapi arsitektur **Sumber & Repo modular**.

- **Live Preview (GitHub Pages):** https://greendephuti24-collab.github.io/koma-reader/

## Fitur Utama
- **3 Tema Kenyamanan Mata:** *Malam Teduh* (warm obsidian), *Kertas Sepia*, dan *Siang Lembut*.
- **Ergonomis di HP & Tablet:** Menu utama (**Beranda · Jelajah · Pustaka · Sumber**) diletakkan di *floating glass dock* bagian bawah agar mudah dijangkau ibu jari.
- **Reader Ramah Mata:** Mode **Gulir Vertikal** (webtoon) & **Per Halaman** (manga), pengatur kecerahan layar (60%–100%), serta filter hangat penahan cahaya biru.
- **Add Repo & Sumber Modular:** Tambahkan repo link komik (`index.min.json`, `repo.json`, katalog JSON, feed RSS/OPDS, atau situs web) langsung dari menu **Sumber** — pustaka komik terupdate otomatis.

## Menjalankan Secara Lokal (Termasuk Proxy Universal)
```bash
npm install
npm run server   # Proxy universal JSON, XML/OPDS, HTML, & gambar ber-Referer (port 3001)
npm run dev      # Frontend Vite (port 5173)
```

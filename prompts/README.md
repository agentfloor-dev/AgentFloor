# Prompt Pembangunan AgentFloor

Folder ini berisi prompt untuk membangun AgentFloor tahap demi tahap.

## Cara pakai
1. Jalankan fase **berurutan**, mulai dari fase 1. Satu fase = satu sesi kerja.
2. Untuk tiap fase, kirim ke AI coding agent (misalnya Claude Code):
   > Baca `prompts/00-project-brief.md` lalu kerjakan `prompts/phase-1-foundation.md`.
3. Setelah satu fase selesai, coba hasilnya dulu. Kalau sudah oke, baru lanjut ke fase berikutnya.

## Daftar file
| File | Isi |
|---|---|
| `00-project-brief.md` | Konteks proyek: produk, brand, tim, denah, teknologi, aturan. **Wajib dibaca di setiap fase** |
| `phase-1-foundation.md` | Kantor isometrik, karakter, Rosa, tugas ke Jason, chat langsung, panel hasil, resep, jatah gratis |
| `phase-2-meetings.md` | Rekam rapat, transkrip, notulen Grace, template (termasuk Word), rapat → tim kerja |
| `phase-3-office-docs.md` | Excel, PowerPoint, baca PDF/Word, terjemahan oleh Elena |
| `phase-4-images-research.md` | Gambar oleh Pablo, riset internet oleh Hana |
| `phase-5-fun-sharing.md` | Kantor naik level, papan tugas, share lewat link |
| `phase-6-deploy.md` | Online di Cloudflare, Turnstile, halaman privasi |

## Catatan
- Prompt ditulis dalam **bahasa Inggris** supaya AI coding agent bekerja paling akurat. Laporan ke abang tetap pakai bahasa Indonesia.
- API key sudah ada di `.env`. Jangan dikirim ulang di prompt.
- Kalau ada keputusan yang berubah, ubah dulu `00-project-brief.md`, baru jalankan fase berikutnya.

---
title: WHU Operational System
emoji: 🦅
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# WHU Operational System – PT Angkasa Pura Indonesia

Sistem Pelaporan Wildlife Hazard Management (WHMS) untuk Bandar Udara Internasional Soekarno-Hatta (CGK Airside / WIII).

## Pengaturan di Hugging Face Spaces (Gratis tanpa Kartu Kredit)

1. Buat Space baru di Hugging Face dengan SDK **Docker** (template **Blank**).
2. Unggah seluruh isi proyek ini ke Space (lewat GitHub atau menu **Files > Add file > Upload files**).
3. Di tab **Settings > Variables and secrets** (opsional):
   - Tambahkan secret `GEMINI_API_KEY` jika ingin mengaktifkan analisis Gemini AI (jika dikosongkan, analisis tren otomatis berjalan dengan mesin statistik ICAO lokal).
4. Setelah status Space menjadi **Running**, buka menu titik tiga (`⋮`) di kanan atas Space > **Embed this Space** untuk menyalin **Direct URL** (`https://<username>-<space>.hf.space`).
5. Buka **Firebase Console > Authentication > Settings > Authorized domains**, lalu tambahkan domain `<username>-<space>.hf.space` agar Login Google berjalan di smartphone petugas.

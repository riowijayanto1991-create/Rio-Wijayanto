# Panduan Audit Deployment & Aktivasi Custom Domain Resmi

**Aplikasi:** WHU Operational System  
**Organisasi:** PT Angkasa Pura Indonesia  
**Unit / Lokasi:** Wildlife Hazard Unit (WHU) – Soekarno-Hatta International Airport (CGK Airside / WIII)  
**Target Custom Domain:** `whu.apindonesia.co.id`  
**Status Saat Ini:** **Siap Konfigurasi Aplikasi** *(Domain `whu.apindonesia.co.id` BELUM aktif/terverifikasi secara DNS hingga tim IT PT Angkasa Pura Indonesia menyelesaikan verifikasi kepemilikan dan propagasi DNS. Domain deployment eksisting tetap aktif tanpa perubahan).*

---

## 1. Hasil Audit Platform Hosting & Arsitektur Eksisting

| Komponen | Konfigurasi Aktual |
|---|---|
| **Platform Runtime / Hosting** | **Google Cloud Run** (region `asia-southeast1`, project `gen-lang-client-0851698766`) menjalankan full-stack container Node.js + Express (`server.ts`) di port `3000` dengan frontend **Vite React SPA** (`dist/`). |
| **Database & Cloud Services** | **Firebase Firestore** (Database ID: `ai-studio-sistempelaporanw-a03a34dc-5bf0-4354-9968-3a917c84fafc`) & **Firebase Config** (`authDomain`: `gen-lang-client-0851698766.firebaseapp.com`), serta persistence security & RBAC lokal/server (`data/securityStore.json`) dan endpoint `/api/*`. |
| **Protokol & Reverse Proxy** | Dijalankan di belakang reverse proxy HTTPS Google Cloud (`X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-For`). Express telah dikonfigurasi `app.set('trust proxy', 1)` serta header keamanan (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`). |
| **Build & Start Script** | `npm run build` (`vite build` + bundle `dist/server.cjs`) → `npm start` (`node dist/server.cjs`). |

> **Catatan Arsitektur Penting:** Karena backend API (`/api/auth/*`, `/api/users/*`, `/api/gemini/*`, `/api/weather/*`, `/api/whmp/*`) berjalan langsung di Express (`server.ts`), hosting statis murni tidak mencukupi. Custom domain `whu.apindonesia.co.id` **harus** di-mapping ke service **Cloud Run** (melalui **Cloud External Application Load Balancer + Serverless NEG** [direkomendasikan] atau **Cloud Run Domain Mapping**).

---

## 2. Dukungan Custom Domain & Routing Aplikasi

Aplikasi sudah mendukung:
1. **SPA Deep-Link Fallback** pada `server.ts` (baik mode dev `vite.middlewares` maupun produksi `app.get('*', ... dist/index.html)`).
2. **CORS & Origin Whitelist** untuk origin `https://whu.apindonesia.co.id`, `ALLOWED_ORIGINS`, `APP_URL`, `*.run.app`, dan localhost.
3. **Health Check Probe Custom Domain** di `GET /api/health` yang melaporkan `targetCustomDomain`, `activeHost`, `protocol`, dan `customDomainActive`.
4. **Struktur URL Terproteksi Autentikasi**:
   - `/login` — Halaman autentikasi pengguna (tanpa registrasi publik)
   - `/dashboard` — Dashboard utama operasional WHU
   - `/reports` — Laporan operasional & arsip
   - `/admin` — Administrasi pengguna & RBAC *(terproteksi izin `Users.View` / Administrator)*
   - `/wor` — Wildlife Observation Report
   - `/whr` — Wildlife Hazard Report
   - `/wsr` — Wildlife Strike Report

---

## 3. DNS Record yang Dibutuhkan (`apindonesia.co.id`)

Karena `whu.apindonesia.co.id` adalah **subdomain**, konfigurasi dilakukan di DNS zone `apindonesia.co.id` oleh pengelola DNS perusahaan:

### Opsi A — Cloud Run Domain Mapping *(Paling Cepat untuk Subdomain)*
1. **Verifikasi Kepemilikan Domain** (Google Search Console / Cloud Domain Verification):
   - **Type:** `TXT`
   - **Host/Name:** `@` (atau `apindonesia.co.id`)
   - **Value:** `google-site-verification=<TOKEN_VERIFIKASI_DARI_GOOGLE_CLOUD>`
   - **TTL:** `300` detik
2. **Routing Subdomain `whu` ke Cloud Run**:
   - **Type:** `CNAME`
   - **Host/Name:** `whu` *(membentuk `whu.apindonesia.co.id`)*
   - **Value/Target:** `ghs.googlehosted.com.`
   - **TTL:** `300` detik

### Opsi B — Google Cloud External Application Load Balancer + Serverless NEG *(Direkomendasikan untuk SLA Produksi / WAF / Cloud Armor)*
1. **Static Anycast IPv4 (dan/atau IPv6)** dari Global External Application Load Balancer:
   - **Type:** `A`
   - **Host/Name:** `whu`
   - **Value:** `<IP_STATIC_LOAD_BALANCER_GCP>`
   - **TTL:** `300` detik
   - *(Opsional jika IPv6 diaktifkan)* **Type:** `AAAA`, **Host/Name:** `whu`, **Value:** `<IPv6_LOAD_BALANCER_GCP>`

---

## 4. Konfigurasi SSL / TLS

- **Sertifikat SSL Terkelola (Google-Managed SSL Certificate)**:
  - Google Cloud secara otomatis menerbitkan dan memperbarui sertifikat TLS Let's Encrypt / Google Trust Services untuk `whu.apindonesia.co.id` setelah record `CNAME` (`ghs.googlehosted.com.`) atau `A` record terpropagasi secara publik.
  - Estimasi aktivasi sertifikat setelah DNS valid: **15–60 menit** (maksimal 24 jam).
- **HTTPS Enforcement**:
  - Aktifkan **HTTP-to-HTTPS Redirect** di Load Balancer (port `80` → `301` ke HTTPS `443`).
  - Di level aplikasi, `server.ts` memvalidasi `X-Forwarded-Proto: https` via `app.set('trust proxy', 1)` dan mengirim header `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- **Firebase Authorized Domains**:
  - Tambahkan `whu.apindonesia.co.id` ke **Firebase Console → Authentication → Settings → Authorized domains** *(hanya sebagai persiapan akses Firebase Auth/SDK apabila diaktifkan)*.

---

## 5. Tahapan Aktivasi Domain (Tanpa Mengganggu Sistem Eksisting)

1. **Verifikasi DNS & Kepemilikan Domain**
   - Daftarkan domain `apindonesia.co.id` pada Google Cloud Project `gen-lang-client-0851698766` (Search Console / Cloud Run Domain Mappings) dan minta tim DNS PT Angkasa Pura Indonesia menambahkan `TXT` verification record.
2. **Tambahkan DNS Subdomain (`whu.apindonesia.co.id`)**
   - Tambahkan record `CNAME` (`whu` → `ghs.googlehosted.com.`) atau `A` record menuju Load Balancer IP **tanpa menghapus domain `.run.app` eksisting**.
3. **Provisi & Tunggu SSL Aktif**
   - Pantau status Google-managed certificate hingga berstatus **`ACTIVE`**.
4. **Update Variable Environment Produksi** *(setelah disetujui)*
   - Set `APP_URL=https://whu.apindonesia.co.id`, `CUSTOM_DOMAIN=whu.apindonesia.co.id`, dan `ALLOWED_ORIGINS=https://whu.apindonesia.co.id`.
   - Tambahkan `whu.apindonesia.co.id` ke Firebase Authorized Domains.
5. **Uji Coba End-to-End Sebelum Cutover Resmi**
   - Verifikasi `https://whu.apindonesia.co.id/api/health` mengembalikan `"customDomainActive": true` dan `"protocol": "https"`.
   - Uji akses URL: `/login`, `/dashboard`, `/reports`, `/admin` (dengan role Admin & non-Admin), `/wor`, `/whr`, `/wsr`.
   - Baru setelah seluruh verifikasi berhasil, komunikasikan URL resmi `https://whu.apindonesia.co.id` kepada personel operasional WHU.

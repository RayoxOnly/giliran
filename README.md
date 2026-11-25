# GILIRAN

> *"Everyone gets their turn, once, on time."*

**GILIRAN** adalah aplikasi web (PWA) berbasis React, TypeScript, dan Vite untuk membantu pengelolaan pembagian kupon/antrean acara secara tertib dan transparan.

---

## 1. Prasyarat

Sebelum memulai, pastikan perangkat kamu sudah terpasang:

- **Node.js** versi LTS (**v18+** atau **v20+**) beserta **npm** (sudah termasuk saat menginstal Node.js).
- **Git** untuk melakukan *clone* repositori.

Kamu bisa mengecek versi yang terpasang dengan menjalankan perintah berikut di terminal:

```bash
node -v
npm -v
git --version
```

---

## 2. Cara Instalasi

1. *Clone* repositori ini ke komputer kamu:

   ```bash
   git clone <url-repositori-giliran>
   ```

2. Masuk ke folder proyek:

   ```bash
   cd giliran
   ```

3. Pasang seluruh dependensi proyek:

   ```bash
   npm install
   ```

---

## 3. Konfigurasi Environment

1. Salin file `.env.example` menjadi `.env`:

   - **Windows (PowerShell):**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **macOS / Linux / Git Bash:**
     ```bash
     cp .env.example .env
     ```

2. Buka file `.env` dan isi variabel Supabase milik proyekmu:

   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

> **Catatan:** Halaman utama (`/`) tetap dapat dibuka dan dijalankan meskipun file `.env` belum diisi. Namun, fitur autentikasi pada halaman `/login` dan halaman terproteksi `/admin/events` membutuhkan konfigurasi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` yang valid agar dapat terhubung ke Supabase.

---

## 4. Cara Menjalankan di Lokal

Jalankan server pengembangan lokal dengan perintah:

```bash
npm run dev
```

Setelah berjalan, buka browser dan kunjungi:

```text
http://localhost:5173
```

---

## 5. Build & Preview Production

Untuk melakukan kompilasi TypeScript dan membuat *build* produksi (`dist/`):

```bash
npm run build
```

Untuk melihat pratinjau hasil *build* produksi secara lokal:

```bash
npm run preview
```

---

## 6. Daftar Halaman Saat Ini

| Rute | Keterangan |
| :--- | :--- |
| `/` | Halaman utama (*Landing Page*) berisi informasi singkat tentang GILIRAN, alur kerja, dan tombol masuk untuk Admin. Dapat diakses tanpa konfigurasi Supabase. |
| `/login` | Halaman masuk (*Sign In*) dan pendaftaran (*Sign Up*) khusus Admin Acara menggunakan Supabase Auth. |
| `/admin/events` | Halaman **My Events** yang dilindungi autentikasi (*Protected Route*). Hanya dapat diakses setelah Admin berhasil masuk melalui `/login`. |

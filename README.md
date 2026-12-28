# HR-One Pro

HR-One Pro adalah aplikasi pengelolaan SDM berbasis HTML, Tailwind CSS CDN, dan JavaScript. GitHub Pages menyajikan `index.html` sebagai beranda publik dan `app.html` sebagai ruang kerja. Proyek ini tidak memerlukan build step.

## Coba Mode Demo

Buka `app.html` melalui **Masuk ke Aplikasi** di beranda. Jika URL API kosong, pilih **Super Admin**, **Admin HR**, atau **Karyawan**. Seluruh 25 tabel berisi data fiktif. Data demo dan URL koneksi tersimpan di browser. Sesi disimpan per tab.

Untuk pratinjau lokal, jalankan `python3 -m http.server 8000` lalu buka [beranda lokal](http://localhost:8000/). Direktori memakai data karyawan aktif dan masa percobaan. Admin bisa menambah atau mengedit profil dan penempatan. Gunakan `LVR-003` untuk mencoba alur persetujuan dengan kuota dan catatan kehadiran. Karyawan hanya dapat melihat dan mengajukan cuti untuk dirinya sendiri.

## Hubungkan Google Apps Script

1. Buat atau buka proyek Apps Script dengan runtime V8. Salin `backend/Code.gs` ke `Code.gs` dan salin `hris-core.js` ke file skrip `HrisCore.gs`. Aktifkan layanan lanjutan **Google Sheets API** dengan identifier `Sheets`. [Dokumentasi layanan Sheets](https://developers.google.com/apps-script/advanced/sheets)
2. Di **Project Settings → Script Properties**, set `SPREADSHEET_ID` ke ID spreadsheet privat dan `FIREBASE_WEB_API_KEY` ke Web API key proyek Firebase Authentication yang akan dipakai. Aktifkan provider **Email/Password** di Firebase dan gunakan akun dengan email terverifikasi. [Dokumentasi autentikasi Firebase](https://firebase.google.com/docs/reference/rest/auth/)
3. Isi baris pertama tiap tab sesuai kolom di `HRISCore.schema`. Siapkan `roles`, `users`, dan `permissions`. Email akun Firebase harus cocok dengan satu baris `users` yang aktif. Hubungkan Admin HR dan Karyawan ke baris `employees` dengan `company_id` yang valid. Kolom `password_hash` dipertahankan untuk kompatibilitas skema. Firebase menangani verifikasi kata sandi.
4. Deploy sebagai **Web app** dengan **Execute as me** dan akses **Anyone**, jika kebijakan akun mengizinkan. Pada ruang kerja, buka **Pengaturan API**, tempel URL `/exec`, pilih **Uji Koneksi**, lalu **Simpan**. Login live memerlukan akun terdaftar. Sesi berlaku hingga 30 menit atau sampai cache Apps Script menghapusnya. [Dokumentasi Web Apps](https://developers.google.com/apps-script/guides/web)

## Kontrak MVP

- GET `ping` tersedia tanpa sesi. GET `summary`, `active_employees`, `list`, dan `get` memakai parameter `token`. POST memakai JSON dengan header `Content-Type: text/plain;charset=utf-8`. Error API dikembalikan sebagai `{ ok: false, code, message }`.
- POST `login`, `session`, dan `logout` mengelola sesi. `create`, `update`, dan `delete` mendukung `employees` dan pengajuan cuti yang masih pending sesuai izin peran. Endpoint persetujuan dan penolakan memakai `leave_request_id`. Identitas pelaku dan pemberi keputusan berasal dari sesi server.
- Admin HR terbatas pada perusahaan karyawan yang ditautkan ke akunnya. Hak akses modul berasal dari `permissions`. Super Admin dapat membaca seluruh tabel, dengan `password_hash` dikecualikan dari respons.
- Persetujuan menghitung rentang tanggal inklusif dalam hari kalender. Jika jenis cuti memakai kuota tahunan, backend memeriksa saldo untuk setiap tahun yang tercakup. Pada persetujuan, backend menambah `used_days`, mencatat kehadiran `LEAVE`, dan menyimpan audit dalam satu batch atomik. Catatan `ABSENT` tanpa jam absen dapat diganti. Jika hari tersebut sudah memiliki catatan kehadiran lain, persetujuan gagal. Siapkan formula `remaining_days` di tab saldo. [Dokumentasi batch update](https://developers.google.com/workspace/sheets/api/guides/batchupdate)
- Menu dan operasi modul lanjutan seperti absen GPS serta proses payroll berada di luar MVP ini.

# Bel Buah

Game refleks kartu buah dengan arena 3D dan mode Single Player atau Play Together. Saat pertandingan, kamera berada di kursimu. Tanganmu, kartu, bel, dan lawan tampak di satu meja. Pilih salah satu dari enam avatar dari menu Choose Character. Exit kembali ke layar judul.

## Unduh

Unduh langsung aplikasi siap pakai:

| Platform | File | Persyaratan |
|---|---|---|
| **Windows** | [Bel_Buah_Setup_x64.exe](https://github.com/faiznrw745-cell/halli-galli/releases/latest/download/Bel_Buah_Setup_x64.exe) | Windows 64-bit |
| **Android** | [Bel_Buah.apk](https://github.com/faiznrw745-cell/halli-galli/releases/latest/download/Bel_Buah.apk) | Android 8.0 atau lebih baru |

Lihat semua versi rilis di halaman [GitHub Releases](https://github.com/faiznrw745-cell/halli-galli/releases).

## Menjalankan di Windows

Jalankan **Bel_Buah_Setup_x64.exe** di Windows 64-bit. Setup menyiapkan pintasan **Bel Buah** dan **Bel Buah Online**. Jika Node.js 22+ belum terpasang, setup mengunduh Node.js sekali dari situs resmi dan memeriksa SHA-256. Aplikasi memakai jendela Microsoft Edge (atau Google Chrome).

- **Bel Buah** membuka game dan menjalankan server lokal otomatis. Pilih **Single Player** untuk bermain melawan bot setelah pemeriksaan versi saat aplikasi dibuka.
- **Bel Buah Online** meminta alamat HTTPS server game yang kamu pakai bersama teman. Jika belum ada server yang di-host, jalankan game secara lokal terlebih dahulu.
- Untuk memperbarui aplikasi, tutup jendela game lalu pasang installer baru. Untuk mencopotnya, buka **Settings → Apps → Installed apps → Bel Buah**.

Jika kamu ingin menjalankan langsung dari kode sumber:

1. Ekstrak ZIP dan pasang [Node.js](https://nodejs.org/) versi 22 atau lebih baru jika belum ada.
2. Buka folder Bel_Buah, lalu klik dua kali **Mulai_Bel_Buah.cmd**. Alternatifnya, buka terminal di folder dan jalankan `npm start`.
3. Buka **http://localhost:3000** di browser. Biarkan terminal server berjalan selama bermain.

Semua aset 3D sudah ikut dalam ZIP. Server berjalan tanpa paket npm tambahan atau basis data. Gunakan Chrome, Edge, atau browser modern dengan WebGL 2 agar avatar dan arena tampil. Permainan kartu tetap dapat digunakan bila WebGL 2 tidak tersedia.

## Play Together

Lobi memenuhi area browser. Kode ruang dan tombol siap ada di atas. Buka menu **Pemain** untuk melihat siapa yang sudah siap. Jika browser mendukungnya, tombol layar penuh menyembunyikan bilah browser dan mode itu tetap aktif saat pertandingan dimulai.

Saat menunggu di lobi, jelajahi ruang santai, dapur, dan ruang permainan. Kamera orang ketiga mengikuti avatarmu dari dekat, sedikit di atas bahu, dan ikut berputar ke belakang saat kamu berjalan ke arah baru. Di HP, pakai joystick kiri untuk berjalan, geser sisi kanan layar untuk memutar kamera, atau cubit untuk zoom. Di laptop, jalan dengan WASD atau tombol panah, seret area lobi untuk memutar kamera, lalu gulir roda mouse untuk zoom. Tekan **Reset kamera** untuk kembali ke belakang karakter. Pergerakan terlihat oleh pemain lain di lobi yang sama. Kamera beralih ke sudut pandang orang pertama saat pertandingan dimulai.

- **Satu komputer:** gunakan dua jendela browser terpisah, misalnya jendela biasa dan Incognito. Host membuat ruang. Pemain kedua membuka Play Together, memasukkan nama dan kode ruang, lalu memilih Saya siap.
- **Satu Wi-Fi:** jalankan server di komputer host. Buka `http://IP-KOMPUTER-HOST:3000` dari perangkat lain. Di Windows, alamat IPv4 host bisa dilihat dengan `ipconfig`. Host juga perlu membuka game lewat alamat IP itu agar tautan undangan berisi alamat yang bisa diakses perangkat lain.
- **Beda jaringan:** unggah project ini ke hosting yang menjalankan satu proses Node.js. Pakai perintah start `npm start`, bind ke `0.0.0.0` (bawaan), dan ikuti variabel `PORT` dari hosting. Proxy harus mengizinkan streaming SSE di `/api/events` dan tidak menahan stream di buffer. Semua pemain memakai URL hosting yang sama, bukan localhost. Hosting file statis saja tidak menjalankan mode online.

Ruang, skor, dan deck disimpan di memori server selama proses berjalan. Jika server dimulai ulang, buat ruang baru. Jika tab terputus saat pertandingan, server membuka kartu untuk pemain tersebut saat waktunya habis dan tab dapat tersambung ulang. Kode ruang berlaku untuk pertandingan yang sama sampai ruang ditutup.

## Cara bermain

- Buka kartu dengan tombol **Buka kartu** atau tombol **F**. Kartu terbaru tiap pemain menggantikan kartu sebelumnya.
- Jumlahkan simbol satu jenis buah di semua kartu yang terbuka. Jika jumlahnya tepat sama dengan target di layar, tekan **Bel** atau **Spasi**.
- Bel benar memberi satu poin dan mengganti target ke angka lain antara 4–6. Bel salah mengunci tombol bel selama 2,4 detik. Poin tetap utuh.
- Pertama mencapai 7 poin menang. Jika 56 kartu habis, skor tertinggi menang dan hasil bisa seri. Leaderboard akhir menampilkan peringkat dan poin peserta.
- Saat ada enam pemain, dua pemain duduk berdampingan di tiap sisi panjang meja dan satu di tiap ujung. Kamu melihat meja dari kursimu sendiri.
- Di HP, ketuk kartu di bawah untuk membuka kartu dan gunakan tombol bel bulat di sebelahnya. Informasi giliran dan skor ada di atas arena.
- Saat pertandingan, kamera dari kursimu menampilkan seluruh meja dan pemain lain. Di PC, tekan **F** untuk membuka kartu dan **Spasi** untuk membunyikan bel.
- Saat kartu sudah boleh dibuka pada giliranmu, banner **Giliranmu!** dan bunyi pendek muncul. Tombol **Suara** di atas arena mengatur efek suara.
- Menu **Tampar** memutar emote dan efek suara kartun pada pemain yang dipilih. Kamera pemain yang terkena bergoyang singkat saat pertandingan. Pengaturan pengurangan gerakan sistem menonaktifkan goyangan kamera. Di lobi, dekati avatar pemain itu dulu.

## Build installer dari repository

Masukkan isi folder kode ke akar repository, termasuk folder tersembunyi `.github`. Setelah push ke `main` atau `master`, buka **Actions → Windows installer → Artifacts → Bel-Buah-Windows-x64**. Workflow menjalankan tes sebelum membuat installer. Kamu juga bisa menjalankan workflow secara manual dari tab Actions.

Untuk build di Windows, jalankan `.\windows\Build-Installer.ps1` di PowerShell. Hasilnya ada di `dist\Bel_Buah_Setup_x64.exe`. Nomor versi installer mengikuti `package.json`. File keluaran build tidak perlu dimasukkan ke Git.

## Android

Pasang `Bel_Buah.apk` di Android 8.0 atau lebih baru. Buka **Single Player** untuk bermain melawan bot setelah pemeriksaan versi saat aplikasi dibuka. Untuk **Play Together**, masukkan alamat HTTPS server Bel Buah yang sama dengan temanmu. Setelah server terbuka, pilih **Play Together** untuk membuat ruang atau memasukkan kode. Server Node.js harus bisa dijangkau dari internet agar pemain di jaringan berbeda bisa bergabung.

Untuk build lokal, siapkan Python 3 dan JDK 21, lalu jalankan `python android/build.py`. Hasilnya ada di `android/dist/Bel_Buah.apk`. Setelah push ke `main` atau `master`, APK juga tersedia di **Actions → Android installer → Artifacts → Bel-Buah-Android**. Workflow memeriksa APK dengan Android SDK.

Untuk memasang pembaruan di atas aplikasi yang sudah ada, gunakan keystore yang sama dan naikkan `--version-code`. Build pertama menyimpan keystore PKCS#12 dengan alias `bel-buah` dan kata sandinya di `android/.signing/`. Simpan keduanya secara privat. Untuk build GitHub yang bisa memperbarui APK terpasang, isi repository secrets `BEL_BUAH_ANDROID_KEYSTORE_BASE64` dengan keystore yang sama dalam Base64 dan `BEL_BUAH_ANDROID_PASSWORD` dengan kata sandinya. Build GitHub tanpa secrets menghasilkan APK uji dengan kunci baru.

## Update wajib

- Saat Windows atau Android dibuka, game memeriksa versi dari installer yang sudah selesai diunggah ke [GitHub Releases](https://github.com/faiznrw745-cell/halli-galli/releases/tag/latest). Gunakan internet saat membuka aplikasi. Setelah pemeriksaan berhasil, Solo bisa diteruskan tanpa koneksi pada sesi yang sama.
- Game mengecek ulang setiap menit. Jika ada versi yang lebih baru untuk perangkatmu, pertandingan dan menu dikunci sampai pemain memasang installer dari tombol unduh. Pengguna web memilih **Muat ulang game** ketika server sudah memakai versi yang lebih baru.
- Saat merilis pembaruan wajib, naikkan nomor yang sama di `package.json` dan `public/version.js`. Lalu push ke `main` agar Actions menerbitkan installer dengan nama yang memuat versi. Untuk web dan multiplayer, deploy kode tersebut ke server Node.js yang dipakai pemain. Untuk Android, simpan dan pakai kembali keystore penandatanganan yang sama di setiap rilis.
- Fitur ini dimulai di versi 1.1.0. Pemain yang sudah memasang versi sebelumnya perlu mengunduh installer baru satu kali untuk menerima pemberitahuan berikutnya. Server yang sudah diperbarui menolak permintaan pertandingan dari klien web lama.

## Kredit

- [CUTES Part One](https://poly.pizza/bundle/CUTES-Part-One-WD91WrT0gx) oleh **J-Toastie**, melalui **Poly Pizza**, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Avatar yang disertakan adalah [Citizen 1](https://poly.pizza/m/sYl7E9whZH), [Citizen 2](https://poly.pizza/m/M37AwJwOzy), [Citizen 3](https://poly.pizza/m/26UC5iU4Fk), [Food Worker](https://poly.pizza/m/6cjgeTS8Pl), [Retail Worker](https://poly.pizza/m/kpw4fiF8St), dan [Chicken Guy](https://poly.pizza/m/b2hbNsaTN0). Bel Buah menambahkan klip `Armature|PressBellRight`. Paket menggunakan versi modifikasi tekstur gradient atlas oleh [Kay Lousberg](https://www.kaylousberg.com/).
- [Ultimate Interior Props Pack](https://poly.pizza/bundle/Ultimate-Interior-Props-Pack-9KfkK2H0ve) oleh **Zsky**, melalui **Poly Pizza**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Model furnitur dipakai untuk menyusun arena permainan.

Jalankan `npm test` untuk uji integrasi server lokal.

# Bel Buah

Game refleks kartu buah dengan arena 3D dan mode Single Player atau Play Together. Saat pertandingan, kamera berada di kursimu. Tanganmu, kartu, bel, dan lawan tampak di satu meja. Pilih salah satu dari enam avatar dari menu Choose Character. Exit kembali ke layar judul.

## Unduh

Unduh langsung aplikasi siap pakai:

| Platform | File | Persyaratan |
|---|---|---|
| **Windows** | [Bel_Buah_Windows.zip](https://github.com/faiznrw745-cell/halli-galli/releases/download/latest/Bel_Buah_Windows.zip) | Node.js 22 atau lebih baru dan browser modern |
| **Android** | [Bel_Buah.apk](https://github.com/faiznrw745-cell/halli-galli/releases/latest/download/Bel_Buah.apk) | Android 8.0 atau lebih baru |

Lihat semua versi rilis di halaman [GitHub Releases](https://github.com/faiznrw745-cell/halli-galli/releases).

## Menjalankan di Windows

1. Ekstrak ZIP dan pasang [Node.js](https://nodejs.org/) versi 22 atau lebih baru dari situs resminya.
2. Klik dua kali **Mulai_Bel_Buah.cmd**. Buka alamat yang tercetak di terminal di Edge, Chrome, atau browser modern lainnya. Biarkan terminal terbuka selama bermain.
3. Untuk Play Together beda jaringan, buka alamat HTTPS server Bel Buah yang sama dengan temanmu.

Untuk memperbarui game, tutup terminal lama dan ekstrak ZIP baru ke folder baru. Jika Microsoft Defender mengarantina installer EXE lama, biarkan di karantina. Paket Windows baru berisi kode sumber dan aset game. Node.js dipasang secara terpisah.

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

## Build paket Windows dari repository

Setelah push ke `main` atau `master`, buka **Actions → Windows ZIP → Artifacts → Bel-Buah-Windows-ZIP**. Workflow menjalankan tes, membuat ZIP, dan menguji mode Solo dari isi ZIP yang sudah diekstrak sebelum mengunggahnya.

Untuk membuat ZIP secara lokal, jalankan `python windows/build-source-zip.py`. Hasilnya ada di `dist/Bel_Buah_Windows.zip`. Versi paket mengikuti `package.json`.

## Android

Pasang `Bel_Buah.apk` di Android 8.0 atau lebih baru. Buka **Single Player** untuk bermain melawan bot setelah pemeriksaan versi saat aplikasi dibuka. Untuk **Play Together**, masukkan alamat HTTPS server Bel Buah yang sama dengan temanmu. Setelah server terbuka, pilih **Play Together** untuk membuat ruang atau memasukkan kode. Server Node.js harus bisa dijangkau dari internet agar pemain di jaringan berbeda bisa bergabung.

Untuk build lokal, siapkan Python 3 dan JDK 21, lalu jalankan `python android/build.py`. Hasilnya ada di `android/dist/Bel_Buah.apk`. Setelah push ke `main` atau `master`, APK juga tersedia di **Actions → Android installer → Artifacts → Bel-Buah-Android**. Workflow memeriksa APK dengan Android SDK.

Untuk memasang pembaruan di atas aplikasi yang sudah ada, gunakan keystore yang sama dan naikkan `--version-code`. Build pertama menyimpan keystore PKCS#12 dengan alias `bel-buah` dan kata sandinya di `android/.signing/`. Simpan keduanya secara privat. Untuk build GitHub yang bisa memperbarui APK terpasang, isi repository secrets `BEL_BUAH_ANDROID_KEYSTORE_BASE64` dengan keystore yang sama dalam Base64 dan `BEL_BUAH_ANDROID_PASSWORD` dengan kata sandinya. Build GitHub tanpa secrets menghasilkan APK uji dengan kunci sementara yang tersedia di Artifacts. Publikasi ke Releases memerlukan kedua secrets.

## Update wajib

- Game memeriksa versi terbaru dari [GitHub Releases](https://github.com/faiznrw745-cell/halli-galli/releases/tag/latest). Setelah pemeriksaan berhasil, Solo bisa diteruskan tanpa koneksi pada sesi yang sama.
- Game mengecek ulang setiap menit. Jika ada versi terbaru, menu dan pertandingan dikunci sampai pemain membuka versi baru. Pemain Windows mengunduh ZIP, pemain Android memasang APK, dan pemain web memilih **Muat ulang game** setelah server memakai versi terbaru.
- Naikkan versi di `package.json` dan `public/version.js` sebelum merilis. Push ke `main` agar Actions memublikasikan paket. Untuk web dan multiplayer, deploy kode ke server Node.js. Rilis Android memerlukan kedua secret penandatanganan dengan keystore yang sama dari rilis sebelumnya.
- Pengguna installer EXE perlu beralih satu kali ke paket ZIP karena updater di EXE lama hanya mengenali rilis EXE.
- Fitur ini dimulai di versi 1.1.0. Pemain yang sudah memasang versi sebelumnya perlu mengunduh installer baru satu kali untuk menerima pemberitahuan berikutnya. Server yang sudah diperbarui menolak permintaan pertandingan dari klien web lama.

## Kredit

- [CUTES Part One](https://poly.pizza/bundle/CUTES-Part-One-WD91WrT0gx) oleh **J-Toastie**, melalui **Poly Pizza**, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Avatar yang disertakan adalah [Citizen 1](https://poly.pizza/m/sYl7E9whZH), [Citizen 2](https://poly.pizza/m/M37AwJwOzy), [Citizen 3](https://poly.pizza/m/26UC5iU4Fk), [Food Worker](https://poly.pizza/m/6cjgeTS8Pl), [Retail Worker](https://poly.pizza/m/kpw4fiF8St), dan [Chicken Guy](https://poly.pizza/m/b2hbNsaTN0). Bel Buah menambahkan klip `Armature|PressBellRight`. Paket menggunakan versi modifikasi tekstur gradient atlas oleh [Kay Lousberg](https://www.kaylousberg.com/).
- [Ultimate Interior Props Pack](https://poly.pizza/bundle/Ultimate-Interior-Props-Pack-9KfkK2H0ve) oleh **Zsky**, melalui **Poly Pizza**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Model furnitur dipakai untuk menyusun arena permainan.

Jalankan `npm test` untuk uji integrasi server lokal.

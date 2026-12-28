# AntroForm3

Aplikasi web (PWA) untuk pengukuran antropometri posisi duduk dengan kamera HP dan acuan kertas HVS A4.
Setelah dipasang di HP, aplikasi berjalan **tanpa jaringan**. Semua foto dan hasil ukur tersimpan **hanya di HP**
dan tidak dikirim ke internet. Data dipindahkan ke komputer lewat tombol **Ekspor** (file ZIP).

Fitur versi 0.1:
- Kamera dengan sensor kedataran HP (roll dan pitch ≤ 0,5°) dan koreksi sensor.
- Pemeriksaan siap foto dengan MediaPipe Pose (bingkai, postur, diam); hitung mundur 3-2-1 otomatis.
- Deteksi otomatis penanda biru (lantai dan dudukan), kertas A4 lipat, dan siluet tubuh.
- Titik dapat digeser manual (geser relatif, kaca pembesar, zoom dua jari, geser per piksel).
- 13 dimensi posisi duduk (9 dari foto samping, 4 dari foto depan).
- Ekspor ZIP: CSV hasil ukur, CSV posisi titik (otomatis dan akhir), foto asli, foto bertanda, metadata.

Tambahan versi 0.2.0:
- Uji dinding: foto tiga kertas A4 tegak (atas, tengah, bawah), bandingkan mm per piksel, dan ukur jarak dua titik di dinding.

Tambahan versi 0.3.0:
- Uji kedalaman: 8 kertas A4 segaris (A sampai H) dengan jarak isian manual, model jarak = K / piksel, dan beda kedalaman kertas tangan-kaki.

Perubahan versi 0.4.0:
- Tanpa stiker di badan. Letak awal titik diambil dari pose dan tepi siluet, lalu diperiksa dan digeser di layar **Periksa titik** (ketuk nama titik untuk memperbesar). Letak akromion hanya perkiraan.
- Foto samping memakai kertas di kaki kanan, foto depan memakai kertas di lengan kanan. Kertas di anggota badan lain tidak dipakai.
- Panjang bokong–popliteal, bokong–lutut, tinggi mata, dan tinggi duduk ditampilkan dengan dua angka: tanpa dan dengan koreksi jarak. Koreksi memakai jarak kamera dari meteran dan foto depan.
- Penanda biru lantai dan bangku harus segaris dengan kertas kaki (sama jauhnya dari kamera samping).

Pustaka pihak ketiga (lisensi di folder `vendor/`): MediaPipe Tasks Vision (Apache-2.0), JSZip (MIT/GPLv3).

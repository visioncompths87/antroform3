# AntroForm3

Aplikasi web (PWA) untuk pengukuran antropometri posisi duduk dengan kamera HP dan acuan kertas HVS A4.
Setelah dipasang di HP, aplikasi berjalan **tanpa jaringan**. Semua foto dan hasil ukur tersimpan **hanya di HP**
dan tidak dikirim ke internet. Data dipindahkan ke komputer lewat tombol **Ekspor** (file ZIP).

Fitur versi 0.1:
- Kamera dengan sensor kedataran HP (roll dan pitch ≤ 0,5°) dan kalibrasi sensor.
- Pemeriksaan siap foto dengan MediaPipe Pose (bingkai, postur, diam); hitung mundur 3-2-1 otomatis.
- Deteksi otomatis stiker kuning (titik tubuh), penanda biru (lantai dan dudukan), kertas A4 lipat, dan siluet tubuh.
- Titik dapat digeser manual (geser relatif, kaca pembesar, zoom dua jari, geser per piksel).
- 13 dimensi posisi duduk (9 dari foto samping, 4 dari foto depan).
- Ekspor ZIP: CSV hasil ukur, CSV posisi titik (otomatis dan akhir), foto asli, foto bertanda, metadata.

Tambahan versi 0.2.0:
- Uji dinding: foto tiga kertas A4 tegak (atas, tengah, bawah), bandingkan mm per piksel, dan ukur jarak dua titik di dinding.

Tambahan versi 0.3.0:
- Uji kedalaman: 8 kertas A4 segaris (A sampai H) dengan jarak isian manual, model jarak = K / piksel, dan beda kedalaman kertas tangan-kaki.

Pustaka pihak ketiga (lisensi di folder `vendor/`): MediaPipe Tasks Vision (Apache-2.0), JSZip (MIT/GPLv3).

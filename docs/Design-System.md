# Design System — DOMPIS Ticket Workspace

Arah visual: operational console dengan mode terang dan gelap, kontras tinggi dan tetap terbaca untuk penggunaan harian. Kedua mode memakai identitas burgundy dan token bersama. Bahasa Indonesia untuk UI, status asli NOSSA dipertahankan. Svelte components reusable; Tailwind CSS untuk layout halaman, CSS custom properties untuk token, dan scoped CSS untuk komponen operasional. Ikon SVG sederhana, font system atau self-hosted. Hindari gradient, glassmorphism, animasi berlebihan.

## Tokens
| Token | Dark | Light | Fungsi |
|---|---|---|---|
| background | #111820 | #F3F5F7 | canvas utama |
| surface | #18222D | #FFFFFF | panel dan input |
| raised | #232F3B | #E8EDF1 | elemen terangkat |
| line | #35424E | #D8E0E6 | garis pemisah |
| text | #F3F5F7 | #1B2731 | teks utama |
| muted | #B4BEC8 | #586673 | teks sekunder |
| primary | #AD0E27 | #750A1C | aksi utama dan identitas burgundy |
| primary-deep | #750A1C | #AD0E27 | hover/tekan |
| success | #7FC89E | #24663F | status sukses, selalu dengan label |
| warning | #E7B75F | #805100 | status peringatan, selalu dengan label |
| danger | #F08A9B | #8D1C30 | status bahaya, selalu dengan label |

`apps/web/src/app.css` menjadi sumber token CSS dan pemetaan `@theme inline` Tailwind. Tailwind CSS 4.3.5 dan `@tailwindcss/vite` dipin di workspace web. Utility seperti `bg-canvas`, `bg-surface`, `text-ink`, serta utility layout dipakai langsung di Svelte; CSS scoped tetap digunakan untuk tabel padat dan kontrol domain. Sediakan kontrol tema terang/gelap yang dapat diakses keyboard, menyimpan pilihan pengguna dan menghormati preferensi sistem sebelum ada pilihan eksplisit. Uji kontras AA dan focus ring 2px pada kedua mode; warna status selalu disertai label teks. Spacing 4/8/12/16/24/32; radius wadah memakai token 4/7/10px dan modal utama 8px; shadow minimal. Base text 14px, table 13–14, page title 24, KPI 28, numeric tabular. Desktop sidebar 232px collapsible 64px; header 56px; content 24px; mobile drawer, padding 12px. Table row 40–48px, header sticky, horizontal scroll pada mobile, tidak shrink teks ke ukuran kecil. Interactive touch min 44px.

Implementasi aktif saat ini: semua halaman aplikasi selain login memakai `AppShell` dengan sidebar yang sama. Sidebar desktop tetap terlihat saat berpindah route; pada layar sempit, tombol menu membuka drawer yang dapat ditutup dengan Escape. Semua menu utama dan administrasi menampilkan label dan ikon Lucide dari Iconify. Menu administrasi menyesuaikan permission sesi, dengan pemeriksaan server tetap wajib. Kontrol tema dan keluar ada di bagian bawah sidebar. Login tetap memakai tampilan mandiri dan memulihkan tema sebelum stylesheet dirender.

## Information architecture
Sidebar: Ticket Management (Overview dengan tujuh tautan halaman bucket: Customer, Proactive, Unspec, Non Technical, SQM Update, Obsolete, dan Belum terklasifikasi), Semesta dan grup Workorder dengan submenu Rekap Workorder, Detail WO HI, dan Monitoring Durasi. Akses berlaku per submenu. Tautan bucket tetap tersedia pada sidebar desktop dan drawer mobile. Header: breadcrumb, last successful sync open/closed WIB, freshness badge (Segar/Tertunda/Gagal/Belum sinkron), profile. Tidak ada menu teknisi. Ticket Management default route setelah login.

Pengawalan memuat submenu IOFN dan Event pada sidebar desktop serta drawer mobile. IOFN tampil saat fitur aktif dan akun memiliki akses Pengawalan serta izin baca tiket. Event memuat topik terbit, termasuk Pemenangan Balnus. Tautan Pengawalan membuka IOFN saat tersedia, dengan Event sebagai halaman bawaan saat IOFN tidak tersedia.

Kelompok WHM di IOFN dan TTR CNOP di Pemenangan Balnus memakai tabel KPI yang sama. Layar desktop menampilkan lima kelas TTR dengan kolom Comply, Not Comply, Real, dan Ach (%). Pemilih kelas tampil di ponsel. Klik jumlah tiket untuk membuka rincian dalam wilayah dan waktu laporan yang sama. WHM menilai capaian dengan target IOFN bulan efektif.

Monitoring Durasi memakai tiga tab bucket, yaitu Customer, Proactive, dan Unspec. Matriks tiket aktif dapat dibuka dari Region ke Branch, Service Area, dan Workzone. Header menampilkan waktu snapshot WIB. Setiap rentang memakai warna tersendiri, dengan pemisah lebih tebal antar rentang dan garis tipis antara subkolom R dan G. Semua kolom angka memiliki lebar yang sama dan nama wilayah panjang dapat membungkus pada kolom Wilayah. Nilai R, G, dan total yang lebih dari nol membuka daftar tiket dengan cakupan dan batas usia yang sama. Reported Date yang tidak tersedia atau berada setelah waktu snapshot tampil di kolom Durasi tidak tersedia.

```text
┌────────────────┬──────────────────────────────────────────────────┐
│ DOMPIS         │ Ticket Management      Sinkron: 14.02 WIB   User │
│ Overview       ├──────────────────────────────────────────────────┤
│   Customer     │ Customer · Ticket Management                      │
│   Proactive    │ [Semua] [B2C] [B2B] [Validasi]                 │
│   Unspec       │ Cari incident | Populasi | Filter               │
│   Non Technical├──────────────────────────────────────────────────┤
│   SQM Update   │ Incident | Status | Workzone | Age | SLA | ...   │
│   Obsolete     │ ...                                              │
│   Belum klas.  │ 50 baris   Sebelumnya | Berikutnya                │
│                │                                                  │
│ Semesta        │ Overview menautkan ringkasan ke halaman bucket.   │
│ Rekap WO       │                                                  │
│ Detail WO HI   │                                                  │
└────────────────┴──────────────────────────────────────────────────┘
```

Overview menampilkan ringkasan lintas bucket dan pintasan ke tiap halaman bucket. Setiap halaman bucket memakai tabel bersama dengan bucket yang dikunci dari route. Tab Semua/B2C/B2B menyaring `kpi_seg` di server. Tab Validasi memakai `needs_validation` dari aturan v3 dan membaca semua lifecycle; pemilihan populasi lain tetap tersedia pada tab lain. Filter URL, scope, pagination, detail, dan pembaruan SSE tetap memakai perilaku Ticket Management yang sama.

Drawer detail Ticket Management membuka Ringkasan dengan Incident, status NOSSA, lifecycle, countdown, dan informasi penanganan. Urutan tab berikutnya adalah SLA & TTR, Aktivitas, Riwayat gangguan jika aktif, Pelanggan & layanan, dan Teknis. Tab serta tombol Tutup tetap terlihat saat isi digulir. Pada layar sempit, tab tampil dalam dua baris. Drawer menahan fokus selama terbuka, mendukung Escape, dan mengembalikan fokus ke pemicu saat ditutup. Kembali dari tiket terkait memulihkan periode dan halaman riwayat.

Halaman Sinkronisasi NOSSA membuka Ringkasan secara bawaan dan menampilkan status worker serta polling di atas navigasi. Tab Polling berisi jadwal, batas request, dan siklus terbaru. Tab Tarik Incident menampilkan pilihan fokus manual atau CSV, sasaran, durasi, waktu berakhir, serta tautan ke antrean. Pilihan fokus CSV tampil saat fitur Impor CSV aktif. Di tab Pemeriksaan Tiket, **Pemeriksaan rutin** berisi rekonsiliasi dan Inventory Open 90 hari. Alasan penundaan dan riwayat rentang pemindaian dapat dibuka saat dibutuhkan. **Pemulihan historis** berisi Full Open Inventory Recovery, Periksa tiket lama, serta tautan Tarik Incident NOSSA untuk akun yang berwenang. Tab Notifikasi berisi alert Telegram dan pemantauan eksternal. Tab Riwayat menampilkan sepuluh aktivitas per halaman. Pilihan tab mengikuti parameter URL `tab`, dan navigasi di layar sempit memakai dua kolom.

## Components & interactions
- `AppShell`, `SidebarNav`, `FreshnessIndicator`, `MetricCard`, `OperationalFilters`, `TicketTable`, `StatusBadge`, `TicketDrawer`, `CursorPager`, `EmptyState`, `ErrorState`, `ExportDialog`, `RekapMatrix`, `TrendChart`. Svelte typed props; no arbitrary HTML from source payload.
- Filter chips reflect active filter; dependent workzone choices from allowed scope; URL query state; debounce search 300ms and cancel stale requests; change filters resets cursor. Exact incident/service number search; no sensitive contact info as default list.
- Ticket table: incident link, status, bucket, dept, workzone, reported, age, booking, TTR deadline, last source update; columns configurable locally but scope unchanged. Click detail drawer with status history and only fields approved in the F01 DTO allowlist. Do not show archive data, contact/identity fields, or unreviewed free-text reason/solution in the initial drawer. Full route deep link, keyboard focus trap and return focus on close. No assign controls.
- Overview: count chips link to same list filter. Rekap matrix: sticky workzone and header; click cell drilldown, same filter semantics; zero distinct from unavailable. Semesta: date-range filter, summary first then charts on demand; chart table alternate accessible. Detail WO HI: operational compact table; separate closed and open views if needed.
- Loading skeleton first load, background refresh keep previous rows with stale label only if same scope/filter; errors actionable retry; no false zero for API failure. Disable export while requested; accessible live region for updates, do not announce every row. Relative age local timer once/minute, server metric asOf fixed. Unknown/missing values show “—” with explanatory tooltip.
- No manual refresh that fans out to NOSSA; refresh reads DB. SSE event invalidates visible query only; fallback polling. Don't load inactive menus. Paginated 50 default, max 100. Lazy charts/export. Keep production JS budget measured (initial target <200 KB gzip excluding optional lazy charts), no unbounded DOM.

## QA visual
Desktop 1440/1280, tablet 768, mobile 390; 200% zoom; keyboard only; screen reader labels; contrast pada mode terang dan gelap; long incident/summary; null field, 401/403/503, offline, slow network, stale data, scope changed mid-request. Uji pergantian tema, persistensi pilihan dan preferensi sistem. Test Svelte escape and CSP, no `{@html}` untrusted. Status selalu memiliki label teks; warna saja tidak menjadi penanda status.

## v1.3 historical provenance
Ticket detail may display `Data historis (migrasi)` for unverified legacy record and `Terverifikasi NOSSA` only after accepted source observation. Coverage gaps/unknown timestamp explicitly shown; do not hide old tickets solely because they lack live verification. Historical vs live filter optional if approved; not a default extra query. No raw legacy payload dump in UI; scoped allowlisted details only. Reports distinguish unavailable SLA and unexplained/approved reconciliation deltas during pilot.

## v1.3 organization UI
Cascading filters Area → Region → Branch → Service Area → Workzone; multi-workzone choice permitted inside authorized selection. A user with several disjoint grants sees only authorized paths and their labels, not sibling counts; parent filter is intersection, never expansion. On parent change clear incompatible child and cursor, cancel stale request. URL stores UUID filters (not authority). User admin screen: role separate, grant level selector + searchable scoped target + multi-grant chips, preview effective workzones, overlap warning, explicit global confirmation, audit and revoke. Hierarchy admin: parent selection, active state, preview affected users/tickets before changes; no hard delete. Show current hierarchy basis on historical reports. Unknown geography quality panel restricted to privileged review, not ordinary list counts. Preserve focus, keyboard navigation, contrast and mobile filter drawer. On revocation invalidate local query cache and clear sensitive previous data.

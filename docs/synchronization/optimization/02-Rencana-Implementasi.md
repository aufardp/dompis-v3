# Rencana implementasi optimasi sinkronisasi DOMPIS V3

**Tujuan** menemukan dan merawat tiket aktif secara bertahap, menjaga integritas status dan detail, serta membuat biaya request dan penyimpanan dapat diukur.

**Arsitektur** gunakan enam jalur logis pada scheduler dan gate yang sama. Pertahankan writer kanonis dan state durabel. Pisahkan status pengambilan, penyimpanan dan cakupan.

**Stack** Bun, TypeScript, Elysia, SvelteKit, Drizzle, PostgreSQL dan layanan systemd existing.

**Dasar keputusan** [Audit](01-Audit.md), [kontrak QOSMIC](03-QOSMIC-dan-Usulan-Provider.md) dan [validasi awal](04-Validasi-Awal.md).

**Status** rancangan untuk Approval Gate 1. Seluruh langkah implementasi di bawah menunggu persetujuan.

## Batas yang berlaku

- Polling Open dan Closed tertinggi, interval 2/5 menit, overlap 15/30 menit dan Extended Closed 24 jam per jam. Rekomendasi percakapan terdahulu soal menunda polling hingga 60 detik tidak dipakai pada rancangan ini karena instruksi terbaru mempertahankan prioritas dan jadwal polling.
- Satu scheduler, pool worker maksimal 2 termasuk Semesta, managed cap maksimum 40 atau konfigurasi lebih rendah, background maksimum 8 yang mencakup recovery awal 1 per menit, satu fetch background pada satu waktu. Polling regular dapat meminta 1.000 row, Full Open memakai 250, writer normal 500 per batch. Ukuran yang lebih besar perlu bukti sendiri.
- Gate bersama dan pause global berlaku pada semua request NOSSA. Gunakan scope, role dan business classification existing. Pertahankan UUID, version, status event, prioritas serta field yang dikelola user.
- Feature flag perubahan yang berisiko default mati. Flag mati tidak menambah loop, query atau fetch baru. Semua migrasi usulan aditif, runtime role minimum, versi target PostgreSQL diverifikasi sebelum rollout.
- Titik tinjau utama ialah konflik timestamp setara, child GAMAS tanpa parent, batas WIB pecahan, job yang kehilangan lease sebelum commit, hasil nol saat ada konflik, scheduler fatal dengan export aktif, dan Telegram timeout setelah claim.

## Arsitektur target

```mermaid
flowchart TD
    C["Kontrol admin · authorization dan audit"] --> S["Scheduler NOSSA"]
    S --> L["1. Polling Open dan Closed"]
    S --> D["2. Discovery aktif"]
    S --> H["3. Full recovery Open dan Closed"]
    S --> V["4. Ticket Watch selektif"]
    S --> R["5. Recovery gap interval"]
    S --> M["6. Batch incident dan Fokus"]
    L --> G["Gate bersama"]
    D --> G
    H --> G
    V --> G
    R --> G
    M --> G
    G <-->|GET| Q["QOSMIC live"]
    G --> P["Validasi envelope dan row · resolusi incident"]
    P --> W["Writer kanonis · transaksi bounded"]
    W --> X["Tiket, status event, watch dan checkpoint"]
    W --> K["Hasil keputusan dan bukti cakupan"]
    X --> UI["SSE revisi dan API scoped"]
    K --> C
```

| Jalur | Rancangan dan keluaran |
| --- | --- |
| 1. Live incremental | Pertahankan cadence dan Discovery Head yang sudah opsional. Pisahkan waktu halaman pertama, validasi, commit pertama dan insert pertama. Evaluasi pengurangan biaya scan panjang dan 24 jam dalam workload matched. Jangan potong parsing atau memajukan jendela saat batas tercapai tanpa menyimpan gap. |
| 2. Active discovery | A, list Open tanpa tanggal, berpotensi hemat namun batas global, default filter dan kelengkapan belum diketahui. B, range Status Date adaptif, paling terkontrol pada bukti saat ini dan dapat reuse Full Open. C, head untuk data baru dan range untuk histori, pilihan hybrid yang direkomendasikan karena reuse A secara terbatas. D, inventory incident milik provider, pengganti yang diutamakan untuk perbandingan penuh jika ada snapshot dan scope terdokumentasi. Tidak ada scheduler/persistence baru hanya untuk discovery. |
| 3. Full Open Inventory Recovery | Pertahankan Open yang menemukan incident baru, Closed sebagai koreksi tiket open lokal, cutoff tetap, rentang konfigurabel dan state existing. Historical Scan Customer tetap memenuhi tujuan terpisah. Resume dari checkpoint, bounded split, retry window yang layak, masalah per penyebab. Default mulai 1 Jan 2026 WIB hingga cutoff selama didukung. |
| 4. Selective verification | Reuse Watch. Prioritaskan unresolved konflik dan timestamp/field invalid yang dapat diverifikasi, belum pernah dicek, SLA/TTR risk atau tiket penting, GAMAS berisiko dan overdue. Aging menjaga kandidat lama berjalan. Sukses valid menyesuaikan due_at menurut risiko yang disetujui. Dua sumber kosong menghasilkan belum terverifikasi, tanpa perubahan status. |
| 5. Automatic gap recovery | Gunakan interval polling yang diminta dibanding interval terminal dan commit keduanya pada stream yang sama. Partial, dua jendela terputus singkat, invalid row, DB gagal dan child unresolved menjadi interval berisiko. Gabungkan irisan aman dengan gap pending yang sama. Pertahankan gap yang belum diobservasi dan batas histori provider. |
| 6. Manual incident | Reuse claim, leased retry, kontrol dan ownership batch. Percepat lewat pengurangan maintenance, ketepatan fase endpoint dan prioritas batch dalam budget latar. Fokus memprioritaskan batch siap di slot latar dan berhenti saat habis, terminal atau Stop. Prioritas rendah mendapat giliran berkat aging jika slack cukup, dengan giliran gap urgent dilindungi. |

### Pembandingan inventaris

| Observasi | Keputusan |
| --- | --- |
| Upstream-only | Insert melalui writer jika valid, dalam scope yang tersedia dan domain mengizinkan. |
| Local-only | Label *belum teramati* pada sampel parsial. Buat prioritas verifikasi ketika ada bukti memadai atau konteks operasional, tanpa close/delete otomatis. Label selisih inventaris hanya untuk snapshot dengan scope/retensi terbukti. |
| Keduanya sama | Lewati penulisan konten. Catat verifikasi jika due, transisi ownership/watch terjadi, atau freshness memang perlu diperbarui. |
| Keduanya berbeda | Merge kanonis hanya untuk field yang sumbernya berwenang dan observasi yang lolos keputusan versi. |
| Konflik | Simpan reason yang dapat ditelusuri dan lakukan exact bila layak. Jangan menimpa keadaan sah. |
| Tidak dapat diverifikasi | Simpan alasan, bukti terakhir dan jadwal percobaan sesuai budget, atau eskalasi bila tidak transient. |
| Di luar scope | Beri status di luar cakupan pemeriksaan tanpa inferensi status atau pengungkapan data. |

Rekomendasi penyimpanan awal ialah batch incident indexed maksimal satu halaman dan metadata Watch existing. Riwayat pengecualian menyimpan metadata minimal (run/job, scoped ticket ID jika ada, reason, clock yang perlu dibandingkan, waktu), dedup dan batas per job. Payload tidak disalin. Generation-based diff, staging sementara atau simpan daftar aktif kompak baru layak jika ada snapshot stabil yang dapat dipakai sebagai otoritas. Hindari membangun Set atas seluruh populasi lokal/provider.

### Checkpoint, paginasi dan prioritas

- Representasi waktu internal half-open dalam WIB/UTC yang dapat dikonversi pada batas. Pertahankan request existing sampai perilaku pecahan provider dibuktikan. Opsi batas detik berikutnya menggunakan filter presisi lokal dan overlap terbatas. Dedup berdasarkan incident dan bukti versi, bukan pemotongan satu detik yang berpotensi melewatkan pecahan.
- State per jendela memisahkan halaman diterima, baris valid, commit, akhir teramati, anomali dan cakupan. Respons pendek/kosong memberi terminal teramati. Tidak ada watermark terverifikasi sebelum kontrak snapshot terbukti. Ties, repeated page/incident, order regression, offset limit serta galat filter ditandai. Jendela satu detik yang jenuh tetap unresolved dan split punya batas.
- Claim job/window singkat, commit claim, HTTP tanpa transaksi, lalu validasi token dan deadline saat menulis. Retry/cancel tidak mengubah hasil commit sah. Crash setelah write/penyimpanan checkpoint ditangani atomik untuk Full Open dan Historical. Jalur legacy yang belum atomik perlu ledger/replay aman. Status running usang ditampilkan dulu, takeover hanya berdasar lease sah. Pertahankan coverage dan provenance saat rollback.
- Scheduler memakai slack dari deadline polling ditambah perkiraan gate, HTTP, parse/write dan margin. Hanya satu slot kerja latar; fokus dan aging mengatur giliran dalam kapasitas tersisa. Ukur durasi polling, lateness, gate wait, latensi per resource, 429/5xx, circuit, auth, lock, RSS, write dan backlog. Gunakan cooldown dan hysteresis existing sebagai basis. Alasan operator dibedakan antara menunggu polling, gate, retry endpoint, dan tekanan DB. Tidak ada koneksi/instance baru.

## Tahapan dan file perubahan

Nama kontrak ini usulan untuk review. Setiap tahap dimulai dengan fixture merah, perubahan minimum, lalu fixture hijau dan pemeriksaan diff.

| Tahap | File dan antarmuka | Langkah/verifikasi yang membatasi perubahan |
| --- | --- | --- |
| **T1. Integritas dan hasil** | `packages/contracts/src/nossa-window-scan.ts`, `source-timestamp.ts`, `nossa-ticket-merge.ts`, `apps/worker/src/nossa-{adaptive-window,window-driver,sync-cycle,sync-run,incident-batch-queue}.ts`, `packages/db/src/nossa-ticket-writer.ts`, DTO batch/API/UI existing. | [ ] Tetapkan `chooseNossaObservation(existing, incoming)` keluaran accept, equivalent, stale, conflict dengan alasan. [ ] Laporkan percabangan sebelum mengubah writer. [ ] Samakan pemilihan intra-batch/cross-resource dan bawa outcome hanya untuk incident yang dipinta. [ ] Tambahkan fixture semua permutasi older/newer/ties, missing time, worklog tanpa perubahan status, reopened, malformed, parent/child parsial, local field dan raw alias. Acceptance ialah canonical state sama antarputaran atau konflik eksplisit tanpa event/revisi ganda. |
| **T2. Safety dan gap** | `nossa-reconciliation.ts`, `nossa-sync-run.ts`, `nossa-window-driver.ts`, `nossa-full-open-recovery.ts`, `nossa-historical-scan.ts`, kontrak scan, schema run/window bila perlu. | [ ] Buat keputusan `terminalObserved | incomplete | conflicted` terpisah dari HTTP. [ ] Gunakan run/window bounds untuk gap batch bounded dengan overlap pemeriksaan. [ ] Tambahkan fixture satu halaman HTTP 200 diikuti timeout, jeda <1 jam, child belum tuntas, offset drift, 1.000/6.001, pecahan, midnight, dan lease expired. [ ] Uji rollback snapshot dan iterasi tidak mengulang Januari. |
| **T3. Lifecycle dan watchdog** | `apps/worker/src/index.ts`, `semesta-export-worker.ts`, `apps/api/src/sync-alerts.ts`, schema alert hanya jika claim durable dibutuhkan. | [ ] Propagasi fatal NOSSA/export dan abort sibling, clear heartbeat, drain bounded dan exit nonzero. [ ] Pindahkan sendTelegram dari transaksi dan fence claim/finalize. [ ] Uji multi-instance, 401/recovery, timeout, shutdown, crash di antara send/finalize, export replay dan tanpa socket DB tertahan. |
| **T4. Antrean, scheduler dan verifikasi** | `nossa-incident-batch-queue.ts`, `nossa-incident-focus-priority.ts`, `nossa-poll-scheduler.ts`, `nossa-request-gate.ts` hanya jika telemetry/classification kurang, `nossa-reconciliation.ts`, endpoint Fokus dan panel. | [ ] Jadwalkan maintenance bounded, agregasi set-based dan uji cancellation/expiry/counters saat retry. [ ] Pertahankan cadence dan gate; pilih batch dengan izin dan fallback aging. [ ] Bedakan fisik 429, cooldown, 401, 5xx, timeout dan wait slot di fake-clock. [ ] Verifikasi urgent gap dan Watch tetap bergerak, tidak ada missed poll akibat recovery dan fokus tidak menaikkan background request. |
| **T5. Efisiensi DB** | `nossa-ticket-writer.ts`, `nossa-catalog.ts`, `nossa-ticket-watch.ts`, `nossa-workzone-sql.ts`, harness benchmark existing. | [ ] Benchmark kontrol melawan stage A ringan dan merge stage B dalam revalidasi lock. [ ] Uji fingerprint canonical dan rule version terpisah; bila perlu pakai lazy version transition. [ ] Uji conditional Watch dan cache immutable TTL/single-flight/invalidation hanya jika data ukur mendukung. [ ] Pastikan prioritas, derivasi, provenance, TTR, Watch dan SSE konsisten. |
| **T6. Discovery dan Full Open** | `nossa-full-open-recovery.ts`, `nossa-review.ts`, `nossa-historical-scan.ts`, API recovery dan panel existing. | [ ] Reuse job Open untuk rentang Januari dan stale open, Closed hanya saat gap/selectivity layak. [ ] Bedakan proses/cakupan dan beri rujukan verifikasi exact untuk konflik. [ ] Tes incident Januari sintetis yang belum dikenal, data kosong atau di luar scope, resume setelah restart, duplikat job, scan repeat. [ ] Eksperimen unfiltered hanya melalui prosedur provider yang disetujui. |
| **T7. Observability dan UI** | `sync-control.ts`, `ticket-sync-freshness.ts`, `ticket-revision-events.ts`, `ticket-revision-stream.ts`, `routes/admin/sync/`, `routes/admin/nossa-ingestion/`, `TicketManagementPage.svelte`. | [ ] Sajikan availability, transport, poll terminal, ingest commit, freshness, inventory, Watch, recovery dan coverage terpisah. [ ] Reuse tab dan panel existing. Tambahkan daftar exception terbatas, alasan menunggu dan sumber. [ ] Single-flight, visibility, abort dan jitter bila bukti; uji filter scope, light/dark/mobile, fan-out dan parent/child. [ ] Alert cooldown/dedup hanya untuk dampak operasional yang dapat ditindak. |
| **T8. Regresi dan canary** | Tes existing per fitur, dokumen deployment/runbook, harness `scripts/benchmark-sync-*` dan migrasi aditif yang disetujui. | [ ] Jalankan typecheck/build/unit/integrasi dengan fixture, role, PostgreSQL disposabel dan koneksi target guard. [ ] Catat before/after matched. [ ] Review diff, privilege, flags, migrasi dan rollback. [ ] Ajukan hasil produksi canary secara terpisah. |

**Pengelompokan keputusan.** Mandatory ialah T1–T3 dan pelabelan T7 yang membedakan HTTP dari cakupan, beserta regresi T8. High-value ialah antrean/scheduler T4 dan reuse recovery T6. Optional ialah filter UI tambahan dan invalidasi scoped SSE bila desain izin membuktikannya. Requires benchmark ialah seluruh T5, interval atau preemption polling, ukuran halaman, agregat/cache dan perubahan index. Requires upstream support ialah bukti snapshot, total inventaris, batch lookup dan cursor perubahan. Not recommended ialah scan Closed seluruh histori berulang, lookup semua tiket dengan cadence seragam, menebak status dari absence, provider paralel yang mengabaikan gate, queue baru atau penambahan pool.

### Keputusan integritas untuk persetujuan

Proposisi awal: Status Date berpresisi penuh mengarahkan perubahan status, Last Update yang valid dipakai untuk detail pada status yang kompatibel, dan Last Work Log Date menguji konsistensi worklog. Untuk timestamp setara dan status berbeda, atau missing clock yang tidak memberi bukti, pertahankan data sah dan laporkan konflik. Observasi duplikat dihitung terpisah dari konflik. Jangan menaikkan urutan karena Generated At, urutan HTTP, atau endpoint. Pada perubahan rule katalog, source hash sama masih boleh memerlukan derivasi ulang. Otoritas terminal/reopen, transisi bersamaan serta perilaku timestamp nihil perlu fixture dan sign-off bisnis, mengingat ADR-068 dan pelindung writer sekarang berbeda. Perubahan awal dapat shadow comparison dan laporan outcome sebelum mengubah perilaku bisnis.

## Database dan benchmark

| Query / bentuk | Tindakan sebelum indeks baru |
| --- | --- |
| Last poll terminal, 24 jam runtime dan recent runs | Pisahkan query berdasarkan jenis indikator, ukur scan/sort dan latensi saat interval admin aktif. Hanya uji indeks parsial sumbu finished_at atau indeks started_at setelah query final dan volume representatif. |
| Watch due dan agregat admin | Reuse due index dan shortlist. Kurangi refresh seluruh Watch. Indeks due parsial hanya jika EXPLAIN menunjukkan banyak row terminal tersaring dan biaya update due_at masih aman. |
| Gap, job aktif dan unresolved | Reuse uniqueness/state dan partial Full Open index. Gap detector pakai cursor batch kecil dengan indeks existing terlebih dahulu. |
| Incident queue | Analisis OR status queued/expired lease dan sort FIFO terhadap kedua indeks parsial existing. Uji claim terpisah hanya bila query planner dan fairness mendukung. |
| Kandidat historis | Keyset reported_at/id dan filter bisnis, trace existing open/history index sebelum membuat composite. |
| Compare incident, lookup dan katalog | Unique incident untuk bounded batch. Bandingkan SELECT ringan + full merge dengan SELECT to_jsonb langsung. Pertahankan revalidasi race dalam transaksi. Katalog dibatasi 1.000 dan diuji query tanpa membaca payload tambahan. |

Usulan indeks apa pun wajib memuat plan before/after, estimasi ukuran dan WAL/write overhead, manfaat p95, risiko lock, versi PostgreSQL, strategi build dan rollback dalam proposal tersendiri. EXPLAIN ANALYZE hanya disposable. Untuk no-op besar, ukur lock duration, JSON, round trip, WAL/dead tuples dan watch writes per perubahan. Dark traffic shadow menambah resource sehingga perlu dibatasi. Retention hanya sebagai rekomendasi sampai persetujuan terpisah.

Benchmark matched memakai basis fixture sama untuk sebelum/sesudah dan replay mock gate tetap. Mulai 10 ribu dan 100 ribu, lanjut 500 ribu atau 1 juta sesuai kapasitas. Tambahkan payload dan distribusi scope yang representatif, fixture dominan unchanged, histori serta kasus insert/update. Warm-up, minimal tiga pengulangan per skenario, randomisasi urutan dan pisahkan cold/warm. Skenario meliputi operasi existing, flag off, recovery on, user aktif, export, upstream timeout/429, contention DB, replay unchanged, discovery historis dan restart. Catat CPU, RSS, memory DB, I/O, WAL, dead tuples, koneksi, query/transaction/lock wait, p50/p95/p99 per route, poll duration/lateness, discovery dan first commit/insert, throughput per outcome, request per verified/changed ticket, backlog, durasi dan error. Gunakan tabel Metric / Before / After / Delta / Result / Evidence. Target 5% untuk p95 API dan durasi polling masih usulan. Ukur variasi baseline dan laporkan rentang sebelum memakai threshold. Stop bila missed poll bertambah karena recovery atau resource tidak kembali normal setelah pause.

## Monitoring, keamanan dan rollout

- Panel memakai komponen, tema, tab dan kontrol existing. Ringkasan memprioritaskan koneksi worker, condition polling, freshness data dan cakupan. Detail progres, backlog, request dan daftar exception memakai agregat/limit. Tampilkan last observed status date dan last verified terpisah dari last commit, dan ETA berbasis throughput terminal. Log hanya kode alasan, hitungan, bounded timestamps dan job/run ID. API exception memvalidasi role global, izin, scope, reauth mutasi, CSRF/origin, idempotensi, audit dan least privilege. Hindari raw payload, PII dan shared cache yang melintasi scope.
- Migrasi aditif hanya bila outcome, ledger gap atau claim alert tidak dapat dipertahankan dengan schema existing. Gunakan field opsional untuk DTO lama. Format hash lama tetap dapat dipakai saat rollback. Nama, nomor migrasi dan flag tambahan diputuskan per tahap setelah review. Flag Full Open existing tetap menjadi pemutus independen.
- Preflight melalui [panduan deploy aktual](../../Deployment-aaPanel-Proxmox.md), cek git clean, runtime Bun/PG, grants, environment tanpa mencetak nilai, audit backup/recovery, build dan unit yang benar. Source repo mendokumentasikan aaPanel/Nginx sebagai proxy dan systemd sebagai pengelola proses target. Konfirmasi worker pengelola yang aktual di host sebelum restart, sesuai bukti operator API systemd dan worker pernah aktif di aaPanel.
- Tanpa schema change, deploy artefak kompatibel dengan flag off, health check API, heartbeat, satu instance scheduler dan smoke test polling, export serta SSE. Dengan schema change, review migrasi additive dan backup, terapkan sebelum binary baru dengan role migrator lalu validasi kolom/grant. Pastikan worker lama sudah berhenti sebelum membuka job Closed dengan semantik baru, dan jaga kompatibilitas build API/worker/UI.
- Canary hanya setelah persetujuan produksi, mulai rentang kecil pada 1 request recovery/menit, nilai update benar, coverage, snapshot beban dan p95 sebelum perluasan. Verifikasi batch sintetis sebelum uji batch lapangan 50 incident dengan persetujuan scope dan budget. Jangan menyalakan profil 2/4 atau memperluas Januari sebelum hasil matched dan release gate disetujui.
- Jika ada regresi, pause recovery atau matikan flag terkait, pertahankan polling dan read side. Catat job/window state yang bisa dilanjutkan. Batalkan/drain job yang tidak kompatibel sebelum mengganti worker. Revert versi aplikasi dengan schema aditif tetap ada, verifikasi heartbeat, health, guard dan valid tickets. Hindari rollback yang menghapus histori atau data hasil recovery.

**Acceptance Gate** mencakup seluruh regresi mandatory di audit, tidak ada kehilangan checkpoint, replay idempoten, versi dan SSE tidak berubah untuk observasi identik, konflik dapat ditelusuri, no close berdasarkan absence, batas pool/request tetap, claim/fetch/write terpisah, backpressure dan resume terbukti, dan indikator cakupan sesuai kontrak. Hasil testing dan status benchmark awal di [Validasi](04-Validasi-Awal.md).

**Approval Gate 1** memerlukan persetujuan urutan T1–T8 dan matriks keputusan versi sebelum coding. Persetujuan probe provider atau deployment produksi adalah persetujuan terpisah.

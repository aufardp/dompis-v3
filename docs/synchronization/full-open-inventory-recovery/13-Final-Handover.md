# Handover Full Open Inventory Recovery

| Status | Hasil |
| --- | --- |
| Terverifikasi | Polling singkat, inventaris 90 hari dan Historical Scan berbasis kandidat lokal menjelaskan celah discovery. Kontrak source dan fixture menunjukkan risiko offset saat hasil bergerak. |
| Diimplementasikan | Slot tambahan di scheduler yang sama, checkpoint dan lease durable, writer kanonis, API superadmin, panel Pemeriksaan Tiket, dan audit manual hingga tujuh hari. |
| Teruji lokal | Migrasi 0047, kontrak, API sebagai role runtime, writer/checkpoint PostgreSQL, replay, timeout, lease usang, prioritas Open/Closed dengan recovery aktif, serta build/typecheck. Rincian di [laporan pengujian](08-Testing-Report.md). |
| Perlu validasi | Semantik echo tanggal dan ketersediaan bulk historis pada provider, benchmark matched dengan pengguna dan ekspor, keseluruhan matriks kegagalan, QA browser dan aktivasi canary. |
| Menunggu pilot | Audit bergulir otomatis, housekeeping retention, ETA berbasis data durasi, dan pemberitahuan Telegram khusus recovery. Watchdog polling/gate existing tetap digunakan. |

## Perubahan berkas

- `packages/contracts/src/nossa-full-open-recovery.ts` dan `index.ts` menambah kontrak range WIB, profil dan status.
- `packages/db/src/schema.ts`, `packages/db/drizzle/0047_full_open_inventory_recovery.sql`, snapshot dan journal menambah job/window, indeks metadata, origin telemetry dan grant. `scripts/provision-local-database-roles.sql` menangani role lokal yang dibuat setelah migrasi.
- `packages/db/src/nossa-ticket-writer.ts` dan `nossa-rejection-writer.ts` menambahkan pemeriksaan clock khusus recovery serta transaksi atomik untuk writer, quarantine dan checkpoint.
- `apps/worker/src/nossa-full-open-recovery.ts`, `nossa-poll-scheduler.ts`, `nossa-runtime-config.ts` dan `nossa-client.ts` menambahkan klaim satu halaman, pembagian rentang, body cap, backoff, pemeriksaan database dan rotasi yang berbagi request gate. Konfigurasi pool mengikuti proses existing.
- `apps/api/src/nossa-full-open-recovery.ts`, `app.ts` dan `sync-control.ts` menambahkan route dengan izin global, kontrol yang diaudit dan telemetry origin baru.
- `apps/web/src/routes/admin/sync/FullOpenInventoryRecoveryPanel.svelte` dan `+page.svelte` menampilkan kontrol serta progres di tab Pemeriksaan Tiket.
- `apps/api/src/nossa-full-open-recovery.integration.test.ts`, `apps/worker/src/nossa-full-open-recovery.integration.test.ts`, `nossa-poll-scheduler.integration.test.ts` dan `nossa-client.test.ts` menambahkan skenario offline dan disposable. `.env.example` mendokumentasikan kedua flag.

`NOSSA_FULL_OPEN_INVENTORY_RECOVERY_ENABLED=false` dan `NOSSA_FULL_OPEN_INVENTORY_RECOVERY_MAX_RATE=1` adalah default awal. Migrasi tidak menambah indeks tiket. Rollback operasional mematikan flag recovery pada API dan worker saat rollout disetujui. Tiket yang sudah commit tetap tercatat di tabel kanonis. [Deployment, canary dan rollback](10-Deployment-and-Rollback.md) · [Runbook](11-Operational-Runbook.md) · [Benchmark](09-Performance-Benchmark.md)

<script lang="ts">
	type Candidate = {
		incident: string; status: string; openCheckedAt: string; closedCheckedAt: string;
		statusEvents: number; legacyArchives: number; historicalEntries: number;
	};
	type Preview = { digest: string; items: Candidate[] };

	let { requestId, notFoundCount, requestJson, formatTime }: {
		requestId: string;
		notFoundCount: number;
		requestJson: <T>(url: string, init?: RequestInit) => Promise<T>;
		formatTime: (value: string | null) => string;
	} = $props();
	let preview = $state<Preview | null>(null);
	let password = $state('');
	let confirmation = $state('');
	let busy = $state(false);
	let error = $state('');
	let receipt = $state<{ deleted: number; auditId: string } | null>(null);
	const endpoint = $derived(`/api/admin/nossa/incident-batches/${encodeURIComponent(requestId)}/permanent-delete`);
	const phrase = $derived(`HAPUS ${preview?.items.length ?? 0} TIKET`);
	const excludedCount = $derived(preview ? Math.max(0, notFoundCount - preview.items.length) : 0);

	async function review() {
		if (busy) return;
		busy = true;
		error = '';
		confirmation = '';
		password = '';
		try { preview = await requestJson<Preview>(endpoint); }
		catch {
			preview = null;
			error = 'Daftar kandidat tidak dapat dimuat. Gunakan batch yang sudah selesai dan belum kedaluwarsa.';
		} finally { busy = false; }
	}

	async function confirm() {
		if (busy || !preview?.items.length || !password || confirmation !== phrase) return;
		busy = true;
		error = '';
		try {
			const { csrfToken } = await requestJson<{ csrfToken: string }>('/auth/csrf');
			receipt = await requestJson<{ deleted: number; auditId: string }>(endpoint, {
				method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
				body: JSON.stringify({ digest: preview.digest, confirmation, currentPassword: password })
			});
			preview = null;
		} catch (cause) {
			const code = cause instanceof Error ? cause.message : '';
			error = code === 'reauthentication_required' ? 'Password superadmin tidak cocok.'
				: code === 'purge_busy' ? 'Worker sedang menulis data tiket. Coba lagi setelah proses selesai.'
				: code === 'rate_limited' ? 'Terlalu banyak percobaan. Coba lagi dalam satu menit.'
				: code === 'purge_preview_changed' ? 'Daftar kandidat berubah. Tinjau ulang sebelum mengonfirmasi.'
				: 'Hasil penghapusan belum dapat dikonfirmasi. Tinjau daftar kandidat dan periksa audit sebelum mencoba lagi.';
			if (code === 'purge_preview_changed' || code === 'purge_batch_unavailable') preview = null;
		} finally {
			confirmation = '';
			password = '';
			busy = false;
		}
	}
</script>

<section class="purge" aria-label="Penghapusan permanen">
	{#if receipt}
		<p role="status"><strong>{receipt.deleted} tiket dihapus permanen.</strong> Referensi audit {receipt.auditId}.</p>
	{:else}
		<button type="button" onclick={() => void review()} disabled={busy}>{busy ? 'Memproses…' : 'Tinjau penghapusan permanen'}</button>
	{/if}
	{#if error}<p role="alert">{error}</p>{/if}
	{#if preview}
		<h3>{preview.items.length} dari {notFoundCount} hasil Tidak ditemukan layak dihapus</h3>
		{#if excludedCount > 0}
			<p>{excludedCount} hasil belum memenuhi syarat. Penghapusan memerlukan tiket lokal dan dua respons kosong yang valid, dengan bukti yang tercatat dalam batch. Bukti berlaku sampai batch kedaluwarsa. Perubahan tiket atau pemeriksaan lebih baru juga dapat menggugurkan bukti.</p>
		{/if}
		{#if preview.items.length > 0}
			<p>Riwayat status, arsip impor, dan catatan pemeriksaan yang tercantum ikut dihapus. Angka laporan historis dapat berubah.</p>
			<div class="rows"><table>
				<thead><tr><th>Incident</th><th>Status lokal</th><th>NOSSA Open kosong</th><th>NOSSA Closed kosong</th><th>Riwayat</th><th>Arsip</th><th>Pemeriksaan</th></tr></thead>
				<tbody>{#each preview.items as item (item.incident)}
					<tr><td>{item.incident}</td><td>{item.status}</td><td>{formatTime(item.openCheckedAt)}</td><td>{formatTime(item.closedCheckedAt)}</td><td>{item.statusEvents}</td><td>{item.legacyArchives}</td><td>{item.historicalEntries}</td></tr>
				{/each}</tbody>
			</table></div>
			<form onsubmit={(event) => { event.preventDefault(); void confirm(); }}>
				<label>Ketik konfirmasi <strong>{phrase}</strong>
					<input bind:value={confirmation} maxlength="16" autocomplete="off" disabled={busy} required />
				</label>
				<label>Password superadmin
					<input type="password" bind:value={password} maxlength="1024" autocomplete="current-password" disabled={busy} required />
				</label>
				<div class="actions">
					<button type="submit" class="danger" disabled={busy || confirmation !== phrase || !password}>Hapus permanen {preview.items.length} tiket</button>
					<button type="button" disabled={busy} onclick={() => { preview = null; password = ''; confirmation = ''; }}>Batal</button>
				</div>
			</form>
		{/if}
	{/if}
</section>

<style>
	.purge { display: grid; justify-items: start; gap: .75rem; padding-block: 1rem; border-top: 1px solid var(--line); margin-top: 1rem; }
	p,h3 { margin: 0; }
	form,label { display: grid; gap: .4rem; }
	form { gap: .7rem; width: min(100%, 26rem); }
	button,input { background: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: 6px; padding: .55rem .75rem; }
	button:disabled { opacity: .55; }
	.danger,[role='alert'] { color: var(--danger-text); }
	.actions { display: flex; flex-wrap: wrap; gap: .5rem; }
	.rows { max-width: 100%; overflow: auto; }
	table { border-collapse: collapse; font-size: .875rem; }
	td,th { padding: .35rem .6rem; text-align: left; border-bottom: 1px solid var(--line); }
</style>

<script lang="ts">
	import { historicalCurrentMonth, historicalFirstMonth, type HistoricalScanSnapshot } from '@dompis/contracts';

	let { snapshot, unavailable, submit }: {
		snapshot: HistoricalScanSnapshot | null;
		unavailable: boolean;
		submit: (action: 'start' | 'pause' | 'resume', form: { id?: string; fromMonth?: string; toMonth?: string; currentPassword?: string }) => Promise<void>;
	} = $props();
	const lastMonth = historicalCurrentMonth(Date.parse(historicalCurrentMonth(Date.now()) + '-01T00:00:00+07:00') - 1000);
	const number = new Intl.NumberFormat('id-ID');
	const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	const period = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
	const monthLabel = (value: string) => period.format(new Date(value + '-01T00:00:00+07:00'));
	let fromMonth = $state(historicalFirstMonth);
	let toMonth = $state(lastMonth);
	let password = $state('');
	let busy = $state(false);
	let error = $state('');
	let job = $derived(snapshot?.job);
	let inProgress = $derived(job?.status === 'queued' || job?.status === 'running' || job?.status === 'paused');
	let next = $derived(job?.months.find(item => item.pending > 0));
	let total = $derived(job ? Object.values(job.counts).reduce((sum, count) => sum + count, 0) : 0);
	let status = $derived(
		job?.status === 'paused' ? 'Dijeda' :
		job?.status === 'finished' ? 'Pemindaian berakhir' :
		job?.status === 'partial' ? 'Sebagian rentang belum diperiksa' :
		job && snapshot?.authPaused ? 'Menunggu pemulihan autentikasi NOSSA' :
		job && snapshot?.pollingEnabled === false ? 'Menunggu polling diaktifkan' :
		job && !job.seedComplete ? 'Menyiapkan daftar tiket' :
		job?.leaseUntil && Date.parse(job.leaseUntil) > Date.now() ? 'Memeriksa satu halaman' :
		next?.retryAt ? 'Menunggu percobaan ulang' :
		job ? 'Menunggu giliran di sela polling' : 'Belum ada pemeriksaan'
	);
	const errors: Record<string, string> = {
		invalid_report_months: 'Pilih rentang bulan yang berurutan dan sudah berakhir.',
		historical_scan_already_active: 'Masih ada pemeriksaan yang aktif. Muat ulang statusnya.',
		historical_scan_state_changed: 'Status pemeriksaan sudah berubah. Muat ulang dan coba lagi.',
		reauthentication_required: 'Password superadmin tidak sesuai.',
		request_rejected: 'Sesi perlu dimuat ulang sebelum mencoba lagi.'
	};

	async function act(action: 'start' | 'pause' | 'resume') {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await submit(action, { id: job?.id, fromMonth, toMonth, currentPassword: password });
		} catch (reason) {
			error = reason instanceof Error && errors[reason.message] || 'Perubahan tidak dapat disimpan. Coba lagi.';
		} finally {
			password = '';
			busy = false;
		}
	}
</script>

<section aria-labelledby="historical-heading">
	<header>
		<div><h3 id="historical-heading">Periksa tiket lama</h3><p>Pilih bulan laporan tiket Customer yang masih terbuka. Pemeriksaan berjalan di sela polling rutin.</p></div>
		{#if snapshot}<strong class="status" aria-live="polite">{status}</strong>{/if}
	</header>
	{#if unavailable}
		<p role="status">Status pemeriksaan belum tersedia. Gunakan Muat ulang untuk mencoba lagi.</p>
	{:else if snapshot}
		{#if job}
			<p class="range">Laporan {monthLabel(job.fromMonth)}–{monthLabel(job.toMonth)} · Perubahan sampai {date.format(new Date(job.cutoffAt))} WIB</p>
			{#if next && inProgress}<p>Giliran {next.resource === 'nossa' ? 'Open' : 'Closed'} · {monthLabel(next.month)}{#if next.retryAt} · Coba lagi setelah {date.format(new Date(next.retryAt))} WIB{/if}</p>{/if}
			{#if job.lastRequestAt}<p>Request terakhir {date.format(new Date(job.lastRequestAt))} WIB</p>{/if}
			<dl class="counts">
				<div><dt>Tiket terdaftar</dt><dd>{number.format(total)}</dd></div>
				<div><dt>Terkonfirmasi ditutup</dt><dd>{number.format(job.counts.closed)}</dd></div>
				<div><dt>Terkonfirmasi aktif</dt><dd>{number.format(job.counts.active)}</dd></div>
				<div><dt>Perlu verifikasi</dt><dd>{number.format(job.counts.review)}</dd></div>
				<div><dt>Belum ditemukan</dt><dd>{number.format(job.counts.unseen)}</dd></div>
			</dl>
			<p>Tiket yang belum ditemukan tetap memakai status sebelumnya.</p>
			<details>
				<summary>Progres per bulan perubahan status</summary>
				<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to horizontally scroll the table) -->
				<div class="table-scroll" tabindex="0" role="region" aria-label="Progres per bulan perubahan status">
					<table>
						<thead><tr><th scope="col">Bulan</th><th scope="col">Sumber</th><th scope="col">Halaman</th><th scope="col">Rentang menunggu</th><th scope="col">Rentang selesai dibaca</th><th scope="col">Rentang perlu diperiksa</th></tr></thead>
						<tbody>
							{#each job.months as item (item.month + item.resource)}
								<tr><th scope="row">{monthLabel(item.month)}</th><td>{item.resource === 'nossa' ? 'Open' : 'Closed'}</td><td>{item.pages}</td><td>{item.pending}</td><td>{item.observed}</td><td>{item.unresolved}</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</details>
		{/if}
		{#if !inProgress || job?.status === 'paused'}
			<form onsubmit={(event) => { event.preventDefault(); void act(job?.status === 'paused' ? 'resume' : 'start'); }}>
				{#if !inProgress}
					<label>Bulan laporan awal<input type="month" bind:value={fromMonth} min={historicalFirstMonth} max={lastMonth} required /></label>
					<label>Bulan laporan akhir<input type="month" bind:value={toMonth} min={fromMonth} max={lastMonth} required /></label>
				{/if}
				<label>Konfirmasi password<input type="password" bind:value={password} autocomplete="current-password" maxlength="1024" required /></label>
				<button type="submit" disabled={busy || !password}>{job?.status === 'paused' ? 'Lanjutkan pemeriksaan' : 'Mulai pemeriksaan'}</button>
			</form>
		{:else}
			<button class="pause" type="button" disabled={busy} onclick={() => void act('pause')}>Jeda pemeriksaan</button>
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	{/if}
</section>

<style>
	section{box-sizing:border-box;min-width:0;max-width:100%;overflow-wrap:anywhere;background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-surface-large);margin-bottom:17px;padding:20px;color:var(--text)}
	header{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px}
	h3{font-size:16px;margin:0} p{font-size:12px;color:var(--muted);margin:6px 0 0}
	.status{font-size:12px;padding:5px 8px;border-radius:6px;background:var(--canvas)}
	.range{margin-top:14px}.counts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(120px,100%),1fr));margin:14px 0;gap:8px}
	.counts div{background:var(--canvas);border-radius: var(--radius-surface-compact);padding:9px 12px}
	dt{font-size:11px;color:var(--muted)} dd{font-size:18px;font-weight:650;margin:0}
	details{min-width:0;max-width:100%} summary{cursor:pointer;font-size:12px;font-weight:650}.table-scroll{display:block;width:100%;contain:inline-size;overflow-x:auto;margin-top:6px}
	table{border-collapse:collapse;width:100%;font-size:12px;text-align:left} td,th{padding:8px;white-space:nowrap;border-bottom:1px solid var(--line)}
	form{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-top:14px}
	form label{display:grid;gap:4px;font-size:12px;font-weight:600}
	input,button{border-radius:7px;padding:8px 10px;min-height:38px}
	input{border:1px solid var(--line);background:var(--canvas);color:var(--text)}
	button{border:1px solid var(--line);background:var(--surface);color:var(--text);font-weight:650;cursor:pointer}
	button:disabled{opacity:.55;cursor:default}.pause{margin-top:14px}.error{color:var(--danger-text)}
	@media(max-width:600px){section{padding:16px}form label,form button{flex:1 1 140px;min-width:0}input{min-width:0}}
</style>

<script lang="ts">
	import type { GamasGroupDetail } from '@dompis/contracts';

	let { incident, detail, loading, error, close, retry, openTicket, showChildren }: {
		incident: string; detail: GamasGroupDetail | null; loading: boolean; error: string;
		close: () => void; retry: () => void; openTicket: () => void; showChildren: () => void;
	} = $props();
	const format = new Intl.NumberFormat('id-ID');
	const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
	const services = [
		['indihome', 'IndiHome'], ['indibiz', 'Indibiz'], ['nodeb', 'NodeB'], ['datin', 'Datin'],
		['vula', 'VULA'], ['sdwan', 'SD-WAN'], ['wifi', 'Wi-Fi'], ['lisIndihome', 'LIS IndiHome'], ['lisIndibiz', 'LIS Indibiz']
	] as const;
	const print = (value: number | null | undefined) => value == null ? 'Belum tersedia' : format.format(value);
	const sections = [
		{ id: 'summary', label: 'Ringkasan' }, { id: 'impact', label: 'Dampak & aset' }, { id: 'children', label: 'Tiket anak' }
	] as const;
	let section = $state<(typeof sections)[number]['id']>('summary');

	function modal(node: HTMLDialogElement) {
		node.showModal();
		return { destroy: () => node.close() };
	}
</script>

<dialog use:modal onclose={close} aria-labelledby="gamas-detail-title">
	<header>
		<div><h2 id="gamas-detail-title">{incident}</h2>{#if detail}<span>{[detail.kind, detail.status, detail.workzone].filter(Boolean).join(' · ')}</span>{/if}</div>
		<button type="button" onclick={close}>Tutup</button>
	</header>
	<div class="body" aria-busy={loading}>
		{#if loading && !detail}<p role="status">Memuat rincian gangguan…</p>{/if}
		{#if error}<p role="alert">{error} <button type="button" onclick={retry}>Coba lagi</button></p>{/if}
		{#if detail}
			{@const counts = detail.impact.counts}
			<nav aria-label="Bagian detail GAMAS">
				{#each sections as item (item.id)}
					<button type="button" aria-pressed={section === item.id} onclick={() => { section = item.id; }}>{item.label}</button>
				{/each}
			</nav>
			{#if section === 'summary'}
			<section>
				<h3>Waktu gangguan <small>WIB</small></h3>
				<dl class="grid">
					<div><dt>Dilaporkan</dt><dd>{detail.reportedAt ? clock.format(new Date(detail.reportedAt)) : '—'}</dd></div>
					<div><dt>Status Date</dt><dd>{detail.statusAt ? clock.format(new Date(detail.statusAt)) : '—'}</dd></div>
					<div><dt>Pemulihan</dt><dd>{detail.resolvedAt ? clock.format(new Date(detail.resolvedAt)) : '—'}</dd></div>
					<div><dt>Ditutup</dt><dd>{detail.closedAt ? clock.format(new Date(detail.closedAt)) : '—'}</dd></div>
				</dl>
			</section>
			<section>
				<h3>Penyebab dan pemulihan</h3>
				{#if detail.impact.notes.length}
					<dl class="notes">{#each detail.impact.notes as item (item.label)}<div><dt>{item.label}</dt><dd>{item.value}</dd></div>{/each}</dl>
				{:else}<p class="muted">Belum tersedia.</p>{/if}
			</section>
			{:else if section === 'impact'}
			<section>
				<h3>Dampak layanan</h3>
				<dl class="grid">
					<div><dt>{counts.impact != null ? 'Layanan terdampak menurut NOSSA' : 'Total layanan menurut NOSSA'}</dt><dd>{print(counts.impact ?? counts.total)}</dd></div>
				</dl>
				{#if counts.impact != null && counts.total != null && counts.impact !== counts.total}
					<p>Dampak dan total layanan berbeda. NOSSA mencatat total {print(counts.total)}.</p>
				{/if}
				{#if services.some(([key]) => counts[key] != null)}
					<dl class="grid breakdown">
						{#each services as [key, label] (key)}
							<div><dt>{label}</dt><dd>{print(counts[key])}</dd></div>
						{/each}
					</dl>
				{/if}
				{#if detail.impact.alertId}<p class="muted">Referensi Ibooster <strong>{detail.impact.alertId}</strong></p>{/if}
			</section>
			<section>
				<h3>Perangkat terdampak</h3>
				{#if detail.impact.devices.length}
					{#each ['ODC', 'ODP'] as kind (kind)}
						{@const devices = detail.impact.devices.filter((device) => device.kind === kind)}
						{#if devices.length}
							<details open={kind === 'ODC'}>
								<summary>{kind} · {format.format(devices.length)}</summary>
								<ul>{#each devices as device (device.name)}<li><strong>{device.name}</strong><span>{device.sources.join(', ')}</span></li>{/each}</ul>
							</details>
						{/if}
					{/each}
					{#if detail.impact.devicesTruncated}<p>Ditampilkan hingga 250 perangkat.</p>{/if}
				{:else}<p class="muted">Belum tersedia.</p>{/if}
			</section>

			{:else}
				<section>
					<h3>Tiket anak</h3>
					<dl class="grid">
						<div><dt>Tiket yang terlihat</dt><dd>{print(detail.children)}</dd></div>
						<div><dt>Tiket yang masih aktif</dt><dd>{print(detail.activeChildren)}</dd></div>
						{#if counts.reportedChildren !== undefined}<div><dt>Tiket anak menurut NOSSA</dt><dd>{print(counts.reportedChildren)}</dd></div>{/if}
					</dl>
				</section>
			{/if}
			<footer>
				<button type="button" onclick={openTicket}>Buka detail tiket</button>
				{#if detail.children}<button type="button" onclick={showChildren}>Lihat tiket anak</button>{/if}
			</footer>
		{/if}
	</div>
</dialog>

<style>
	dialog { box-sizing: border-box; color: var(--text); background: var(--surface); border: 1px solid var(--line); margin: 0 0 0 auto; width: min(100%, 620px); max-width: none; height: 100dvh; max-height: none; padding: 0; }
	dialog[open] { display: flex; flex-direction: column; }
	dialog::backdrop { background: rgb(0 0 0 / .48); }
	header, footer { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 20px; }
	header { border-bottom: 1px solid var(--line); }
	header span, .muted, dt, small, li span { color: var(--muted); }
	h2 { font-size: 1.1rem; margin: 0 0 4px; }
	h3 { font-size: .95rem; margin: 0 0 12px; }
	.body { overflow-y: auto; flex: 1; }
	nav { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 20px; border-bottom: 1px solid var(--line); }
	nav button[aria-pressed="true"] { background: var(--raised); border-color: var(--primary); }
	section { padding: 18px 20px; border-bottom: 1px solid var(--line); }
	dl, p, dd, ul { margin: 0; }
	dt, li span { font-size: .8rem; }
	dd, p { font-size: .9rem; overflow-wrap: anywhere; }
	.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; }
	.breakdown, section p:not(:first-child) { margin-top: 14px; }
	.notes { display: grid; gap: 10px; }
	.notes dd { white-space: pre-wrap; }
	details + details { margin-top: 8px; }
	summary { cursor: pointer; padding-block: 5px; }
	ul { list-style: none; padding: 0; }
	li { display: flex; justify-content: space-between; gap: 8px; padding: 6px 0; overflow-wrap: anywhere; }
	button { border: 1px solid var(--line); background: var(--surface); color: inherit; padding: 8px 12px; border-radius: 6px; min-height: 40px; cursor: pointer; }
	button:focus-visible, summary:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
	.body > p { padding: 16px 20px; }
</style>

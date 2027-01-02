<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { jakartaDate, pengawalanDashboardHref, topicPhase, validPengawalanPath, validTopicDate, type PengawalanTopic, type TopicInput } from '@dompis/contracts';
	import TopicCard from '#lib/pengawalan/TopicCard.svelte';
	import CnopExclusionRules from './CnopExclusionRules.svelte';
	import IofnTargets from './IofnTargets.svelte';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	type Area = { id: string; name: string };
	type Listing = { items: PengawalanTopic[]; areas: Area[]; nextCursor: string | null; iofnEnabled?: boolean };
	const endpoint = '/api/admin/pengawalan/topics';
	const publicationLabels = { draft: 'Draf', published: 'Terbit', archived: 'Arsip' };
	let topics = $state<PengawalanTopic[]>([]);
	let canManage = $state(false);
	let canManageIofn = $state(false);
	const section = $derived.by(() => {
		const tab = page.url.searchParams.get('tab');
		if (tab === 'iofn-targets' && canManageIofn) return tab;
		return tab === 'cnop-rules' && canManage ? tab : 'topics';
	});
	let areas = $state<Area[]>([]);
	let next = $state<string | null>(null);
	let form = $state<TopicInput | null>(null);
	let editing = $state<PengawalanTopic | null>(null);
	let requestId = '';
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let message = $state('');
	let titleField = $state<HTMLInputElement>();
	let preview = $derived.by((): PengawalanTopic | null => {
		if (!form || !validTopicDate(form.startDate) || !validTopicDate(form.endDate) || form.startDate > form.endDate) return null;
		return { ...form, id: editing?.id ?? '', slug: '', title: form.title.trim() || 'Judul kegiatan',
			areaName: areas.find(({ id }) => id === form?.areaId)?.name ?? 'Belum memilih area',
			version: editing?.version ?? 1, publication: editing?.publication ?? 'draft',
			phase: topicPhase(form.startDate, form.endDate, jakartaDate()) };
	});

	async function refresh(after?: string) {
		loading = true;
		try {
			const data = await pengawalanRequest<Listing>(endpoint + (after ? `?after=${encodeURIComponent(after)}` : ''));
			canManage = true;
			canManageIofn = data.iofnEnabled === true;
			topics = after ? [...topics, ...data.items] : data.items;
			areas = data.areas;
			next = data.nextCursor;
		} catch (cause) { error = cause instanceof Error ? cause.message : 'Daftar topik belum dapat dimuat.'; }
		finally { loading = false; }
	}

	async function openForm(topic?: PengawalanTopic) {
		error = '';
		editing = topic ?? null;
		requestId = crypto.randomUUID();
		const date = jakartaDate();
		form = topic ? { title: topic.title, summary: topic.summary, areaId: topic.areaId, startDate: topic.startDate,
			endDate: topic.endDate, destination: topic.destination, externalUrl: topic.externalUrl ?? '', internalPath: topic.internalPath ?? '' }
			: { title: '', summary: '', areaId: '', startDate: date, endDate: date, destination: 'cnop', externalUrl: '', internalPath: '' };
		await tick();
		titleField?.focus();
	}

	async function mutate(url: string, method: string, body: object, success: string) {
		saving = true;
		error = '';
		message = '';
		try {
			const { csrfToken } = await pengawalanRequest<{ csrfToken: string }>('/auth/csrf');
			await pengawalanRequest(url, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify(body) });
			form = null;
			editing = null;
			message = success;
			await refresh();
		} catch (cause) { error = cause instanceof Error ? cause.message : 'Perubahan belum dapat disimpan.'; }
		finally { saving = false; }
	}

	function save() {
		if (!form || saving) return;
		if (!preview) { error = 'Tanggal akhir harus sama dengan atau setelah tanggal mulai.'; return; }
		const internalPath = form.destination === 'cnop' ? form.internalPath.trim() : '';
		if (internalPath && !validPengawalanPath(internalPath)) {
			error = 'Masukkan path halaman DOMPIS, misalnya /pengawalan/posko-nataru.';
			return;
		}
		const payload = { ...form, internalPath, externalUrl: form.destination === 'external' ? form.externalUrl : '' };
		if (editing) void mutate(`${endpoint}/${editing.id}`, 'PATCH', { ...payload, expectedVersion: editing.version }, 'Topik diperbarui.');
		else void mutate(endpoint, 'POST', { ...payload, requestId }, 'Draf dibuat.');
	}

	function transition(topic: PengawalanTopic, action: 'publish' | 'archive') {
		if (saving || form) return;
		if (action === 'archive' && !window.confirm(`Arsipkan topik “${topic.title}”?`)) return;
		void mutate(`${endpoint}/${topic.id}/${action}`, 'POST', { expectedVersion: topic.version },
			action === 'publish' ? 'Topik diterbitkan.' : 'Topik diarsipkan.');
	}

	async function copyUrl(url: string) {
		try {
			await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
			message = 'URL dashboard disalin.';
		} catch {
			error = 'URL belum bisa disalin otomatis. Salin alamat yang ditampilkan.';
		}
	}

	onMount(() => { void refresh(); });
</script>

<svelte:head><title>{section === 'cnop-rules' ? 'Aturan CNOP' : section === 'iofn-targets' ? 'Target PI IOFN' : 'Kelola Pengawalan'} | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack">
	<header class="management-navigation">
		<a class="back-link" href="/pengawalan"><span aria-hidden="true">←</span> Kembali ke Pengawalan</a>
		{#if canManage}
			<nav class="management-tabs" aria-label="Kelola Pengawalan">
				<a href="/admin/pengawalan" aria-current={section === 'topics' ? 'page' : undefined} data-sveltekit-reset="false">Topik</a>
				<a href="/admin/pengawalan?tab=cnop-rules" aria-current={section === 'cnop-rules' ? 'page' : undefined} data-sveltekit-reset="false">Aturan CNOP</a>
				{#if canManageIofn}<a href="/admin/pengawalan?tab=iofn-targets" aria-current={section === 'iofn-targets' ? 'page' : undefined} data-sveltekit-reset="false">Target PI IOFN</a>{/if}
			</nav>
		{/if}
	</header>
	{#if section === 'cnop-rules'}
		<CnopExclusionRules />
	{:else if section === 'iofn-targets'}
		<IofnTargets />
	{:else}
	<header class="pg-head">
		<h1>Kelola topik</h1>
		{#if !form}<button class="pg-button pg-primary" disabled={loading || !areas.length} onclick={() => void openForm()}>Buat topik</button>{/if}
	</header>
	{#if error}
		<p role="alert" class="pg-error">{error}</p>
		<div><button class="pg-button" disabled={saving || loading} onclick={() => { error = ''; void refresh(); }}>Muat daftar terbaru</button></div>
	{/if}
	{#if message}<p role="status">{message}</p>{/if}
	{#if form}
		<section class="editor">
			<form class="pg-panel pg-stack" onsubmit={(event) => { event.preventDefault(); save(); }}>
				<h2>{editing ? 'Edit topik' : 'Buat topik'}</h2>
				<label>Judul <input bind:this={titleField} bind:value={form.title} maxlength="120" required /></label>
				<label>Ringkasan <textarea bind:value={form.summary} maxlength="500" rows="3"></textarea></label>
				<label>Area <select bind:value={form.areaId} required><option value="">Pilih area</option>{#each areas as area (area.id)}<option value={area.id}>{area.name}</option>{/each}</select></label>
				<div class="dates">
					<label>Mulai (WIB) <input type="date" bind:value={form.startDate} required /></label>
					<label>Berakhir (WIB) <input type="date" bind:value={form.endDate} min={form.startDate} required /></label>
				</div>
				<label>Tujuan dashboard <select bind:value={form.destination}><option value="cnop">Dashboard Operasional</option><option value="external">Link atau URL eksternal</option></select></label>
				{#if form.destination === 'external'}
					<label>URL dashboard
						<input type="url" bind:value={form.externalUrl} placeholder="https://…" maxlength="500" required aria-describedby="topic-url-help" />
					</label>
					<p id="topic-url-help" class="pg-muted">Gunakan alamat HTTPS yang terdaftar di DOMPIS.</p>
				{:else}
					<label>Path halaman DOMPIS
						<input bind:value={form.internalPath} placeholder="/pengawalan/posko-nataru" maxlength="500" aria-describedby="topic-path-help" />
					</label>
					<p id="topic-path-help" class="pg-muted">Isi dengan path halaman yang sudah tersedia. Kosongkan untuk memakai dashboard CNOP bawaan.</p>
				{/if}
				<div class="pg-actions">
					<button type="submit" class="pg-button pg-primary" disabled={saving}>{saving ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Simpan draf'}</button>
					<button type="button" class="pg-button" disabled={saving} onclick={() => { form = null; editing = null; error = ''; }}>Batal</button>
				</div>
			</form>
			{#if preview}<div class="pg-stack"><h2>Pratinjau kartu</h2><TopicCard topic={preview} preview /></div>{/if}
		</section>
	{/if}
	<section class="pg-panel pg-scroll" aria-label="Daftar topik">
		{#if loading && !topics.length}<p role="status">Memuat topik…</p>
		{:else if !topics.length}<p>Belum ada topik.</p>
		{:else}
			<table>
				<thead><tr><th scope="col">Topik</th><th scope="col">Area</th><th scope="col">Publikasi</th><th scope="col">URL dashboard</th><th scope="col">Tindakan</th></tr></thead>
				<tbody>
					{#each topics as topic (topic.id)}
						{@const url = pengawalanDashboardHref(topic)}
						<tr>
							<th scope="row">{topic.title}</th><td>{topic.areaName}</td><td>{publicationLabels[topic.publication]}</td>
							<td class="topic-url">
								{#if url}
									{#if topic.destination === 'cnop' && topic.publication === 'published'}
										<a href={url} aria-label={`Buka dashboard ${topic.title}`}>{url}</a>
									{:else}
										<span>{url}</span>
									{/if}
									<button type="button" class="pg-button" aria-label={`Salin URL dashboard ${topic.title}`} onclick={() => void copyUrl(url)}>Salin URL</button>
								{:else}
									<span>—</span>
								{/if}
							</td>
							<td><div class="row-actions">
								{#if topic.publication !== 'archived'}
									<button class="pg-button" disabled={saving} onclick={() => void openForm(topic)}>Edit</button>
									{#if topic.publication === 'draft'}<button class="pg-button" disabled={saving || Boolean(form)} onclick={() => transition(topic, 'publish')}>Terbitkan</button>{/if}
									<button class="pg-button" disabled={saving || Boolean(form)} onclick={() => transition(topic, 'archive')}>Arsipkan</button>
								{/if}
							</div></td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
	{#if next}<div><button class="pg-button" disabled={loading || saving} onclick={() => void refresh(next ?? undefined)}>Muat topik lainnya</button></div>{/if}
	{/if}
</main>

<style>
	.editor { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 16px; align-items: start; }
	.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.row-actions { display: flex; gap: 6px; flex-wrap: wrap; }
	.management-navigation { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; min-width: 0; border-bottom: 1px solid var(--line); }
	.back-link { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 10px; border-radius: var(--radius-surface-compact); color: var(--muted); font-size: .875rem; text-decoration: none; }
	.back-link span { font-size: 1.125rem; line-height: 1; }
	.back-link:hover { background: var(--raised); color: var(--text); }
	.management-tabs { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
	.management-tabs a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 16px; border-bottom: 2px solid transparent; border-radius: var(--radius-surface-compact) var(--radius-surface-compact) 0 0; color: var(--muted); font-size: .875rem; font-weight: 650; text-decoration: none; }
	.management-tabs a:hover { color: var(--text); background: var(--raised); }
	.management-tabs a[aria-current='page'] { color: var(--accent-text); background: var(--surface-soft); border-bottom-color: var(--primary); }
	.topic-url { min-width: 12rem; max-width: 20rem; font-size: .875rem; }
	.topic-url :is(a, span) { display: block; }
	.topic-url button { margin-top: 6px; }
	td,th { overflow-wrap: anywhere; }
	@media (max-width: 720px) { .editor { grid-template-columns: 1fr; } }
	@media (max-width: 540px) {
		.management-navigation { align-items: flex-start; flex-direction: column; }
		.management-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
	}
	@media (max-width: 400px) { .dates { grid-template-columns: 1fr; } }
</style>

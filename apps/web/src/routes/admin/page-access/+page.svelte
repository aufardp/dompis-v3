<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	type Role = { id: string; code: string; name: string; enabled: boolean; configurable: boolean; canReadTickets: boolean };
	type PageAccess = { id: string; label: string; roles: Role[] };
	const endpoint = '/api/admin/page-access';
	let pages = $state<PageAccess[]>([]);
	let selectedPageId = $state('pengawalan');
	let search = $state('');
	let selectedRoleId = $state('');
	let password = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let saveError = $state('');
	let notice = $state('');
	let dialog: HTMLDialogElement;
	let passwordField = $state<HTMLInputElement>();
	let editorTrigger: HTMLButtonElement | undefined;
	const selectedPage = $derived(pages.find((item) => item.id === selectedPageId));
	const searchTerm = $derived(search.trim().toLowerCase());
	const visiblePages = $derived(pages.filter(({ label }) => label.toLowerCase().includes(searchTerm)));
	const role = $derived(selectedPage?.roles.find((item) => item.id === selectedRoleId));
	const allowedCount = $derived(selectedPage?.roles.filter((item) => item.enabled).length ?? 0);

	function choosePage(id: string) {
		selectedPageId = id;
		notice = '';
	}

	async function openEditor(entry: Role, trigger: HTMLButtonElement) {
		if (!entry.configurable || loading || saving) return;
		editorTrigger = trigger;
		selectedRoleId = entry.id;
		password = '';
		saveError = '';
		await tick();
		dialog.showModal();
		passwordField?.focus();
	}

	function closeEditor() {
		dialog.close();
		selectedRoleId = '';
		password = '';
		saveError = '';
		void tick().then(() => { editorTrigger?.focus(); });
	}

	async function load() {
		loading = true;
		error = '';
		try {
			pages = (await pengawalanRequest<{ pages: PageAccess[] }>(endpoint)).pages;
			if (!pages.some((item) => item.id === selectedPageId)) selectedPageId = pages[0]?.id ?? '';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Pengaturan akses belum dapat dimuat.';
		} finally {
			loading = false;
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!selectedPage || !role?.configurable || !password || saving || loading) return;
		const target = role;
		const page = selectedPage;
		const desired = !target.enabled;
		const currentPassword = password;
		saving = true;
		saveError = '';
		notice = '';
		try {
			const { csrfToken } = await pengawalanRequest<{ csrfToken: string }>('/auth/csrf');
			const response = await fetch(`${endpoint}/${encodeURIComponent(page.id)}/${encodeURIComponent(target.id)}`, {
				method: 'PATCH', credentials: 'same-origin',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
				body: JSON.stringify({ enabled: desired, expectedEnabled: target.enabled, currentPassword })
			});
			if (response.status === 409) {
				closeEditor();
				await load();
				if (!error) error = 'Akses sudah diubah dari sesi lain. Periksa status terbaru sebelum mencoba lagi.';
				return;
			}
			if (!response.ok) {
				const payload = await response.json().catch(() => ({})) as { error?: string };
				throw new Error(payload.error === 'reauthentication_required' ? 'Kata sandi Superadmin tidak cocok.'
					: response.status === 401 ? 'Sesi berakhir. Masuk kembali ke DOMPIS.'
					: payload.error === 'base_permission_required' ? 'Role ini belum memiliki izin dasar yang diperlukan.'
					: response.status === 403 ? 'Anda tidak memiliki izin untuk mengubah akses ini.'
					: 'Perubahan akses belum tersimpan. Coba lagi.');
			}
			pages = pages.map((item) => item.id === page.id ? {
				...item, roles: item.roles.map((entry) => entry.id === target.id ? { ...entry, enabled: desired } : entry)
			} : item);
			closeEditor();
			notice = desired ? `${target.name} sekarang dapat membuka ${page.label}.`
				: `Akses ${target.name} ke ${page.label} telah dicabut.`;
		} catch (cause) {
			saveError = cause instanceof Error ? cause.message : 'Perubahan akses belum tersimpan.';
		} finally {
			password = '';
			saving = false;
			await tick();
			if (dialog.open) passwordField?.focus();
			else editorTrigger?.focus();
		}
	}

	onMount(() => { void load(); });
</script>

<svelte:head><title>Akses Halaman | DOMPIS</title></svelte:head>

<main class="pengawalan access-page">
	<header class="pg-head page-heading">
		<div>
			<h1>Akses Halaman</h1>
			<p class="pg-muted">Atur role yang dapat membuka setiap halaman.</p>
		</div>
		<button class="pg-button" type="button" disabled={saving || loading} onclick={() => { notice = ''; void load(); }}>Muat ulang</button>
	</header>

	{#if error}<p class="feedback pg-error" role="alert">{error}</p>{/if}
	{#if notice}<p class="feedback success" role="status">{notice}</p>{/if}
	{#if loading && !pages.length}
		<p class="feedback" role="status">Memuat pengaturan akses…</p>
	{:else if !selectedPage}
		{#if !error}<p class="feedback">Belum ada halaman yang dapat diatur.</p>{/if}
	{:else}
		<div class="access-workspace" aria-busy={loading}>
			<aside class="page-picker" aria-label="Pilih halaman">
				<div class="desktop-picker">
					<label for="page-access-search">Cari halaman</label>
					<input id="page-access-search" type="search" bind:value={search} disabled={loading || saving} placeholder="Misalnya TTR CNOP" />
					<ul class="page-list">
						{#each visiblePages as item (item.id)}
							<li><button type="button" aria-pressed={item.id === selectedPageId} disabled={loading || saving}
								onclick={() => choosePage(item.id)}>{item.label}</button></li>
						{/each}
					</ul>
					{#if !visiblePages.length}<p class="pg-muted">Halaman tidak ditemukan.</p>{/if}
				</div>
				<label class="mobile-picker">Halaman
					<select value={selectedPageId} onchange={(event) => choosePage(event.currentTarget.value)} disabled={loading || saving}>
						{#each pages as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
					</select>
				</label>
			</aside>

			<section class="page-detail" aria-labelledby="selected-page-heading">
				<header class="pg-head detail-heading">
					<div>
						<h2 id="selected-page-heading">{selectedPage.label}</h2>
						<p class="pg-muted">{allowedCount} dari {selectedPage.roles.length} role punya akses</p>
					</div>
				</header>
				{#if selectedPage.roles.length}
					<div class="pg-scroll">
						<table class="role-table">
							<thead><tr><th scope="col">Role</th><th scope="col">Status akses</th><th scope="col">Tindakan</th></tr></thead>
							<tbody>
								{#each selectedPage.roles as entry (entry.id)}
									<tr>
										<th scope="row">{entry.name}</th>
										<td>
											<span class="access-state" class:allowed={entry.enabled}>{entry.enabled ? 'Punya akses' : 'Tanpa akses'}</span>
											{#if entry.code === 'superadmin'}<small>Akses dilindungi</small>
											{:else if !entry.configurable}<small>Izin dasar belum tersedia</small>
											{/if}
										</td>
										<td>
											{#if entry.configurable}
												<button class="pg-button role-action" type="button" disabled={loading || saving}
													aria-label={`Ubah akses ${entry.name}`} onclick={(event) => void openEditor(entry, event.currentTarget)}>Ubah akses</button>
											{:else}<span class="pg-muted">—</span>{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else}<p class="feedback">Belum ada role aktif.</p>{/if}
			</section>
		</div>
	{/if}

	<dialog bind:this={dialog} aria-labelledby="page-access-dialog-title"
		oncancel={(event) => { event.preventDefault(); if (!saving) closeEditor(); }}>
		{#if role && selectedPage}
			<form class="access-form" onsubmit={save}>
				<div>
					<h2 id="page-access-dialog-title">{role.enabled ? 'Cabut akses' : 'Berikan akses'}</h2>
					<p class="dialog-target">{role.name} <span aria-hidden="true">·</span> {selectedPage.label}</p>
				</div>
				<p class="pg-muted">
					{role.enabled
						? `Semua pengguna dengan role ${role.name} akan kehilangan akses ke halaman ini.`
						: 'Akses berlaku untuk semua pengguna dengan role ini, sesuai izin dasar dan cakupan wilayah masing-masing.'}
				</p>
				{#if !role.enabled && selectedPage.id === 'pengawalan' && !role.canReadTickets}
					<p class="pg-muted">Role ini dapat melihat topik. Laporan TTR memerlukan izin membaca tiket.</p>
				{/if}
				{#if saveError}<p class="pg-error" role="alert">{saveError}</p>{/if}
				<label>Kata sandi Superadmin
					<input type="password" autocomplete="current-password" maxlength="1024" bind:this={passwordField}
						bind:value={password} required disabled={saving} />
				</label>
				<div class="dialog-actions">
					<button class="pg-button" type="button" disabled={saving} onclick={closeEditor}>Batal</button>
					<button class="pg-button pg-primary" type="submit" disabled={saving || !password}>
						{saving ? 'Menyimpan…' : role.enabled ? 'Cabut akses' : 'Berikan akses'}
					</button>
				</div>
			</form>
		{/if}
	</dialog>
</main>

<style>
	.access-page { max-width: 1140px; display: grid; gap: 16px; }
	.page-heading p { margin-top: 4px; }
	.feedback { padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--radius-surface-compact); background: var(--surface); }
	.feedback.success { color: var(--status-open); }
	.access-workspace { display: grid; grid-template-columns: minmax(190px, 240px) minmax(0, 1fr); align-items: start; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--surface); }
	.page-picker { min-width: 0; height: 100%; padding: 14px 12px; border-inline-end: 1px solid var(--line); background: var(--canvas); }
	.desktop-picker { display: grid; gap: 8px; }
	.mobile-picker { display: none; }
	.page-picker :is(input, select), .access-form input { min-height: 42px; }
	.page-list { display: grid; gap: 2px; max-height: min(60vh, 32rem); overflow-y: auto; list-style: none; margin: 2px 0 0; padding: 4px; }
	.page-list button { display: block; width: 100%; min-height: 38px; padding: 6px 9px; border: 0; border-inline-start: 2px solid transparent; border-radius: var(--radius-surface-compact); background: transparent; color: var(--muted); text-align: start; cursor: pointer; }
	.page-list button:hover { background: var(--raised); color: var(--text); }
	.page-list button[aria-pressed='true'] { border-inline-start-color: var(--primary); color: var(--accent-text); background: var(--surface-soft); font-weight: 650; }
	.page-detail { min-width: 0; }
	.detail-heading { min-height: 80px; padding: 12px 18px; }
	.detail-heading h2 { margin-bottom: 3px; }
	.role-table thead th { background: var(--raised); color: var(--muted); font-size: .8125rem; }
	.role-table :is(th, td) { padding: 10px 14px; overflow-wrap: anywhere; }
	.role-table :is(th, td):last-child { text-align: end; }
	.role-table tbody tr:last-child > * { border-bottom: 0; }
	.role-table tbody th { font-weight: 650; }
	.role-table small { display: block; margin-top: 2px; color: var(--muted); font-size: .75rem; }
	.role-action { white-space: nowrap; }
	.access-state { display: inline-flex; color: var(--muted); font-size: .875rem; font-weight: 650; }
	.access-state.allowed { color: var(--status-open); }
	dialog { width: min(440px, calc(100% - 28px)); max-height: calc(100dvh - 28px); margin: auto; padding: 0; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-dialog); color: var(--text); background: var(--surface); box-shadow: var(--shadow); }
	dialog::backdrop { background: rgb(0 0 0 / 50%); }
	.access-form { display: grid; gap: 12px; padding: 18px; }
	.dialog-target { color: var(--text); font-weight: 650; }
	.dialog-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; }
	@media (max-width: 760px) {
		.access-workspace { grid-template-columns: minmax(0, 1fr); }
		.page-picker { border-inline-end: 0; border-bottom: 1px solid var(--line); }
		.desktop-picker { display: none; }
		.mobile-picker { display: grid; }
		.detail-heading { min-height: 0; padding: 12px; }
		.role-table :is(th, td) { padding: 7px 8px; }
		.role-action { padding-inline: 7px; }
	}
</style>

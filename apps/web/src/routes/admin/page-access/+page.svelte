<script lang="ts">
	import { onMount } from 'svelte';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	type Role = { id: string; code: string; name: string; enabled: boolean; configurable: boolean; canReadTickets: boolean };
	type PageAccess = { id: string; label: string; roles: Role[] };
	const endpoint = '/api/admin/page-access';
	let pages = $state<PageAccess[]>([]);
	let selectedPageId = $state('pengawalan');
	let selectedRoleId = $state('');
	let enabled = $state(false);
	let password = $state('');
	let loading = $state(true);
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	let selectedPage = $derived(pages.find((item) => item.id === selectedPageId));
	let role = $derived(selectedPage?.roles.find((item) => item.id === selectedRoleId));
	let changed = $derived(role !== undefined && enabled !== role.enabled);

	function chooseRole(id: string) {
		selectedRoleId = id;
		enabled = selectedPage?.roles.find((item) => item.id === id)?.enabled ?? false;
		password = '';
		error = '';
		notice = '';
	}

	async function load() {
		loading = true;
		error = '';
		try {
			pages = (await pengawalanRequest<{ pages: PageAccess[] }>(endpoint)).pages;
			if (!pages.some((item) => item.id === selectedPageId)) selectedPageId = pages[0]?.id ?? '';
			const current = pages.find((item) => item.id === selectedPageId)?.roles.find((item) => item.id === selectedRoleId);
			if (current) enabled = current.enabled;
			else selectedRoleId = '';
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Pengaturan akses belum dapat dimuat.';
		} finally {
			loading = false;
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!role || !role.configurable || !changed || !password || saving) return;
		const target = role;
		const pageId = selectedPageId;
		const desired = enabled;
		saving = true;
		error = '';
		notice = '';
		try {
			const { csrfToken } = await pengawalanRequest<{ csrfToken: string }>('/auth/csrf');
			const response = await fetch(`${endpoint}/${encodeURIComponent(pageId)}/${encodeURIComponent(target.id)}`, {
				method: 'PATCH', credentials: 'same-origin',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
				body: JSON.stringify({ enabled: desired, expectedEnabled: target.enabled, currentPassword: password })
			});
			if (response.status === 409) {
				await load();
				error = 'Akses sudah diubah dari sesi lain. Periksa pilihan terbaru sebelum menyimpan lagi.';
				return;
			}
			if (!response.ok) {
				const payload = await response.json().catch(() => ({})) as { error?: string };
				throw new Error(payload.error === 'reauthentication_required' ? 'Password superadmin tidak cocok.'
					: response.status === 401 ? 'Sesi berakhir. Masuk kembali ke DOMPIS.'
					: payload.error === 'base_permission_required' ? 'Role ini belum memiliki izin dasar yang diperlukan.'
					: response.status === 403 ? 'Anda tidak memiliki izin untuk mengubah akses ini.'
					: 'Perubahan akses belum tersimpan. Coba lagi.');
			}
			pages = pages.map((item) => item.id === pageId ? {
				...item, roles: item.roles.map((entry) => entry.id === target.id ? { ...entry, enabled: desired } : entry)
			} : item);
			notice = desired ? `Akses diberikan kepada ${target.name}.` : `Akses ${target.name} telah dicabut.`;
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Perubahan akses belum tersimpan.';
		} finally {
			password = '';
			saving = false;
		}
	}

	onMount(() => { void load(); });
</script>

<svelte:head><title>Akses Halaman | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack access-page">
	<header class="pg-stack">
		<div><h1>Akses Halaman</h1><p class="pg-muted">Pilih role yang dapat membuka halaman. Aturan berlaku untuk semua pengguna dengan role tersebut.</p></div>
	</header>

	{#if loading}<p role="status">Memuat pengaturan akses…</p>{/if}
	{#if error}<p class="pg-error" role="alert">{error}</p>{/if}
	{#if notice}<p role="status">{notice} Pengguna dapat memuat ulang halaman untuk memperbarui menu.</p>{/if}

	{#if !loading && !pages.length}
		<div><button class="pg-button" type="button" onclick={load}>Muat ulang</button></div>
	{:else if pages.length}
		<form class="pg-panel pg-stack" onsubmit={save}>
			<div class="choices">
				<label>Halaman
					<select bind:value={selectedPageId} onchange={() => chooseRole('')} disabled={saving || loading}>
						{#each pages as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
					</select>
				</label>
				<label>Role
					<select value={selectedRoleId} onchange={(event) => chooseRole(event.currentTarget.value)} disabled={saving || loading}>
						<option value="">Pilih role</option>
						{#each selectedPage?.roles ?? [] as entry (entry.id)}
							<option value={entry.id}>{entry.name} · {entry.enabled ? 'Punya akses' : 'Tanpa akses'}</option>
						{/each}
					</select>
				</label>
			</div>

			{#if role?.code === 'superadmin'}
				<p class="pg-muted">Akses Superadmin dilindungi dari perubahan.</p>
			{:else if role && !role.configurable}
				<p class="pg-muted">Role ini belum memiliki izin dasar yang diperlukan untuk membuka {selectedPage?.label}.</p>
			{:else if role}
				<label class="allow-access">
					<input type="checkbox" bind:checked={enabled} disabled={saving || loading} />
					<span>Izinkan {role.name} membuka {selectedPage?.label}</span>
				</label>
				{#if enabled}
					<p class="pg-muted">Akses mengikuti izin dasar dan cakupan wilayah masing-masing pengguna.</p>
					{#if selectedPage?.id === 'pengawalan' && !role.canReadTickets}
						<p class="pg-muted">Role ini dapat melihat topik. Laporan MTTR juga memerlukan izin membaca tiket.</p>
					{/if}
				{/if}
				{#if changed}
					<label>Konfirmasi password superadmin
						<input type="password" autocomplete="current-password" maxlength="1024" bind:value={password} disabled={saving || loading} required />
					</label>
					<div><button class="pg-button pg-primary" type="submit" disabled={saving || loading || !password}>{saving ? 'Menyimpan…' : 'Simpan akses'}</button></div>
				{/if}
			{/if}
		</form>
	{/if}
</main>

<style>
	.access-page { max-width: 780px; display: grid; gap: 16px; }
	.choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.allow-access { display: flex; align-items: center; gap: 9px; }
	.allow-access input { width: auto; margin: 0; accent-color: var(--primary); }
	@media (max-width: 560px) { .choices { grid-template-columns: minmax(0, 1fr); } }
</style>

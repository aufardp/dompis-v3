<script lang="ts">
	import { onMount } from 'svelte';
	type OrganizationLevel = 'area' | 'region' | 'branch' | 'service_area' | 'workzone';
	type OrganizationScopeOption = { id: string; code: string; name: string };
	type OrganizationChildImpactPreview = {
		childLevel: OrganizationLevel;
		parent: (OrganizationScopeOption & { level: OrganizationLevel }) | null;
		summary: { total: number; global: number; inheritedScope: number };
		users: Array<{ id: string; username: string; displayName: string; roleCode: string; accessMode: 'global' | 'inherited_scope'; scopeLevels: string[] }>;
		nextCursor: string | null;
		previewToken: string;
	};
	type AuthenticatedSessionSummary = { globalScope?: boolean; permissions?: string[] };
	type ManagedOrganizationNode = { id: string; code: string; name: string; active: boolean; parentId: string | null; parentCode: string | null; parentName: string | null; updatedAt: string };
	const levels: { id: OrganizationLevel; label: string }[] = [
		{ id: 'area', label: 'Area' }, { id: 'region', label: 'Region' }, { id: 'branch', label: 'Branch' },
		{ id: 'service_area', label: 'Service Area' }, { id: 'workzone', label: 'Workzone' }
	];
	const ancestors: OrganizationLevel[] = ['area', 'region', 'branch', 'service_area'];
	let theme = $state<'light' | 'dark'>('dark');
	let allowed = $state(false);
	let loading = $state(true);
	let busy = $state(false);
	let error = $state('');
	let successNotice = $state('');
	let searchDraft = $state('');
	let appliedSearch = $state('');
	let level = $state<OrganizationLevel>('area');
	let selected = $state<Record<OrganizationLevel, string>>({ area: '', region: '', branch: '', service_area: '', workzone: '' });
	let options = $state<Record<OrganizationLevel, OrganizationScopeOption[]>>({ area: [], region: [], branch: [], service_area: [], workzone: [] });
	let hasMoreOptions = $state(false);
	let impact = $state<OrganizationChildImpactPreview | null>(null);
	let nextCursor = $state<string | null>(null);
	let cursorStack = $state<(string | null)[]>([null]);
	let currentPage = $state(0);
	let unitCode = $state('');
	let unitName = $state('');
	let currentPassword = $state('');
	let saving = $state(false);
	let managedLevel = $state<OrganizationLevel>('area');
	let managedSearch = $state('');
	let managedStatus = $state<'all' | 'active' | 'inactive'>('active');
	let managedNodes = $state<ManagedOrganizationNode[]>([]);
	let managedCursor = $state<string | null>(null);
	let managedPage = $state(0);
	let managedCursorStack = $state<(string | null)[]>([null]);
	let managedLoading = $state(false);
	let selectedNode = $state<ManagedOrganizationNode | null>(null);
	let editingNode = $state(false);
	let editedName = $state('');
	let editPassword = $state('');
	let editSaving = $state(false);
	let activeToggleNode = $state<ManagedOrganizationNode | null>(null);
	let activeTogglePassword = $state('');
	let activeToggleSaving = $state(false);
	let activeToggleError = $state('');
	let deletingNode = $state<ManagedOrganizationNode | null>(null);
	let deletePassword = $state('');
	let deleteSaving = $state(false);
	let deleteError = $state('');

	onMount(() => {
		let stored: string | null = null;
		try { stored = localStorage.getItem('dompis-theme'); } catch { /* Theme preference is optional. */ }
		const systemPrefersLightTheme = matchMedia('(prefers-color-scheme: light)').matches;
		applySelectedTheme(stored === 'light' || stored === 'dark' ? stored : systemPrefersLightTheme ? 'light' : 'dark');
		void initializeOrganizationManagementPage();
	});
	function applySelectedTheme(themeName: 'light' | 'dark'): void {
		theme = themeName;
		document.documentElement.dataset.theme = themeName;
		const themeColorMetaElement = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (themeColorMetaElement) themeColorMetaElement.content = themeName === 'light' ? '#F3F5F7' : '#111820';
	}
	async function requestJson<T>(requestUrl: string): Promise<T> {
		const httpResponse = await fetch(requestUrl, { credentials: 'same-origin', cache: 'no-store' });
		if (!httpResponse.ok) throw new Error(`http_${httpResponse.status}`);
		return await httpResponse.json() as T;
	}
	async function initializeOrganizationManagementPage(): Promise<void> {
		loading = true;
		try {
			const authenticatedSession = await requestJson<AuthenticatedSessionSummary>('/auth/me');
			allowed = authenticatedSession.globalScope === true && authenticatedSession.permissions?.includes('organization.manage') === true;
			if (!allowed) { error = 'Akses Organization Management memerlukan superadmin dengan cakupan global.'; return; }
			await Promise.all([loadOrganizationScopeOptions('area'), loadManagedOrganizationNodes(null, 0)]);
		} catch (cause) {
			error = cause instanceof Error && cause.message === 'http_401'
				? 'Sesi tidak aktif. Masuk kembali untuk mengelola organisasi.'
				: 'Layanan belum tersedia. Coba lagi beberapa saat.';
		}
		finally { loading = false; }
	}
	function getParentOrganizationLevel(child: OrganizationLevel): OrganizationLevel | null {
		const index = levels.findIndex((item) => item.id === child);
		return index > 0 ? levels[index - 1]!.id : null;
	}
	async function loadOrganizationScopeOptions(target: OrganizationLevel): Promise<void> {
		const parent = getParentOrganizationLevel(target);
		const parentId = parent ? selected[parent] : '';
		if (parent && !parentId) { options[target] = []; return; }
		const scopeOptionSearchParameters = new URLSearchParams({ level: target, limit: '50' });
		if (parentId) scopeOptionSearchParameters.set('parentId', parentId);
		if (appliedSearch) scopeOptionSearchParameters.set('search', appliedSearch);
		const scopeOptionResponse = await requestJson<{ options: OrganizationScopeOption[]; nextCursor: string | null }>(`/api/admin/scope-options?${scopeOptionSearchParameters}`);
		options[target] = scopeOptionResponse.options;
		if (target === level) hasMoreOptions = scopeOptionResponse.nextCursor !== null;
	}
	async function applyOrganizationSearch(): Promise<void> {
		appliedSearch = searchDraft.trim();
		impact = null; error = '';
		selected = { area: '', region: '', branch: '', service_area: '', workzone: '' };
		options = { area: [], region: [], branch: [], service_area: [], workzone: [] };
		try { await loadOrganizationScopeOptions('area'); if (level !== 'area') await loadOrganizationScopeOptions(level); }
		catch { error = 'Daftar wilayah gagal dimuat. Periksa pencarian lalu coba lagi.'; }
	}
	async function selectOrganizationLevel(value: OrganizationLevel): Promise<void> {
		level = value; impact = null; error = '';
		try { await loadOrganizationScopeOptions(value); }
		catch { error = 'Pilihan wilayah gagal dimuat.'; }
	}
	async function selectOrganizationParent(target: OrganizationLevel, value: string): Promise<void> {
		selected[target] = value;
		impact = null; error = '';
		const index = levels.findIndex((item) => item.id === target);
		for (const child of levels.slice(index + 1)) { selected[child.id] = ''; options[child.id] = []; }
		const child = levels[index + 1]?.id;
		if (child && levels.findIndex((item) => item.id === child) < levels.findIndex((item) => item.id === level)) {
			try { await loadOrganizationScopeOptions(child); } catch { error = 'Pilihan wilayah lanjutan gagal dimuat.'; }
		}
	}
	function isOrganizationParentSelectionComplete(): boolean {
		const parent = getParentOrganizationLevel(level);
		return parent === null || Boolean(selected[parent]);
	}
	async function loadOrganizationChildImpactPage(after: string | null, page: number): Promise<boolean> {
		if (!isOrganizationParentSelectionComplete()) { error = 'Pilih seluruh parent wilayah terlebih dahulu.'; return false; }
		busy = true; error = '';
		try {
			const params = new URLSearchParams({ level, limit: '50' });
			const parent = getParentOrganizationLevel(level);
			if (parent) params.set('parentId', selected[parent]);
			if (after) params.set('after', after);
			impact = await requestJson<OrganizationChildImpactPreview>(`/api/admin/organization/child-impact?${params}`);
			nextCursor = impact.nextCursor; currentPage = page;
			return true;
		} catch (cause) {
			error = cause instanceof Error && cause.message === 'http_403'
				? 'Akses ditolak. Sesi atau hak akses mungkin telah berubah.'
				: 'Pratinjau dampak gagal dimuat. Coba lagi.';
			return false;
		} finally { busy = false; }
	}
	async function previewOrganizationChildCreationImpact(): Promise<void> { cursorStack = [null]; await loadOrganizationChildImpactPage(null, 0); }
	async function loadNextOrganizationImpactPage(): Promise<void> {
		if (!nextCursor) return;
		if (await loadOrganizationChildImpactPage(nextCursor, currentPage + 1)) cursorStack = [...cursorStack, nextCursor];
	}
	async function loadPreviousOrganizationImpactPage(): Promise<void> {
		if (cursorStack.length <= 1) return;
		const cursors = cursorStack.slice(0, -1);
		if (await loadOrganizationChildImpactPage(cursors.at(-1) ?? null, Math.max(0, currentPage - 1))) cursorStack = cursors;
	}
	async function createOrganizationChild(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!impact || saving) return;
		saving = true; error = ''; successNotice = '';
		try {
			const csrfResponse = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
			if (!csrfResponse.ok) throw new Error('csrf');
			const csrfResponsePayload = await csrfResponse.json() as { csrfToken?: unknown };
			if (typeof csrfResponsePayload.csrfToken !== 'string') throw new Error('csrf');
			const parent = getParentOrganizationLevel(level);
			const response = await fetch('/api/admin/organization/children', {
				method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrfResponsePayload.csrfToken },
				body: JSON.stringify({ level, ...(parent ? { parentId: selected[parent] } : {}), code: unitCode, name: unitName,
					previewToken: impact.previewToken, currentPassword })
			});
			if (response.status === 409) throw new Error('impact_changed');
			if (response.status === 403) throw new Error('forbidden');
			if (!response.ok) throw new Error('create_failed');
			const childCreationResponse = await response.json() as { affectedUsers: number };
			successNotice = `Unit berhasil dibuat. ${childCreationResponse.affectedUsers} sesi user terdampak dicabut. Masuk kembali untuk melanjutkan administrasi.`;
			impact = null; unitCode = ''; unitName = ''; currentPassword = '';
			if (managedLevel === level) await changeManagedFilter();
		} catch (cause) {
			error = cause instanceof Error && cause.message === 'impact_changed'
				? 'Daftar user terdampak berubah atau pratinjau kedaluwarsa. Muat pratinjau baru sebelum menyimpan.'
				: cause instanceof Error && cause.message === 'forbidden'
					? 'Permintaan ditolak. Periksa ulang sesi, Origin, CSRF, dan password superadmin.'
					: 'Unit belum dapat dibuat. Periksa kode unik, data, dan koneksi lalu coba lagi.';
		} finally { saving = false; }
	}
	function getOrganizationLevelLabel(value: string): string { return levels.find((item) => item.id === value)?.label ?? value; }
	async function loadManagedOrganizationNodes(after: string | null, page: number): Promise<boolean> {
		managedLoading = true;
		try {
			const params = new URLSearchParams({ level: managedLevel, active: managedStatus, limit: '50' });
			if (managedSearch.trim()) params.set('search', managedSearch.trim());
			if (after) params.set('after', after);
			const result = await requestJson<{ nodes: ManagedOrganizationNode[]; nextCursor: string | null }>(`/api/admin/organization/manage-nodes?${params}`);
			managedNodes = result.nodes; managedCursor = result.nextCursor; managedPage = page;
			if (selectedNode && !result.nodes.some((node) => node.id === selectedNode?.id)) selectedNode = null;
			return true;
		} catch { error = 'Daftar organisasi gagal dimuat. Coba muat ulang atau periksa filter.'; return false; }
		finally { managedLoading = false; }
	}
	async function changeManagedFilter(): Promise<void> { managedCursorStack = [null]; managedPage = 0; selectedNode = null; await loadManagedOrganizationNodes(null, 0); }
	async function nextManagedPage(): Promise<void> { if (!managedCursor) return; const cursor = managedCursor; if (await loadManagedOrganizationNodes(cursor, managedPage + 1)) managedCursorStack = [...managedCursorStack, cursor]; }
	async function previousManagedPage(): Promise<void> { if (managedCursorStack.length < 2) return; const stack = managedCursorStack.slice(0, -1); if (await loadManagedOrganizationNodes(stack.at(-1) ?? null, Math.max(0, managedPage - 1))) managedCursorStack = stack; }
	function openNodeEditor(node: ManagedOrganizationNode): void { selectedNode = node; editedName = node.name; editPassword = ''; editingNode = true; error = ''; }
	async function saveNodeName(event: SubmitEvent): Promise<void> {
		event.preventDefault(); if (!selectedNode || editSaving || !editedName.trim() || !editPassword) return;
		editSaving = true; error = '';
		try {
			const csrf = await requestJson<{ csrfToken: string }>('/auth/csrf');
			const response = await fetch('/api/admin/organization/node', { method: 'PATCH', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken },
				body: JSON.stringify({ level: managedLevel, id: selectedNode.id, name: editedName, currentPassword: editPassword }) });
			if (!response.ok) throw new Error(response.status === 403 ? 'denied' : 'save');
			const result = await response.json() as { name: string };
			selectedNode = { ...selectedNode, name: result.name }; editingNode = false; editPassword = ''; successNotice = 'Nama unit berhasil diperbarui.';
			await loadManagedOrganizationNodes(managedCursorStack.at(-1) ?? null, managedPage);
		} catch (cause) { error = cause instanceof Error && cause.message === 'denied' ? 'Akses ditolak. Periksa sesi dan password superadmin.' : 'Perubahan belum tersimpan. Periksa nama dan koneksi lalu coba lagi.'; }
		finally { editSaving = false; }
	}
	async function toggleNodeActive(event: SubmitEvent): Promise<void> {
		event.preventDefault(); if (!activeToggleNode || activeToggleSaving || !activeTogglePassword) return;
		activeToggleSaving = true; activeToggleError = '';
		try {
			const csrf = await requestJson<{ csrfToken: string }>('/auth/csrf');
			const response = await fetch('/api/admin/organization/node/active', { method: 'PATCH', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken },
				body: JSON.stringify({ level: managedLevel, id: activeToggleNode.id, active: !activeToggleNode.active, currentPassword: activeTogglePassword }) });
			if (response.status === 409) {
				const payload = await response.json() as { error?: string };
				throw new Error(payload.error ?? 'conflict');
			}
			if (!response.ok) throw new Error(response.status === 403 ? 'denied' : 'save');
			const result = await response.json() as { active: boolean; affectedUsers: number; affectedNodes: number };
			activeToggleNode = null; activeTogglePassword = ''; managedStatus = result.active ? 'active' : 'inactive';
			successNotice = `${result.active ? 'Unit diaktifkan.' : `Unit dan ${Math.max(0, result.affectedNodes - 1)} turunannya dinonaktifkan.`} Akses ${result.affectedUsers} pengguna diperbarui; sesi superadmin Anda tetap aktif.`;
			await changeManagedFilter();
		} catch (cause) {
			const reason = cause instanceof Error ? cause.message : '';
			activeToggleError = reason === 'denied' ? 'Password atau akses superadmin tidak valid.'
				: reason === 'active_parent_required' ? 'Aktifkan parent terlebih dahulu sebelum mengaktifkan unit ini.'
				: 'Status unit belum berubah. Periksa koneksi dan coba lagi.';
		}
		finally { activeToggleSaving = false; }
	}
	async function permanentlyDeleteNode(event: SubmitEvent): Promise<void> {
		event.preventDefault(); if (!deletingNode || deleteSaving || !deletePassword) return;
		deleteSaving = true; deleteError = '';
		try {
			const csrf = await requestJson<{ csrfToken: string }>('/auth/csrf');
			const response = await fetch('/api/admin/organization/node', { method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken }, body: JSON.stringify({ level: managedLevel, id: deletingNode.id, currentPassword: deletePassword }) });
			if (response.status === 409) {
			const payload = await response.json() as { error?: string };
				throw new Error(payload.error ?? 'dependencies');
			}
			if (!response.ok) throw new Error(response.status === 403 ? 'denied' : 'failed');
			const result = await response.json() as { deletedCount: number };
			deletingNode = null; deletePassword = ''; successNotice = `${result.deletedCount} unit organisasi beserta turunannya dihapus permanen.`;
			await changeManagedFilter();
		} catch (cause) {
			const reason = cause instanceof Error ? cause.message : '';
			deleteError = reason === 'denied' ? 'Password atau akses superadmin tidak valid.'
				: reason === 'organization_node_has_children' ? 'Unit masih memiliki anak. Hapus dahulu seluruh anak yang sudah tidak memiliki referensi.'
				: reason === 'organization_node_has_scope_grants' ? 'Ada unit dalam pohon ini yang masih dipakai sebagai scope pengguna. Hapus grant tersebut lebih dahulu.'
				: reason === 'organization_node_has_tickets' ? 'Ada workzone dalam pohon ini yang masih direferensikan tiket; tiket tidak ikut dihapus.'
				: reason === 'organization_node_must_be_inactive' ? 'Nonaktifkan unit terlebih dahulu sebelum menghapus permanen.'
				: reason === 'organization_subtree_must_be_inactive' ? 'Pastikan unit ini dan seluruh turunannya sudah nonaktif terlebih dahulu.'
				: 'Unit masih memiliki referensi yang melindungi integritas data, atau penghapusan gagal.';
		} finally { deleteSaving = false; }
	}
</script>

<svelte:head>
	<title>Pengelolaan Organisasi · DOMPIS</title>
	<meta name="description" content="Pratinjau dampak cakupan user pada struktur organisasi DOMPIS." />
	<meta name="theme-color" content="#111820" />
</svelte:head>

<a class="skip-link" href="#main-content">Lewati ke konten utama</a>
<main id="main-content" class="shell min-h-screen bg-canvas text-ink">
	<section class="intro">
		<p class="eyebrow">ADMINISTRASI <span> / </span> STRUKTUR ORGANISASI</p>
		<div class="title-row"><div><h1>Pengelolaan Organisasi</h1><p>Kelola unit organisasi dan periksa dampaknya pada cakupan pengguna.</p></div><a class="back-link" href="/">← Beranda</a></div>
	</section>
	{#if loading}<section class="panel loading" aria-live="polite">Memeriksa sesi dan permission…</section>
	{:else if !allowed}<section class="panel denied" role="alert"><strong>Akses tidak tersedia</strong><p>{error || 'Halaman ini hanya tersedia untuk superadmin global.'}</p><a href="/">Kembali ke halaman utama</a></section>
	{:else}
		{#if error}<p class="notice" role="alert">{error}</p>{/if}
		{#if successNotice}<p class="success-notice" role="status">{successNotice} <a href="/">Kembali ke halaman masuk</a></p>{/if}
		<section class="panel manager" aria-labelledby="organization-list-title">
			<div class="manager-heading"><div><h2 id="organization-list-title">Struktur organisasi</h2><p>Cari, telusuri, dan ubah nama unit. Kode tetap untuk menjaga pencocokan tiket.</p></div><div class="manager-actions"><button class="primary add-unit-button" type="button" onclick={() => document.getElementById('create-unit')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>Tambah unit</button><a class="secondary link-button" href="/admin/organization/move">Pindah unit</a></div></div>
			<div class="manager-filters">
				<label class="field"><span>Tingkat</span><select value={managedLevel} onchange={(event) => { managedLevel = event.currentTarget.value as OrganizationLevel; void changeManagedFilter(); }}>{#each levels as item}<option value={item.id}>{item.label}</option>{/each}</select></label>
				<label class="field"><span>Status</span><select value={managedStatus} onchange={(event) => { managedStatus = event.currentTarget.value as 'all' | 'active' | 'inactive'; void changeManagedFilter(); }}><option value="active">Aktif</option><option value="inactive">Nonaktif</option><option value="all">Semua</option></select></label>
				<label class="field search-field"><span>Cari kode atau nama</span><div class="search-row"><input bind:value={managedSearch} maxlength="80" placeholder="Contoh: TEM atau Magelang" onkeydown={(event) => event.key === 'Enter' && changeManagedFilter()} /><button class="secondary" type="button" onclick={changeManagedFilter}>Cari</button></div></label>
			</div>
			<div class="managed-table-wrap"><table class="managed-table"><thead><tr><th>Unit</th><th>Parent</th><th>Status</th><th>Diperbarui</th><th><span class="sr-only">Aksi</span></th></tr></thead><tbody>
				{#if managedLoading}<tr><td colspan="5" class="empty-row">Memuat unit organisasi…</td></tr>
				{:else if managedNodes.length === 0}<tr><td colspan="5" class="empty-row">Tidak ada unit yang cocok. Ubah filter atau tambahkan unit.</td></tr>
				{:else}{#each managedNodes as node (node.id)}<tr class:selected-row={selectedNode?.id === node.id}>
					<td><button class="node-select" type="button" onclick={() => selectedNode = node}><strong>{node.name}</strong><small>{node.code}</small></button></td>
					<td>{node.parentName ? `${node.parentName} (${node.parentCode})` : '—'}</td><td><span class:inactive={!node.active} class="status-pill">{node.active ? 'Aktif' : 'Nonaktif'}</span></td>
					<td>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(node.updatedAt))}</td><td><div class="row-actions"><button class="secondary action-button" type="button" onclick={() => openNodeEditor(node)}>Edit</button><button class:warning={!node.active} class="secondary action-button" type="button" onclick={() => { activeToggleNode = node; activeTogglePassword = ''; activeToggleError = ''; }}>{node.active ? 'Nonaktifkan' : 'Aktifkan'}</button>{#if !node.active}<button class="secondary action-button delete-action" type="button" onclick={() => { deletingNode = node; deletePassword = ''; deleteError = ''; }}>Hapus permanen</button>{/if}</div></td>
				</tr>{/each}{/if}
			</tbody></table></div>
			<div class="managed-pagination"><span>Halaman {managedPage + 1} · {managedNodes.length} unit</span><div><button class="secondary" type="button" disabled={managedPage === 0 || managedLoading} onclick={previousManagedPage}>Sebelumnya</button><button class="secondary" type="button" disabled={!managedCursor || managedLoading} onclick={nextManagedPage}>Berikutnya</button></div></div>
			{#if selectedNode}<div class="node-detail"><div><span>{getOrganizationLevelLabel(managedLevel)} · {selectedNode.active ? 'Aktif' : 'Nonaktif'}</span><h3>{selectedNode.name}</h3><p>Kode <strong>{selectedNode.code}</strong>{selectedNode.parentName ? ` · Parent ${selectedNode.parentName} (${selectedNode.parentCode})` : ''}</p><small>ID {selectedNode.id}</small></div><button class="secondary" type="button" onclick={() => selectedNode && openNodeEditor(selectedNode)}>Ubah nama</button></div>{/if}
		</section>
		{#if editingNode && selectedNode}<div class="dialog-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) editingNode = false; }}><div class="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-node-title" tabindex="-1"><button class="close-dialog" type="button" aria-label="Tutup" onclick={() => editingNode = false}>×</button><h2 id="edit-node-title">Ubah {getOrganizationLevelLabel(managedLevel)}</h2><p>Kode <strong>{selectedNode.code}</strong> tidak dapat diubah karena dipakai untuk pencocokan data NOSSA.</p><form onsubmit={saveNodeName}><label class="field"><span>Nama unit</span><input bind:value={editedName} maxlength="120" required /></label><label class="field"><span>Password superadmin untuk konfirmasi</span><input bind:value={editPassword} type="password" autocomplete="current-password" required /></label><div class="dialog-actions"><button class="secondary" type="button" onclick={() => editingNode = false}>Batal</button><button class="primary" type="submit" disabled={editSaving || !editedName.trim() || !editPassword}>{editSaving ? 'Menyimpan…' : 'Simpan nama'}</button></div></form></div></div>{/if}
		{#if activeToggleNode}<div class="dialog-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) activeToggleNode = null; }}><div class="edit-dialog" role="dialog" aria-modal="true" aria-labelledby="toggle-node-title" tabindex="-1"><button class="close-dialog" type="button" aria-label="Tutup" onclick={() => activeToggleNode = null}>×</button><h2 id="toggle-node-title">{activeToggleNode.active ? 'Nonaktifkan unit dan seluruh turunannya' : 'Aktifkan unit'}</h2><p><strong>{activeToggleNode.name} ({activeToggleNode.code})</strong></p><p>{activeToggleNode.active ? 'Semua unit di bawahnya sampai Workzone juga akan dinonaktifkan. Data tiket dan scope tetap disimpan. Pengguna dengan cakupan terdampak akan diminta masuk kembali.' : 'Hanya unit ini yang diaktifkan. Unit anak yang nonaktif tetap nonaktif; parent harus aktif terlebih dahulu.'}</p>{#if activeToggleError}<p class="delete-error" role="alert">{activeToggleError}</p>{/if}<form onsubmit={toggleNodeActive}><label class="field"><span>Password superadmin untuk konfirmasi</span><input bind:value={activeTogglePassword} type="password" autocomplete="current-password" required /></label><div class="dialog-actions"><button class="secondary" type="button" onclick={() => activeToggleNode = null}>Batal</button><button class="primary" type="submit" disabled={activeToggleSaving || !activeTogglePassword}>{activeToggleSaving ? 'Menyimpan…' : activeToggleNode.active ? 'Nonaktifkan semua turunan' : 'Aktifkan unit'}</button></div></form></div></div>{/if}
		{#if deletingNode}<div class="dialog-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) deletingNode = null; }}><div class="edit-dialog delete-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-node-title" tabindex="-1"><button class="close-dialog" type="button" aria-label="Tutup" onclick={() => deletingNode = null}>×</button><h2 id="delete-node-title">Hapus unit dan seluruh turunannya?</h2><p><strong>{deletingNode.name} ({deletingNode.code})</strong> dan semua unit di bawahnya sampai Workzone akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.</p><p>Semua unit dalam pohon harus nonaktif dan tidak boleh memiliki grant scope atau tiket. Tiket dan grant tidak ikut dihapus.</p>{#if deleteError}<p class="delete-error" role="alert">{deleteError}</p>{/if}<form onsubmit={permanentlyDeleteNode}><label class="field"><span>Password superadmin</span><input bind:value={deletePassword} type="password" autocomplete="current-password" required /></label><div class="dialog-actions"><button class="secondary" type="button" onclick={() => deletingNode = null}>Batal</button><button class="primary danger-button" type="submit" disabled={deleteSaving || !deletePassword}>{deleteSaving ? 'Menghapus…' : 'Hapus permanen'}</button></div></form></div></div>{/if}
		<div id="create-unit" class="layout">
			<section class="panel controls" aria-labelledby="previewOrganizationChildCreationImpact-title">
				<div class="panel-heading"><span class="step">01</span><div><h2 id="previewOrganizationChildCreationImpact-title">Atur konteks pratinjau</h2><p>Semua pilihan hanya membaca data.</p></div></div>
			<label class="field"><span>Cari wilayah</span><div class="search-row"><input bind:value={searchDraft} maxlength="80" placeholder="Kode atau nama wilayah" onkeydown={(event) => event.key === 'Enter' && applyOrganizationSearch()} /><button type="button" class="secondary" onclick={applyOrganizationSearch}>Terapkan</button></div></label>
			<p class="hint">Pencarian menyaring pilihan pada setiap tingkat. Daftar dibatasi 50 item; gunakan pencarian bila unit tidak terlihat.</p>
			<label class="field"><span>Unit yang akan dibuat</span><select value={level} onchange={(event) => selectOrganizationLevel(event.currentTarget.value as OrganizationLevel)}>{#each levels as item}<option value={item.id}>{item.label}</option>{/each}</select></label>
			{#each ancestors.slice(0, levels.findIndex((item) => item.id === level)) as parent}
				<label class="field"><span>{getOrganizationLevelLabel(parent)} parent</span><select value={selected[parent]} onchange={(event) => selectOrganizationParent(parent, event.currentTarget.value)}><option value="">Pilih {getOrganizationLevelLabel(parent).toLowerCase()}</option>{#each options[parent] as option}<option value={option.id}>{option.code} · {option.name}</option>{/each}</select></label>
			{/each}
			{#if hasMoreOptions}<p class="hint">Masih ada pilihan lain di luar 50 hasil pertama. Tambahkan kata kunci pencarian.</p>{/if}
			<div class="read-only-note"><span aria-hidden="true">i</span><p><strong>Pratinjau saja.</strong> Belum ada perubahan hierarchy atau scope yang disimpan.</p></div>
			<button class="primary" type="button" disabled={!isOrganizationParentSelectionComplete() || busy} onclick={previewOrganizationChildCreationImpact}>{busy ? 'Memuat pratinjau…' : 'Lihat user terdampak'}</button>
			</section>
			<section class="panel results" aria-labelledby="impact-title" aria-live="polite">
				<div class="panel-heading"><span class="step">02</span><div><h2 id="impact-title">Dampak cakupan user</h2><p>Snapshot user aktif yang grant-nya mencakup calon unit.</p></div></div>
				{#if !impact}<div class="empty"><span class="empty-icon">↗</span><strong>Belum ada pratinjau</strong><p>Tentukan level dan parent, lalu pilih “Lihat user terdampak”.</p></div>
				{:else}
					<div class="context"><span>CALON UNIT</span><strong>{getOrganizationLevelLabel(impact.childLevel)}</strong><p>{impact.parent ? `${getOrganizationLevelLabel(impact.parent.level)} · ${impact.parent.code} — ${impact.parent.name}` : 'Unit root baru; hanya global scope yang berlaku.'}</p></div>
					<div class="metrics"><article><span>USER TERDAMPAK</span><strong>{impact.summary.total}</strong></article><article><span>GLOBAL</span><strong>{impact.summary.global}</strong></article><article><span>INHERIT SCOPE</span><strong>{impact.summary.inheritedScope}</strong></article></div>
					<div class="table-wrap"><table><thead><tr><th>User</th><th>Role</th><th>Akses melalui</th></tr></thead><tbody>
						{#each impact.users as user (user.id)}<tr><td><strong>{user.displayName}</strong><small>@{user.username}</small></td><td><span class="role">{user.roleCode}</span></td><td>{user.accessMode === 'global' ? 'Cakupan global' : user.scopeLevels.map(getOrganizationLevelLabel).join(', ')}</td></tr>
						{:else}<tr><td colspan="3" class="no-users">Tidak ada user aktif dengan grant yang mencakup parent ini.</td></tr>{/each}
					</tbody></table></div>
					<div class="pagination"><span>Halaman {currentPage + 1} · {impact.users.length} user ditampilkan pada halaman ini</span><div><button class="secondary" type="button" disabled={currentPage === 0 || busy} onclick={loadPreviousOrganizationImpactPage}>Sebelumnya</button><button class="secondary" type="button" disabled={!nextCursor || busy} onclick={loadNextOrganizationImpactPage}>Berikutnya</button></div></div>
					<form class="create-form" onsubmit={createOrganizationChild}>
						<div><p class="eyebrow">KONFIRMASI MUTASI</p><h3>Buat {getOrganizationLevelLabel(level)}</h3><p>Pratinjau berlaku lima menit. User yang terdampak akan diminta masuk kembali.</p></div>
						<div class="create-fields"><label class="field"><span>Kode unit</span><input bind:value={unitCode} maxlength="80" required autocomplete="off" /></label><label class="field"><span>Nama unit</span><input bind:value={unitName} maxlength="120" required autocomplete="off" /></label><label class="field"><span>Password superadmin untuk konfirmasi</span><input bind:value={currentPassword} type="password" maxlength="1024" required autocomplete="current-password" /></label></div>
						<button class="primary" type="submit" disabled={saving || !unitCode.trim() || !unitName.trim() || !currentPassword}>{saving ? 'Menyimpan…' : 'Konfirmasi dan buat unit'}</button>
					</form>
				{/if}
			</section>
		</div>
	{/if}
</main>

<style>
	:global(*){box-sizing:border-box} :global(body){margin:0;background:var(--canvas);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
	.skip-link{position:absolute;left:-9999px;top:1rem;background:var(--surface);padding:.75rem;z-index:5}.skip-link:focus{left:1rem}.shell{max-width:1440px;margin:auto;padding:0 48px 56px}.intro{padding:34px 0 27px}.eyebrow{font-size:11px;letter-spacing:.15em;font-weight:700;color:var(--muted)}.eyebrow span{color:var(--accent);padding:0 7px}.title-row{display:flex;align-items:flex-end;justify-content:space-between;gap:24px}.title-row h1{font-size:clamp(28px,3vw,38px);letter-spacing:-.04em;margin:12px 0 8px}.title-row p,.panel-heading p{margin:0;color:var(--muted);font-size:14px}.layout{display:grid;grid-template-columns:minmax(310px,390px) minmax(0,1fr);gap:22px;align-items:start}.panel{background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-surface-large);box-shadow:var(--shadow)}.controls,.results{padding:24px}.panel-heading{display:flex;gap:13px;align-items:flex-start;margin-bottom:24px}.step{display:grid;place-items:center;border-radius: var(--radius-surface);width:31px;height:31px;background:color-mix(in srgb,var(--accent) 17%,var(--surface));color:#db586d;font:700 11px ui-monospace,monospace;flex:none}.panel-heading h2{font-size:17px;letter-spacing:-.02em;margin:2px 0 5px}.panel-heading p{font-size:12px;line-height:1.5}.field{display:grid;gap:8px;margin:0 0 16px}.field>span{font-size:12px;font-weight:650}.field input,.field select{width:100%;min-height:42px;background:var(--canvas);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:0 11px;font:inherit;font-size:13px}.field input:focus,.field select:focus,button:focus-visible,a:focus-visible{outline:2px solid #d7465e;outline-offset:2px}.search-row{display:flex;gap:8px}.search-row input{min-width:0}.secondary,.primary{border-radius:8px;padding:10px 13px;border:1px solid var(--line);font:600 12px inherit;cursor:pointer;white-space:nowrap}.secondary{color:var(--ink);background:var(--soft)}.primary{width:100%;margin-top:14px;color:white;background:var(--accent);border-color:var(--accent);font-size:13px;padding:13px}.primary:hover:not(:disabled){background:var(--accent-strong)}button:disabled{opacity:.45;cursor:not-allowed}.hint{font-size:11px;color:var(--muted);line-height:1.5;margin:-7px 0 18px}.read-only-note{display:flex;gap:10px;padding:12px;background:var(--soft);border-radius: var(--radius-surface);margin-top:22px}.read-only-note>span{display:grid;place-items:center;width:19px;height:19px;border:1px solid var(--muted);border-radius:50%;font-size:12px;flex:none}.read-only-note p{font-size:11px;color:var(--muted);line-height:1.5;margin:0}.read-only-note strong{color:var(--ink)}.empty{min-height:310px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:var(--muted)}.empty-icon{display:grid;place-items:center;width:52px;height:52px;border-radius:16px;background:var(--soft);color:#db586d;font-size:23px;margin-bottom:15px}.empty strong{color:var(--ink);font-size:14px}.empty p{max-width:330px;font-size:12px;line-height:1.6}.context{padding:14px 16px;border:1px solid var(--line);background:var(--soft);border-radius: var(--radius-surface)}.context span,.metrics article span{font-size:9px;letter-spacing:.12em;color:var(--muted);font-weight:700}.context strong{display:block;margin:6px 0 3px;font-size:14px}.context p{color:var(--muted);font-size:12px;margin:0;line-height:1.5}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:17px 0}.metrics article{padding:14px;background:var(--canvas);border:1px solid var(--line);border-radius: var(--radius-surface)}.metrics article strong{display:block;font-size:25px;letter-spacing:-.04em;margin-top:8px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;text-align:left}th{padding:10px 12px;color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.08em;border-bottom:1px solid var(--line)}td{padding:13px 12px;border-bottom:1px solid var(--line);font-size:12px;vertical-align:top}td strong,td small{display:block}td small{color:var(--muted);font-size:10px;margin-top:4px}.role{display:inline-block;border:1px solid var(--line);border-radius:30px;padding:4px 8px;font-size:10px;color:var(--muted)}.no-users{text-align:center;color:var(--muted);padding:28px}.pagination{display:flex;align-items:center;justify-content:space-between;gap:15px;margin-top:14px;color:var(--muted);font-size:11px}.pagination>div{display:flex;gap:7px}.notice,.denied{padding:17px 20px;margin:0 0 18px;border:1px solid color-mix(in srgb,var(--accent) 55%,var(--line));border-radius: var(--radius-surface-large);color:var(--ink);background:var(--surface)}.denied p{color:var(--muted)}.denied a{color:#db586d}.loading{padding:28px;color:var(--muted)}
	.create-form{margin-top:25px;padding:19px;background:var(--canvas);border:1px solid var(--line);border-radius: var(--radius-surface-large)}.create-form h3{font-size:15px;margin:3px 0 5px}.create-form>div:first-child>p:last-child{font-size:11px;color:var(--muted);margin:0 0 16px}.create-fields{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}.create-fields .field:last-child{grid-column:1/-1}.success-notice{padding:17px 20px;margin:0 0 18px;border:1px solid #2b8b63;border-radius: var(--radius-surface-large);color:var(--ink);background:var(--surface);font-size:13px}.success-notice a{display:inline-block;margin-left:8px;color:#69d1a2;font-weight:650}
	.manager{padding:24px;margin-bottom:22px}.manager-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:20px}.manager-heading h2{font-size:20px;letter-spacing:-.03em;margin:0 0 6px}.manager-heading p{font-size:12px;color:var(--muted);margin:0;line-height:1.5}.manager-actions{display:flex;align-items:center;gap:8px}.manager-actions .add-unit-button{width:auto;margin:0;padding:10px 13px}.link-button{display:inline-flex;align-items:center;text-decoration:none}.manager-filters{display:grid;grid-template-columns:minmax(150px,.7fr) minmax(140px,.6fr) minmax(280px,1.5fr);gap:12px;align-items:end}.manager-filters .field{margin-bottom:10px}.managed-table-wrap{overflow:auto;border:1px solid var(--line);border-radius: var(--radius-surface)}.managed-table{min-width:780px}.managed-table th{background:var(--soft);position:sticky;top:0}.managed-table td{vertical-align:middle}.managed-table tr.selected-row{background:color-mix(in srgb,var(--accent) 7%,var(--surface))}.node-select{display:grid;gap:4px;background:none;border:0;text-align:left;color:var(--ink);padding:0;cursor:pointer}.node-select strong{font-size:12px}.node-select small{color:var(--muted);font-size:10px}.status-pill{display:inline-block;padding:4px 9px;border-radius:999px;background:#e4f5ed;color:#18734e;font-size:10px;font-weight:700}.status-pill.inactive{background:#f3e8e8;color:#934751}.row-actions{display:flex;gap:6px}.action-button{padding:7px 9px}.action-button.warning{color:var(--status-open);border-color:color-mix(in srgb,var(--status-open) 55%,var(--line));background:color-mix(in srgb,var(--status-open) 10%,var(--soft))}.action-button.warning:hover:not(:disabled){background:color-mix(in srgb,var(--status-open) 18%,var(--soft))}.delete-action{color:var(--danger-text);border-color:color-mix(in srgb,var(--danger-text) 58%,var(--line));background:color-mix(in srgb,var(--danger-text) 10%,var(--soft))}.delete-action:hover:not(:disabled){background:color-mix(in srgb,var(--danger-text) 18%,var(--soft))}.danger-button{background:#ad3340;border-color:#ad3340}.danger-button:hover:not(:disabled){background:#8d2632}.delete-error{padding:10px 12px;border:1px solid #d9a5aa;border-radius: var(--radius-surface);background:color-mix(in srgb,#ad3340 8%,var(--surface));color:#a13c48!important;font-size:12px}.empty-row{text-align:center;color:var(--muted);padding:28px}.managed-pagination{display:flex;justify-content:space-between;align-items:center;gap:14px;padding-top:14px;color:var(--muted);font-size:11px}.managed-pagination>div{display:flex;gap:8px}.node-detail{display:flex;align-items:center;justify-content:space-between;gap:18px;margin-top:16px;padding:15px 17px;border:1px solid var(--line);background:var(--soft);border-radius: var(--radius-surface)}.node-detail>div>span{color:var(--muted);font-size:10px}.node-detail h3{margin:5px 0;font-size:17px}.node-detail p{margin:0 0 5px;font-size:11px;color:var(--muted)}.node-detail small{font-size:10px;color:var(--muted)}.dialog-backdrop{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:20px;background:rgb(5 12 18 / 58%)}.edit-dialog{position:relative;width:min(100%,480px);max-height:min(90vh,720px);overflow:auto;padding:28px;background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-dialog);box-shadow:0 24px 80px rgb(0 0 0 / 30%)}.edit-dialog h2{margin:0 32px 8px 0;font-size:22px;letter-spacing:-.03em}.edit-dialog>p{font-size:12px;line-height:1.6;color:var(--muted)}.close-dialog{position:absolute;right:16px;top:13px;width:34px;height:34px;border:1px solid var(--line);border-radius:8px;background:var(--soft);color:var(--ink);font-size:23px;cursor:pointer}.dialog-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}.dialog-actions .primary{width:auto;margin:0}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
	@media(max-width:900px){.shell{padding:0 24px 36px}.layout{grid-template-columns:1fr}.controls{order:0}.results{order:1}}
	@media(max-width:600px){.shell{padding:0 16px 28px}.title-row{align-items:flex-start}.title-row p{line-height:1.5}.controls,.results,.manager{padding:17px}.metrics{gap:6px}.metrics article{padding:10px}.metrics article span{font-size:8px}.metrics article strong{font-size:21px}.pagination{align-items:flex-start;flex-direction:column}.pagination>div{width:100%}.pagination button{flex:1}.create-fields{grid-template-columns:1fr}.manager-heading{align-items:flex-start}.manager-heading .link-button{font-size:10px;padding:8px}.manager-filters{grid-template-columns:1fr 1fr;gap:6px 10px}.manager-filters .search-field{grid-column:1/-1}.managed-pagination{align-items:flex-start;flex-direction:column}.managed-pagination>div{width:100%}.managed-pagination button{flex:1}.node-detail{align-items:flex-start;flex-direction:column}.edit-dialog{padding:23px 18px}}
</style>

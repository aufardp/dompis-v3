<script lang="ts">
	import { onMount } from 'svelte';
	import { buildUserListSearchParams } from '../../../lib/components/admin/user-management';

	type RoleCode = 'superadmin' | 'team_leader' | 'helpdesk' | 'teknisi' | 'senior_leader' | 'officer';
	type ScopeLevel = 'area' | 'region' | 'branch' | 'service_area' | 'workzone';
	type ScopeGrant = { level: ScopeLevel; targetId: string; label: string };
	type UserRow = {
		id: string; username: string; displayName: string; roleCode: RoleCode; active: boolean;
		globalScope: boolean; scopeVersion: number; createdAt: string;
	};
	type ScopeRecord = {
		id: string; areaId: string | null; areaCode: string | null; areaName: string | null;
		regionId: string | null; regionCode: string | null; regionName: string | null;
		branchId: string | null; branchCode: string | null; branchName: string | null;
		serviceAreaId: string | null; serviceAreaCode: string | null; serviceAreaName: string | null;
		workzoneId: string | null; workzoneCode: string | null; workzoneName: string | null;
	};
	type UserDetail = UserRow & { scopes: ScopeRecord[] };
	type Option = { id: string; code: string; name: string; grantable?: boolean; pathLabel?: string };
	type ScopeOptionPage = { options: Option[]; nextCursor: string | null };
	type ApiFailureBody = { error?: unknown };

	const roles: { code: RoleCode; label: string }[] = [
		{ code: 'superadmin', label: 'Superadmin' },
		{ code: 'team_leader', label: 'Team Leader' },
		{ code: 'helpdesk', label: 'Helpdesk' },
		{ code: 'teknisi', label: 'Teknisi' },
		{ code: 'senior_leader', label: 'Senior Leader' },
		{ code: 'officer', label: 'Officer' }
	];
	const levels: { code: ScopeLevel; label: string }[] = [
		{ code: 'area', label: 'Area' },
		{ code: 'region', label: 'Region' },
		{ code: 'branch', label: 'Branch' },
		{ code: 'service_area', label: 'Service Area' },
		{ code: 'workzone', label: 'Workzone' }
	];
	const levelDepth: Record<ScopeLevel, number> = { area: 0, region: 1, branch: 2, service_area: 3, workzone: 4 };

	let users = $state<UserRow[]>([]);
	let selectedUser = $state<UserDetail | null>(null);
	let selectedUserId = $state('');
	let userSearch = $state('');
	let appliedUserSearch = $state('');
	let nextCursor = $state<string | null>(null);
	let previousCursors = $state<(string | null)[]>([null]);
	let currentCursor = $state<string | null>(null);
	let listLoading = $state(false);
	let pageLoading = $state(true);
	let mutationLoading = $state(false);
	let currentPassword = $state('');
	let currentUserId = $state('');
	let canManage = $state(false);
	let hasGlobalScope = $state(false);
	let theme = $state<'light' | 'dark'>('dark');
	let notice = $state('');
	let noticeKind = $state<'success' | 'error' | 'info'>('info');
	let showCreate = $state(false);
	let showDeactivateConfirm = $state(false);
	let createUsername = $state('');
	let createDisplayName = $state('');
	let createRole = $state<RoleCode>('officer');
	let createPassword = $state('');
	let createPasswordConfirm = $state('');
	let createGlobalPassword = $state('');
	let createScopes = $state<ScopeGrant[]>([]);
	let editScopes = $state<ScopeGrant[]>([]);
	let editUsername = $state('');
	let editDisplayName = $state('');
	let editRole = $state<RoleCode>('officer');
	let createGlobal = $state(false);
	let editGlobal = $state(false);
	let grantLevel = $state<ScopeLevel>('area');
	let scopeSearch = $state('');
	let areas = $state<Option[]>([]);
	let regions = $state<Option[]>([]);
	let branches = $state<Option[]>([]);
	let serviceAreas = $state<Option[]>([]);
	let workzones = $state<Option[]>([]);
	let workzoneNextCursor = $state<string | null>(null);
	let areaId = $state('');
	let regionId = $state('');
	let branchId = $state('');
	let serviceAreaId = $state('');
	let workzoneId = $state('');

	onMount(() => {
		let storedTheme: string | null = null;
		try { storedTheme = window.localStorage.getItem('dompis-theme'); } catch { /* Storage can be disabled. */ }
		const systemLight = window.matchMedia('(prefers-color-scheme: light)').matches;
		applyTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : systemLight ? 'light' : 'dark');
		void initialize();
	});

	function applyTheme(value: 'light' | 'dark'): void {
		theme = value;
		document.documentElement.dataset.theme = value;
		const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (color) color.content = value === 'light' ? '#F3F5F7' : '#111820';
	}

	async function readApiError(response: Response): Promise<string> {
		try {
			const payload = await response.json() as ApiFailureBody;
			return typeof payload.error === 'string' ? payload.error : `http_${response.status}`;
		} catch { return `http_${response.status}`; }
	}

	async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
		const response = await fetch(url, { ...init, credentials: 'same-origin', cache: 'no-store' });
		if (!response.ok) throw new Error(await readApiError(response));
		return await response.json() as T;
	}

	async function csrfToken(): Promise<string> {
		const payload = await request<{ csrfToken?: unknown }>('/auth/csrf');
		if (typeof payload.csrfToken !== 'string' || payload.csrfToken.length !== 43) throw new Error('csrf_unavailable');
		return payload.csrfToken;
	}

	async function initialize(): Promise<void> {
		pageLoading = true;
		try {
			const session = await request<{ userId: string; username: string; displayName: string; globalScope: boolean; permissions: string[] }>('/auth/me');
			currentUserId = session.userId;
			canManage = session.permissions.includes('users.manage') && session.permissions.includes('users.read');
			hasGlobalScope = session.globalScope;
			if (!canManage || !hasGlobalScope) {
				noticeKind = 'error';
				notice = 'Akses User Management memerlukan permission superadmin dan cakupan global.';
				return;
			}
			await Promise.all([loadUsers(null), loadScopeOptions('area')]);
		} catch (error: unknown) {
			noticeKind = 'error';
			notice = error instanceof Error && error.message === 'unauthenticated'
				? 'Sesi berakhir. Masuk kembali untuk melanjutkan.'
				: 'Data User Management belum dapat dimuat. Coba muat ulang halaman.';
		} finally { pageLoading = false; }
	}

	async function loadUsers(after: string | null, search = appliedUserSearch): Promise<boolean> {
		listLoading = true;
		try {
			const params = buildUserListSearchParams(search, after);
			const page = await request<{ users: UserRow[]; nextCursor: string | null }>(`/api/admin/users?${params}`);
			users = page.users;
			nextCursor = page.nextCursor;
			currentCursor = after;
			return true;
		} catch {
			noticeKind = 'error';
			notice = 'Daftar pengguna gagal dimuat. Periksa koneksi lalu coba lagi.';
			return false;
		} finally { listLoading = false; }
	}

	async function loadNextUsers(): Promise<void> {
		if (!nextCursor || listLoading) return;
		const cursor = nextCursor;
		if (await loadUsers(cursor)) previousCursors = [...previousCursors, cursor];
	}

	async function loadPreviousUsers(): Promise<void> {
		if (previousCursors.length <= 1 || listLoading) return;
		const history = previousCursors.slice(0, -1);
		if (await loadUsers(history.at(-1) ?? null)) previousCursors = history;
	}

	async function searchUsers(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await applyUserSearch();
	}

	async function applyUserSearch(): Promise<void> {
		if (listLoading) return;
		appliedUserSearch = userSearch.trim();
		previousCursors = [null];
		selectedUserId = '';
		selectedUser = null;
		editScopes = [];
		editGlobal = false;
		currentPassword = '';
		showDeactivateConfirm = false;
		await loadUsers(null);
	}

	async function selectUser(user: UserRow): Promise<void> {
		selectedUserId = user.id;
		selectedUser = null;
		try {
			selectedUser = await request<UserDetail>(`/api/admin/users/${user.id}`);
			editGlobal = selectedUser.globalScope;
			editScopes = selectedUser.scopes.map(toScopeGrant);
			editUsername = selectedUser.username;
			editDisplayName = selectedUser.displayName;
			editRole = selectedUser.roleCode;
			currentPassword = '';
			showDeactivateConfirm = false;
		} catch {
			noticeKind = 'error';
			notice = 'Rincian pengguna gagal dimuat.';
		}
	}

	function toScopeGrant(scope: ScopeRecord): ScopeGrant {
		const candidates: { level: ScopeLevel; id: string | null; code: string | null; name: string | null }[] = [
			{ level: 'area', id: scope.areaId, code: scope.areaCode, name: scope.areaName },
			{ level: 'region', id: scope.regionId, code: scope.regionCode, name: scope.regionName },
			{ level: 'branch', id: scope.branchId, code: scope.branchCode, name: scope.branchName },
			{ level: 'service_area', id: scope.serviceAreaId, code: scope.serviceAreaCode, name: scope.serviceAreaName },
			{ level: 'workzone', id: scope.workzoneId, code: scope.workzoneCode, name: scope.workzoneName }
		];
		const foundIndex = candidates.findIndex((candidate) => candidate.id !== null);
		const found = candidates[foundIndex];
		if (!found?.id) throw new Error('invalid_scope_response');
		const label = candidates.slice(0, foundIndex + 1).filter((candidate) => candidate.id !== null)
			.map((candidate) => `${levels.find((item) => item.code === candidate.level)?.label ?? candidate.level}: ${candidate.name ?? ''}`.trim())
			.join(' / ');
		return { level: found.level, targetId: found.id, label };
	}

	function scopeCoverage(level: ScopeLevel): string {
		const descriptions: Record<ScopeLevel, string> = {
			area: 'Seluruh Region, Branch, Service Area, dan Workzone di bawah Area ini.',
			region: 'Seluruh Branch, Service Area, dan Workzone di bawah Region ini.',
			branch: 'Seluruh Service Area dan Workzone di bawah Branch ini.',
			service_area: 'Seluruh Workzone di bawah Service Area ini.',
			workzone: 'Hanya Workzone yang dipilih.'
		};
		return descriptions[level];
	}

	function resetDescendants(from: ScopeLevel): void {
		if (levelDepth[from] <= 0) { regionId = ''; regions = []; }
		if (levelDepth[from] <= 1) { branchId = ''; branches = []; }
		if (levelDepth[from] <= 2) { serviceAreaId = ''; serviceAreas = []; }
		if (levelDepth[from] <= 3) { workzoneId = ''; workzones = []; }
	}

	async function loadScopeOptions(level: ScopeLevel, parentId?: string, after?: string, append = false): Promise<Option[]> {
		const params = new URLSearchParams({ level, limit: '50' });
		if (parentId) params.set('parentId', parentId);
		if (scopeSearch.trim()) params.set('search', scopeSearch.trim());
		if (after) params.set('after', after);
		const page = await request<ScopeOptionPage>(`/api/admin/scope-options?${params}`);
		if (level === 'area') areas = page.options;
		if (level === 'region') regions = page.options;
		if (level === 'branch') branches = page.options;
		if (level === 'service_area') serviceAreas = page.options;
		if (level === 'workzone') {
			workzones = append ? [...workzones, ...page.options] : page.options;
			workzoneNextCursor = page.nextCursor;
		}
		return page.options;
	}

	async function onAreaChange(value: string): Promise<void> {
		areaId = value;
		resetDescendants('area');
		if (value && levelDepth[grantLevel] >= 1) await loadScopeOptions('region', value);
	}

	async function onRegionChange(value: string): Promise<void> {
		regionId = value;
		resetDescendants('region');
		if (value && levelDepth[grantLevel] >= 2) await loadScopeOptions('branch', value);
	}

	async function onBranchChange(value: string): Promise<void> {
		branchId = value;
		resetDescendants('branch');
		if (value && levelDepth[grantLevel] >= 3) await loadScopeOptions('service_area', value);
	}

	async function onServiceAreaChange(value: string): Promise<void> {
		serviceAreaId = value;
		resetDescendants('service_area');
	}

	async function onGrantLevelChange(value: ScopeLevel): Promise<void> {
		grantLevel = value;
		resetDescendants('area');
		workzoneNextCursor = null;
		if (value === 'workzone') {
			workzoneId = '';
			workzones = [];
			if (scopeSearch.trim()) await loadScopeOptions('workzone');
			return;
		}
		if (levelDepth[value] >= 1 && areaId) await loadScopeOptions('region', areaId);
		if (levelDepth[value] >= 2 && regionId) await loadScopeOptions('branch', regionId);
		if (levelDepth[value] >= 3 && branchId) await loadScopeOptions('service_area', branchId);
	}

	async function refreshScopeOptions(): Promise<void> {
		if (grantLevel === 'workzone') {
			workzoneId = '';
			workzoneNextCursor = null;
			if (!scopeSearch.trim()) { workzones = []; return; }
			await loadScopeOptions('workzone');
			return;
		}
		await loadScopeOptions('area');
		if (levelDepth[grantLevel] >= 1 && areaId) await loadScopeOptions('region', areaId);
		if (levelDepth[grantLevel] >= 2 && regionId) await loadScopeOptions('branch', regionId);
		if (levelDepth[grantLevel] >= 3 && branchId) await loadScopeOptions('service_area', branchId);
	}

	async function loadMoreWorkzoneOptions(): Promise<void> {
		if (!workzoneNextCursor) return;
		await loadScopeOptions('workzone', undefined, workzoneNextCursor, true);
	}

	function selectedGrant(): ScopeGrant | null {
		const byLevel: Record<ScopeLevel, { id: string; option: Option | undefined }> = {
			area: { id: areaId, option: areas.find((item) => item.id === areaId) },
			region: { id: regionId, option: regions.find((item) => item.id === regionId) },
			branch: { id: branchId, option: branches.find((item) => item.id === branchId) },
			service_area: { id: serviceAreaId, option: serviceAreas.find((item) => item.id === serviceAreaId) },
			workzone: { id: workzoneId, option: workzones.find((item) => item.id === workzoneId) }
		};
		const selected = byLevel[grantLevel];
		if (!selected.id || !selected.option || selected.option.grantable === false) return null;
		const path = [
			areas.find((item) => item.id === areaId),
			...(levelDepth[grantLevel] >= 1 ? [regions.find((item) => item.id === regionId)] : []),
			...(levelDepth[grantLevel] >= 2 ? [branches.find((item) => item.id === branchId)] : []),
			...(levelDepth[grantLevel] >= 3 ? [serviceAreas.find((item) => item.id === serviceAreaId)] : [])
		].filter((item): item is Option => item !== undefined);
		const parentLabel = path.map((item) => item.name).join(' / ');
		const hierarchyLabel = selected.option.pathLabel ? ` / ${selected.option.pathLabel}` : '';
		const label = grantLevel === 'workzone'
			? `${selected.option.name}${hierarchyLabel}`
			: parentLabel && grantLevel !== 'area'
				? `${parentLabel} / ${selected.option.name}`
				: selected.option.name;
		return { level: grantLevel, targetId: selected.id, label };
	}

	function addScope(target: 'create' | 'edit'): void {
		const grant = selectedGrant();
		if (!grant) return;
		const list = target === 'create' ? createScopes : editScopes;
		if (list.some((item) => item.level === grant.level && item.targetId === grant.targetId)) return;
		if (target === 'create') createScopes = [...createScopes, grant];
		else editScopes = [...editScopes, grant];
	}

	function removeScope(target: 'create' | 'edit', grant: ScopeGrant): void {
		if (target === 'create') createScopes = createScopes.filter((item) => item.level !== grant.level || item.targetId !== grant.targetId);
		else editScopes = editScopes.filter((item) => item.level !== grant.level || item.targetId !== grant.targetId);
	}

	function changeCreateRole(role: RoleCode): void {
		createRole = role;
		createGlobal = role === 'superadmin';
		if (createGlobal) createScopes = [];
	}

	function updateNotice(kind: 'success' | 'error' | 'info', message: string): void {
		noticeKind = kind;
		notice = message;
	}

	async function createUser(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			const payload = await request<{ id: string }>('/api/admin/users', {
				method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({
					username: createUsername, displayName: createDisplayName, roleCode: createRole,
					password: createPassword, passwordConfirm: createPasswordConfirm,
					globalScope: createGlobal, currentPassword: createGlobal ? createGlobalPassword : undefined,
					scopes: createGlobal ? [] : createScopes.map(({ level, targetId }) => ({ level, targetId }))
				})
			});
			createUsername = ''; createDisplayName = ''; createPassword = ''; createPasswordConfirm = ''; createGlobalPassword = '';
			createRole = 'officer'; createGlobal = false; createScopes = []; showCreate = false;
			previousCursors = [null];
			await loadUsers(null);
			const added = users.find((user) => user.id === payload.id);
			if (added) await selectUser(added);
			updateNotice('success', 'Pengguna berhasil ditambahkan. Sampaikan password awal melalui kanal terpisah yang aman.');
		} catch (error: unknown) {
			updateNotice('error', error instanceof Error && error.message === 'username_already_exists'
				? 'Username sudah digunakan.' : 'Pengguna belum dapat ditambahkan. Periksa data dan coba lagi.');
		} finally { mutationLoading = false; }
	}

	async function saveProfile(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!selectedUser || mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			const result = await request<{ usernameChanged: boolean; displayNameChanged: boolean }>(`/api/admin/users/${selectedUser.id}/profile`, {
				method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ username: editUsername, displayName: editDisplayName, currentPassword })
			});
			currentPassword = '';
			const updatedUser = { ...selectedUser, username: editUsername.trim().toLowerCase(), displayName: editDisplayName.trim() };
			await loadUsers(currentCursor);
			await selectUser(users.find((user) => user.id === updatedUser.id) ?? updatedUser);
			updateNotice('success', result.usernameChanged
				? 'Username diperbarui. Gunakan username baru pada login berikutnya.'
				: result.displayNameChanged ? 'Nama tampilan berhasil diperbarui.' : 'Tidak ada perubahan profil.');
		} catch (error: unknown) {
			updateNotice('error', error instanceof Error && error.message === 'username_already_exists'
				? 'Username sudah digunakan akun lain.'
				: error instanceof Error && error.message === 'reauthentication_required'
					? 'Password konfirmasi superadmin tidak cocok.'
					: 'Profil belum dapat diperbarui. Periksa username dan nama tampilan.');
		} finally { mutationLoading = false; }
	}

	async function saveRole(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!selectedUser || mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			const result = await request<{ status: 'updated' | 'unchanged'; revokedSessionCount: number }>(`/api/admin/users/${selectedUser.id}/role`, {
				method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ roleCode: editRole, currentPassword })
			});
			currentPassword = '';
			await loadUsers(currentCursor);
			const refreshed = users.find((user) => user.id === selectedUser?.id);
			if (refreshed) await selectUser(refreshed);
			updateNotice('success', result.status === 'unchanged'
				? 'Role pengguna tidak berubah.'
				: `Role diperbarui. ${result.revokedSessionCount} sesi dicabut; pengguna harus login kembali.`);
		} catch (error: unknown) {
			updateNotice('error', error instanceof Error && error.message === 'reauthentication_required'
				? 'Password konfirmasi superadmin tidak cocok.'
				: error instanceof Error && error.message === 'last_global_superadmin'
					? 'Role tidak dapat diturunkan karena ini Superadmin global aktif terakhir.'
					: error instanceof Error && error.message === 'self_role_change_forbidden'
						? 'Role akun Anda sendiri tidak dapat diubah dari halaman ini.'
						: 'Role belum dapat diperbarui. Periksa pilihan role dan coba lagi.');
		} finally { mutationLoading = false; }
	}

	async function saveScopes(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!selectedUser || mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			await request(`/api/admin/users/${selectedUser.id}/scopes`, {
				method: 'PUT', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ globalScope: editGlobal, currentPassword,
					scopes: editGlobal ? [] : editScopes.map(({ level, targetId }) => ({ level, targetId })) })
			});
			currentPassword = '';
			await selectUser(selectedUser);
			updateNotice('success', 'Cakupan dan sesi pengguna sudah diperbarui. Pengguna perlu masuk kembali.');
		} catch {
			updateNotice('error', 'Perubahan cakupan gagal. Pastikan password konfirmasi benar dan cakupan masih aktif.');
		} finally { mutationLoading = false; }
	}

	async function setUserActive(active: boolean): Promise<void> {
		if (!selectedUser || mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			await request(`/api/admin/users/${selectedUser.id}/status`, {
				method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify({ active })
			});
			showDeactivateConfirm = false;
			await loadUsers(currentCursor);
			const refreshed = users.find((user) => user.id === selectedUser?.id);
			if (refreshed) await selectUser(refreshed);
			updateNotice('success', active ? 'Akun diaktifkan. Sesi lama tidak dipulihkan.' : 'Akun dinonaktifkan dan seluruh sesinya dicabut.');
		} catch {
			updateNotice('error', active ? 'Akun tidak dapat diaktifkan. Coba muat ulang lalu ulangi.' : 'Akun tidak dapat dinonaktifkan. Superadmin aktif terakhir tidak bisa dinonaktifkan.');
		} finally { mutationLoading = false; }
	}

	async function resetUserPassword(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!selectedUser || selectedUser.id === currentUserId || mutationLoading) return;
		mutationLoading = true;
		try {
			const token = await csrfToken();
			await request(`/api/admin/users/${selectedUser.id}/reset-password`, {
				method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: '{}'
			});
			updateNotice('success', `Password sementara akun ini adalah username: ${selectedUser.username}. Pengguna wajib menggantinya saat login berikutnya.`);
		} catch {
			updateNotice('error', 'Password belum dapat direset. Periksa akses admin lalu coba lagi.');
		} finally {
			mutationLoading = false;
		}
	}

	async function logout(): Promise<void> {
		try {
			const token = await csrfToken();
			await request('/auth/logout', { method: 'POST', headers: { 'x-csrf-token': token } });
		} finally { window.location.assign('/'); }
	}

	function roleName(roleCode: RoleCode): string {
		return roles.find((role) => role.code === roleCode)?.label ?? roleCode;
	}

	function formatDate(value: string): string {
		return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(value));
	}
</script>

<svelte:head>
	<title>User Management · DOMPIS</title>
	<meta name="description" content="Kelola akun dan cakupan akses DOMPIS." />
	<meta name="theme-color" content="#111820" />
</svelte:head>

<a class="skip-link" href="#main-content">Lewati ke konten</a>
<div class="admin-page min-h-screen bg-canvas text-ink">
	<main id="main-content" class="workspace">
		<div class="page-heading">
			<div>
				<a class="back-link" href="/">Ruang kerja</a>
				<h1>Pengguna</h1>
				<p>Atur akun dan wilayah data yang dapat dikelola setiap pengguna.</p>
			</div>
			<button class="primary-button" type="button" onclick={() => showCreate = !showCreate} disabled={!canManage || pageLoading}>
				{showCreate ? 'Tutup form' : 'Tambah pengguna'}
			</button>
		</div>

		{#if notice}
			<p class="notice" class:notice-error={noticeKind === 'error'} class:notice-success={noticeKind === 'success'} role={noticeKind === 'error' ? 'alert' : 'status'}>{notice}</p>
		{/if}

		{#if pageLoading}
			<section class="panel loading-panel" aria-live="polite">Memeriksa akses dan memuat akun…</section>
		{:else if !canManage || !hasGlobalScope}
			<section class="panel access-denied"><h2>Akses dibatasi</h2><p>{notice || 'Halaman ini hanya tersedia untuk superadmin dengan cakupan global.'}</p><a class="secondary-button" href="/">Kembali ke halaman masuk</a></section>
		{:else}
			{#if showCreate}
				<section class="panel create-panel" aria-labelledby="create-title">
					<div class="panel-heading"><div><p class="section-kicker">AKUN BARU</p><h2 id="create-title">Tambah pengguna</h2></div><span class="panel-note">Password disetel oleh superadmin</span></div>
					<form onsubmit={createUser} class="create-form">
						<div class="form-grid">
							<label>Username<input bind:value={createUsername} minlength="4" maxlength="50" autocomplete="off" required placeholder="contoh.nama" /></label>
							<label>Nama pengguna<input bind:value={createDisplayName} minlength="2" maxlength="120" required placeholder="Nama yang tampil di aplikasi" /></label>
							<label>Role<select value={createRole} onchange={(event) => changeCreateRole(event.currentTarget.value as RoleCode)}>{#each roles as role}<option value={role.code}>{role.label}</option>{/each}</select></label>
							<label>Password awal<input bind:value={createPassword} type="password" minlength="8" maxlength="1024" autocomplete="new-password" required /></label>
							<label>Ulangi password awal<input bind:value={createPasswordConfirm} type="password" minlength="8" maxlength="1024" autocomplete="new-password" required /></label>
						</div>
						{#if createRole !== 'superadmin'}<p class="inline-warning">Role ini belum memiliki permission produk. Akun dapat dibuat, tetapi tidak bisa membuka ticket atau laporan sampai akses role disetujui.</p>{/if}
						{#if createGlobal}
							<div class="global-callout"><strong>Superadmin mendapat cakupan data global.</strong><span>Konfirmasi password Anda untuk membuat administrator global.</span><label>Password Anda<input bind:value={createGlobalPassword} type="password" autocomplete="current-password" required /></label></div>
						{:else}
							<div class="scope-builder">
								<div class="builder-heading"><div><h3>Cakupan wilayah</h3><p>Tambahkan satu atau beberapa cabang wilayah.</p></div></div>
								<div class="scope-controls">
									<label>Level scope<select value={grantLevel} onchange={(event) => void onGrantLevelChange(event.currentTarget.value as ScopeLevel)}>{#each levels as level}<option value={level.code}>{level.label}</option>{/each}</select></label>
									<label class="search-field">{grantLevel === 'workzone' ? 'Cari Workzone langsung' : 'Cari nama unit'}<input bind:value={scopeSearch} oninput={() => { if (grantLevel === 'workzone') workzoneId = ''; }} maxlength="80" placeholder={grantLevel === 'workzone' ? 'Ketik nama Workzone' : 'Ketik nama unit'} /></label>
									<button class="secondary-button" type="button" onclick={() => void refreshScopeOptions()} disabled={grantLevel === 'workzone' && !scopeSearch.trim()}>Terapkan pencarian</button>
								</div>
								{#if grantLevel === 'workzone'}
									<p class="inline-warning">Cari Workzone tanpa memilih Area, Region, Branch, atau Service Area. Yang disimpan sebagai akses hanya Workzone yang ditambahkan.</p>
									<div class="scope-path"><label>Workzone<select bind:value={workzoneId}><option value="">Pilih Workzone</option>{#each workzones as item (item.id)}<option value={item.id}>{item.name} — {item.pathLabel}</option>{/each}</select></label></div>
									{#if scopeSearch.trim() && workzones.length === 0}<p class="empty-scopes">Workzone tidak ditemukan. Coba kode atau nama lain.</p>{/if}
									{#if workzoneNextCursor}<button class="quiet-button" type="button" onclick={() => void loadMoreWorkzoneOptions()}>Muat Workzone berikutnya</button>{/if}
								{:else}
									<div class="scope-path">
										<label>Area<select value={areaId} onchange={(event) => void onAreaChange(event.currentTarget.value)}><option value="">Pilih area</option>{#each areas as item}<option value={item.id} disabled={grantLevel === 'area' && item.grantable === false}>{item.name}{item.grantable === false ? ' (induk navigasi)' : ''}</option>{/each}</select></label>
										{#if levelDepth[grantLevel] >= 1}<label>Region<select value={regionId} disabled={!areaId} onchange={(event) => void onRegionChange(event.currentTarget.value)}><option value="">Pilih region</option>{#each regions as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
										{#if levelDepth[grantLevel] >= 2}<label>Branch<select value={branchId} disabled={!regionId} onchange={(event) => void onBranchChange(event.currentTarget.value)}><option value="">Pilih branch</option>{#each branches as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
										{#if levelDepth[grantLevel] >= 3}<label>Service Area<select value={serviceAreaId} disabled={!branchId} onchange={(event) => void onServiceAreaChange(event.currentTarget.value)}><option value="">Pilih Service Area</option>{#each serviceAreas as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
									</div>
								{/if}
								<button class="secondary-button" type="button" onclick={() => addScope('create')} disabled={!selectedGrant()}>Tambahkan cakupan</button>
								{#if createScopes.length}<ul class="scope-chips">{#each createScopes as grant}<li>{grant.label}<button type="button" aria-label={`Hapus ${grant.label}`} onclick={() => removeScope('create', grant)}>×</button></li>{/each}</ul>{/if}
							</div>
						{/if}
						<div class="form-actions"><button class="primary-button" type="submit" disabled={mutationLoading}>{mutationLoading ? 'Menyimpan…' : 'Buat akun'}</button></div>
					</form>
				</section>
			{/if}

			<div class="admin-grid">
				<section class="panel user-list-panel" aria-labelledby="users-title">
					<div class="panel-heading"><div><p class="section-kicker">AKSES APLIKASI</p><h2 id="users-title">Daftar pengguna</h2></div><span class="panel-note">10 pengguna per halaman</span></div>
					<form class="user-search" onsubmit={searchUsers}>
						<label>Cari username atau nama<input bind:value={userSearch} maxlength="80" autocomplete="off" placeholder="Ketik username atau nama" /></label>
						<button class="secondary-button" type="submit" disabled={listLoading}>{listLoading ? 'Mencari…' : 'Cari'}</button>
						{#if appliedUserSearch}<button class="secondary-button" type="button" onclick={() => { userSearch = ''; void applyUserSearch(); }} disabled={listLoading}>Hapus pencarian</button>{/if}
					</form>
					{#if listLoading}<p class="empty-state">Memuat pengguna…</p>
					{:else if users.length === 0}<div class="empty-state"><strong>{appliedUserSearch ? 'Tidak ada pengguna yang cocok.' : 'Belum ada pengguna.'}</strong><span>{appliedUserSearch ? 'Coba username atau nama lain.' : 'Mulai dengan menambahkan akun yang perlu mengakses DOMPIS.'}</span></div>
					{:else}
						<ul class="user-list">{#each users as user (user.id)}
							<li><button class="user-row" class:selected={selectedUserId === user.id} type="button" onclick={() => void selectUser(user)}>
								<span class="user-avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
								<span class="user-primary"><strong>{user.displayName}</strong><span>@{user.username}</span></span>
								<span class="user-meta"><span class="role-pill">{roleName(user.roleCode)}</span><span class:status-inactive={!user.active} class="status-pill">{user.active ? 'Aktif' : 'Nonaktif'}</span></span>
							</button></li>
						{/each}</ul>
						<div class="pagination"><button class="quiet-button" type="button" onclick={loadPreviousUsers} disabled={previousCursors.length <= 1 || listLoading}>Sebelumnya</button><button class="quiet-button" type="button" onclick={loadNextUsers} disabled={!nextCursor || listLoading}>Berikutnya</button></div>
					{/if}
				</section>

				<section class="panel detail-panel" aria-labelledby="detail-title">
					{#if !selectedUser}
						<div class="empty-detail"><span class="detail-mark" aria-hidden="true">↗</span><h2 id="detail-title">Pilih pengguna</h2><p>Rincian akun, status, dan cakupan wilayah akan tampil di sini.</p></div>
					{:else}
						<div class="panel-heading detail-heading"><div><p class="section-kicker">RINCIAN AKUN</p><h2 id="detail-title">{selectedUser.displayName}</h2><p class="identity-line">@{selectedUser.username} · {roleName(selectedUser.roleCode)}</p></div><span class:status-inactive={!selectedUser.active} class="status-pill">{selectedUser.active ? 'Aktif' : 'Nonaktif'}</span></div>
						<div class="account-facts"><div><span>Status</span><strong>{selectedUser.active ? 'Bisa masuk' : 'Tidak dapat masuk'}</strong></div><div><span>Cakupan</span><strong>{selectedUser.globalScope ? 'Seluruh aplikasi' : `${editScopes.length} scope`}</strong></div><div><span>Dibuat</span><strong>{formatDate(selectedUser.createdAt)}</strong></div></div>
						<form class="scope-editor" onsubmit={saveProfile}>
							<div class="builder-heading"><div><h3>Edit profil pengguna</h3><p>Ubah username untuk proses masuk dan nama yang tampil di aplikasi.</p></div></div>
							<div class="scope-path profile-fields">
								<label>Username<input bind:value={editUsername} minlength="4" maxlength="50" autocomplete="username" required /></label>
								<label>Nama tampilan<input bind:value={editDisplayName} minlength="2" maxlength="120" autocomplete="name" required /></label>
							</div>
							<label class="reauth-label">Konfirmasi password superadmin<input bind:value={currentPassword} type="password" autocomplete="current-password" required /></label>
							<button class="primary-button" type="submit" disabled={mutationLoading}>{mutationLoading ? 'Menyimpan…' : 'Simpan profil'}</button>
						</form>
						<form class="scope-editor" onsubmit={saveRole}>
							<div class="builder-heading"><div><h3>Role dan hak akses</h3><p>Perubahan role akan mengakhiri semua sesi pengguna.</p></div></div>
							<label>Role pengguna<select bind:value={editRole} disabled={selectedUser.id === currentUserId}>
								{#each roles as role}<option value={role.code}>{role.label}</option>{/each}
							</select></label>
							{#if editRole === 'superadmin' && selectedUser.roleCode !== 'superadmin'}
								<p class="inline-warning">Role ini memberi akses global dan menghapus cakupan wilayah yang tersimpan.</p>
							{:else if selectedUser.globalScope && editRole !== 'superadmin'}
								<p class="inline-warning">Akses global akan dicabut. Cakupan wilayah tersimpan tetap berlaku; tanpa cakupan, akun tidak dapat melihat tiket.</p>
							{:else}
								<p class="scope-help">Cakupan wilayah tetap seperti sekarang. Hak menu mengikuti role yang dipilih.</p>
							{/if}
							<label class="reauth-label">Konfirmasi password superadmin<input bind:value={currentPassword} type="password" autocomplete="current-password" required /></label>
							<button class="primary-button" type="submit" disabled={mutationLoading || selectedUser.id === currentUserId}>{mutationLoading ? 'Menyimpan…' : 'Simpan role'}</button>
						</form>
						<form class="scope-editor" onsubmit={saveScopes}>
							<div class="builder-heading"><div><h3>Cakupan ticket</h3><p>Unit induk mencakup turunannya. Perubahan mencabut sesi aktif.</p></div></div>
							{#if selectedUser.id === currentUserId}<p class="inline-warning">Cakupan akun Anda sendiri tidak dapat diubah dari halaman ini.</p>
							{:else}
								<label class="global-toggle"><input type="checkbox" bind:checked={editGlobal} onchange={() => { if (editGlobal) editScopes = []; }} />
									<span><strong>Akses semua wilayah</strong><small>Mencakup semua Area; daftar cakupan dikosongkan.</small></span>
								</label>
								{#if !editGlobal}
									<div class="scope-help"><p>Grant pada unit induk mencakup turunannya. Beberapa grant digabungkan.</p></div>
									<div class="scope-controls">
										<label>Akses mulai dari<select value={grantLevel} onchange={(event) => void onGrantLevelChange(event.currentTarget.value as ScopeLevel)}>{#each levels as level}<option value={level.code}>{level.label}</option>{/each}</select></label>
										<label class="search-field">{grantLevel === 'workzone' ? 'Cari Workzone langsung' : 'Cari nama unit'}<input bind:value={scopeSearch} oninput={() => { if (grantLevel === 'workzone') workzoneId = ''; }} maxlength="80" placeholder={grantLevel === 'workzone' ? 'Ketik nama Workzone' : 'Ketik nama unit'} /></label>
										<button class="secondary-button" type="button" onclick={() => void refreshScopeOptions()} disabled={grantLevel === 'workzone' && !scopeSearch.trim()}>Terapkan pencarian</button>
									</div>
									<p class="scope-step-hint">{grantLevel === 'workzone' ? 'Cari Workzone lalu pilih hasil dengan jalur yang sesuai.' : 'Pilih unit dari jalur yang ditampilkan.'}</p>
									{#if grantLevel === 'workzone'}
										<div class="scope-path"><label>Workzone<select bind:value={workzoneId}><option value="">Pilih Workzone</option>{#each workzones as item (item.id)}<option value={item.id}>{item.name} — {item.pathLabel}</option>{/each}</select></label></div>
										{#if scopeSearch.trim() && workzones.length === 0}<p class="empty-scopes">Workzone tidak ditemukan. Coba kode atau nama lain.</p>{/if}
										{#if workzoneNextCursor}<button class="quiet-button" type="button" onclick={() => void loadMoreWorkzoneOptions()}>Muat Workzone berikutnya</button>{/if}
									{:else}
										{#if grantLevel === 'area' && !areas.some((item) => item.grantable !== false)}<p class="inline-warning">Tidak ada Area aktif yang bisa dipilih. Aktifkan Area bisnis di Pengelolaan Organisasi.</p>{/if}
										<div class="scope-path">
											<label>Area<select value={areaId} onchange={(event) => void onAreaChange(event.currentTarget.value)}><option value="">Pilih area</option>{#each areas as item}<option value={item.id} disabled={grantLevel === 'area' && item.grantable === false}>{item.name}{item.grantable === false ? ' (navigasi saja)' : ''}</option>{/each}</select></label>
											{#if levelDepth[grantLevel] >= 1}<label>Region<select value={regionId} disabled={!areaId} onchange={(event) => void onRegionChange(event.currentTarget.value)}><option value="">Pilih region</option>{#each regions as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
											{#if levelDepth[grantLevel] >= 2}<label>Branch<select value={branchId} disabled={!regionId} onchange={(event) => void onBranchChange(event.currentTarget.value)}><option value="">Pilih branch</option>{#each branches as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
											{#if levelDepth[grantLevel] >= 3}<label>Service Area<select value={serviceAreaId} disabled={!branchId} onchange={(event) => void onServiceAreaChange(event.currentTarget.value)}><option value="">Pilih Service Area</option>{#each serviceAreas as item}<option value={item.id}>{item.name}</option>{/each}</select></label>{/if}
										</div>
									{/if}
									{#if selectedGrant()}
										<div class="scope-preview"><span>Pratinjau akses</span><strong>{selectedGrant()?.label}</strong><p>{scopeCoverage(grantLevel)}</p></div>
									{/if}
									<button class="secondary-button" type="button" onclick={() => addScope('edit')} disabled={!selectedGrant()}>Tambahkan cakupan</button>
									<div class="selected-scopes-heading"><h4>Cakupan yang akan disimpan</h4><span>{editScopes.length} pilihan</span></div>
									{#if editScopes.length}<ul class="scope-chips">{#each editScopes as grant}<li><div><strong>{grant.label}</strong><span>{scopeCoverage(grant.level)}</span></div><button type="button" aria-label={`Hapus cakupan ${grant.label}`} onclick={() => removeScope('edit', grant)}>Hapus</button></li>{/each}</ul>{:else}<p class="empty-scopes">Belum ada cakupan. User ini belum bisa membuka ticket.</p>{/if}
								{/if}
								<label class="reauth-label">Konfirmasi password superadmin<input bind:value={currentPassword} type="password" autocomplete="current-password" required /></label>
								<button class="primary-button" type="submit" disabled={mutationLoading || !selectedUser.active}>{mutationLoading ? 'Menyimpan…' : 'Simpan cakupan'}</button>
							{/if}
						</form>
		<div class="danger-zone">
			<div><strong>{selectedUser.active ? 'Nonaktifkan akun' : 'Aktifkan akun'}</strong><span>{selectedUser.active ? 'Akses berhenti; seluruh sesi dicabut.' : 'Akses dipulihkan; pengguna harus login kembali.'}</span></div>
			{#if selectedUser.active && showDeactivateConfirm}<div class="confirm-inline"><span>Nonaktifkan akun ini?</span><button class="danger-button" type="button" onclick={() => void setUserActive(false)} disabled={mutationLoading}>Ya, nonaktifkan</button><button class="quiet-button" type="button" onclick={() => showDeactivateConfirm = false}>Batal</button></div>
			{:else}<button class:danger-button={selectedUser.active} class:primary-button={!selectedUser.active} type="button" onclick={() => selectedUser?.active ? showDeactivateConfirm = true : void setUserActive(true)} disabled={selectedUser.id === currentUserId}>{selectedUser.active ? 'Nonaktifkan' : 'Aktifkan'}</button>{/if}
						</div>
						{#if selectedUser.id !== currentUserId}
							<form class="password-reset" onsubmit={resetUserPassword}>
				<div class="builder-heading"><div><h3>Reset password</h3><p>Password sementara disamakan dengan username. Semua sesi dicabut dan pengguna wajib mengganti password saat login.</p></div></div>
								<button class="primary-button" type="submit" disabled={mutationLoading}>{mutationLoading ? 'Mereset…' : 'Reset password'}</button>
							</form>
						{/if}
					{/if}
				</section>
			</div>
		{/if}
	</main>
</div>

<style>
	:global(*) { box-sizing:border-box; }
	:global(body) { margin:0; background:var(--canvas); color:var(--text); font:14px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
	:global(button),:global(input),:global(select) { font:inherit; }
	:global(button:focus-visible),:global(a:focus-visible),:global(input:focus-visible),:global(select:focus-visible) { outline:2px solid var(--primary); outline-offset:2px; }
	.skip-link { position:fixed; top:8px; left:12px; z-index:5; transform:translateY(-150%); padding:10px 14px; background:var(--deep); color:white; border-radius:6px; }
	.skip-link:focus { transform:translateY(0); }
	.admin-page { min-height:100vh; background:var(--canvas); }





	.quiet-button,.secondary-button,.primary-button,.danger-button { min-height:40px; padding:8px 14px; border:1px solid var(--raised); border-radius:7px; cursor:pointer; text-decoration:none; }
	.quiet-button { color:var(--text); background:transparent; }
	.secondary-button { color:var(--text); background:var(--surface); }
	.primary-button { display:inline-flex; align-items:center; justify-content:center; border-color:var(--primary); color:#fff; background:var(--primary); font-weight:650; }
	.danger-button { color:#fff; background:#8d162b; border-color:#8d162b; }
	button:disabled { opacity:.5; cursor:not-allowed; }
	.workspace { max-width:1440px; margin:0 auto; padding:32px clamp(16px,4vw,52px) 48px; }
	.page-heading { display:flex; justify-content:space-between; align-items:end; gap:20px; margin-bottom:24px; }

	h1,h2,h3,p { margin-top:0; }
	h1 { margin:7px 0 4px; font-size:28px; line-height:1.2; letter-spacing:-.025em; }
	.page-heading p { margin:0; color:var(--muted); }
	.panel { border:1px solid var(--raised); border-radius: var(--radius-surface); background:var(--surface); }
	.notice { padding:12px 14px; margin:0 0 18px; border:1px solid var(--raised); border-radius: var(--radius-surface-compact); color:var(--text); background:var(--surface); }
	.notice-error { border-color:#AD0E27; }
	.notice-success { border-color:#4c8b6a; }
	.loading-panel,.access-denied { padding:28px; }
	.access-denied p { color:var(--muted); }
	.create-panel { padding:22px; margin-bottom:20px; }
	.panel-heading { display:flex; justify-content:space-between; align-items:start; gap:16px; margin-bottom:20px; }
	.panel-heading h2 { font-size:19px; line-height:1.25; margin:0; }
	.section-kicker { margin:0 0 5px; color:var(--muted); font-size:11px; font-weight:700; letter-spacing:.1em; }
	.panel-note { color:var(--muted); font-size:12px; }
	.form-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
	label { display:grid; gap:6px; font-weight:600; }
	input,select { width:100%; min-height:42px; padding:9px 11px; border:1px solid var(--raised); border-radius:6px; color:var(--text); background:var(--canvas); }
	input::placeholder { color:var(--muted); opacity:.75; }
	.global-callout { display:grid; grid-template-columns:1fr 1.4fr minmax(220px,1fr); align-items:center; gap:16px; margin-top:18px; padding:16px; border:1px solid var(--line); border-radius: var(--radius-surface); background:var(--canvas); }
	.global-callout span { color:var(--muted); }
	.scope-builder,.scope-editor { margin-top:20px; padding-top:18px; border-top:1px solid var(--raised); }
	.builder-heading { display:flex; align-items:start; justify-content:space-between; gap:12px; margin-bottom:12px; }
	.builder-heading h3 { margin:0 0 3px; font-size:15px; }
	.builder-heading p { margin:0; color:var(--muted); font-size:13px; }
	.scope-controls { display:grid; grid-template-columns:minmax(150px,.7fr) minmax(220px,1.3fr) auto; align-items:end; gap:12px; margin:12px 0; }
	.scope-path { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:12px; margin:12px 0; }
	.form-actions { display:flex; justify-content:flex-end; margin-top:18px; }
	.scope-chips { display:grid; gap:8px; list-style:none; margin:12px 0 0; padding:0; }
	.scope-chips li { display:flex; width:100%; align-items:center; justify-content:space-between; gap:12px; padding:10px 12px; border:1px solid var(--raised); border-radius:6px; color:var(--text); background:var(--canvas); font-size:12px; }
	.scope-chips li div { display:grid; gap:3px; min-width:0; }
	.scope-chips strong { overflow-wrap:anywhere; }
	.scope-chips li span { color:var(--muted); font-size:11px; }
	.scope-chips button { flex:0 0 auto; min-height:32px; padding:4px 9px; border:1px solid var(--raised); border-radius:5px; color:var(--text); background:var(--surface); cursor:pointer; }
	.admin-grid { display:grid; grid-template-columns:minmax(300px,.82fr) minmax(460px,1.18fr); align-items:start; gap:18px; }
	.user-list-panel,.detail-panel { min-height:360px; padding:20px; }
	.user-list-panel .panel-heading { align-items:center; margin-bottom:12px; }
	.user-list-panel .panel-heading h2 { font-size:17px; }
	.user-search { display:grid; grid-template-columns:minmax(160px,1fr) auto auto; align-items:end; gap:8px; margin:12px 0; }
	.user-list { list-style:none; margin:0; padding:0; }
	.user-list li+li { border-top:1px solid var(--raised); }
	.user-row { display:flex; width:100%; min-height:70px; align-items:center; gap:11px; padding:10px 2px; border:0; text-align:left; color:var(--text); background:transparent; cursor:pointer; }
	.user-row.selected { background:color-mix(in srgb,var(--primary) 12%,transparent); }
	.user-avatar { flex:0 0 36px; display:grid; place-items:center; width:36px; height:36px; border-radius:50%; color:#fff; background:var(--deep); font-weight:700; }
	.user-primary { flex:1; min-width:0; display:grid; gap:2px; }
	.user-primary strong,.user-primary span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
	.user-primary span,.identity-line { color:var(--muted); font-size:12px; }
	.user-meta { display:grid; justify-items:end; gap:4px; }
	.role-pill,.status-pill { display:inline-flex; align-items:center; min-height:22px; padding:2px 7px; border:1px solid var(--raised); border-radius:999px; color:var(--muted); font-size:10px; white-space:nowrap; }
	.status-pill { color:#b7e0c6; border-color:#3d7455; }
	.status-inactive { color:var(--muted); border-color:var(--raised); }
	.pagination { display:flex; justify-content:space-between; padding-top:12px; border-top:1px solid var(--raised); }
	.empty-state { display:grid; gap:5px; padding:34px 10px; color:var(--muted); text-align:center; }
	.empty-state strong { color:var(--text); }
	.empty-detail { display:grid; justify-items:center; align-content:center; min-height:300px; text-align:center; }
	.detail-mark { display:grid; place-items:center; width:42px; height:42px; margin-bottom:14px; border-radius:9px; color:#fff; background:var(--primary); font-size:22px; }
	.empty-detail h2 { margin:0 0 4px; font-size:18px; }
	.empty-detail p { max-width:300px; color:var(--muted); }
	.detail-heading { align-items:center; margin-bottom:16px; }
	.detail-heading h2 { margin-bottom:4px; }
	.identity-line { margin:0; }
	.account-facts { display:grid; grid-template-columns:repeat(3,1fr); padding:14px 0; border-top:1px solid var(--raised); border-bottom:1px solid var(--raised); }
	.account-facts div { display:grid; gap:3px; }
	.account-facts span { color:var(--muted); font-size:11px; }
	.account-facts strong { font-size:12px; }
	.global-toggle { display:flex; grid-template-columns:none; align-items:flex-start; gap:10px; margin:12px 0 16px; padding:12px; border:1px solid var(--raised); border-radius:7px; background:var(--canvas); }
	.global-toggle input { flex:0 0 18px; width:18px; min-height:18px; margin-top:2px; accent-color:var(--primary); }
	.global-toggle span { display:grid; gap:2px; }
	.global-toggle small { color:var(--muted); font-size:12px; font-weight:400; }
	.scope-help { padding:12px 14px; border:1px solid var(--line); border-radius: var(--radius-surface-compact); background:var(--canvas); }
	.scope-help p,.scope-preview p { margin:3px 0 0; color:var(--muted); font-size:12px; }
	.scope-step-hint { margin:0 0 10px; color:var(--muted); font-size:12px; }
	.scope-preview { display:grid; gap:2px; margin:12px 0; padding:12px; border:1px solid var(--line); border-radius: var(--radius-surface-compact); background:var(--canvas); }
	.scope-preview>span,.selected-scopes-heading span { color:var(--muted); font-size:11px; }
	.selected-scopes-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:20px; }
	.selected-scopes-heading h4 { margin:0; font-size:13px; }
	.reauth-label { max-width:360px; margin:14px 0; }
	.profile-fields { margin-top:14px; }
	.inline-warning,.empty-scopes { padding:10px 12px; border:1px solid var(--line); border-radius: var(--radius-surface-compact); color:var(--muted); background:var(--canvas); font-size:13px; }
	.danger-zone { display:flex; justify-content:space-between; align-items:center; gap:14px; margin-top:22px; padding-top:18px; border-top:1px solid var(--raised); }
	.danger-zone div:first-child { display:grid; gap:2px; }
	.danger-zone div:first-child span { color:var(--muted); font-size:12px; }
	.password-reset { margin-top:22px; padding-top:18px; border-top:1px solid var(--raised); }
	.confirm-inline { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
	.confirm-inline span { color:var(--text)!important; }
	@media(max-width:1000px) { .admin-grid { grid-template-columns:1fr; } .user-list-panel { min-height:unset; } }
	@media(max-width:680px) {



		.quiet-button { min-height:36px; padding:6px 9px; font-size:12px; }
		.workspace { padding:22px 12px 32px; }
		.page-heading { align-items:start; }
		h1 { font-size:24px; }
		.page-heading p { max-width:250px; font-size:13px; }
		.page-heading>.primary-button { flex-shrink:0; padding-inline:10px; font-size:12px; }
		.create-panel,.user-list-panel,.detail-panel { padding:15px; }
		.user-search { grid-template-columns:1fr 1fr; }
		.form-grid,.global-callout,.scope-controls { grid-template-columns:1fr; }
		.account-facts { grid-template-columns:1fr 1fr; gap:12px; }
		.user-row { gap:8px; }
		.user-meta { max-width:94px; }
		.role-pill { max-width:92px; overflow:hidden; text-overflow:ellipsis; }
		.danger-zone { align-items:start; flex-direction:column; }
	}
</style>

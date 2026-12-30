<script lang="ts">
	import { page } from '$app/state';
	import { replaceState, goto } from '$app/navigation';
	import GamasDetailPanel from './GamasDetailPanel.svelte';
	import { onMount } from 'svelte';
	import { classifyTicketLifecycle, gamasReviewReasons, type GamasActiveRange, type GamasReviewReason, type GamasOverview, type GamasGroupDetail, type GamasChild, type GamasGroup, type GamasLevel } from '@dompis/contracts';

	type View = 'active' | 'history' | 'review';
	type Dashboard = GamasOverview & { activeDay: string | null; next: string | null; head: string | null };
	type Children = { children: GamasChild[]; next: string | null };
	type ZoneOptions = { options: { id: string; name: string }[]; next: string | null };
	type Health = { resources: Record<string, { freshness: string; lastSuccessfulAt: string | null }> };
	const views: { id: View; label: string }[] = [
		{ id: 'active', label: 'Sedang aktif' }, { id: 'history', label: 'Riwayat' }, { id: 'review', label: 'Perlu diperiksa' }
	];
	const levels: { id: GamasLevel; label: string }[] = [
		{ id: 'region', label: 'Region' }, { id: 'branch', label: 'Branch' },
		{ id: 'service_area', label: 'Service Area' }, { id: 'workzone', label: 'Workzone' }
	];
	const number = new Intl.NumberFormat('id-ID');
	const dateTime = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
	let today = jakartaDate(new Date());
	let from = $state(defaultFrom(today));
	let to = $state(today);
	let view = $state<View>('active');
	let activeRange = $state<GamasActiveRange>('today');
	let sort = $state<'newest' | 'oldest'>('newest');
	let firstHead: string | null = null;
	let newHead = $state(false);
	let selected = $state<{ id: string; incident: string } | null>(null);
	let detail = $state<GamasGroupDetail | null>(null);
	let detailLoading = $state(false);
	let detailError = $state('');
	let detailController: AbortController | undefined;
	let detailTrigger: HTMLButtonElement | undefined;
	let level = $state<GamasLevel>('region');
	let geographic = $state<{ level: GamasLevel; id: string; name: string } | null>(null);
	let zoneOptions = $state<ZoneOptions | null>(null);
	let zonesLoading = $state(false);
	let zonesError = $state('');
	let zoneController: AbortController | undefined;
	let granularity = $state<'day' | 'week'>('day');
	let incident = $state('');
	let kind = $state('');
	let lifecycle = $state('');
	let reviewReason = $state<GamasReviewReason | ''>('');
	let data = $state<Dashboard | null>(null);
	let health = $state<Health | null>(null);
	let loading = $state(true);
	let error = $state('');
	let activeGroup = $state<string | null>(null);
	let children = $state<Children | null>(null);
	let childLoading = $state(false);
	let childError = $state('');
	let cursors = $state<(string | null)[]>([null]);
	let applied = $state.raw(new URLSearchParams());
	let requestController: AbortController | undefined;
	let childController: AbortController | undefined;

	function jakartaDate(date: Date) {
		return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
	}
	function shiftDay(date: string, days: number) {
		const utc = new Date(date + 'T00:00:00Z');
		utc.setUTCDate(utc.getUTCDate() + days);
		return utc.toISOString().slice(0, 10);
	}
	function defaultFrom(date: string) { return shiftDay(date, -29); }
	function duration(seconds: number | null) {
		if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Tidak tersedia';
		const minutes = Math.floor(seconds / 60);
		const hours = Math.floor(minutes / 60);
		const days = Math.floor(hours / 24);
		if (days) return `${days} hari ${hours % 24} jam`;
		if (hours) return `${hours} jam ${minutes % 60} mnt`;
		return minutes ? `${minutes} mnt` : '< 1 mnt';
	}
	function groupDuration(group: GamasGroup) {
		if (group.lifecycle === 'open' && group.reportedAt && data) {
			return duration((Date.parse(data.asOf) - Date.parse(group.reportedAt)) / 1000);
		}
		return duration(group.recoverySeconds);
	}
	const shortDate = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short' });
	const reportDate = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium' });
	function periodLabel(params: URLSearchParams) {
		const start = new Date((params.get('from') ?? '') + 'T00:00:00Z');
		const end = new Date((params.get('to') ?? '') + 'T00:00:00Z');
		return Number.isFinite(+start) && Number.isFinite(+end)
			? reportDate.formatRange(start, end) + ' WIB'
			: 'Berdasarkan tanggal laporan (WIB)';
	}
	function statusLabel(lifecycle: string | null) {
		if (lifecycle === 'open') return 'Open';
		if (lifecycle === 'closed') return 'Close';
		return 'Belum diketahui';
	}
	function kindLabel(kind: string | null) {
		const label = kind?.replace(/^GAMAS\s+/i, '');
		if (!label || label === 'GAMAS') return 'Jenis belum dirinci';
		return ({ DISTRIBUSI: 'Distribusi', FEEDER: 'Feeder' } as Record<string, string>)[label] ?? label;
	}
	function selectImpact(id: string, name: string) {
		geographic = { level: (applied.get('level') as GamasLevel | null) ?? level, id, name };
		apply();
	}
	function restore() {
		const params = page.url.searchParams;
		const storedView = views.find((item) => item.id === params.get('view'));
		view = storedView?.id ?? 'active';
		activeRange = params.get('activeRange') === 'all' ? 'all' : 'today';
		sort = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
		const storedLevel = levels.find((item) => item.id === params.get('level'));
		level = storedLevel?.id ?? 'region';
		from = params.get('from') ?? defaultFrom(today);
		to = params.get('to') ?? today;
		granularity = params.get('granularity') === 'week' ? 'week' : 'day';
		incident = params.get('incident') ?? '';
		kind = params.get('kind') ?? '';
		lifecycle = params.get('lifecycle') ?? '';
		reviewReason = (Object.keys(gamasReviewReasons) as GamasReviewReason[]).find(key => key === params.get('reviewReason')) ?? '';
		for (const option of levels) {
			const id = params.get(option.id);
			if (id) {
				geographic = { id, level: option.id, name: params.get('wilayah') ?? option.label };
				break;
			}
		}
	}
	function currentFilters() {
		const params = new URLSearchParams({ view, level, sort });
		if (view === 'active' && !incident.trim()) params.set('activeRange', activeRange);
		if (view === 'history' && !incident.trim()) {
			params.set('from', from);
			params.set('to', to);
			params.set('granularity', granularity);
		}
		if (incident.trim()) params.set('incident', incident.trim().toUpperCase());
		if (kind) params.set('kind', kind);
		if (lifecycle) params.set('lifecycle', lifecycle);
		if (view === 'review' && reviewReason) params.set('reviewReason', reviewReason);
		if (geographic) params.set(geographic.level, geographic.id);
		return params;
	}
	async function load(after: string | null, refresh = false): Promise<boolean> {
		requestController?.abort();
		const controller = new AbortController();
		requestController = controller;
		if (!refresh) {
			childController?.abort();
			activeGroup = null;
			childLoading = false;
			children = null;
		}
		loading = true;
		error = '';
		const params = new URLSearchParams(applied);
		if (after) params.set('after', after);
		try {
			const response = await fetch(`/api/gamas/dashboard?${params}`, { signal: controller.signal });
			if (response.status === 409 && after && !controller.signal.aborted) {
				return reloadFirstPage();
			}
			if (!response.ok) throw new Error(String(response.status));
			const next: Dashboard = await response.json();
			if (controller.signal.aborted) return false;
			if (data?.activeDay && data.activeDay !== next.activeDay) {
				closeDetail();
				childController?.abort();
				activeGroup = null;
				children = null;
				childLoading = false;
				cursors = [null];
			}
			data = next;
			if (after) newHead = applied.get('sort') !== 'oldest' && next.head !== firstHead && next.head !== null;
			else { firstHead = next.head; newHead = false; }
			if (refresh && activeGroup && !next.groups.some((group) => group.id === activeGroup)) {
				childController?.abort();
				activeGroup = null;
				children = null;
			}
			if (!refresh && applied.has('incident') && next.groups.length === 1 && next.groups[0]?.children) {
				void loadChildren(next.groups[0].id);
			}
			return true;
		} catch (cause) {
			if (controller.signal.aborted) return false;
			const code = cause instanceof Error ? cause.message : '';
			if (code === '401' || code === '403') {
				data = null;
				closeDetail();
				children = null;
				childController?.abort();
			}
			error = code === '400' || code === '422' ? 'Periksa nomor tiket dan pilih rentang maksimal 90 hari.'
				: code === '401' || code === '403' ? 'Sesi berakhir atau akun Anda tidak memiliki akses tiket.'
				: 'Daftar gangguan belum bisa dimuat.';
			return false;
		} finally { if (!controller.signal.aborted) loading = false; }
	}
	async function refreshHealth(signal?: AbortSignal) {
		try {
			const response = await fetch('/tickets/sync-health', { signal });
			if (response.ok) {
				const next: Health = await response.json();
				if (!signal?.aborted) health = next;
			}
		} catch { /* The dashboard is usable when health information is unavailable. */ }
	}
		async function loadZones(after?: string) {
		zoneController?.abort();
		const controller = new AbortController();
		zoneController = controller;
		zonesLoading = true;
		zonesError = '';
		if (!after) zoneOptions = null;
		const params = new URLSearchParams({ level });
		if (after) params.set('after', after);
		try {
			const response = await fetch('/api/gamas/organization?' + params, { signal: controller.signal });
			if (!response.ok) throw new Error('gamas_organization_unavailable');
			const result: ZoneOptions = await response.json();
			if (!controller.signal.aborted) zoneOptions = { ...result, options: [...(after ? zoneOptions?.options ?? [] : []), ...result.options] };
		} catch {
			if (!controller.signal.aborted) zonesError = 'Pilihan wilayah gagal dimuat.';
		} finally { if (!controller.signal.aborted) zonesLoading = false; }
	}
	function changeLevel(next: GamasLevel) {
		level = next;
		void loadZones();
		apply();
	}
	function selectZone(id: string) {
		const option = zoneOptions?.options.find((item) => item.id === id);
		if (option) geographic = { id, level, name: option.name };
		else if (!id) geographic = null;
		apply();
	}
	function apply() {
		closeDetail();
		newHead = false;
		applied = currentFilters();
		const url = new URL(page.url.href);
		url.search = applied.toString();
		if (geographic) url.searchParams.set('wilayah', geographic.name);
		replaceState(url, page.state);
		cursors = [null];
		data = null;
		void load(null);
	}
	function changeView(next: View) {
		view = next;
		lifecycle = '';
		reviewReason = '';
		incident = '';
		apply();
	}
	function changeActiveRange(next: GamasActiveRange) {
		activeRange = next;
		apply();
	}
	function reloadFirstPage() {
		closeDetail();
		cursors = [null];
		return load(null);
	}
	function scopedGroupParams() {
		const params = new URLSearchParams(applied);
		if (data?.activeDay) params.set('activeDay', data.activeDay);
		return params;
	}
	function reset() {
		incident = '';
		kind = '';
		lifecycle = '';
		reviewReason = '';
		geographic = null;
		activeRange = 'today';
		from = defaultFrom(today);
		to = today;
		apply();
	}
	async function paginate(next: boolean) {
		const cursor = next ? data?.next : cursors.at(-2);
		if (cursor === undefined || (next && cursor === null)) return;
		const previous = cursors;
		if (await load(cursor) && cursors === previous) cursors = next ? [...cursors, cursor] : cursors.slice(0, -1);
	}
	async function loadChildren(id: string, after?: string, refresh = false) {
		childController?.abort();
		const controller = new AbortController();
		childController = controller;
		activeGroup = id;
		if (!after && !refresh) children = null;
		childError = '';
		childLoading = true;
		const params = scopedGroupParams();
		if (after) params.set('after', after);
		try {
			const response = await fetch(`/api/gamas/groups/${id}/children?${params}`, { signal: controller.signal });
			if (response.status === 409 && !controller.signal.aborted) {
				await reloadFirstPage();
				return;
			}
			if (!response.ok) {
				if ([401, 403, 404].includes(response.status) && !controller.signal.aborted) children = null;
				throw new Error('children_unavailable');
			}
			const batch: Children = await response.json();
			if (!controller.signal.aborted) children = { ...batch, children: [...(after ? children?.children ?? [] : []), ...batch.children] };
		} catch {
			if (!controller.signal.aborted) childError = 'Daftar tiket anak belum bisa dimuat.';
		} finally { if (!controller.signal.aborted) childLoading = false; }
	}
	function toggleGroup(group: GamasGroup) {
		if (activeGroup === group.id) {
			childController?.abort();
			activeGroup = null;
		} else void loadChildren(group.id);
	}
	function filterTrend(date: string) {
		const selectedFrom = applied.get('from') ?? from;
		const selectedTo = applied.get('to') ?? to;
		const end = applied.get('granularity') === 'week' ? shiftDay(date, 6) : date;
		from = date > selectedFrom ? date : selectedFrom;
		to = end < selectedTo ? end : selectedTo;
		apply();
	}
	function closeDetail() {
		detailController?.abort();
		selected = null;
		detail = null;
		detailError = '';
		const trigger = detailTrigger;
		detailTrigger = undefined;
		if (trigger?.isConnected) trigger.focus();
	}
	async function loadDetail() {
		const group = selected;
		if (!group) return;
		detailController?.abort();
		const controller = new AbortController();
		detailController = controller;
		detailLoading = true;
		detailError = '';
		try {
			const response = await fetch(`/api/gamas/groups/${group.id}?${scopedGroupParams()}`, { signal: controller.signal });
			if (response.status === 409 && !controller.signal.aborted) {
				await reloadFirstPage();
				return;
			}
			if ([401, 403, 404].includes(response.status) && !controller.signal.aborted) detail = null;
			if (!response.ok) throw new Error(String(response.status));
			const result: GamasGroupDetail = await response.json();
			if (!controller.signal.aborted) detail = result;
		} catch {
			if (!controller.signal.aborted) detailError = 'Rincian gangguan tidak dapat dimuat.';
		} finally { if (!controller.signal.aborted) detailLoading = false; }
	}
	function openGroup(group: GamasGroup, event: MouseEvent) {
		if (!group.incident) return;
		detailTrigger = event.currentTarget as HTMLButtonElement;
		selected = { id: group.id, incident: group.incident };
		void loadDetail();
	}
	function returnToLatest() {
		cursors = [null];
		void load(null);
	}
	function openTicket(ticket: string) {
		void goto('/ticket-management?search=' + encodeURIComponent(ticket) + '&detail=' + encodeURIComponent(ticket));
	}
	onMount(() => {
		restore();
		void loadZones();
		applied = currentFilters();
		void load(null);
		const healthController = new AbortController();
		void refreshHealth(healthController.signal);
		let timer: number | undefined;
		let revision = -1;
		let refreshing = false;
		let pending = false;
		let disposed = false;
		const schedule = () => {
			if (disposed || document.visibilityState !== 'visible') return;
			pending = true;
			if (timer !== undefined || refreshing) return;
			timer = window.setTimeout(async () => {
				timer = undefined;
				if (document.visibilityState !== 'visible') return;
				if (loading) { schedule(); return; }
				refreshing = true;
				pending = false;
				try {
					const [updated] = await Promise.all([load(cursors.at(-1) ?? null, true), loadDetail()]);
					if (updated && activeGroup && !childLoading && (children?.children.length ?? 0) <= 25) {
						await loadChildren(activeGroup, undefined, true);
					}
				} finally {
					refreshing = false;
					if (pending) schedule();
				}
			}, 1000);
		};
		const feed = typeof EventSource === 'undefined' ? null : new EventSource('/api/tickets/events');
		feed?.addEventListener('open', schedule);
		feed?.addEventListener('tickets_changed', (event: MessageEvent<string>) => {
			try {
				const next = JSON.parse(event.data)?.revision;
				if (Number.isSafeInteger(next) && next > revision) { revision = next; schedule(); }
			} catch { /* Ignore malformed notices. */ }
		});
		const interval = window.setInterval(() => {
			if (document.visibilityState !== 'visible') return;
			if ((data?.activeDay && data.activeDay !== jakartaDate(new Date())) || !feed || feed.readyState !== EventSource.OPEN) schedule();
			void refreshHealth(healthController.signal);
		}, 60_000);
		document.addEventListener('visibilitychange', schedule);
		return () => {
			disposed = true;
			pending = false;
			window.clearTimeout(timer);
			window.clearInterval(interval);
			feed?.close();
			document.removeEventListener('visibilitychange', schedule);
			detailController?.abort();
			requestController?.abort();
			childController?.abort();
			zoneController?.abort();
			healthController.abort();
		};
	});
</script>

<svelte:head><title>Monitoring GAMAS | DOMPIS</title></svelte:head>

<main class="dashboard">
	<header class="heading">
		<div><h1>Monitoring GAMAS</h1><p>Pantau gangguan dan buka tiket yang terdampak.</p></div>
		{#if health}
			<div class="freshness" aria-label="Sinkronisasi">
				{#each [['nossa', 'Tiket aktif'], ['nossa_closed', 'Tiket ditutup']] as [key, label]}
					{@const source = health.resources[key]}
					<span class:stale={source?.freshness === 'stale'}>{label}: {source?.lastSuccessfulAt ? dateTime.format(new Date(source.lastSuccessfulAt)) + ' WIB' : 'Belum ada pembaruan terverifikasi'}{source?.freshness === 'stale' ? ' · Terlambat' : ''}</span>
				{/each}
			</div>
		{/if}
	</header>

	<nav class="views" aria-label="Tampilan GAMAS">
		{#each views as item}
			<button type="button" aria-pressed={view === item.id} onclick={() => changeView(item.id)}>{item.label}</button>
		{/each}
	</nav>
	<form class="filters panel" onsubmit={(event) => { event.preventDefault(); apply(); }}>
		<label class="search-field">Cari nomor tiket<input bind:value={incident} maxlength="100" placeholder="Nomor tiket utama atau anak" /></label>
		<label>Jenis GAMAS<select bind:value={kind}><option value="">Semua jenis</option>
			{#each [...new Set([...(data?.kinds ?? []), ...(kind ? [kind] : [])])] as item}<option value={item}>{item}</option>{/each}
		</select></label>
		{#if view === 'active' && !incident.trim()}
			<label>Gangguan aktif<select value={activeRange} onchange={(event) => changeActiveRange(event.currentTarget.value as GamasActiveRange)}>
				<option value="today">Hari ini</option><option value="all">Semua aktif</option>
			</select></label>
		{/if}
		{#if view === 'history'}
			<label>Dari (WIB)<input type="date" bind:value={from} required={!incident.trim()} /></label>
			<label>Sampai (WIB)<input type="date" bind:value={to} required={!incident.trim()} /></label>
			<label>Status induk<select bind:value={lifecycle}><option value="">Semua status</option><option value="open">Aktif</option><option value="closed">Ditutup</option><option value="unknown">Belum diketahui</option></select></label>
			<label>Tampilan grafik<select bind:value={granularity}><option value="day">Per hari</option><option value="week">Per minggu</option></select></label>
		{/if}
		{#if view === 'review'}
			<label>Alasan pemeriksaan<select bind:value={reviewReason}>
				<option value="">Semua alasan</option>
				{#each Object.entries(gamasReviewReasons) as [code, label]}<option value={code}>{label}</option>{/each}
			</select></label>
		{/if}
		<label>Tingkat wilayah<select value={level} onchange={(event) => changeLevel(event.currentTarget.value as GamasLevel)}>
			{#each levels as item}<option value={item.id}>{item.label}</option>{/each}
		</select></label>
		<label>Wilayah<select value={geographic?.level === level ? geographic.id : ''} disabled={zonesLoading && !zoneOptions} onchange={(event) => selectZone(event.currentTarget.value)}>
			<option value="">{zonesLoading && !zoneOptions ? 'Memuat wilayah…' : 'Semua wilayah'}</option>
			{#if geographic && geographic.level === level && !zoneOptions?.options.some((option) => option.id === geographic?.id)}
				<option value={geographic.id}>{geographic.name}</option>
			{/if}
			{#each zoneOptions?.options ?? [] as option (option.id)}<option value={option.id}>{option.name}</option>{/each}
		</select></label>
		{#if zoneOptions?.next}<button type="button" disabled={zonesLoading} onclick={() => void loadZones(zoneOptions?.next ?? undefined)}>Muat wilayah berikutnya</button>{/if}
		{#if zonesError}<button type="button" onclick={() => void loadZones(zoneOptions?.next ?? undefined)}>{zonesError} Coba lagi</button>{/if}
		<div class="actions"><button class="primary" type="submit">Terapkan filter</button><button type="button" onclick={reset}>Hapus filter</button></div>
		{#if geographic}
			<div class="geography">Wilayah: <strong>{geographic.name}</strong> <button type="button" onclick={() => { geographic = null; apply(); }}>Hapus filter wilayah</button></div>
		{/if}
	</form>

	{#if error}<p class="message problem" role="alert">{error} <button type="button" onclick={() => void load(cursors.at(-1) ?? null, data !== null)}>Coba lagi</button></p>{/if}
	{#if loading && !data}<p class="message" role="status">Memuat data GAMAS…</p>{/if}
	{#if data}
		{@const searching = applied.has('incident')}
		{@const historical = view === 'history' && !searching}
		<div class="metrics" aria-label="Ringkasan gangguan">
			<div class="primary-metric"><span>{searching ? 'Gangguan ditemukan' : view === 'active' ? data.activeDay ? 'Gangguan aktif hari ini' : 'Gangguan masih aktif' : view === 'review' ? 'Gangguan perlu diperiksa' : 'Gangguan dilaporkan'}</span><strong>{number.format(data.total)}</strong>
				<small>{historical ? periodLabel(applied) : searching ? 'Hasil pencarian nomor tiket' : view === 'active' ? data.activeDay ? 'Status Date induk dalam hari WIB ini' : 'Termasuk laporan dari hari sebelumnya' : 'Berdasarkan status induk dan tiket anak yang terlihat'}</small>
			</div>
			<div><span>Tiket anak terdampak</span><strong>{number.format(data.children)}</strong><small>Dari wilayah yang dapat Anda lihat</small></div>
			{#if historical}
				<div><span>Durasi pemulihan (nilai tengah)</span>
					{#if data.sample > 0}
						<strong class="duration-metric">{duration(data.median)}</strong>
						<small>Separuh gangguan pulih dalam waktu ini atau lebih cepat</small>
						<small>Sekitar 90% pulih dalam {duration(data.p90)} atau lebih cepat · {number.format(data.sample)} gangguan dihitung</small>
						{#if data.missingDuration}<small>{number.format(data.missingDuration)} tiket ditutup tanpa waktu pemulihan yang dapat dihitung</small>{/if}
					{:else}
						<strong class="duration-metric">Belum ada data</strong>
						<small>{data.missingDuration ? 'Waktu pemulihan tiket yang ditutup belum dapat dihitung.' : 'Belum ada tiket utama yang ditutup pada hasil ini.'}</small>
					{/if}
				</div>
			{/if}
		</div>

		<div class="workspace" class:active-workspace={view === 'active'}>
			<section class="panel ledger" aria-labelledby="groups-heading" aria-busy={loading}>
				<header class="section-heading">
					<div><h2 id="groups-heading">Daftar gangguan</h2><p>{searching ? `Pencarian ${applied.get('incident')}` : `${number.format(data.total)} gangguan · ${views.find((item) => item.id === view)?.label}`}</p></div>
					<label class="order">Urutan
						<select bind:value={sort} onchange={apply}><option value="newest">Terbaru</option><option value="oldest">Terlama</option></select>
					</label>
				</header>
				<p class="as-of quiet">Dimuat {dateTime.format(new Date(data.asOf))} WIB</p>
				{#if newHead}<button class="latest" type="button" onclick={returnToLatest}>Lihat gangguan terbaru</button>{/if}
				{#if data.groups.length}
					<div class="group-table" role="table" aria-label="Tiket utama dan anak">
						<div class="table-head" role="rowgroup"><div role="row"><span role="columnheader">Tiket utama</span><span role="columnheader">Status</span><span role="columnheader">Waktu laporan (WIB)</span><span role="columnheader">Tiket anak</span></div></div>
						<div role="rowgroup">
						{#each data.groups as group (group.id)}
							<div role="row" class="parent-row" class:expanded={activeGroup === group.id}>
								<div role="rowheader">
									{#if group.incident}<button class="ticket-link" type="button" onclick={(event) => openGroup(group, event)}>{group.incident}</button>{:else}<strong>Tiket utama belum tersedia</strong>{/if}
									<span class="cell-detail">{group.incident ? kindLabel(group.kind) : 'Tiket anak tetap dapat dibuka'}</span>
									{#if group.workzone}<small class="cell-detail">{group.workzone}</small>{/if}
								</div>
								<div role="cell" class="parent-status">
									<span class="status" data-status={group.lifecycle ?? 'unknown'}>{statusLabel(group.lifecycle)}</span>
									{#if group.status}<small class="cell-detail source-status">{group.status}</small>{/if}
								</div>
								<div role="cell" class="parent-time">
									<span>{group.reportedAt ? dateTime.format(new Date(group.reportedAt)) : 'Waktu laporan belum tersedia'}</span>
									{#if group.statusAt}<span class="cell-detail">Status Date {dateTime.format(new Date(group.statusAt))}</span>{/if}
									{#if group.lifecycle === 'open' && group.reportedAt}<span class="cell-detail">Aktif selama {groupDuration(group)}</span>
									{:else if group.recoverySeconds !== null}<span class="cell-detail">Pulih dalam {groupDuration(group)}</span>{/if}
								</div>
								<div role="cell" class="parent-children">
									{#if group.children}
										<button class="expand" type="button" aria-expanded={activeGroup === group.id}
											aria-controls={activeGroup === group.id ? `anak-${group.id}` : undefined} onclick={() => toggleGroup(group)}>
											<span>{number.format(group.children)} tiket anak{#if group.activeChildren} · {number.format(group.activeChildren)} aktif{/if}</span><span class="chevron" aria-hidden="true"></span>
										</button>
									{:else}<span class="quiet">0 tiket anak</span>{/if}
									{#if group.reviewReason}<span class="cell-detail">{gamasReviewReasons[group.reviewReason]}</span>{/if}
								</div>
							</div>
							{#if activeGroup === group.id}
								<div role="row" class="child-row"><div role="cell" aria-colspan="4">
									<section class="child-panel" id={`anak-${group.id}`} aria-label={group.incident ? `Tiket anak untuk ${group.incident}` : 'Daftar tiket anak'} aria-busy={childLoading}>
										<header class="child-heading"><strong>Tiket anak</strong><span>{children ? `Menampilkan ${number.format(children.children.length)} dari ${number.format(group.children)} tiket` : `${number.format(group.children)} tiket terkait`}</span></header>
										{#if children?.children.length}
											<ul class="child-list">
												{#each children.children as child (child.id)}
													{@const lifecycle = classifyTicketLifecycle(child.status)}
													<li class:highlight={child.incident === applied.get('incident')}>
														<button class="ticket-link" type="button" onclick={() => openTicket(child.incident)}>{child.incident}</button>
														<span class="child-location">{child.workzone}</span>
														<span class="status" data-status={lifecycle}>{statusLabel(lifecycle)}</span>
														{#if child.status}<small class="source-status">{child.status}</small>{/if}
													</li>
												{/each}
											</ul>
										{:else if children && !childLoading}<p class="message">Belum ada tiket anak pada pilihan ini.</p>{/if}
										{#if childLoading}<p class="message" role="status">Sedang memuat tiket anak…</p>{/if}
										{#if childError}<p class="message problem" role="alert">{childError} <button type="button" onclick={() => void loadChildren(group.id, children?.next ?? undefined)}>Coba lagi</button></p>{/if}
										{#if children?.next && !childLoading}<button class="load-more" type="button" onclick={() => void loadChildren(group.id, children?.next ?? undefined)}>Lihat lebih banyak tiket anak</button>{/if}
									</section>
								</div></div>
							{/if}
						{/each}
						</div>
					</div>
				{:else}<div class="empty"><strong>Belum ada gangguan pada pilihan ini</strong>{#if data.activeDay}
					<button type="button" class="latest" onclick={() => changeActiveRange('all')}>Lihat semua aktif</button>
				{:else}<p>Coba nomor tiket, wilayah, atau rentang waktu lain.</p>{/if}</div>{/if}
				{#if data.next || cursors.length > 1}
					<nav class="pagination" aria-label="Halaman daftar gangguan">
						<button type="button" disabled={loading || cursors.length <= 1} onclick={() => void paginate(false)}>Sebelumnya</button>
						<span>Halaman {cursors.length}</span>
						<button type="button" disabled={loading || !data.next} onclick={() => void paginate(true)}>Berikutnya</button>
					</nav>
				{/if}
			</section>

			<aside class="analytics" aria-label="Ringkasan wilayah dan tren">
				<section class="panel breakdown" aria-labelledby="impact-heading">
					<h2 id="impact-heading">Wilayah terdampak</h2>
					<p class="quiet">Urutan berdasarkan jumlah tiket anak. Pilih wilayah untuk melihat gangguannya.</p>
					{#if data.impact.length}
						{@const max = Math.max(1, ...data.impact.map((area) => area.children))}
						<ul class="bars">
							{#each data.impact as area (area.id)}
								<li><button type="button" onclick={() => selectImpact(area.id, area.name ?? 'Wilayah belum diketahui')}>
									<span class="bar-label"><strong>{area.name ?? 'Wilayah belum diketahui'}</strong><span>{number.format(area.children)} tiket</span></span>
									<span class="track" aria-hidden="true"><span style:width={`${area.children / max * 100}%`}></span></span>
									<small>{number.format(area.groups)} gangguan</small>
								</button></li>
							{/each}
						</ul>
					{:else}<p class="aside-empty">Belum ada tiket anak pada pilihan ini.</p>{/if}
				</section>
				{#if historical}
					<section class="panel breakdown" aria-labelledby="trend-heading">
						<h2 id="trend-heading">Tren gangguan baru</h2>
						<p class="quiet">Pilih tanggal untuk membuka daftar gangguannya.</p>
						{#if data.trend.length}
							{@const max = Math.max(1, ...data.trend.map((point) => point.total))}
							<ul class="bars trend">
								{#each data.trend as point (point.date)}
									<li><button type="button" onclick={() => filterTrend(point.date)} aria-label={`${point.date}, ${number.format(point.total)} gangguan`}>
										<span class="bar-label"><strong>{applied.get('granularity') === 'week' ? 'Pekan ' : ''}{shortDate.format(new Date(point.date + 'T00:00:00Z'))}</strong><span>{number.format(point.total)}</span></span>
										<span class="track" aria-hidden="true"><span style:width={`${point.total / max * 100}%`}></span></span>
									</button></li>
								{/each}
							</ul>
						{:else}<p class="aside-empty">Belum ada laporan pada periode ini.</p>{/if}
					</section>
				{/if}
			</aside>
		</div>
	{/if}
</main>

{#if selected}
	<GamasDetailPanel incident={selected.incident} {detail} loading={detailLoading} error={detailError}
		close={closeDetail} retry={loadDetail} openTicket={() => selected && openTicket(selected.incident)}
		showChildren={() => { const id = selected?.id; closeDetail(); if (id) void loadChildren(id); }} />
{/if}

<style>
	.active-workspace { grid-template-columns: minmax(0, 1fr); }
	.order { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; }
	.latest { margin: 0 16px 12px; }
	.as-of { margin: 0 16px 10px; font-size: 11px; }

	.dashboard {
		max-width: 1520px;
		inline-size: 100%;
		min-inline-size: 0;
		margin: auto;
		padding: clamp(16px, 3vw, 40px);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 18px;
		color: var(--text);
		container-type: inline-size;
		--gamas-hover: color-mix(in srgb, var(--raised) 42%, var(--surface));
		--gamas-selected: color-mix(in srgb, var(--soft) 65%, var(--surface));
	}
	.heading, .section-heading, .actions, .views, .pagination {
		display: flex;
		gap: 10px;
		align-items: center;
		flex-wrap: wrap;
	}
	.heading, .section-heading, .pagination { justify-content: space-between; }
	h1, h2, p { margin: 0; }
	h1 { font-size: clamp(24px, 3vw, 33px); font-weight: 750; letter-spacing: -.035em; line-height: 1.15; }
	h2 { font-size: 16px; font-weight: 700; letter-spacing: -.015em; }
	.heading p, .section-heading p { margin-top: 4px; }
	p, small, .freshness, .quiet, .metrics span, .cell-detail { color: var(--muted); }
	.freshness { display: grid; gap: 3px; font-size: 11px; }
	.stale, .problem { color: var(--danger-text); }
	.panel { border: 1px solid var(--line); border-radius: var(--radius-surface-large); background: var(--surface); min-width: 0; }
	.views { gap: 6px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
	.views button { border-color: transparent; background: transparent; }
	.views button[aria-pressed="true"] { color: var(--accent-text); background: var(--gamas-selected); font-weight: 700; }
	.filters { padding: 14px; display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; min-width: 0; }
	.search-field { flex: 1 1 200px; max-width: 340px; }
	button, input, select {
		font: inherit;
		border: 1px solid var(--line);
		border-radius: 7px;
		min-height: 38px;
		padding: 6px 10px;
		background: var(--canvas);
		color: var(--text);
	}
	input, select { max-width: 100%; }
	button { cursor: pointer; }
	button:hover:not(:disabled) { border-color: var(--muted); }
	button:disabled { cursor: default; opacity: .5; }
	button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--accent-text); outline-offset: 2px; }
	button.primary { background: var(--primary-deep); border-color: var(--primary-deep); color: white; font-weight: 650; }
	.geography { width: 100%; color: var(--muted); font-size: 12px; }
	.geography strong { color: var(--text); }
	.geography button { margin-inline-start: 8px; }
	.metrics {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 195px), 1fr));
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: var(--radius-surface-large);
		overflow: hidden;
	}
	.metrics > div { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 15px 18px; }
	.metrics > div + div { border-inline-start: 1px solid var(--line); }
	.metrics .primary-metric { background: var(--gamas-selected); }
	.metrics span { font-size: 12px; font-weight: 650; }
	.metrics strong { font-size: 30px; font-weight: 730; line-height: 1.2; letter-spacing: -.035em; font-variant-numeric: tabular-nums; }
	.metrics .duration-metric { font-size: 21px; letter-spacing: -.02em; }
	.metrics small { font-size: 11px; line-height: 1.45; }
	.workspace { display: grid; grid-template-columns: minmax(0, 1fr) minmax(230px, .37fr); align-items: start; gap: 16px; }
	.analytics { display: grid; align-items: start; gap: 14px; min-width: 0; }
	.breakdown { padding: 16px; }
	.breakdown > p { margin-top: 5px; font-size: 12px; }
	.ledger { overflow: hidden; }
	.section-heading { padding: 15px 16px 13px; }
	.section-heading p { font-size: 12px; }
	.group-table { --ticket-columns: minmax(115px, 1fr) minmax(94px, .75fr) minmax(138px, 1fr) minmax(120px, .75fr); }
	.table-head > div, .parent-row { display: grid; grid-template-columns: var(--ticket-columns); }
	.table-head { color: var(--muted); background: var(--gamas-hover); font-size: 11px; }
	.table-head [role="columnheader"] { font-weight: 650; padding: 9px 12px; text-align: left; }
	.table-head [role="columnheader"]:first-child { padding-inline-start: 16px; }
	.parent-row > div {
		padding: 10px 12px;
		vertical-align: middle;
		text-align: left;
		border-top: 1px solid var(--line);
		font-size: 12px;
	}
	.parent-row > [role="rowheader"] { padding-inline-start: 16px; font-weight: 650; }
	.parent-row:hover { background: var(--gamas-hover); }
	.parent-row.expanded { background: var(--gamas-selected); }
	.parent-children { white-space: nowrap; }
	.cell-detail { display: block; margin-top: 2px; font-size: 11px; font-weight: 400; }
	.ticket-link {
		min-height: 30px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--accent-text);
		font-weight: 730;
		font-variant-numeric: tabular-nums;
		text-align: left;
		overflow-wrap: anywhere;
	}
	.ticket-link:hover { text-decoration: underline; }
	.status {
		--tone: var(--status-unknown);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		border-radius: 999px;
		padding: 3px 8px;
		background: color-mix(in srgb, var(--tone) 12%, var(--surface));
		color: var(--tone);
		font-size: 11px;
		font-weight: 660;
		width: fit-content;
	}
	.status::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex: none; }
	.status[data-status="open"] { --tone: var(--lifecycle-open); }
	.status[data-status="closed"] { --tone: var(--lifecycle-close); }
	.source-status { font-size: 10px; line-height: 1.3; }
	.expand {
		min-height: 32px;
		display: inline-flex;
		align-items: center;
		gap: 9px;
		background: var(--surface);
		font-size: 11px;
		font-weight: 650;
	}
	.chevron { width: 6px; height: 6px; border-bottom: 1.5px solid; border-right: 1.5px solid; transform: rotate(45deg) translateY(-2px); }
	.expand[aria-expanded="true"] .chevron { transform: rotate(225deg) translate(-1px, -1px); }
	.child-row { background: var(--gamas-selected); }
	.child-row > div { padding: 0 14px 13px 25px; }
	.child-panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-surface); }
	.child-heading {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 4px 10px;
		padding: 10px 12px;
		font-size: 12px;
	}
	.child-heading span { font-size: 11px; color: var(--muted); }
	.child-list, .bars { margin: 0; padding: 0; list-style: none; }
	.child-list li {
		display: grid;
		grid-template-columns: minmax(100px, 1fr) minmax(120px, 1.5fr) auto minmax(62px, auto);
		align-items: center;
		gap: 8px;
		border-top: 1px solid var(--line);
		padding: 5px 12px;
		font-size: 12px;
	}
	.child-location { overflow-wrap: anywhere; }
	.child-list .highlight { background: var(--gamas-hover); }
	.child-panel > .message, .load-more { margin: 8px 12px; }
	.bars { display: grid; gap: 5px; margin-top: 9px; max-height: 320px; overflow-y: auto; }
	.bars button {
		display: grid;
		gap: 4px;
		text-align: left;
		width: 100%;
		background: transparent;
		padding: 6px 4px;
		border-color: transparent;
	}
	.bars button:hover { background: var(--gamas-hover); }
	.bar-label { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; font-size: 12px; }
	.bar-label span { color: var(--muted); font-variant-numeric: tabular-nums; }
	.track { display: block; background: var(--raised); height: 5px; border-radius: 99px; overflow: hidden; }
	.track span { display: block; height: 100%; background: var(--accent-text); border-radius: inherit; }
	.trend .track span { background: var(--lifecycle-close); }
	.aside-empty { padding-top: 8px; }
	.empty { padding: 24px 16px; border-top: 1px solid var(--line); }
	.pagination { padding: 12px 16px; border-top: 1px solid var(--line); }
	.pagination span { color: var(--muted); font-size: 12px; }
	@container (max-width: 830px) {
		.workspace { grid-template-columns: 1fr; }
		.analytics { grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
	}
	@container (max-width: 570px) {
		.metrics > div + div { border-inline-start: none; border-top: 1px solid var(--line); }
		.metrics { grid-template-columns: 1fr; }
		.metrics > div { padding: 11px 14px; }
		.metrics strong { font-size: 24px; }
		.search-field { max-width: none; flex-basis: 100%; }
		.filters label:not(.search-field) { flex: 1 1 120px; }

		.table-head { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
		.parent-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 7px; padding: 10px 12px; border-top: 1px solid var(--line); }
		.parent-row > div { padding: 0; border: 0; align-self: center; }
		.parent-row .parent-status, .parent-row .parent-children { justify-self: end; text-align: right; }
		.parent-row .parent-time, .parent-row > [role="rowheader"] { min-width: 0; overflow-wrap: anywhere; }
		.parent-row .parent-time { font-size: 11px; }
		.child-row, .child-row > div { display: block; }
		.child-row > div { padding: 0 9px 10px; }
		.child-list li { grid-template-columns: minmax(0, 1fr) auto; gap: 2px 6px; }
		.child-location { grid-row: 2; }
		.child-list .status, .child-list .source-status { justify-self: end; }
		.analytics { grid-template-columns: 1fr; }
	}
</style>

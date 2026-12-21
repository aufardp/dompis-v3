<script lang="ts">
	import { page } from '$app/state';
	import { replaceState, goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import type { GamasOverview, GamasChild, GamasGroup, GamasLevel } from '@dompis/contracts';

	type View = 'active' | 'history' | 'review';
	type Dashboard = GamasOverview & { next: string | null };
	type Children = { children: GamasChild[]; next: string | null };
	type ZoneOptions = { options: { id: string; name: string }[]; next: string | null };
	type Health = { resources: Record<string, { freshness: string; lastSuccessfulAt: string | null }> };
	const views: { id: View; label: string }[] = [
		{ id: 'active', label: 'Aktif saat ini' }, { id: 'history', label: 'Riwayat' }, { id: 'review', label: 'Perlu verifikasi' }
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
	function restore() {
		const params = page.url.searchParams;
		const storedView = views.find((item) => item.id === params.get('view'));
		view = storedView?.id ?? 'active';
		const storedLevel = levels.find((item) => item.id === params.get('level'));
		level = storedLevel?.id ?? 'region';
		from = params.get('from') ?? defaultFrom(today);
		to = params.get('to') ?? today;
		granularity = params.get('granularity') === 'week' ? 'week' : 'day';
		incident = params.get('incident') ?? '';
		kind = params.get('kind') ?? '';
		lifecycle = params.get('lifecycle') ?? '';
		for (const option of levels) {
			const id = params.get(option.id);
			if (id) {
				geographic = { id, level: option.id, name: params.get('wilayah') ?? option.label };
				break;
			}
		}
	}
	function currentFilters() {
		const params = new URLSearchParams({ view, level });
		if (view === 'history' && !incident.trim()) {
			params.set('from', from);
			params.set('to', to);
			params.set('granularity', granularity);
		}
		if (incident.trim()) params.set('incident', incident.trim().toUpperCase());
		if (kind) params.set('kind', kind);
		if (lifecycle) params.set('lifecycle', lifecycle);
		if (geographic) params.set(geographic.level, geographic.id);
		return params;
	}
	async function load(after: string | null, refresh = false) {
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
			if (!response.ok) throw new Error(String(response.status));
			const next: Dashboard = await response.json();
			if (controller.signal.aborted) return false;
			data = next;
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
				children = null;
				childController?.abort();
			}
			error = code === '400' || code === '422' ? 'Periksa format incident dan rentang tanggal (maksimal 90 hari).'
				: code === '401' || code === '403' ? 'Sesi berakhir atau akun Anda tidak memiliki akses tiket.'
				: 'Data GAMAS gagal dimuat. Coba lagi.';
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
		incident = '';
		apply();
	}
	function reset() {
		incident = '';
		kind = '';
		lifecycle = '';
		geographic = null;
		from = defaultFrom(today);
		to = today;
		apply();
	}
	async function paginate(next: boolean) {
		const cursor = next ? data?.next : cursors.at(-2);
		if (cursor === undefined || (next && cursor === null)) return;
		if (await load(cursor)) cursors = next ? [...cursors, cursor] : cursors.slice(0, -1);
	}
	async function loadChildren(id: string, after?: string) {
		childController?.abort();
		const controller = new AbortController();
		childController = controller;
		activeGroup = id;
		if (!after) children = null;
		childError = '';
		childLoading = true;
		const params = new URLSearchParams(applied);
		if (after) params.set('after', after);
		try {
			const response = await fetch(`/api/gamas/groups/${id}/children?${params}`, { signal: controller.signal });
			if (!response.ok) throw new Error('children_unavailable');
			const batch: Children = await response.json();
			if (!controller.signal.aborted) children = { ...batch, children: [...(after ? children?.children ?? [] : []), ...batch.children] };
		} catch {
			if (!controller.signal.aborted) childError = 'Tiket anak gagal dimuat. Coba lagi.';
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
		const interval = window.setInterval(() => {
			if (document.visibilityState !== 'visible' || loading) return;
			void load(cursors.at(-1) ?? null, true);
			void refreshHealth(healthController.signal);
		}, 60_000);
		return () => {
			window.clearInterval(interval);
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
		<div><h1>Monitoring GAMAS</h1><p>Gangguan, durasi pemulihan, dan tiket terdampak.</p></div>
		{#if health}
			<div class="freshness" aria-label="Sinkronisasi">
				{#each [['nossa', 'Open'], ['nossa_closed', 'Closed']] as [key, label]}
					{@const source = health.resources[key]}
					<span class:stale={source?.freshness === 'stale'}>{label}: {source?.lastSuccessfulAt ? dateTime.format(new Date(source.lastSuccessfulAt)) + ' WIB' : 'Belum ada sinkronisasi terverifikasi'}{source?.freshness === 'stale' ? ' · Terlambat' : ''}</span>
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
		<label>Incident induk atau anak<input bind:value={incident} maxlength="100" placeholder="Nomor incident" /></label>
		<label>Jenis GAMAS<select bind:value={kind}><option value="">Semua jenis</option>
			{#each [...new Set([...(data?.kinds ?? []), ...(kind ? [kind] : [])])] as item}<option value={item}>{item}</option>{/each}
		</select></label>
		{#if view === 'history'}
			<label>Dari (WIB)<input type="date" bind:value={from} required={!incident.trim()} /></label>
			<label>Sampai (WIB)<input type="date" bind:value={to} required={!incident.trim()} /></label>
			<label>Status induk<select bind:value={lifecycle}><option value="">Semua status</option><option value="open">Open</option><option value="closed">Closed</option><option value="unknown">Unknown</option></select></label>
			<label>Tren<select bind:value={granularity}><option value="day">Per hari</option><option value="week">Per minggu</option></select></label>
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
		<div class="actions"><button class="primary" type="submit">Terapkan</button><button type="button" onclick={reset}>Reset</button></div>
		{#if geographic}
			<div class="geography">Wilayah: <strong>{geographic.name}</strong> <button type="button" onclick={() => { geographic = null; apply(); }}>Hapus filter wilayah</button></div>
		{/if}
	</form>

	{#if error}<p class="message problem" role="alert">{error} <button type="button" onclick={() => void load(cursors.at(-1) ?? null, data !== null)}>Coba lagi</button></p>{/if}
	{#if loading && !data}<p class="message" role="status">Memuat data GAMAS…</p>{/if}
	{#if data}
		<div class="metrics" aria-label="Ringkasan GAMAS">
			<article class="panel"><span>Grup GAMAS</span><strong>{number.format(data.total)}</strong></article>
			<article class="panel"><span>Gangguan aktif dalam hasil</span><strong>{number.format(data.active)}</strong></article>
			<article class="panel"><span>Tiket anak dalam hasil</span><strong>{number.format(data.children)}</strong></article>
			<article class="panel"><span>Median durasi pemulihan</span><strong>{duration(data.median)}</strong>
				<small>P90 {duration(data.p90)} · {number.format(data.sample)} sampel{data.missingDuration ? ` · ${number.format(data.missingDuration)} tanpa durasi valid` : ''}</small></article>
		</div>
		<div class="analytics">
			{#if view === 'history' && !applied.has('incident')}
				<section class="panel breakdown" aria-labelledby="trend-heading">
					<h2 id="trend-heading">Tren laporan GAMAS</h2>
					{#if data.trend.length}
						{@const max = Math.max(1, ...data.trend.map((point) => point.total))}
						<div class="trend">
							{#each data.trend as point (point.date)}
								<button type="button" onclick={() => filterTrend(point.date)}>
									<span>{point.date}</span><span class="track" aria-hidden="true"><i style:width={`${point.total / max * 100}%`}></i></span><strong>{number.format(point.total)}</strong>
								</button>
							{/each}
						</div>
					{:else}<p class="muted">Belum ada laporan untuk periode ini.</p>{/if}
				</section>
			{/if}
			<section class="panel breakdown" aria-labelledby="impact-heading">
				<div class="section-heading"><div><h2 id="impact-heading">Dampak wilayah</h2><p>Hingga 20 wilayah dengan tiket anak terbanyak.</p></div></div>
				{#if data.impact.length}
					<div class="scroll"><table><thead><tr><th>Wilayah</th><th class="numeric">Grup</th><th class="numeric">Tiket anak</th></tr></thead><tbody>
						{#each data.impact as area (area.id)}
							<tr><td><button class="link" type="button" onclick={() => { geographic = { level, id: area.id, name: area.name }; apply(); }}>{area.name}</button></td><td class="numeric">{number.format(area.groups)}</td><td class="numeric">{number.format(area.children)}</td></tr>
						{/each}
					</tbody></table></div>
				{:else}<p class="muted">Belum ada tiket anak di wilayah pada hasil ini.</p>{/if}
			</section>
		</div>
		<section class="panel breakdown" aria-labelledby="groups-heading" aria-busy={loading}>
			<div class="section-heading"><div><h2 id="groups-heading">Daftar gangguan</h2>
				<p>{applied.has('incident') ? `Hasil pencarian ${applied.get('incident')}` : views.find((item) => item.id === view)?.label}</p></div></div>
			{#if data.groups.length}
				<div class="scroll"><table><thead><tr><th>Incident induk</th><th>Jenis</th><th>Status induk</th><th>Dilaporkan (WIB)</th><th>Usia / durasi</th><th class="numeric">Tiket anak</th></tr></thead><tbody>
					{#each data.groups as group (group.id)}
						<tr>
							<td><div class="group-identity">{#if group.incident}<button class="link" type="button" onclick={() => openTicket(group.incident!)}>{group.incident}</button>{:else}Detail induk tidak tersedia{/if}
								{#if group.children}<button class="link" type="button" aria-expanded={activeGroup === group.id} onclick={() => toggleGroup(group)}>{activeGroup === group.id ? 'Tutup anak' : 'Lihat ' + number.format(group.children) + ' anak'}</button>{/if}</div></td>
							<td>{group.kind ?? '—'}</td><td>{group.status ?? '—'}</td>
							<td>{group.reportedAt ? dateTime.format(new Date(group.reportedAt)) : '—'}</td><td>{groupDuration(group)}</td>
							<td class="numeric">{number.format(group.children)}</td>
						</tr>
						{#if activeGroup === group.id}
							<tr><td colspan="6" class="children">
								{#if children?.children.length}<table><caption>Tiket anak yang dapat diakses</caption><thead><tr><th>Incident</th><th>Status</th><th>Workzone</th></tr></thead><tbody>
									{#each children.children as child (child.id)}
										<tr class:highlight={child.incident === applied.get('incident')}><td><button class="link" type="button" onclick={() => openTicket(child.incident)}>{child.incident}</button></td><td>{child.status ?? '—'}</td><td>{child.workzone}</td></tr>
									{/each}
								</tbody></table>{:else if children && !childLoading}<p>Tidak ada tiket anak pada filter ini.</p>{/if}
								{#if childLoading}<p role="status">Memuat tiket anak…</p>{/if}
								{#if childError}<p role="alert">{childError} <button type="button" onclick={() => void loadChildren(group.id, children?.next ?? undefined)}>Coba lagi</button></p>{/if}
								{#if children?.next && !childLoading}<button type="button" onclick={() => void loadChildren(group.id, children?.next ?? undefined)}>Muat anak berikutnya</button>{/if}
							</td></tr>
						{/if}
					{/each}
				</tbody></table></div>
			{:else}<p class="message">Tidak ada grup pada pilihan ini. Coba ubah filter atau periode.</p>{/if}
			<div class="pagination"><button type="button" disabled={loading || cursors.length <= 1} onclick={() => void paginate(false)}>Sebelumnya</button><span>Halaman {cursors.length}</span><button type="button" disabled={loading || !data.next} onclick={() => void paginate(true)}>Berikutnya</button></div>
		</section>
	{/if}
</main>

<style>
	.dashboard { max-width: 1450px; margin: auto; padding: clamp(16px, 3vw, 38px); display: grid; gap: 18px; color: var(--text); }
	.heading, .section-heading, .actions, .views, .pagination { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
	.heading, .section-heading, .pagination { justify-content: space-between; }
	h1, h2, p { margin: 0; }
	h1 { font-size: clamp(22px, 3vw, 32px); }
	h2 { font-size: 16px; }
	p, small, .freshness, .metrics span, .muted { color: var(--muted); }
	.freshness { display: grid; gap: 4px; font-size: 12px; }
	.stale, .problem { color: var(--danger-text, var(--text)); }
	.panel { border: 1px solid var(--line); border-radius: 10px; background: var(--surface); min-width: 0; }
	.filters { padding: 14px; display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
	label { display: grid; gap: 4px; font-size: 13px; }
	button, input, select { font: inherit; border: 1px solid var(--line); border-radius: 6px; min-height: 36px; padding: 6px 10px; background: var(--canvas); color: var(--text); }
	button { cursor: pointer; }
	button:disabled { cursor: default; opacity: .55; }
	button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
	button.primary, button[aria-pressed="true"] { background: var(--primary); border-color: var(--primary); color: white; }
	.geography { width: 100%; }
	.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 12px; }
	.metrics article { display: grid; gap: 4px; padding: 14px; align-content: start; }
	.metrics strong { font-size: 22px; font-variant-numeric: tabular-nums; }
	.analytics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 350px), 1fr)); gap: 12px; }
	.breakdown { padding: 14px; }
	.section-heading { margin-bottom: 10px; }
	.scroll { overflow-x: auto; }
	table { border-collapse: collapse; width: 100%; text-align: left; }
	td, th { border-bottom: 1px solid var(--line); padding: 9px 8px; vertical-align: top; }
	th { color: var(--muted); font-size: 12px; }
	.numeric { text-align: right; }
	.link { color: var(--text); background: transparent; border: 0; padding: 0; text-decoration: underline; min-height: 30px; }
	.group-identity { display: grid; justify-items: start; min-width: 125px; }
	.children { background: var(--canvas); padding: 10px 18px; }
	caption { text-align: left; padding-block: 6px; font-weight: 650; }
	.highlight { background: color-mix(in srgb, var(--primary) 16%, transparent); }
	.message, .pagination, .muted { padding: 10px 0; }
	.trend { overflow-y: auto; max-height: 340px; margin-top: 10px; display: grid; gap: 4px; }
	.trend button { display: grid; grid-template-columns: auto 1fr 4ch; align-items: center; gap: 9px; text-align: left; }
	.track { background: var(--surface); height: 9px; }
	.track i { display: block; height: 100%; background: var(--primary); }
</style>

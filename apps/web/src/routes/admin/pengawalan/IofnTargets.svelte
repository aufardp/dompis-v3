<script lang="ts">
	import { onMount } from 'svelte';
	import { iofnCatalog, iofnGroups, iofnLevelLabels, jakartaDate, normalizeIofnTargets, parseIofnPercent, whfSegments,
		type IofnLocation, type IofnMeasure, type IofnTarget, type IofnTargetRevision, type IofnUnit } from '@dompis/contracts';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';
	import { iofnPercent, iofnStatusLabels, iofnTargetLabel, iofnTimestamp } from '#lib/pengawalan/iofn-client.js';
	import '#lib/pengawalan/iofn.css';

	type HistoryEntry = Omit<IofnTargetRevision, 'targets'>;
	type Draft = { pi: number; lower: string; upper: string | null };
	type Preview = { month: string; previous: IofnTarget[]; before: IofnMeasure[]; after: IofnMeasure[] };
	const endpoint = '/api/admin/pengawalan/iofn-targets';
	const today = jakartaDate().slice(0, 7);
	let latest = $state<IofnTargetRevision | null>(null);
	let active = $state<IofnTargetRevision | null>(null);
	let draft = $state<Draft[]>([]);
	let history = $state<HistoryEntry[]>([]);
	let nextBefore = $state<number | null>(null);
	let effectiveMonth = $state(today);
	let testMonth = $state(today);
	let password = $state('');
	let loading = $state(true);
	let working = $state<'preview' | 'publish' | 'copy' | 'history' | null>(null);
	let error = $state('');
	let message = $state('');
	let preview = $state<Preview | null>(null);
	let unitPath = $state<IofnUnit[]>([]);
	let unitChoices = $state<IofnUnit[]>([]);
	let moreUnits = $state<string | null>(null);
	let unitsBusy = $state(false);
	let unitsError = $state('');
	let unitRequest: AbortController | undefined;

	const payload = $derived.by(() => {
		const converted: IofnTarget[] = [];
		for (const entry of draft) {
			const lower = parseIofnPercent(entry.lower);
			const upper = entry.upper === null ? null : parseIofnPercent(entry.upper);
			if (lower === null || (entry.upper !== null && upper === null)) return null;
			converted.push({ pi: entry.pi, lower, upper });
		}
		return normalizeIofnTargets(converted);
	});
	const displayedPreview = $derived(preview && payload ? preview.after.filter((result) =>
		result.real !== null || result.segments?.length || result.repeat ||
		iofnTargetLabel(preview?.previous[result.pi - 1]) !== iofnTargetLabel(payload?.[result.pi - 1])) : []);
	const messageOf = (cause: unknown) => cause instanceof Error ? cause.message : 'Target IOFN belum dapat dimuat.';

	function copy(values: IofnTarget[]) {
		draft = values.map((value) => ({ pi: value.pi, lower: (value.lower / 100).toString().replace('.', ','),
			upper: value.upper === null ? null : (value.upper / 100).toString().replace('.', ',') }));
		preview = null;
	}

	async function refresh() {
		loading = true;
		error = '';
		try {
			const [recent, current, list] = await Promise.all([
				pengawalanRequest<{ config: IofnTargetRevision }>(endpoint),
				pengawalanRequest<{ config: IofnTargetRevision }>(`${endpoint}?month=${today}`),
				pengawalanRequest<{ history: HistoryEntry[]; nextBefore: number | null }>(`${endpoint}/history`)
			]);
			latest = recent.config;
			active = current.config;
			copy(current.config.targets);
			history = list.history;
			nextBefore = list.nextBefore;
		} catch (cause) { error = messageOf(cause); }
		finally { loading = false; }
	}

	async function loadHistory() {
		if (!nextBefore || working) return;
		working = 'history';
		error = '';
		try {
			const data = await pengawalanRequest<{ history: HistoryEntry[]; nextBefore: number | null }>(`${endpoint}/history?before=${nextBefore}`);
			history = [...history, ...data.history];
			nextBefore = data.nextBefore;
		} catch (cause) { error = messageOf(cause); }
		finally { working = null; }
	}

	async function copyRevision(revision: number) {
		working = 'copy';
		error = '';
		message = '';
		try {
			const { config } = await pengawalanRequest<{ config: IofnTargetRevision }>(`${endpoint}?revision=${revision}`);
			copy(config.targets);
			message = `Revisi ${revision} disalin ke draf.`;
		} catch (cause) { error = messageOf(cause); }
		finally { working = null; }
	}

	async function loadUnits(location?: IofnLocation, after?: string) {
		unitRequest?.abort();
		const abort = new AbortController();
		unitRequest = abort;
		unitsError = '';
		unitsBusy = true;
		const params = new URLSearchParams();
		if (location) { params.set('level', location.level); params.set('unitId', location.id); }
		if (after) params.set('after', after);
		try {
			const data = await pengawalanRequest<{ items: IofnUnit[]; nextCursor: string | null }>(
				`/api/pengawalan/iofn/organization?${params}`, { signal: abort.signal });
			if (!abort.signal.aborted) {
				unitChoices = after ? [...unitChoices, ...data.items] : data.items;
				moreUnits = data.nextCursor;
			}
		} catch (cause) {
			if (!abort.signal.aborted) unitsError = messageOf(cause);
		} finally {
			if (!abort.signal.aborted) unitsBusy = false;
		}
	}

	function chooseUnit(unit: IofnUnit | null, truncate?: number) {
		unitPath = truncate !== undefined ? unitPath.slice(0, truncate) : unit ? [...unitPath, unit] : [];
		unitChoices = [];
		moreUnits = null;
		preview = null;
		void loadUnits(unitPath.at(-1));
	}

	async function submit(action: 'preview' | 'publish') {
		if (working || loading || !latest || !payload) return;
		working = action;
		error = '';
		message = '';
		const input = { expectedRevision: latest.revision, effectiveMonth, targets: payload };
		const location = unitPath.at(-1);
		if (action === 'preview') preview = null;
		try {
			const { csrfToken } = await pengawalanRequest<{ csrfToken: string }>('/auth/csrf');
			const options = { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken } };
			if (action === 'preview') {
				preview = await pengawalanRequest<Preview>(`${endpoint}/preview`, { ...options, body: JSON.stringify({
					...input, month: testMonth, ...(location ? { level: location.level, unitId: location.id } : {})
				}) });
			} else {
				const { config } = await pengawalanRequest<{ config: IofnTargetRevision }>(endpoint, {
					...options, body: JSON.stringify({ ...input, currentPassword: password })
				});
				await refresh();
				message = `Revisi ${config.revision} terbit dan berlaku mulai ${config.effectiveMonth} WIB.`;
			}
		} catch (cause) { error = messageOf(cause); }
		finally { password = ''; working = null; }
	}

	onMount(() => {
		void refresh();
		void loadUnits();
		return () => { unitRequest?.abort(); };
	});
</script>

<section class="pg-stack" aria-labelledby="iofn-target-heading">
	<header class="pg-head">
		<div><h1 id="iofn-target-heading">Target PI IOFN</h1>
			{#if active}<p class="pg-muted">Target bulan ini memakai revisi {active.revision}{#if active.effectiveMonth} · berlaku sejak {active.effectiveMonth} WIB{/if}</p>{/if}
		</div>
		<button class="pg-button" type="button" disabled={loading || working !== null} onclick={() => void refresh()}>Muat ulang</button>
	</header>
	{#if error}<p role="alert" class="pg-error">{error}</p>{/if}
	{#if message}<p role="status">{message}</p>{/if}
	{#if loading}<p role="status">Memuat target…</p>{/if}

	{#if latest && active && draft.length}
		<form class="pg-stack" onsubmit={(event) => { event.preventDefault(); void submit('publish'); }}>
			<section class="pg-panel pg-stack" aria-labelledby="iofn-draft-heading">
				<div class="pg-head">
					<div><h2 id="iofn-draft-heading">Draf target</h2><p class="pg-muted">Target berlaku sama dari Area hingga Workzone.</p></div>
					<label>Bulan efektif (WIB)<input type="month" min={today} bind:value={effectiveMonth}
						onchange={() => preview = null} required disabled={working !== null} /></label>
				</div>
				<div class="draft-groups">
					{#each Object.entries(iofnGroups) as [group, name] (group)}
						<details open={group === 'WHM'}>
							<summary>{name} ({group})</summary>
							<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
							<div class="pg-scroll" role="region" aria-label={`Target ${name}`} tabindex="0">
								<table class="iofn-table target-table">
									<thead><tr><th scope="col">Indikator</th><th scope="col">Target bulan ini</th><th scope="col">Target draf (%)</th><th scope="col">Batas atas (%)</th></tr></thead>
									<tbody>
										{#each iofnCatalog.filter((indicator) => indicator.group === group) as indicator (indicator.pi)}
											{@const index = indicator.pi - 1}
											{@const item = draft[index]}
											{#if item}
												<tr>
													<th scope="row">{indicator.pi}. {indicator.label}</th>
													<td>{iofnTargetLabel(active.targets[index])}</td>
													<td><input aria-label={`Target ${indicator.label}`} inputmode="decimal" maxlength="6"
														bind:value={item.lower} oninput={() => preview = null} disabled={working !== null} /></td>
													<td>{#if item.upper !== null}
														<input aria-label={`Batas atas ${indicator.label}`} inputmode="decimal" maxlength="6"
															bind:value={item.upper} oninput={() => preview = null} disabled={working !== null} />
													{:else}—{/if}</td>
												</tr>
											{/if}
										{/each}
									</tbody>
								</table>
							</div>
						</details>
					{/each}
				</div>
				{#if !payload}<p class="pg-error" role="status">Masukkan target 0–100 dengan maksimal dua angka desimal. Batas atas minimal sama dengan batas bawah.</p>{/if}
			</section>

			<section class="pg-panel pg-stack" aria-labelledby="iofn-preview-heading">
				<div><h2 id="iofn-preview-heading">Pratinjau dampak</h2><p class="pg-muted">Bandingkan target bulan efektif dengan draf pada sampel tiket yang dipilih.</p></div>
				{#if unitsError}<p class="pg-error" role="alert">{unitsError}</p>{/if}
				{#if unitPath.length}
					<nav class="iofn-nav" aria-label="Wilayah pratinjau">
						<button class="pg-button" type="button" disabled={working !== null} onclick={() => chooseUnit(null)}>Semua wilayah</button>
						{#each unitPath as unit, index (unit.id)}
							<button class="pg-button" type="button" disabled={working !== null || index === unitPath.length - 1}
								onclick={() => chooseUnit(null, index + 1)}>{unit.name}</button>
						{/each}
					</nav>
				{/if}
				<div class="iofn-form">
					<label>Bulan sampel (WIB)<input type="month" max={today} bind:value={testMonth} onchange={() => preview = null} disabled={working !== null} /></label>
					{#if unitChoices.length}
						<label>{iofnLevelLabels[unitChoices[0]?.level ?? 'area']}
							<select value="" disabled={unitsBusy || working !== null} onchange={(event) => {
								const unit = unitChoices.find(({ id }) => id === event.currentTarget.value);
								if (unit) chooseUnit(unit);
							}}>
								<option value="">Pilih wilayah</option>
								{#each unitChoices as unit (unit.id)}<option value={unit.id}>{unit.name}</option>{/each}
							</select>
						</label>
					{/if}
					{#if moreUnits}<button class="pg-button" type="button" disabled={unitsBusy || working !== null} onclick={() => {
						if (moreUnits) void loadUnits(unitPath.at(-1), moreUnits); }}>Muat wilayah lainnya</button>{/if}
					<button class="pg-button" type="button" disabled={working !== null || !payload || !testMonth || !effectiveMonth}
						onclick={() => void submit('preview')}>{working === 'preview' ? 'Menghitung…' : 'Hitung dampak'}</button>
				</div>
				{#if preview}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
					<div class="pg-scroll" tabindex="0" role="region" aria-label="Perbandingan target IOFN">
						<table class="iofn-table">
							<thead><tr><th scope="col">Indikator</th><th scope="col">Real sampel</th><th scope="col">Target sebelumnya</th><th scope="col">Target draf</th><th scope="col">Status sebelumnya</th><th scope="col">Status draf</th></tr></thead>
							<tbody>
								{#each displayedPreview as result (result.pi)}
									{@const previous = preview.before[result.pi - 1]}
									{#if result.segments?.length}
										{#each result.segments as segment (segment.segment)}
											{@render previewRow(result.pi, `${iofnCatalog[result.pi - 1]?.label} · ${whfSegments[segment.segment].label}`,
												segment, previous?.segments?.find((entry) => entry.segment === segment.segment)?.status)}
										{/each}
									{:else}
										{@render previewRow(result.pi, iofnCatalog[result.pi - 1]?.label ?? `PI ${result.pi}`, result, previous?.status)}
									{/if}
								{/each}
							</tbody>
						</table>
					</div>
					{#snippet previewRow(pi: number, label: string, result: Pick<IofnMeasure, 'real' | 'status'>, before?: IofnMeasure['status'])}
						<tr><th scope="row">{label}</th><td>{iofnPercent(result.real)}</td>
							<td>{iofnTargetLabel(preview?.previous[pi - 1])}</td>
							<td>{iofnTargetLabel(payload?.[pi - 1])}</td>
							<td>{iofnStatusLabels[before ?? 'unavailable']}</td>
							<td class="iofn-status" data-state={result.status}>{iofnStatusLabels[result.status]}</td></tr>
					{/snippet}
				{/if}
			</section>

			<section class="pg-panel pg-stack" aria-labelledby="iofn-publish-heading">
				<div><h2 id="iofn-publish-heading">Terbitkan target</h2><p class="pg-muted">Target periode sebelum bulan efektif tetap memakai revisi yang berlaku saat itu.</p></div>
				<div class="iofn-form">
					<label>Kata sandi Superadmin<input type="password" bind:value={password} autocomplete="current-password" required disabled={working !== null} /></label>
					<button class="pg-button pg-primary" type="submit" disabled={loading || working !== null || !payload || !password}>{working === 'publish' ? 'Menerbitkan…' : 'Terbitkan target'}</button>
				</div>
			</section>
		</form>

		<section class="pg-panel pg-stack" aria-labelledby="iofn-history-heading">
			<h2 id="iofn-history-heading">Riwayat revisi</h2>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
			<div class="pg-scroll" tabindex="0" role="region" aria-label="Riwayat target">
				<table class="iofn-table">
					<thead><tr><th scope="col">Revisi</th><th scope="col">Bulan efektif</th><th scope="col">Waktu terbit (WIB)</th><th scope="col">Tindakan</th></tr></thead>
					<tbody>
						{#each history as entry (entry.revision)}
							<tr><th scope="row">{entry.revision}</th><td>{entry.effectiveMonth ?? 'Target dasar'}</td>
								<td>{iofnTimestamp.format(new Date(entry.createdAt))}</td>
								<td><button type="button" class="pg-button" disabled={working !== null} aria-label={`Salin revisi ${entry.revision} ke draf`}
									onclick={() => void copyRevision(entry.revision)}>Salin ke draf</button></td></tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if nextBefore}<div><button class="pg-button" disabled={working !== null} onclick={() => void loadHistory()}>Muat revisi lainnya</button></div>{/if}
		</section>
	{/if}
</section>

<style>
	.draft-groups details { border-top: 1px solid var(--line); }
	.draft-groups summary { cursor: pointer; padding: 10px 2px; font-weight: 650; }
	.target-table :is(th, td):not(:first-child) { min-width: 105px; }
	.target-table input { max-width: 95px; }
</style>

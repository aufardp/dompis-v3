<script lang="ts">
	import { onMount } from 'svelte';
	import { jakartaDate, normalizeTselCnopRules, tselCnopRuleLimit, tselCnopTermLimit,
		type TselCnopImpact, type TselCnopRule, type TselCnopRuleRevision } from '@dompis/contracts';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';

	type Rule = TselCnopRule;
	type Revision = TselCnopRuleRevision;
	type Listing = { active: Revision; history: Revision[]; nextBefore: number | null };
	type Geography = { regionId: string; regionName: string; branchId: string; branchName: string };
	const endpoint = '/api/admin/pengawalan/cnop-exclusion-rules';
	const number = new Intl.NumberFormat('id-ID');
	const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	let active = $state<Revision | null>(null);
	let history = $state<Revision[]>([]);
	let nextBefore = $state<number | null>(null);
	let draft = $state<Rule[]>([]);
	let geography = $state<Geography[]>([]);
	let geographyError = $state('');
	let region = $state('');
	let branch = $state('');
	let month = $state(jakartaDate().slice(0, 7));
	let sample = $state('');
	let compareLegacy = $state(false);
	let sampleResult = $state<{ key: string; reasons: string[] } | null>(null);
	let impactResult = $state<{ key: string; impact: TselCnopImpact } | null>(null);
	let currentPassword = $state('');
	let confirmEmpty = $state(false);
	let busy = $state(false);
	let error = $state('');
	let message = $state('');
	const regions = $derived([...new Map(geography.map((row) => [row.regionId, row.regionName])).entries()]);
	const branches = $derived([...new Map(geography
		.filter((row) => !region || row.regionId === region)
		.map((row) => [row.branchId, row.branchName])).entries()]);
	const normalized = $derived(normalizeTselCnopRules(draft));
	const rulesKey = $derived(JSON.stringify(normalized));
	const dirty = $derived(active !== null && JSON.stringify(active.rules) !== rulesKey);
	const noActiveRules = $derived(normalized?.every(({ enabled }) => !enabled) === true);
	const impactKey = $derived(JSON.stringify([rulesKey, month, region, branch, compareLegacy]));
	const sampleKey = $derived(JSON.stringify([rulesKey, sample]));

	async function transact(work: () => Promise<void>) {
		busy = true;
		error = '';
		message = '';
		try { await work(); }
		catch (cause) { error = cause instanceof Error ? cause.message : 'Permintaan belum berhasil.'; }
		finally { busy = false; }
	}

	function copyDraft(rules: Rule[]) {
		draft = rules.map((rule) => ({ ...rule }));
		sampleResult = null;
		impactResult = null;
		confirmEmpty = false;
		currentPassword = '';
	}

	async function load(before?: number) {
		await transact(async () => {
			const data = await pengawalanRequest<Listing>(endpoint + (before ? `?before=${before}` : ''));
			history = before ? [...history, ...data.history] : data.history;
			nextBefore = data.nextBefore;
			if (!before) {
				active = data.active;
				copyDraft(active.rules);
			}
		});
	}

	async function post<T>(suffix: string, body: object) {
		const { csrfToken } = await pengawalanRequest<{ csrfToken: string }>('/auth/csrf');
		return pengawalanRequest<T>(endpoint + suffix, {
			method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify(body)
		});
	}

	async function preview(kind: 'sample' | 'impact') {
		if (!active || !normalized) return;
		const payload = { expectedRevision: active.revision, rules: normalized };
		if (kind === 'sample') {
			const key = sampleKey;
			await transact(async () => {
				const { reasons } = await post<{ reasons: string[] }>('/preview', { ...payload, kind, domain: sample });
				sampleResult = { key, reasons };
			});
		} else {
			const key = impactKey;
			await transact(async () => {
				const { impact } = await post<{ impact: TselCnopImpact }>('/preview', { ...payload, kind, month, compareLegacy,
					...(region ? { regionIds: region } : {}), ...(branch ? { branchIds: branch } : {}) });
				impactResult = { key, impact };
			});
		}
	}

	async function publish() {
		if (!active || !normalized || !dirty || !currentPassword || (noActiveRules && !confirmEmpty)) return;
		const payload = { expectedRevision: active.revision, rules: normalized, confirmEmpty, currentPassword };
		currentPassword = '';
		await transact(async () => {
			const { active: saved } = await post<{ active: Revision }>('', payload);
			active = saved;
			history = [saved, ...history];
			copyDraft(saved.rules);
			message = `Revisi ${saved.revision} diterbitkan.`;
		});
	}

	onMount(() => {
		void load();
		void pengawalanRequest<{ rows: Geography[] }>('/api/pengawalan/pemenangan-balnus/organization')
			.then(({ rows }) => { geography = rows; })
			.catch((cause) => { geographyError = cause instanceof Error ? cause.message : 'Wilayah belum dapat dimuat.'; });
	});
</script>

<header class="pg-head">
	<h1>Aturan Exclude TTR CNOP</h1>
	<button class="pg-button" disabled={busy} onclick={() => void load()}>Muat aturan aktif</button>
</header>
{#if error}<p class="pg-error" role="alert">{error}</p>{/if}
{#if message}<p role="status">{message}</p>{/if}
{#if busy && !active}<p role="status">Memuat aturan…</p>{/if}
{#if active}
	<section class="revision-summary" aria-labelledby="cnop-rules-active">
		<div>
			<h2 id="cnop-rules-active">Revisi aktif {active.revision}</h2>
			<p class="pg-muted">Incident Domain · {date.format(new Date(active.createdAt))} WIB</p>
		</div>
		{#if dirty}
			<details>
				<summary>Lihat penanda aktif</summary>
				<p>{active.rules.filter(({ enabled }) => enabled).map(({ term }) => term).join(', ') || 'Tanpa penanda aktif'}</p>
			</details>
		{:else}
			<span class="pg-muted">{number.format(active.rules.filter(({ enabled }) => enabled).length)} penanda aktif</span>
		{/if}
	</section>

	<div class="rules-workspace">
		<section class="pg-panel rule-panel" aria-labelledby="cnop-rules-draft">
			<div class="pg-head">
				<h2 id="cnop-rules-draft">Draf penanda</h2>
				<button class="pg-button" type="button" disabled={busy || draft.length >= tselCnopRuleLimit}
					onclick={() => { draft = [...draft, { term: '', enabled: true }]; }}>Tambah penanda</button>
			</div>
			{#if draft.length}
				<div class="pg-scroll"><table class="rule-table editor-table">
					<thead><tr><th scope="col">Kata atau frasa</th><th class="column-active" scope="col">Aktif</th><th class="column-action" scope="col">Tindakan</th></tr></thead>
					<tbody>
						{#each draft as rule, index (rule)}
							<tr>
								<td><input aria-label={`Penanda ${index + 1}`} bind:value={rule.term} maxlength={tselCnopTermLimit} disabled={busy} /></td>
								<td class="column-active"><input type="checkbox" aria-label={`Aktifkan penanda ${index + 1}`} bind:checked={rule.enabled} disabled={busy} /></td>
								<td class="column-action"><button type="button" class="row-remove" disabled={busy} aria-label={`Hapus penanda ${index + 1} dari draf`}
									onclick={() => { draft = draft.filter((entry) => entry !== rule); }}>Hapus</button></td>
							</tr>
						{/each}
					</tbody>
				</table></div>
			{:else}<p>Draf belum berisi penanda.</p>{/if}
			{#if !normalized}<p class="pg-error">Isi dengan penanda unik yang memakai huruf A–Z, angka, spasi, strip, atau garis bawah.</p>{/if}
			<form class="publish-form" onsubmit={(event) => { event.preventDefault(); void publish(); }}>
				<h3>Terbitkan revisi</h3>
				<p class="pg-muted">Revisi terbit langsung berlaku pada laporan TTR CNOP, termasuk periode sebelumnya.</p>
				<div class="publish-actions">
					<label>Konfirmasi kata sandi Superadmin<input type="password" bind:value={currentPassword}
						autocomplete="current-password" maxlength="1024" required disabled={busy || !dirty} /></label>
					<button class="pg-button pg-primary" disabled={busy || !normalized || !dirty || !currentPassword || (noActiveRules && !confirmEmpty)}>Terbitkan aturan</button>
				</div>
				{#if noActiveRules && dirty}<label class="check"><input type="checkbox" bind:checked={confirmEmpty} disabled={busy} />
					Saya mengonfirmasi aturan tanpa penanda aktif.</label>{/if}
			</form>
		</section>

		<section class="pg-panel rule-panel" aria-labelledby="cnop-rules-preview">
			<h2 id="cnop-rules-preview">Pratinjau draf</h2>
			<form class="sample-fields" onsubmit={(event) => { event.preventDefault(); void preview('sample'); }}>
				<label>Contoh Incident Domain<input bind:value={sample} maxlength="512" disabled={busy} /></label>
				<button class="pg-button" disabled={busy || !normalized}>Uji contoh</button>
			</form>
			{#if sampleResult?.key === sampleKey}
				<p class="preview-result" role="status">{sampleResult.reasons.length ? `Exclude · ${sampleResult.reasons.join(', ')}` : 'Include'}</p>
			{/if}
			<form class="impact-form" onsubmit={(event) => { event.preventDefault(); void preview('impact'); }}>
				<div class="preview-fields">
					<label>Bulan laporan<input type="month" bind:value={month} max={jakartaDate().slice(0, 7)} required disabled={busy} /></label>
					<label>Region<select bind:value={region} onchange={() => { branch = ''; }} disabled={busy || !regions.length}>
						<option value="">Semua Region</option>
						{#each regions as [id, name] (id)}<option value={id}>{name}</option>{/each}
					</select></label>
					<label>Branch<select bind:value={branch} disabled={busy || !branches.length}>
						<option value="">Semua Branch</option>
						{#each branches as [id, name] (id)}<option value={id}>{name}</option>{/each}
					</select></label>
				</div>
				<div class="impact-actions">
					<label class="check"><input type="checkbox" bind:checked={compareLegacy} disabled={busy} /> Bandingkan dengan aturan lama (Actual Solution)</label>
					<button class="pg-button" disabled={busy || !normalized || !month}>Hitung dampak</button>
				</div>
				{#if geographyError}<p class="pg-muted">{geographyError}</p>{/if}
			</form>
			{#if impactResult?.key === impactKey}
				{@const impact = impactResult.impact}
				<dl class="impact" aria-live="polite">
					<div><dt>Kandidat</dt><dd>{number.format(impact.candidates)}</dd></div>
					<div><dt>Incident Domain kosong</dt><dd>{number.format(impact.blankDomain)}</dd></div>
					<div><dt>Exclude sebelum</dt><dd>{number.format(impact.excludedBefore)}</dd></div>
					<div><dt>Exclude draf</dt><dd>{number.format(impact.excludedAfter)}</dd></div>
					<div><dt>Menjadi Exclude</dt><dd>{number.format(impact.becameExcluded)}</dd></div>
					<div><dt>Menjadi Include</dt><dd>{number.format(impact.becameIncluded)}</dd></div>
				</dl>
			{/if}
		</section>
	</div>

	<section class="pg-panel rule-panel" aria-labelledby="cnop-rules-history">
		<h2 id="cnop-rules-history">Riwayat revisi</h2>
		<div class="pg-scroll"><table class="rule-table">
			<thead><tr><th scope="col">Revisi</th><th scope="col">Waktu publikasi (WIB)</th><th scope="col">Penanda aktif</th><th scope="col">Tindakan</th></tr></thead>
			<tbody>
				{#each history as item (item.id)}
					<tr><th scope="row">{item.revision}</th><td>{date.format(new Date(item.createdAt))}</td>
						<td>{item.rules.filter(({ enabled }) => enabled).length}</td>
						<td><button class="pg-button" disabled={busy} onclick={() => { copyDraft(item.rules); message = `Revisi ${item.revision} disalin ke draf.`; }}>Salin ke draf</button></td></tr>
				{/each}
			</tbody>
		</table></div>
		{#if nextBefore}<div><button class="pg-button" disabled={busy} onclick={() => void load(nextBefore ?? undefined)}>Muat revisi lama</button></div>{/if}
	</section>
{/if}

<style>
	.revision-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding-block: 10px; border-block: 1px solid var(--line); }
	.revision-summary h2 { font-size: .9rem; }
	.revision-summary details { max-width: 420px; font-size: .875rem; }
	.revision-summary summary { cursor: pointer; color: var(--accent-text); font-weight: 600; }
	.revision-summary details p { margin-top: 6px; overflow-wrap: anywhere; }
	.rules-workspace { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr)); align-items: start; gap: 16px; }
	.rule-panel { display: grid; min-width: 0; gap: 12px; }
	.rule-table { width: 100%; font-size: .875rem; }
	.rule-table :is(th, td) { padding: 6px 8px; overflow-wrap: anywhere; }
	.rule-table thead th { background: var(--raised); }
	.editor-table { table-layout: fixed; }
	.editor-table .column-active { width: 58px; text-align: center; }
	.editor-table .column-action { width: 88px; text-align: right; white-space: nowrap; }
	.rule-table input[type='checkbox'], .check input { width: 16px; height: 16px; flex: none; padding: 0; accent-color: var(--primary); }
	.row-remove { min-height: 36px; padding: 4px 6px; border: 0; background: transparent; color: var(--danger-text); font-weight: 600; cursor: pointer; }
	.row-remove:hover:not(:disabled) { text-decoration: underline; }
	.publish-form, .impact-form { display: grid; gap: 10px; padding-top: 12px; border-top: 1px solid var(--line); }
	.publish-form h3 { margin: 0; font-size: .95rem; font-weight: 650; }
	.sample-fields, .publish-actions, .impact-actions { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; }
	.sample-fields label, .publish-actions label { flex: 1 1 12rem; }
	.preview-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr)); gap: 10px; }
	.preview-fields :is(select, input), .sample-fields input, .publish-actions input { min-height: 40px; }
	.preview-fields :is(select, input) { min-width: 0; }
	.impact-actions { align-items: center; justify-content: space-between; }
	.check { display: flex; align-items: center; gap: 8px; }
	.preview-result { color: var(--accent-text); font-weight: 650; }
	.impact { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr)); gap: 8px 12px; margin: 0; padding-top: 10px; border-top: 1px solid var(--line); }
	.impact dt { color: var(--muted); font-size: .8rem; }
	.impact dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; }
</style>

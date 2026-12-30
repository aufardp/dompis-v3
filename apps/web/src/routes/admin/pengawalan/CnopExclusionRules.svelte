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
	const branches = $derived(geography.filter((row) => !region || row.regionId === region));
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
	<section class="pg-panel pg-stack" aria-labelledby="cnop-rules-active">
		<h3 id="cnop-rules-active">Aturan aktif · Revisi {active.revision}</h3>
		<p class="pg-muted">{date.format(new Date(active.createdAt))} WIB · Sumber Incident Domain</p>
		<p>{active.rules.filter(({ enabled }) => enabled).map(({ term }) => term).join(', ') || 'Tanpa penanda aktif'}</p>
	</section>

	<section class="pg-panel pg-stack" aria-labelledby="cnop-rules-draft">
		<div class="pg-head">
			<h3 id="cnop-rules-draft">Draf penanda</h3>
			<button class="pg-button" type="button" disabled={busy || draft.length >= tselCnopRuleLimit}
				onclick={() => { draft = [...draft, { term: '', enabled: true }]; }}>Tambah penanda</button>
		</div>
		{#if draft.length}
			<div class="pg-scroll"><table class="rule-table">
				<thead><tr><th scope="col">Kata atau frasa</th><th scope="col">Aktif</th><th scope="col">Tindakan</th></tr></thead>
				<tbody>
					{#each draft as rule, index (rule)}
						<tr>
							<td><input aria-label={`Penanda ${index + 1}`} bind:value={rule.term} maxlength={tselCnopTermLimit} disabled={busy} /></td>
							<td><input type="checkbox" aria-label={`Aktifkan penanda ${index + 1}`} bind:checked={rule.enabled} disabled={busy} /></td>
							<td><button type="button" class="pg-button" disabled={busy} aria-label={`Hapus penanda ${index + 1} dari draf`}
								onclick={() => { draft = draft.filter((entry) => entry !== rule); }}>Hapus</button></td>
						</tr>
					{/each}
				</tbody>
			</table></div>
		{:else}<p>Draf belum berisi penanda.</p>{/if}
		{#if !normalized}<p class="pg-error">Isi dengan penanda unik yang memakai huruf A–Z, angka, spasi, strip, atau garis bawah.</p>{/if}
	</section>

	<section class="pg-panel pg-stack" aria-labelledby="cnop-rules-preview">
		<h3 id="cnop-rules-preview">Pratinjau draf</h3>
		<form class="preview-fields" onsubmit={(event) => { event.preventDefault(); void preview('sample'); }}>
			<label>Contoh Incident Domain<input bind:value={sample} maxlength="512" disabled={busy} /></label>
			<button class="pg-button" disabled={busy || !normalized}>Uji contoh</button>
		</form>
		{#if sampleResult?.key === sampleKey}
			<p role="status">{sampleResult.reasons.length ? `Exclude · ${sampleResult.reasons.join(', ')}` : 'Include'}</p>
		{/if}
		<form class="pg-stack" onsubmit={(event) => { event.preventDefault(); void preview('impact'); }}>
			<div class="preview-fields">
				<label>Bulan laporan<input type="month" bind:value={month} max={jakartaDate().slice(0, 7)} required disabled={busy} /></label>
				<label>Region<select bind:value={region} onchange={() => { branch = ''; }} disabled={busy || !regions.length}>
					<option value="">Semua Region</option>
					{#each regions as [id, name] (id)}<option value={id}>{name}</option>{/each}
				</select></label>
				<label>Branch<select bind:value={branch} disabled={busy || !branches.length}>
					<option value="">Semua Branch</option>
					{#each branches as row (row.branchId)}<option value={row.branchId}>{row.branchName}</option>{/each}
				</select></label>
				<button class="pg-button" disabled={busy || !normalized || !month}>Hitung dampak</button>
			</div>
			<label class="check"><input type="checkbox" bind:checked={compareLegacy} disabled={busy} /> Bandingkan dengan aturan lama dari Actual Solution</label>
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

	<form class="pg-panel pg-stack" onsubmit={(event) => { event.preventDefault(); void publish(); }}>
		<h3>Terbitkan revisi</h3>
		<p class="pg-muted">Revisi terbit langsung berlaku pada laporan TTR CNOP, termasuk periode sebelumnya.</p>
		<label>Konfirmasi kata sandi Superadmin<input type="password" bind:value={currentPassword}
			autocomplete="current-password" maxlength="1024" required disabled={busy || !dirty} /></label>
		{#if noActiveRules && dirty}<label class="check"><input type="checkbox" bind:checked={confirmEmpty} disabled={busy} />
			Saya mengonfirmasi aturan tanpa penanda aktif.</label>{/if}
		<div><button class="pg-button pg-primary" disabled={busy || !normalized || !dirty || !currentPassword || (noActiveRules && !confirmEmpty)}>Terbitkan aturan</button></div>
	</form>

	<section class="pg-panel pg-stack" aria-labelledby="cnop-rules-history">
		<h3 id="cnop-rules-history">Riwayat revisi</h3>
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
	.preview-fields { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; }
	.preview-fields label { flex: 1 1 10rem; }
	.pg-panel > label { max-width: 26rem; }
	.rule-table { width: 100%; }
	.rule-table :is(th, td) { overflow-wrap: anywhere; }
	.rule-table input[type='checkbox'], .check input { width: auto; }
	.check { display: flex; align-items: center; gap: 8px; }
	.impact { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 8px 12px; }
	.impact dd { margin: 0; font-weight: 650; }
</style>

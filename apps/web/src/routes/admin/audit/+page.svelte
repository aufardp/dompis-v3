<script lang="ts">
	import { onMount } from 'svelte';
	type AuditEventRow = { id: string; actorId: string | null; action: string; targetId: string | null; requestId: string; createdAt: string };
	let isLoadingAuditEvents = $state(true);
	let isLoadingAuditPage = $state(false);
	let canReadAuditEvents = $state(false);
	let auditEvents = $state<AuditEventRow[]>([]);
	let nextAuditEventCursor = $state<string | null>(null);
	let auditEventCursorHistory = $state<(string | null)[]>([null]);
	let currentAuditPageNumber = $state(0);
	let selectedTheme = $state<'light' | 'dark'>('dark');
	let auditPageMessage = $state('');
	onMount(() => {
		let storedThemePreference: string | null = null;
		try { storedThemePreference = localStorage.getItem('dompis-theme'); } catch { /* Theme persistence is optional. */ }
		const systemPrefersLightTheme = matchMedia('(prefers-color-scheme: light)').matches;
		applySelectedTheme(storedThemePreference === 'light' || storedThemePreference === 'dark' ? storedThemePreference : systemPrefersLightTheme ? 'light' : 'dark');
		void initializeAuditLogPage();
	});
	function applySelectedTheme(themeName: 'light' | 'dark'): void {
		selectedTheme = themeName; document.documentElement.dataset.theme = themeName;
		const themeColorMetaElement = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (themeColorMetaElement) themeColorMetaElement.content = themeName === 'light' ? '#F3F5F7' : '#111820';
	}
	async function requestJson<T>(requestUrl: string): Promise<T> {
		const httpResponse = await fetch(requestUrl, { credentials: 'same-origin', cache: 'no-store' });
		if (!httpResponse.ok) throw new Error(`http_${httpResponse.status}`);
		return await httpResponse.json() as T;
	}
	async function initializeAuditLogPage(): Promise<void> {
		isLoadingAuditEvents = true;
		try {
			const currentSession = await requestJson<{ globalScope: boolean; permissions: string[] }>('/auth/me');
			canReadAuditEvents = currentSession.globalScope && currentSession.permissions.includes('audit.read');
			if (!canReadAuditEvents) { auditPageMessage = 'Audit Log hanya tersedia untuk superadmin dengan cakupan global.'; return; }
			await loadAuditEventPage(null, 0);
		} catch (cause) {
			auditPageMessage = cause instanceof Error && cause.message === 'http_401'
				? 'Sesi tidak aktif. Masuk kembali untuk melihat catatan audit.' : 'Layanan belum tersedia. Coba lagi beberapa saat.';
		}
		finally { isLoadingAuditEvents = false; }
	}
	async function loadAuditEventPage(cursorAfterAuditEventId: string | null, targetPageNumber: number): Promise<boolean> {
		isLoadingAuditPage = true; auditPageMessage = '';
		try {
			const auditSearchParameters = new URLSearchParams({ limit: '50' });
			if (cursorAfterAuditEventId) auditSearchParameters.set('after', cursorAfterAuditEventId);
			const auditEventPage = await requestJson<{ events: AuditEventRow[]; nextCursor: string | null }>(`/api/admin/audit-events?${auditSearchParameters}`);
			auditEvents = auditEventPage.events; nextAuditEventCursor = auditEventPage.nextCursor; currentAuditPageNumber = targetPageNumber;
			return true;
		} catch (cause) {
			if (cursorAfterAuditEventId && cause instanceof Error && cause.message === 'http_400') {
				auditEventCursorHistory = [null]; nextAuditEventCursor = null; currentAuditPageNumber = 0;
				const recovered = await loadAuditEventPage(null, 0);
				if (recovered) return false;
			}
			auditPageMessage = cause instanceof Error && cause.message === 'http_403'
				? 'Akses ditolak. Hak akses akun mungkin telah berubah.' : 'Catatan audit gagal dimuat. Coba lagi.';
			return false;
		}
		finally { isLoadingAuditPage = false; }
	}
	async function loadNextAuditEventPage(): Promise<void> {
		if (!nextAuditEventCursor) return;
		const cursor = nextAuditEventCursor;
		if (await loadAuditEventPage(cursor, currentAuditPageNumber + 1)) auditEventCursorHistory = [...auditEventCursorHistory, cursor];
	}
	async function loadPreviousAuditEventPage(): Promise<void> {
		if (auditEventCursorHistory.length <= 1) return;
		const history = auditEventCursorHistory.slice(0, -1);
		if (await loadAuditEventPage(history.at(-1) ?? null, Math.max(currentAuditPageNumber - 1, 0))) auditEventCursorHistory = history;
	}
	function formatAuditTimestampInJakarta(timestamp: string): string {
		return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Jakarta' }).format(new Date(timestamp));
	}
</script>

<svelte:head><title>Audit Log · DOMPIS</title><meta name="description" content="Riwayat tindakan administrasi DOMPIS." /><meta name="theme-color" content="#111820" /></svelte:head>
<a class="skip-link" href="#audit-main">Lewati ke catatan audit</a>
<main id="audit-main" class="shell min-h-screen bg-canvas text-ink">
	<section class="intro"><p class="eyebrow">ADMINISTRASI <span>/</span> JEJAK TINDAKAN</p><div class="title-row"><div><h1>Audit Log</h1><p>Riwayat perubahan yang tercatat oleh sistem DOMPIS.</p></div><a class="back-link" href="/">← Beranda</a></div></section>
	{#if isLoadingAuditEvents}<section class="panel pending" aria-live="polite">Memeriksa sesi dan memuat catatan…</section>
	{:else if !canReadAuditEvents}<section class="panel denied" role="alert"><strong>Akses tidak tersedia</strong><p>{auditPageMessage}</p><a href="/">Kembali ke halaman utama</a></section>
	{:else}
		{#if auditPageMessage}<p class="notice" role="alert">{auditPageMessage}</p>{/if}
		<section class="panel"><div class="panel-title"><div><span class="eyebrow">REKAMAN TERBARU</span><h2>Tindakan administrasi</h2></div><span class="privacy-note">Metadata bebas tidak ditampilkan</span></div>
			<div class="table-wrap"><table><thead><tr><th>Waktu (WIB)</th><th>Tindakan</th><th>Actor ID</th><th>Target ID</th><th>Request ID</th></tr></thead><tbody>
				{#each auditEvents as auditEvent (auditEvent.id)}<tr><td>{formatAuditTimestampInJakarta(auditEvent.createdAt)}</td><td><span class="action">{auditEvent.action}</span></td><td class="mono">{auditEvent.actorId ?? 'Actor dihapus'}</td><td class="mono">{auditEvent.targetId ?? '—'}</td><td class="mono">{auditEvent.requestId}</td></tr>
				{:else}<tr><td colspan="5" class="empty">Belum ada catatan audit.</td></tr>{/each}
			</tbody></table></div>
			<footer class="pagination"><span>Halaman {currentAuditPageNumber + 1} · maksimum 50 catatan</span><div><button type="button" disabled={currentAuditPageNumber === 0 || isLoadingAuditPage} onclick={loadPreviousAuditEventPage}>Sebelumnya</button><button type="button" disabled={!nextAuditEventCursor || isLoadingAuditPage} onclick={loadNextAuditEventPage}>Berikutnya</button></div></footer>
		</section>
	{/if}
</main>

<style>
	:global(*){box-sizing:border-box}:global(body){margin:0;background:var(--canvas);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
	.skip-link{position:absolute;left:-9999px}.skip-link:focus{left:1rem;top:1rem;z-index:4;background:var(--surface);padding:12px}.shell{max-width:1440px;margin:auto;padding:0 48px 56px}.intro{padding:34px 0 25px}.eyebrow{font-size:10px;letter-spacing:.15em;font-weight:700;color:var(--muted)}.eyebrow span{color:var(--accent);padding:0 7px}.title-row{display:flex;align-items:flex-end;justify-content:space-between}.title-row h1{font-size:clamp(28px,3vw,38px);letter-spacing:-.04em;margin:12px 0 8px}.title-row p{margin:0;color:var(--muted);font-size:14px}.panel{background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-surface-large);box-shadow:var(--shadow);padding:24px}.panel-title{display:flex;justify-content:space-between;align-items:end;margin-bottom:15px}.panel-title h2{margin:6px 0 0;font-size:19px}.privacy-note{color:var(--muted);font-size:11px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;text-align:left}th{padding:11px 12px;color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.08em;border-bottom:1px solid var(--line);white-space:nowrap}td{padding:13px 12px;border-bottom:1px solid var(--line);font-size:12px;white-space:nowrap}.mono{font:10px ui-monospace,SFMono-Regular,monospace;color:var(--muted)}.action{display:inline-block;padding:5px 8px;background:var(--soft);border-radius:20px}.empty{padding:34px;text-align:center;color:var(--muted)}.pagination{display:flex;justify-content:space-between;align-items:center;padding-top:15px;color:var(--muted);font-size:11px}.pagination div{display:flex;gap:7px}.pagination button{background:var(--soft);color:var(--ink);border:1px solid var(--line);border-radius:7px;padding:8px 11px;cursor:pointer}.pagination button:disabled{opacity:.45;cursor:not-allowed}.notice,.denied,.pending{padding:18px 22px;margin:0 0 18px;color:var(--ink)}.denied p{color:var(--muted)}.denied a{color:#db586d}:focus-visible{outline:2px solid #db586d;outline-offset:2px}
	@media(max-width:800px){.shell{padding:0 22px 36px}.panel{padding:18px}}
	@media(max-width:600px){.shell{padding:0 15px 28px}.panel-title{align-items:flex-start;flex-direction:column;gap:10px}.pagination{align-items:flex-start;flex-direction:column;gap:10px}.pagination div{width:100%}.pagination button{flex:1}}
</style>

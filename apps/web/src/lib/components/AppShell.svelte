<script lang="ts">
	import { onMount, setContext } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { rolePages, rolePageForUrl, type RolePageId } from '@dompis/contracts';
	import Icon from '@iconify/svelte';
	import layoutDashboard from '@iconify-icons/lucide/layout-dashboard';
	import chartNoAxesCombined from '@iconify-icons/lucide/chart-no-axes-combined';
	import clock from '@iconify-icons/lucide/clock';
	import tableProperties from '@iconify-icons/lucide/table-properties';
	import fileChartColumn from '@iconify-icons/lucide/file-chart-column';
	import usersRound from '@iconify-icons/lucide/users-round';
	import network from '@iconify-icons/lucide/network';
	import arrowLeftRight from '@iconify-icons/lucide/arrow-left-right';
	import scrollText from '@iconify-icons/lucide/scroll-text';
import radio from '@iconify-icons/lucide/radio';
import download from '@iconify-icons/lucide/download';
	import logOut from '@iconify-icons/lucide/log-out';
	import sun from '@iconify-icons/lucide/sun';
	import moon from '@iconify-icons/lucide/moon';
	import menuIcon from '@iconify-icons/lucide/menu';
	import xIcon from '@iconify-icons/lucide/x';
	import bookOpen from '@iconify-icons/lucide/book-open';
	import bookText from '@iconify-icons/lucide/book-text';
	import packageIcon from '@iconify-icons/lucide/package';
	import wrench from '@iconify-icons/lucide/wrench';
	import refreshCcw from '@iconify-icons/lucide/refresh-ccw';
	import circleHelp from '@iconify-icons/lucide/circle-help';
	import { ticketManagementBuckets } from '#lib/ticket-management-buckets.js';
	import type { Snippet } from 'svelte';

	type Session = { username: string; displayName: string; globalScope: boolean; permissions: string[]; pageDenials: string[]; iofnEnabled?: boolean };
	let { children }: { children: Snippet } = $props();
	let session = $state<Session | null>(null);
	let sessionLoading = $state(true);
	let activePage = $derived(rolePageForUrl(page.url));
	let workspace = $derived(rolePages.find((entry) => canOpen(entry.id))?.href ?? '/');
	setContext('can-open-dompis-page', canOpen);
	let theme = $state<'light' | 'dark'>('dark');
	let drawerOpen = $state(false);
	let logoutError = $state('');
	let currentPath = $derived(page.url.pathname);
	const inPengawalan = $derived(currentPath === '/pengawalan' || currentPath.startsWith('/pengawalan/'));
	const showIofn = $derived(session?.iofnEnabled === true && canOpen('pengawalan') && session.permissions.includes('tickets.read'));
	const iofnActive = $derived(showIofn && (currentPath === '/pengawalan' || currentPath === '/pengawalan/iofn'));
	const eventActive = $derived(inPengawalan && currentPath !== '/pengawalan/iofn' && !iofnActive);
	setContext('show-pengawalan-iofn', () => showIofn);

	const primaryLinks = [
		{ href: '/ticket-management', label: 'Ticket Management', icon: layoutDashboard },
		{ href: '/monitoring-gamas', label: 'Monitoring GAMAS', icon: network },
		{ href: '/reports?view=semesta', view: 'semesta', label: 'Semesta', icon: chartNoAxesCombined }
	] satisfies { href: string; view?: string; label: string; icon: typeof usersRound }[];
	const workorderLinks = [
		{ id: 'rekap-workorder', href: '/reports?view=rekap', label: 'Rekap Workorder', icon: tableProperties },
		{ id: 'detail-wo-hi', href: '/reports?view=detail', label: 'Detail WO HI', icon: fileChartColumn },
		{ id: 'monitoring-durasi', href: '/monitoring-durasi', label: 'Monitoring Durasi', icon: clock }
	] as const;
	const visibleWorkorderLinks = $derived(workorderLinks.filter((link) => canOpen(link.id)));
	const bucketIcons = {
		kpi_customer: bookOpen,
		kpi_proactive: bookText,
		gamas: network,
		non_kpi_unspec: packageIcon,
		non_technical: wrench,
		sqm_update: refreshCcw,
		obsolete: packageIcon,
		unknown: circleHelp
	};

	function canOpen(id: RolePageId): boolean {
		const entry = rolePages.find((item) => item.id === id);
		return Boolean(session && entry && !session.pageDenials.includes(id) &&
			(!('global' in entry) || session.globalScope) && entry.permissions.every((code) => session?.permissions.includes(code)));
	}

	function linkIsActive(link: (typeof primaryLinks)[number]): boolean {
		if (link.href === '/ticket-management') return currentPath === link.href || currentPath.startsWith(`${link.href}/`);
		if (link.href === '/monitoring-gamas') return currentPath === link.href;
		if (currentPath !== '/reports') return false;
		const selectedView = page.url.searchParams.get('view') ?? 'semesta';
		return 'view' in link && selectedView === link.view;
	}

	function adminLinks(): { href: string; label: string; icon: typeof usersRound }[] {
		if (!session) return [];
		const permissions = new Set(session.permissions);
		const links: { href: string; label: string; icon: typeof usersRound }[] = [];
		if (session.globalScope && permissions.has('users.manage')) {
			if (canOpen('users')) links.push({ href: '/admin/users', label: 'Pengguna', icon: usersRound });
			links.push({ href: '/admin/page-access', label: 'Akses Halaman', icon: usersRound });
		}
		if (canOpen('organization')) links.push({ href: '/admin/organization', label: 'Pengelolaan Organisasi', icon: network });
		if (canOpen('organization-move')) links.push({ href: '/admin/organization/move', label: 'Pindah unit', icon: arrowLeftRight });
		if (canOpen('pengawalan-admin')) links.push({ href: '/admin/pengawalan', label: 'Kelola Pengawalan', icon: bookOpen });
		if (canOpen('audit')) links.push({ href: '/admin/audit', label: 'Audit log', icon: scrollText });
		if (canOpen('sync')) links.push({ href: '/admin/sync', label: 'Sinkronisasi', icon: radio });
		if (canOpen('incident')) links.push({ href: '/admin/nossa-ingestion', label: 'Tarik incident NOSSA', icon: download });
		return links;
	}

	function isAdminLinkActive(href: string): boolean {
		return currentPath === href;
	}

	function applyTheme(next: 'light' | 'dark'): void {
		theme = next;
		document.documentElement.dataset.theme = next;
		const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (meta) meta.content = next === 'light' ? '#F3F5F7' : '#111820';
	}

	function toggleTheme(): void {
		const next = theme === 'dark' ? 'light' : 'dark';
		try { localStorage.setItem('dompis-theme', next); } catch { /* Theme works for this session even when storage is unavailable. */ }
		applyTheme(next);
	}

	async function loadSession(): Promise<void> {
		try {
			const response = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
			if (response.ok) {
				session = await response.json() as Session;
				return;
			}
			if (response.status === 401) await goto('/', { replaceState: true });
		} catch { /* Route-level auth and API guards remain authoritative. */ }
		finally { sessionLoading = false; }
	}

	async function checkSession(): Promise<void> {
		try {
			const response = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
			if (response.status === 401) {
				session = null;
				await goto('/', { replaceState: true });
			}
			else if (response.ok) session = await response.json() as Session;
		} catch { /* A temporary network/database outage must not log the user out. */ }
	}

	function onWindowFocus(): void {
		void checkSession();
	}

	async function csrfToken(): Promise<string> {
		const response = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
		if (!response.ok) throw new Error('csrf_unavailable');
		const payload: unknown = await response.json();
		if (typeof payload !== 'object' || payload === null || !('csrfToken' in payload) || typeof payload.csrfToken !== 'string') throw new Error('csrf_invalid');
		return payload.csrfToken;
	}

	async function logout(): Promise<void> {
		logoutError = '';
		try {
			const token = await csrfToken();
			const response = await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'x-csrf-token': token } });
			if (!response.ok) throw new Error('logout_failed');
			await goto('/');
		} catch {
			logoutError = 'Belum berhasil keluar. Coba lagi.';
		}
	}

	function onWindowKeyDown(event: KeyboardEvent): void {
		if (event.key === 'Escape') drawerOpen = false;
	}

	onMount(() => {
		let stored: string | null = null;
		try { stored = localStorage.getItem('dompis-theme'); } catch { /* Stored preference is optional. */ }
		const systemPrefersLight = matchMedia('(prefers-color-scheme: light)').matches;
		applyTheme(stored === 'light' || stored === 'dark' ? stored : systemPrefersLight ? 'light' : 'dark');
		void loadSession();
		const sessionTimer = window.setInterval(() => { void checkSession(); }, 30_000);
		window.addEventListener('focus', onWindowFocus);
		return () => {
			window.clearInterval(sessionTimer);
			window.removeEventListener('focus', onWindowFocus);
		};
	});

	$effect(() => {
		page.url.pathname;
		drawerOpen = false;
	});
</script>

<svelte:window onkeydown={onWindowKeyDown} />

<div class="application-frame">
	{#if drawerOpen}<button class="drawer-scrim" type="button" aria-label="Tutup navigasi" onclick={() => drawerOpen = false}></button>{/if}
	<aside class:drawer-open={drawerOpen} class="application-sidebar" aria-label="Menu DOMPIS">
		<a class="brand" href={workspace} aria-label="DOMPIS, ruang kerja">
			<span class="brand-mark">D</span><span class="brand-name">DOMPIS</span>
			<span class="brand-edition">OPERATIONS</span>
		</a>
		{#if primaryLinks.some((link) => rolePages.some((entry) => entry.href === link.href && canOpen(entry.id))) || visibleWorkorderLinks.length || canOpen('pengawalan')}
			<div class="nav-group">
				<p class="nav-heading">Ruang kerja</p>
				<nav aria-label="Menu utama">
					{#each primaryLinks.filter((link) => rolePages.some((entry) => entry.href === link.href && canOpen(entry.id))) as link (link.href)}
						<a href={link.href} class:active={linkIsActive(link)} aria-current={link.href === '/ticket-management' ? currentPath === link.href ? 'page' : undefined : linkIsActive(link) ? 'page' : undefined} onclick={(event) => { event.preventDefault(); drawerOpen = false; void goto(link.href); }}>
							<Icon icon={link.icon} width="19" height="19" aria-hidden="true" /><span>{link.label}</span>
						</a>
						{#if link.href === '/ticket-management'}
							<div class="bucket-links" aria-label="Bucket ticket">
								{#each ticketManagementBuckets as bucket (bucket.value)}
									<a href={bucket.href} class:active={currentPath === bucket.href} aria-current={currentPath === bucket.href ? 'page' : undefined} onclick={() => drawerOpen = false}>
										<Icon icon={bucketIcons[bucket.value]} width="16" height="16" aria-hidden="true" /><span>{bucket.label}</span>
									</a>
								{/each}
							</div>
							{#if visibleWorkorderLinks[0]}
								<a href={visibleWorkorderLinks[0].href} class:active={visibleWorkorderLinks.some((item) => item.id === activePage?.id)} onclick={() => drawerOpen = false}>
									<Icon icon={tableProperties} width="19" height="19" aria-hidden="true" /><span>Workorder</span>
								</a>
								<div class="bucket-links" aria-label="Workorder">
									{#each visibleWorkorderLinks as item (item.id)}
										<a href={item.href} class:active={activePage?.id === item.id} aria-current={activePage?.id === item.id ? 'page' : undefined} onclick={() => drawerOpen = false}>
											<Icon icon={item.icon} width="16" height="16" aria-hidden="true" /><span>{item.label}</span>
										</a>
									{/each}
								</div>
							{/if}
						{/if}
					{/each}
					{#if visibleWorkorderLinks[0] && !canOpen('ticket-management')}
						<a href={visibleWorkorderLinks[0].href} class:active={visibleWorkorderLinks.some((item) => item.id === activePage?.id)} onclick={() => drawerOpen = false}>
							<Icon icon={tableProperties} width="19" height="19" aria-hidden="true" /><span>Workorder</span>
						</a>
						<div class="bucket-links" aria-label="Workorder">
							{#each visibleWorkorderLinks as item (item.id)}
								<a href={item.href} class:active={activePage?.id === item.id} aria-current={activePage?.id === item.id ? 'page' : undefined} onclick={() => drawerOpen = false}>
									<Icon icon={item.icon} width="16" height="16" aria-hidden="true" /><span>{item.label}</span>
								</a>
							{/each}
						</div>
					{/if}
					{#if canOpen('pengawalan')}
						<a href="/pengawalan" class:active={inPengawalan} onclick={() => drawerOpen = false}>
							<Icon icon={bookOpen} width="19" height="19" aria-hidden="true" /><span>Pengawalan</span>
						</a>
						<div class="bucket-links" role="group" aria-label="Submenu Pengawalan">
							{#if showIofn}
								<a href="/pengawalan/iofn" class:active={iofnActive} aria-current={iofnActive ? 'page' : undefined} onclick={() => drawerOpen = false}>
									<Icon icon={chartNoAxesCombined} width="16" height="16" aria-hidden="true" /><span>IOFN</span>
								</a>
							{/if}
							<a href="/pengawalan/event" class:active={eventActive}
								aria-current={eventActive ? currentPath === '/pengawalan/event' || currentPath === '/pengawalan' ? 'page' : 'location' : undefined}
								onclick={() => drawerOpen = false}>
								<Icon icon={bookText} width="16" height="16" aria-hidden="true" /><span>Event</span>
							</a>
						</div>
					{/if}
				</nav>
			</div>
		{/if}
		{#if adminLinks().length}
			<div class="nav-group admin-group">
				<p class="nav-heading">Administrasi</p>
				<nav aria-label="Menu administrasi">
					{#each adminLinks() as link (link.href)}
						<a href={link.href} class:active={isAdminLinkActive(link.href)} aria-current={isAdminLinkActive(link.href) ? 'page' : undefined} onclick={() => drawerOpen = false}>
							<Icon icon={link.icon} width="19" height="19" aria-hidden="true" /><span>{link.label}</span>
						</a>
					{/each}
				</nav>
			</div>
		{/if}
		<div class="sidebar-footer">
			<button class="utility-link" type="button" onclick={toggleTheme}>
				<Icon icon={theme === 'dark' ? sun : moon} width="18" height="18" aria-hidden="true" />
				<span>{theme === 'dark' ? 'Mode terang' : 'Mode gelap'}</span>
			</button>
			{#if session}
				<div class="account-card">
					<span class="account-avatar" aria-hidden="true">{(session.displayName || session.username).slice(0, 1).toUpperCase()}</span>
					<span class="account-label"><strong>{session.displayName || session.username}</strong><small>{session.globalScope ? 'Akses global' : 'Akun operasional'}</small></span>
					<button class="logout-button" type="button" aria-label="Keluar dari DOMPIS" title="Keluar" onclick={logout}><Icon icon={logOut} width="17" height="17" aria-hidden="true" /></button>
				</div>
			{/if}
			{#if logoutError}<p class="logout-error" role="alert">{logoutError}</p>{/if}
		</div>
	</aside>
	<section class="application-content">
		<div class="mobile-bar">
			<button class="mobile-menu-button" type="button" aria-label="Buka menu" aria-expanded={drawerOpen} onclick={() => drawerOpen = !drawerOpen}><Icon icon={drawerOpen ? xIcon : menuIcon} width="21" height="21" aria-hidden="true" /></button>
			<a href={workspace} class="mobile-brand"><span class="brand-mark">D</span> DOMPIS</a>
		</div>
		{#if sessionLoading}
			<p class="route-notice" role="status">Memeriksa akses halaman…</p>
		{:else if !session}
			<p class="route-notice" role="alert">Akses belum dapat diperiksa. <button type="button" onclick={loadSession}>Coba lagi</button></p>
		{:else if activePage && !canOpen(activePage.id)}
			<section class="route-notice" aria-label="Akses halaman"><h1>Akses halaman dibatasi</h1><p>Role Anda tidak memiliki akses ke {activePage.label}.</p><a href={workspace}>Kembali ke ruang kerja</a></section>
		{:else}
			{@render children()}
		{/if}
	</section>
</div>

<style>
	.route-notice { margin: 24px; color: var(--text); }
	.application-frame { min-height: 100vh; }
	.application-sidebar { position: fixed; inset: 0 auto 0 0; z-index: 40; display: flex; flex-direction: column; width: 256px; padding: 27px 18px 16px; overflow-y: auto; color: #e7edf2; background: #17212a; }
	.brand { display: grid; grid-template-columns: 37px 1fr; grid-template-rows: 22px 18px; align-items: center; column-gap: 11px; margin: 0 7px 40px; color: inherit; text-decoration: none; }
	.brand-mark { grid-row: 1 / 3; display: grid; width: 36px; height: 36px; place-items: center; border-radius: 10px; color: #fff; background: var(--primary); font-size: 16px; font-weight: 800; }
	.brand-name { align-self: end; font-size: 14px; font-weight: 760; letter-spacing: .08em; }
	.brand-edition { align-self: start; color: #aab6c0; font-size: 9px; font-weight: 600; letter-spacing: .12em; }
	.nav-group { margin-bottom: 27px; }
	.nav-heading { margin: 0 0 9px 11px; color: #aab6c0; font-size: 11px; font-weight: 600; }
	nav { display: grid; gap: 3px; }
	nav a,.utility-link { min-height: 44px; display: flex; align-items: center; gap: 12px; padding: 0 12px; border: 0; border-radius: 7px; color: #c5cfd7; background: transparent; font: inherit; font-size: 13px; text-align: left; text-decoration: none; transition: background-color 120ms ease,color 120ms ease; }
	.bucket-links { display: grid; gap: 1px; margin: 2px 0 9px 20px; padding-left: 10px; border-left: 1px solid #35424e; }
	.bucket-links a { min-height: 35px; display: flex; align-items: center; gap: 9px; padding: 0 9px; border-radius: 6px; color: #aab6c0; font-size: 12px; text-decoration: none; transition: background-color 120ms ease,color 120ms ease; }
	.bucket-links a:hover,.bucket-links a.active { color: #fff; background: #26333e; }
	.bucket-links a.active :global(svg) { color: var(--sidebar-active-icon); }
	nav a:hover,.utility-link:hover { color: #fff; background: #26333e; }
	nav a.active { color: #fff; background: #29343e; font-weight: 620; }
	nav a.active :global(svg) { color: var(--sidebar-active-icon); }
	.admin-group { padding-top: 19px; border-top: 1px solid #35424e; }
	.sidebar-footer { display: grid; gap: 8px; margin-top: auto; }
	.utility-link { width: 100%; cursor: pointer; }
	.account-card { display: grid; grid-template-columns: 34px minmax(0,1fr) 30px; align-items: center; gap: 9px; padding: 12px 3px 2px; border-top: 1px solid #35424e; }
	.account-avatar { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; color: #eff3f6; background: #35424e; font-size: 12px; font-weight: 700; }
	.account-label { display: grid; min-width: 0; gap: 3px; }
	.account-label strong { overflow: hidden; color: #eff3f6; font-size: 12px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
	.account-label small { color: #aab6c0; font-size: 10px; }
	.logout-button,.mobile-menu-button { display: grid; width: 32px; height: 32px; place-items: center; border: 0; border-radius: 6px; color: #c5cfd7; background: transparent; cursor: pointer; }
	.logout-button:hover { color: white; background: #35424e; }
	.logout-error { margin: 0 4px; color: var(--danger-text); font-size: 11px; }
	.application-content { min-width: 0; min-height: 100vh; margin-left: 256px; background: var(--canvas); }
	.mobile-bar { display: none; }
	.drawer-scrim { display: none; }
	@media (max-width: 760px) {
		.application-sidebar { visibility: hidden; transform: translateX(-102%); transition: transform 180ms ease,visibility 0s linear 180ms; box-shadow: 14px 0 32px rgb(0 0 0 / 20%); }
		.application-sidebar.drawer-open { visibility: visible; transform: translateX(0); transition: transform 180ms ease,visibility 0s; }
		.drawer-scrim { position: fixed; inset: 0; z-index: 39; display: block; border: 0; background: rgb(8 13 18 / 56%); }
		.application-content { margin-left: 0; padding-top: 52px; }
		.mobile-bar { position: fixed; inset: 0 0 auto; z-index: 30; display: flex; height: 52px; align-items: center; gap: 11px; padding: 0 13px; border-bottom: 1px solid var(--line); background: var(--surface); }
		.mobile-menu-button { color: var(--text); }
		.mobile-brand { display: flex; align-items: center; gap: 8px; color: var(--text); font-size: 12px; font-weight: 740; letter-spacing: .07em; text-decoration: none; }
		.mobile-brand .brand-mark { width: 28px; height: 28px; border-radius: 7px; font-size: 13px; }
	}
	@media (prefers-reduced-motion: reduce) { .application-sidebar { transition: none; } }
</style>

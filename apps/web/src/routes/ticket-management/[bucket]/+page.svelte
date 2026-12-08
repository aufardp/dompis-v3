<script lang="ts">
	import TicketManagementPage from '#lib/components/ticket-management/TicketManagementPage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

{#key data.bucket}
	<TicketManagementPage routeBucket={data.bucket} />
{/key}

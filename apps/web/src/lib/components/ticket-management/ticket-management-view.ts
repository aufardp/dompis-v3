export type TicketManagementView = 'all' | 'b2c' | 'b2b' | 'validation' | 'close';

export interface TicketManagementOverviewCounts {
	total: number;
	kpiSeg: { b2c: number; b2b: number };
	needsValidation: number;
}

const viewParameterKeys = ['kpiSeg', 'needsValidation', 'lifecycle'] as const;

export function applyTicketManagementView(
	currentParameters: URLSearchParams,
	view: TicketManagementView
): URLSearchParams {
	const parameters = new URLSearchParams(currentParameters);
	for (const key of viewParameterKeys) parameters.delete(key);

	if (view === 'close') {
		parameters.set('population', 'closed_today');
		parameters.set('lifecycle', 'closed');
	} else {
		parameters.set('population', 'open');
		parameters.set('lifecycle', 'open');
		if (view === 'validation') parameters.set('needsValidation', 'true');
		else if (view === 'b2c' || view === 'b2b') parameters.set('kpiSeg', view);
	}

	return parameters;
}

export function readTicketManagementView(parameters: URLSearchParams): TicketManagementView {
	if (parameters.get('lifecycle') === 'closed') return 'close';
	if (parameters.get('needsValidation') === 'true') return 'validation';
	const kpiSeg = parameters.get('kpiSeg');
	return kpiSeg === 'b2c' || kpiSeg === 'b2b' ? kpiSeg : 'all';
}

export function ticketManagementTabCount(
	view: TicketManagementView,
	overview: TicketManagementOverviewCounts | null,
	closeCount: number | null = null
): number | null {
	if (view === 'close') return closeCount;
	if (!overview) return null;
	if (view === 'validation') return overview.needsValidation;
	if (view === 'b2c' || view === 'b2b') return overview.kpiSeg[view];
	return overview.total;
}

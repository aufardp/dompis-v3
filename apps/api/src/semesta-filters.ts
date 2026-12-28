import { t } from 'elysia';
import type { TicketListFilters } from '@dompis/db';
import { resolveSemestaWindow, type ResolvedSemestaWindow } from './report-time';

const date = t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const bucket = t.Union([
	t.Literal('kpi_customer'), t.Literal('kpi_proactive'), t.Literal('non_kpi_unspec'), t.Literal('gamas'),
	t.Literal('non_technical'), t.Literal('sqm_update'), t.Literal('obsolete'), t.Literal('unknown')
]);

export const semestaQuerySchema = t.Object({
	period: t.Optional(t.Union([t.Literal('30d'), t.Literal('90d'), t.Literal('ytd'), t.Literal('all'), t.Literal('custom')])),
	dateFrom: t.Optional(date), dateTo: t.Optional(date),
	reportedDateFrom: t.Optional(date), reportedDateTo: t.Optional(date),
	statusDateFrom: t.Optional(date), statusDateTo: t.Optional(date),
	lifecycle: t.Optional(t.Union([t.Literal('open'), t.Literal('closed'), t.Literal('unknown')])),
	status: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
	bucket: t.Optional(bucket),
	kpiSeg: t.Optional(t.Union([t.Literal('b2c'), t.Literal('b2b'), t.Literal('netral'), t.Literal('unknown')])),
	jenisTiket1: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	jenisTiket2: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	classificationFlag: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
	incident: t.Optional(t.String({ minLength: 1, maxLength: 100, pattern: '^[A-Za-z0-9_-]+$' })),
	areaId: t.Optional(t.String({ format: 'uuid' })),
	regionId: t.Optional(t.String({ format: 'uuid' })),
	branchId: t.Optional(t.String({ format: 'uuid' })),
	serviceAreaId: t.Optional(t.String({ format: 'uuid' })),
	workzoneId: t.Optional(t.String({ format: 'uuid' }))
});

export type SemestaQuery = {
	period?: '30d' | '90d' | 'ytd' | 'all' | 'custom';
	dateFrom?: string; dateTo?: string; reportedDateFrom?: string; reportedDateTo?: string; statusDateFrom?: string; statusDateTo?: string;
	lifecycle?: 'open' | 'closed' | 'unknown'; status?: string;
	bucket?: TicketListFilters['bucket']; kpiSeg?: 'b2c' | 'b2b' | 'netral' | 'unknown';
	jenisTiket1?: string; jenisTiket2?: string; classificationFlag?: string; incident?: string;
	areaId?: string; regionId?: string; branchId?: string; serviceAreaId?: string; workzoneId?: string;
};

export interface ResolvedSemestaFilters {
	readonly window: ResolvedSemestaWindow;
	readonly filters: TicketListFilters;
}

function validateText(value: string | undefined): string | undefined {
	if (value === undefined) return undefined;
	const normalized = value.trim();
	if (!normalized || /[\\u0000-\\u001f\\u007f]/.test(normalized)) throw new Error('semesta_filter_invalid');
	return normalized;
}

export function resolveSemestaFilters(query: SemestaQuery, now = new Date()): ResolvedSemestaFilters {
	const preset = resolveSemestaWindow(query.period, query.dateFrom, query.dateTo, now);
	const window = query.reportedDateFrom !== undefined || query.reportedDateTo !== undefined
		? { ...resolveSemestaWindow('custom', query.reportedDateFrom, query.reportedDateTo, now), period: preset.period }
		: preset;
	let statusWindow: ResolvedSemestaWindow | undefined;
	if (query.statusDateFrom || query.statusDateTo) {
		statusWindow = resolveSemestaWindow('custom', query.statusDateFrom, query.statusDateTo, now);
	}
	const status = validateText(query.status);
	const jenisTiket1 = validateText(query.jenisTiket1);
	const jenisTiket2 = validateText(query.jenisTiket2);
	const classificationFlag = validateText(query.classificationFlag);
	return {
		window,
		filters: {
			population: 'all',
			...(window.from ? { reportedAtFrom: window.from } : {}),
			...(window.before ? { reportedAtBefore: window.before } : {}),
			...(statusWindow?.from ? { statusAtFrom: statusWindow.from } : {}),
			...(statusWindow?.before ? { statusAtBefore: statusWindow.before } : {}),
			...(query.lifecycle ? { lifecycle: query.lifecycle } : {}), ...(status ? { status } : {}),
			...(query.bucket ? { bucket: query.bucket } : {}), ...(query.kpiSeg ? { kpiSeg: query.kpiSeg } : {}),
			...(jenisTiket1 ? { jenisTiket1 } : {}), ...(jenisTiket2 ? { jenisTiket2 } : {}),
			...(classificationFlag ? { classificationFlag } : {}), ...(query.incident ? { incident: query.incident.trim().toUpperCase() } : {}),
			...(query.areaId ? { areaId: query.areaId } : {}), ...(query.regionId ? { regionId: query.regionId } : {}),
			...(query.branchId ? { branchId: query.branchId } : {}), ...(query.serviceAreaId ? { serviceAreaId: query.serviceAreaId } : {}),
			...(query.workzoneId ? { workzoneId: query.workzoneId } : {})
		}
	};
}

export function semestaFilterFingerprint(window: ResolvedSemestaWindow, filters: TicketListFilters): string {
	return JSON.stringify({
		period: window.period,
		filters: { ...filters, reportedAtFrom: filters.reportedAtFrom?.toISOString(), reportedAtBefore: filters.reportedAtBefore?.toISOString(), statusAtFrom: filters.statusAtFrom?.toISOString(), statusAtBefore: filters.statusAtBefore?.toISOString() }
	});
}

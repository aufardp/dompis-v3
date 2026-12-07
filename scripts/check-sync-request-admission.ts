import { SQL } from 'bun';
import { getVerifiedTestDatabaseUrl } from '../packages/db/src/test-database-guard';
import { admit, complete, freshState, readState } from './dase/request-admission';

const name = 'dompis_v3_test_dase_admission';
const url = getVerifiedTestDatabaseUrl(Bun.env.DASE_ADMISSION_DATABASE_URL, name);
const first = new SQL({ url,max:1 });
const second = new SQL({ url,max:1 });
const key = 'synthetic-shared-key';
function assert(value: unknown, message: string): asserts value {
	if (!value) throw new Error(message);
}

function claim(db: SQL, now: number) {
	return db.begin(async tx => {
		const [row] = await tx`SELECT state FROM public.dase_gate WHERE key_label=${key} FOR UPDATE`;
		const decision = admit(readState(row?.state), now, {live:true,review:true});
		if (decision.kind === 'admitted') {
			await tx`UPDATE public.dase_gate SET state=${JSON.stringify(decision.state)}::text::jsonb WHERE key_label=${key}`;
		}
		return decision;
	});
}

try {
	const [target] = await first`SELECT current_database() AS name,inet_server_addr() IS NULL AS socket,
		current_setting('port') AS port,current_setting('listen_addresses') AS addresses`;
	assert(target?.name === name && target.socket && target.port === '55473' && target.addresses === '', 'dase_gate_target_rejected');
	await first`CREATE TABLE public.dase_gate(key_label text PRIMARY KEY,state jsonb NOT NULL)`;
	await first`INSERT INTO public.dase_gate VALUES (${key},${JSON.stringify(freshState())}::text::jsonb)`;

	const [stored] = await first`SELECT jsonb_typeof(state) AS type FROM public.dase_gate WHERE key_label=${key}`;
	assert(stored?.type === 'object', 'dase_gate_invalid_json_storage');

	const races = await Promise.all([claim(first, 1000),claim(second,1000)]);
	const granted = races.filter(decision=>decision.kind==='admitted');
	assert(granted.length===1 && races.filter(decision=>decision.kind==='waiting').length===1,'dase_gate_double_admission');
	const attempt = granted[0]!.attempt;
	await first.begin(async tx => {
		const [row] = await tx`SELECT state FROM public.dase_gate WHERE key_label=${key} FOR UPDATE`;
		const next = complete(readState(row?.state),attempt,1250,{status:429,retryAfter:'120'});
		await tx`UPDATE public.dase_gate SET state=${JSON.stringify(next)}::text::jsonb WHERE key_label=${key}`;
	});
	await Promise.all([first.close(),second.close()]);
	const restarted = new SQL({url,max:1});
	try {
		const before = await claim(restarted,121249);
		assert(before.kind==='waiting'&&before.until===121250,'dase_gate_cooldown_lost');
		const after = await claim(restarted,121250);
		assert(after.kind==='admitted','dase_gate_post_cooldown_rejected');
		console.log(JSON.stringify({ contenders:2,admitted:1,waiting:1,cooldownMs:120000,restartVerified:true }));
	} finally {
		await restarted.close();
	}
} finally {
	await Promise.all([first.close(),second.close()]);
}

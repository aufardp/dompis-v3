import { expect, test } from 'bun:test';
import { admit, complete, freshState, readState } from './request-admission';

test('one request slot covers both queues and background gets three of ten turns', () => {
	let state = freshState();
	const lanes = [];
	for (let i = 0; i < 10; i++) {
		const ticket = admit(state, i*3000, { live:true, review:true });
		expect(ticket.kind).toBe('admitted');
		if (ticket.kind !== 'admitted') throw new Error('fixture_admission_failed');
		lanes.push(ticket.lane);
		expect(admit(ticket.state, i*3000, { live:true,review:true }).kind).toBe('waiting');
		state = complete(ticket.state, ticket.attempt, i*3000, { status:200 });
	}
	expect(lanes.filter(lane => lane === 'review')).toHaveLength(3);
});

test('429 cooldown survives a serialized restart and stops every lane', () => {
	const ticket = admit(freshState(), 1000, { live:true, review:false });
	if (ticket.kind !== 'admitted') throw new Error('fixture_admission_failed');
	const next = complete(ticket.state, ticket.attempt, 1150, { status:429, retryAfter:'120' });
	const restored = readState(JSON.parse(JSON.stringify(next)));
	expect(admit(restored, 121149, { live:false, review:true })).toEqual({ kind:'waiting', until:121150 });
	expect(admit(restored, 121150, { live:false, review:true }).kind).toBe('admitted');
});

test('401 pauses the key, including after restart; 422 does not start a retry loop', () => {
	const ticket = admit(freshState(), 0, { live:true,review:true });
	if (ticket.kind !== 'admitted') throw new Error('fixture_admission_failed');
	const paused = complete(ticket.state,ticket.attempt,500,{status:401});
	expect(admit(readState(JSON.parse(JSON.stringify(paused))), 120000, {live:false,review:true}).kind).toBe('auth_paused');
	const invalid = complete(ticket.state,ticket.attempt,500,{status:422});
	expect(invalid.failures).toBe(0);
	expect(admit(invalid,3000,{live:false,review:true}).kind).toBe('admitted');
});

test('three 502/timeout failures open one recovery probe and success resets the circuit', () => {
	let state=freshState();
	for (const [i,status] of [502,'transport',502].entries()) {
		const ticket=admit(state,i*4000,{live:true,review:true});
		if (ticket.kind!=='admitted') throw new Error('fixture_admission_failed');
		state=complete(ticket.state,ticket.attempt,i*4000+100,{status:status as 502|'transport'});
	}
	expect(admit(state,38099,{live:true,review:false})).toEqual({kind:'waiting',until:38100});
	const probe=admit(state,38100,{live:true,review:false});
	if(probe.kind!=='admitted') throw new Error('fixture_probe_failed');
	expect(admit(probe.state,38101,{live:true,review:true}).kind).toBe('waiting');
	expect(complete(probe.state,probe.attempt,38500,{status:200}).failures).toBe(0);
});

test('expired attempt can be replaced; late completion and corrupted state fail closed', () => {
	const ticket=admit(freshState(),0,{live:true,review:false});
	if(ticket.kind!=='admitted') throw new Error('fixture_admission_failed');
	expect(admit(ticket.state,14999,{live:true,review:false}).kind).toBe('waiting');
	const replacement=admit(readState(JSON.parse(JSON.stringify(ticket.state))),15000,{live:true,review:false});
	if(replacement.kind!=='admitted') throw new Error('fixture_restart_failed');
	expect(()=>complete(replacement.state,ticket.attempt,15001,{status:200})).toThrow('stale_request_attempt');
	expect(()=>readState({version:1,nextAt:-1})).toThrow('invalid_request_gate_state');
});

test('a transport timeout can finish the current attempt at its deadline', () => {
	const ticket = admit(freshState(), 0, {live:true, review:false});
	if (ticket.kind !== 'admitted') throw new Error('fixture_admission_failed');
	expect(complete(ticket.state,ticket.attempt,15000,{status:'transport'}).failures).toBe(1);
	expect(() => complete(ticket.state,ticket.attempt,15000,{status:200})).toThrow('stale_request_attempt');
});

import { expect, test } from 'bun:test';
import { schema } from './index';

test('sync control exposes nullable incident focus state', () => {
	expect(schema.syncControl.incidentFocusUntil).toBeDefined();
	expect(schema.syncControl.incidentFocusUpdatedBy).toBeDefined();
	expect(schema.syncControl.incidentFocusUpdatedAt).toBeDefined();
});

import { expect, test } from 'bun:test';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { resolveScratchApiTarget } from './benchmark-target';

test('accepts a canonical scratch API and rejects a symlink escaping its root', async () => {
	const scratchRoot = await mkdtemp('/private/tmp/dompis-v3-target-');
	const externalRoot = await mkdtemp('/private/tmp/dompis-v2-target-');
	try {
		const apiPath = join(scratchRoot, 'apps/api/src/index.ts');
		const outsidePath = join(externalRoot, 'apps/api/src/index.ts');
		await mkdir(dirname(apiPath), { recursive: true });
		await mkdir(dirname(outsidePath), { recursive: true });
		await writeFile(apiPath, 'export {};');
		await writeFile(outsidePath, 'export {};');

		expect(await resolveScratchApiTarget(apiPath)).toEqual({ apiPath, projectRoot:scratchRoot });
		const lexicalEscapePath = join(scratchRoot, '..', basename(externalRoot), 'apps/api/src/index.ts');
		await expect(resolveScratchApiTarget(lexicalEscapePath)).rejects.toThrow('dase_api_benchmark_worktree_required');

		await rm(apiPath);
		await symlink(outsidePath, apiPath);
		await expect(resolveScratchApiTarget(apiPath)).rejects.toThrow('dase_api_benchmark_worktree_required');
	} finally {
		await rm(scratchRoot, { recursive:true, force:true });
		await rm(externalRoot, { recursive:true, force:true });
	}
});

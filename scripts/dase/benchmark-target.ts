import { realpath } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';

export async function resolveScratchApiTarget(input: string): Promise<{ apiPath:string; projectRoot:string }> {
	try {
		const apiPath = await realpath(input);
		const projectRoot = await realpath(resolve(input, '../../../..'));
		const rootFromPrivateTmp = relative('/private/tmp', projectRoot);
		const apiFromProjectRoot = relative(projectRoot, apiPath);
		const escapesPrivateTmp = rootFromPrivateTmp === '' || rootFromPrivateTmp === '..' ||
			rootFromPrivateTmp.startsWith(`..${sep}`) || isAbsolute(rootFromPrivateTmp);
		const escapesProjectRoot = apiFromProjectRoot === '..' || apiFromProjectRoot.startsWith(`..${sep}`) ||
			isAbsolute(apiFromProjectRoot);

		if (escapesPrivateTmp || !basename(projectRoot).startsWith('dompis-v3-') || escapesProjectRoot ||
			apiFromProjectRoot !== join('apps', 'api', 'src', 'index.ts')) {
			throw new Error('dase_api_benchmark_worktree_required');
		}
		return { apiPath, projectRoot };
	} catch {
		throw new Error('dase_api_benchmark_worktree_required');
	}
}

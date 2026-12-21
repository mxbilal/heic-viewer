// Fixes a crash in the installer that electron-builder generates.
//
// On a first install, its template looks up the per-user programs folder and then
// copies a fixed 8,192 characters from the short string Windows hands back. That
// reads far past the end of the string, and when the memory after it happens to be
// unmapped the installer dies at start-up (0xC0000005 in System.dll) without
// installing anything. Seen on roughly one fresh install in six.
//
// The copy now stops at the end of the string. Run before every Windows build;
// it fails loudly if the template changed, so an electron-builder upgrade cannot
// drop the fix unnoticed.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const file = join(dirname(require.resolve('app-builder-lib/package.json')), 'templates/nsis/multiUser.nsh')

const unsafe = "System::Call '*$2(&w${NSIS_MAX_STRLEN} .s)'"
const safe = "System::Call 'KERNEL32::lstrcpynW(w .s, p r2, i ${NSIS_MAX_STRLEN})'"

const text = readFileSync(file, 'utf8')
if (text.includes(safe)) {
	console.log('installer template: already fixed')
} else if (text.split(unsafe).length === 2) {
	writeFileSync(file, text.replace(unsafe, safe))
	console.log('installer template: fixed the per-user folder lookup')
} else {
	console.error(`installer template: the line to fix was not found in ${file}.`)
	console.error('electron-builder probably changed it. Check whether the crash is fixed upstream, then update or remove this script.')
	process.exit(1)
}

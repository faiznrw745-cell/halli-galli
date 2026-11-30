import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(process.argv[2]);
const paths = await readdir(root,{recursive:true});
assert.ok(paths.includes('Mulai_Bel_Buah.cmd'));
assert.ok(paths.every(path => !/\.(exe|msi|dll|ps1|vbs)$/i.test(path)));
const server = spawn(process.execPath,['windows/start-local.mjs'],{cwd:root,stdio:['ignore','pipe','inherit']});
const exited = once(server,'exit');
const deadline = AbortSignal.timeout(8000);
try {
  const [output] = await once(server.stdout,'data',{signal:deadline});
  const url = new URL(output.toString().match(/http:\/\/\S+/)[0]);
  assert.equal(url.hostname,'127.0.0.1');
  const page = await fetch(url,{signal:deadline});
  assert.equal(page.status,200);
  assert.match(await page.text(),/<title>Bel Buah<\/title>/);
  const response = await fetch(new URL('/api/version',url),{signal:deadline});
  assert.equal(response.status,200);
  const {version} = await response.json();
  assert.equal(url.searchParams.get('belWindows'),version);
  const create = await fetch(new URL('/api/create',url),{
    method:'POST', headers:{ 'Content-Type':'application/json', 'X-Bel-Buah-Version':version },
    body:JSON.stringify({mode:'solo',name:'Uji paket Windows'}), signal:deadline,
  });
  assert.equal(create.status,201);
  assert.equal((await create.json()).state.phase,'playing');
  console.log('Extracted Windows ZIP starts Solo on localhost.');
} finally {
  server.kill();
  await exited;
}

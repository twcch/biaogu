// Local static preview only. Exercise nested paths as on a GitHub project site.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {publicFiles} from './pages.mjs';

const types = {'.js':'text/javascript', '.css':'text/css', '.html':'text/html',
  '.svg':'image/svg+xml', '.json':'application/json', '.webmanifest':'application/manifest+json'};
export function preview() {
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/' || path === '/biaogu') return res.writeHead(302, {Location:'/biaogu/'}).end();
    const name = path.slice('/biaogu/'.length) || 'index.html';
    const mime = types[extname(name)];
    if (path.startsWith('/biaogu/') && publicFiles.includes(name) && mime) {
      try {
        const bytes = await readFile(new URL('../' + name, import.meta.url));
        return res.writeHead(200, {'Content-Type':mime+'; charset=utf-8', 'Cache-Control':'no-store'}).end(bytes);
      } catch { /* 404 */ }
    }
    res.writeHead(404).end();
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4173);
  preview().listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:'+port+'/biaogu/'));
}

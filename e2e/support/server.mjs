import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';

const types = {
  '.wasm':'application/wasm', '.js':'text/javascript', '.mjs':'text/javascript',
  '.json':'application/json', '.html':'text/html; charset=utf-8', '.css':'text/css',
};

// Entry points build their own fixtures; this server only publishes that root.
export function createFixtureServer({root, title, htmlPaths = ['/']}) {
  root = resolve(root);
  return createServer(async (request, response) => {
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
    catch { response.writeHead(400).end(); return; }
    if (htmlPaths.includes(pathname)) {
      response.writeHead(200, {'content-type':types['.html']});
      response.end(`<!doctype html><title>${title}</title>`);
      return;
    }
    const file = resolve(root, '.' + pathname);
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    try {
      const bytes = await readFile(file);
      response.writeHead(200, {'content-type':types[extname(file)] ?? 'application/octet-stream'});
      response.end(bytes);
    } catch { response.writeHead(404).end(); }
  });
}

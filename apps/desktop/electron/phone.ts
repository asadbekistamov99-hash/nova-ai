import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { randomBytes } from 'crypto';
import { pipeline } from 'stream/promises';

/** Shares chosen files with a phone on the same network, and takes files back. */
export interface PhoneShare { url: string; close(): void }

const MAX_UPLOAD = 4 * 1024 ** 3;
const OPEN_MINUTES = 15;

/** The address a phone can reach: a private one, not of a virtual adapter. */
export const localAddress = (all = os.networkInterfaces()): string | null => {
  const found = Object.entries(all).flatMap(([name, list]) =>
    (list ?? [])
      .filter((a) => a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))
      .map((a) => ({
        address: a.address,
        score: (/virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|tailscale|vpn|tap|tun/i.test(name) ? -10 : 0)
          + (/wi-?fi|wlan|wireless|беспровод/i.test(name) ? 2 : 0) + (a.address.startsWith('192.168.') ? 1 : 0),
      })),
  );
  return found.sort((a, b) => b.score - a.score)[0]?.address ?? null;
};

/** A name that stays inside the folder and that Windows accepts. */
export const safeName = (name: string): string => {
  const base = name.replace(/^.*[\\/]/, '').replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(-150);
  return !base || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base) ? `_${base || 'file'}` : base;
};
const freePath = (folder: string, name: string): string => {
  const { name: stem, ext } = path.parse(name);
  for (let i = 0; ; i += 1) {
    const full = path.join(folder, i ? `${stem} (${i})${ext}` : name);
    if (!fs.existsSync(full)) return full;
  }
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (files: string[], labels: Record<string, string>) => `<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>NOVA AI</title>
<style>body{font:16px system-ui;background:#040814;color:#f1f5f9;margin:0;padding:24px;max-width:560px}
a,label{display:block;padding:16px;margin:10px 0;border-radius:16px;background:#0b1834;color:#fff;text-decoration:none;border:1px solid #0e3a5c;overflow-wrap:anywhere}
label{background:linear-gradient(90deg,#08f,#00c8ff);text-align:center;font-weight:700}small{color:#8e9eb5}</style>
<h2>NOVA AI</h2><small>${escape(labels.fromPc)}</small>
${files.map((f, i) => `<a href="f/${i}" download>${escape(path.basename(f))}</a>`).join('') || `<p>${escape(labels.none)}</p>`}
<label>${escape(labels.toPc)}<input type="file" multiple hidden onchange="send(this.files)"></label><p id="s"></p>
<script>async function send(l){for(const f of l){s.textContent=f.name+' ...';
const r=await fetch('up?name='+encodeURIComponent(f.name),{method:'POST',body:f}).catch(()=>({}));s.textContent=(r.ok?'\\u2713 ':'\\u2717 ')+f.name}}</script>`;

export const sharePhone = async (
  files: () => string[], folder: string, labels: Record<string, string>, onReceived: (file: string) => void, onClosed: () => void,
): Promise<PhoneShare> => {
  const address = localAddress();
  if (!address) throw new Error('no-network');
  const token = randomBytes(16).toString('hex');
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const at = `/${token}/`;
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (!url.pathname.startsWith(at)) return void res.writeHead(404).end();
    const rest = url.pathname.slice(at.length);
    try {
      if (req.method === 'GET' && rest === '') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page(files(), labels));
      } else if (req.method === 'GET' && /^f\/\d+$/.test(rest)) {
        const file = files()[Number(rest.slice(2))];
        const size = file && (await fs.promises.stat(file)).size;
        if (!file) return void res.writeHead(404).end();
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream', 'Content-Length': size,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file)).replace(/'/g, '%27')}`,
        });
        await pipeline(fs.createReadStream(file), res);
      } else if (req.method === 'POST' && rest === 'up') {
        if (Number(req.headers['content-length'] ?? 0) > MAX_UPLOAD) return void res.writeHead(413).end();
        await fs.promises.mkdir(folder, { recursive: true });
        const target = freePath(folder, safeName(url.searchParams.get('name') ?? ''));
        try {
          await pipeline(req, fs.createWriteStream(target, { flags: 'wx' }));
        } catch (e) {
          await fs.promises.rm(target, { force: true }); // half a file is worse than none
          throw e;
        }
        res.writeHead(200).end();
        onReceived(target);
      } else res.writeHead(404).end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, address, ok));
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    server.close();
    onClosed();
  };
  const timer = setTimeout(close, OPEN_MINUTES * 60_000);
  return { url: `http://${address}:${(server.address() as { port: number }).port}/${token}/`, close };
};

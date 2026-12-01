import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function referenceStub({ login = true, database = 'kts_systest_reference' } = {}) {
  const trails = new Map();
  const users = [];
  let nextId = 1;
  return createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/api/, '');
    let text = '';
    for await (const chunk of req) text += chunk;
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
    const role = /role=(admin|ranger|public)/.exec(req.headers.cookie || '')?.[1];
    const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (path === '/health') return reply(200, { databaseConnected: true, testDatabase: database, referenceStub: true });
    if (path === '/auth/login') {
      if (!login) return reply(401, { message: 'Login intentionally disabled in reference stub' });
      const actor = body.identifier.includes('ranger') ? 'ranger' : body.identifier.includes('public') ? 'public' : 'admin';
      res.setHeader('Set-Cookie', `role=${actor}; Path=/; HttpOnly`);
      return reply(200, { user: { id: actor, role: actor } });
    }
    if (path === '/users') {
      if (role !== 'admin') return reply(role ? 403 : 401, {});
      if (req.method === 'GET') return reply(200, users);
      const user = { id: String(nextId++), name: body.name, role: body.role };
      users.push(user); return reply(201, user);
    }
    if (path === '/trails' && req.method === 'GET') return reply(200, [...trails.values()]);
    if (!role || role === 'public') return reply(role ? 403 : 401, {});
    if (path === '/trails' && req.method === 'POST') {
      const trail = { ...body, _id: String(nextId++) };
      trails.set(trail._id, trail); return reply(201, trail);
    }
    const id = path.split('/').at(-1);
    if (path.startsWith('/trails/') && req.method === 'PUT') {
      const trail = { ...trails.get(id), ...body }; trails.set(id, trail); return reply(200, trail);
    }
    if (path.startsWith('/trails/') && req.method === 'DELETE') { trails.delete(id); return reply(200, {}); }
    reply(404, {});
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = referenceStub({ login: !process.argv.includes('--no-login') });
  server.listen(Number(process.env.PORT || 5003), '127.0.0.1', () => console.log('TEST TOOL REFERENCE STUB ONLY — not KTS validation'));
}

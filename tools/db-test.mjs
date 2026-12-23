// The database test: supabase/schema.sql and seed.sql in PGlite (real Postgres in Node), Supabase's auth stubbed.
// npm i (devDependencies) then: node tools/db-test.mjs
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.on('unhandledRejection', e => { console.log('FATAL', e.message); process.exit(1); });
export function splitSql(sql) {
  const out = []; let cur = '', i = 0, q = null;
  while (i < sql.length) {
    const c = sql[i], two = sql.slice(i, i + 2);
    if (!q) {
      if (two === '--') { const j = sql.indexOf('\n', i); const e = j < 0 ? sql.length : j; cur += sql.slice(i, e); i = e; continue; }
      if (two === '/*') { const j = sql.indexOf('*/', i + 2); const e = j < 0 ? sql.length : j + 2; cur += sql.slice(i, e); i = e; continue; }
      if (c === "'") { q = "'"; cur += c; i++; continue; }
      if (c === '$') { const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i)); if (m) { q = m[0]; cur += m[0]; i += m[0].length; continue; } }
      if (c === ';') { if (cur.trim()) out.push(cur); cur = ''; i++; continue; }
      cur += c; i++; continue;
    }
    if (q === "'") { if (two === "''") { cur += two; i += 2; continue; } if (c === "'") q = null; cur += c; i++; continue; }
    if (sql.startsWith(q, i)) { cur += q; i += q.length; q = null; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur);
  return out.filter(x => x.replace(/--[^\n]*/g, '').trim());
}


const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, created_at timestamptz default now(), last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;
`);
const runFile = async file => { const blk = fs.readFileSync(path.join(ROOT, 'supabase', file), 'utf8'); let last, err = null;
  await as(null); try { for (const s of splitSql(blk)) { const r = await db.query(s); if (r.rows) last = r.rows; } } catch (e) { err = e.message; } return { last, err }; };
const T = []; const check = (n, ok, got) => { T.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  → ' + JSON.stringify(got))); };
const q = async (s, p) => (await db.query(s, p)).rows;
const one = async (s, p) => (await q(s, p))[0];
const U = {};
const mk = async (k, role, name) => { const id = (await one(`select gen_random_uuid() id`)).id; U[k] = id;
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, k.toLowerCase() + '@orioncc.com']);
  await db.query(`insert into profiles (id, name, role) values ($1, $2, $3)`, [id, name, role]); };
const as = async who => { await db.exec(`reset role`); await db.query(`select set_config('test.uid', $1, false), set_config('test.role', $2, false)`, [who ? U[who] : '', who ? 'authenticated' : 'service_role']); if (who) await db.exec('set role authenticated'); };
const run = async (who, s, p) => { await as(who); try { return await q(s, p); } catch (e) { return 'ERR ' + e.message; } };
const val = async (who, s, p) => { const r = await run(who, s, p); return typeof r === 'string' ? r : r[0] && Object.values(r[0])[0]; };
const runBlock = async file => { const blk = fs.readFileSync(REPO + '/database/' + file, 'utf8'); let last, err = null;
  await as(null); try { for (const s of splitSql(blk)) { const r = await db.query(s); if (r.rows) last = r.rows; } } catch (e) { err = e.message; } return { last, err }; };


// ---------- the schema twice ----------
let r1 = await runFile('schema.sql'); let r2 = await runFile('schema.sql');
check('schema.sql runs twice', !r1.err && !r2.err, [r1.err, r2.err]);
for (const [k, r, n] of [['A', 'admin', 'Ali Admin'], ['V', 'viewer', 'The Viewer'], ['K', 'storekeeper', 'Karim Store'], ['C', 'mechanic', 'Mech One'], ['M', 'manager', 'Mona Manager'], ['D', 'deputy', 'Dina Deputy']]) await mk(k, r, n);
await as(null);
check('one main store, not two', (await one(`select count(*)::int n from ms_stores`)).n === 1, null);
await mk('Z', 'mechanic', 'Stopped'); await as(null); await db.exec(`update profiles set active = false where name = 'Stopped'`);
await run(null, `insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000aa')`);
check('a fifth role is refused', /profiles_role_check/.test(await run(null, `insert into profiles (id, name, role) values ('00000000-0000-0000-0000-0000000000aa', 'x', 'boss')`)), null);

// ---------- the seed twice ----------
let s1 = await runFile('seed.sql'); let s2 = await runFile('seed.sql');
check('the seed runs twice', !s1.err && !s2.err, [s1.err, s2.err]);
const cnt = await one(`select (select count(*)::int from ms_items) i, (select count(*)::int from ms_equipment) e, (select count(*)::int from ms_fits) f`);
check('the seed: 232 items, 143 equipment, the filter links — and not twice', cnt.i === 232 && cnt.e === 143 && cnt.f > 500, cnt);
const codes = await one(`select (select code from ms_items where name = 'ANGLE GRINDER 4.5"') a, (select count(*)::int from ms_items where category = 'filter' and code like 'FLT-%') b`);
check('codes by category: MCH-0001 is the first machine, every filter FLT-', codes.a === 'MCH-0001' && codes.b === 170, codes);
const f74522 = await run('C', `select * from ms_filters_for('74522')`);
check('plate 74522 (Bobcat): FO-3143 and FO-57 for oil, the fuel filters', f74522.some(r => r.filter_type === 'oil' && r.part_no === 'FO-3143')
  && f74522.some(r => r.filter_type === 'oil' && r.part_no === 'FO-57') && f74522.some(r => r.filter_type === 'fuel' && r.part_no === 'FF-5200'), f74522);

await as(null); await db.exec(`insert into ms_equipment (grp, plate, name) values ('Cars', 'RAK 1234', 'Pickup')`);
const STORE = (await one(`select id from ms_stores limit 1`)).id;
const id = async code => (await one(`select id from ms_items where code = $1`, [code])).id;
const GR = await id('MCH-0001'); const OIL = (await one(`select id from ms_items where name like 'QUARTZ%'`)).id;
const FO = (await one(`select id from ms_items where part_no = 'FO-3143'`)).id;
const post = (who, p) => val(who, `select ms_post($1::jsonb)`, [JSON.stringify(p)]);

// ---------- who ----------
check('a mechanic reads the items', (await val('C', `select count(*)::int from ms_items`)) === 232, null);
check('a viewer reads, a stopped account reads nothing', (await val('V', `select count(*)::int from ms_items`)) === 232
  && (await val('Z', `select count(*)::int from ms_items`)) === 0, null);
check('a mechanic cannot post', /FORBIDDEN/.test(await post('C', { kind: 'receive', store_id: STORE, lines: [{ item_id: GR, qty: 1 }] })), null);
check('a viewer cannot post', /FORBIDDEN/.test(await post('V', { kind: 'receive', store_id: STORE, lines: [{ item_id: GR, qty: 1 }] })), null);
check('nobody writes ms_stock straight', /row-level security|permission/.test(await run('A', `insert into ms_stock (store_id, item_id, qty) values ($1, $2, 99)`, [STORE, GR])), null);
check('a mechanic cannot add an item', /row-level security/.test(await run('C', `insert into ms_items (name, category) values ('X', 'tool')`)), null);
check('a storekeeper adds an item: code made, name upper, his name stamped',
  /^TOL-\d{4}$/.test(await val('K', `insert into ms_items (name, category, unit) values ('  torque   wrench ', 'tool', 'pcs') returning code`))
  && (await one(`select name, created_by_name from ms_items where name = 'TORQUE WRENCH'`)).created_by_name === 'Karim Store', null);
check('the same part number written another way → MS_PART_DUP:<code>', /MS_PART_DUP:FLT-/.test(await run('K', `insert into ms_items (name, category, part_no) values ('X', 'filter', 'fo 3143')`)), null);
check('a storekeeper cannot add a store; an admin can', /row-level security/.test(await run('K', `insert into ms_stores (name) values ('Site A')`))
  && (await val('A', `insert into ms_stores (name) values (' Site   A ') returning name`)) === 'Site A', null);
const SITE = (await one(`select id from ms_stores where name = 'Site A'`)).id;

// ---------- receive / issue / return / transfer / count ----------
const rc = await post('K', { kind: 'receive', store_id: STORE, party: 'Al Futtaim', ref_no: 'lpo 77', lines: [{ item_id: GR, qty: 5 }, { item_id: OIL, qty: 10 }, { item_id: FO, qty: 8 }] });
check('a receipt: numbered RCV-, three lines', rc && rc.ok && /^RCV-\d{6}$/.test(rc.no) && rc.lines === 3, rc);
const sh = async (it, st = STORE) => Number((await one(`select coalesce((select qty from ms_stock where store_id = $1 and item_id = $2), 0) q`, [st, it])).q);
check('the shelves: 5 grinders, 10 cans, 8 filters', await sh(GR) === 5 && await sh(OIL) === 10 && await sh(FO) === 8, null);
check('an issue with neither plate nor person → MS_WHO_REQUIRED', /MS_WHO_REQUIRED/.test(await post('K', { kind: 'issue', store_id: STORE, lines: [{ item_id: FO, qty: 1 }] })), null);
check('an unknown plate → MS_PLATE_UNKNOWN', /MS_PLATE_UNKNOWN:99999/.test(await post('K', { kind: 'issue', store_id: STORE, plate: '99999', lines: [{ item_id: FO, qty: 1 }] })), null);
check('more than the shelf → MS_NOT_ENOUGH:<code>|8, nothing moved', /MS_NOT_ENOUGH:FLT-\d+\|8/.test(await post('K', { kind: 'issue', store_id: STORE, plate: '74522', lines: [{ item_id: OIL, qty: 1 }, { item_id: FO, qty: 9 }] }))
  && await sh(OIL) === 10 && (await one(`select count(*)::int n from ms_moves`)).n === 1, null);
const is = await post('K', { kind: 'issue', store_id: STORE, plate: 'rak-1234', party: 'Mech One', ref_no: 'JC-5', lines: [{ item_id: FO, qty: 2 }, { item_id: OIL, qty: 1.5 }] });
check('an issue to a plate typed another way: stored as the list writes it', is && is.ok && (await one(`select plate from ms_moves where id = $1`, [is.id])).plate === 'RAK 1234', is);
check('the shelves after the issue: 6 filters, 8.5 cans', await sh(FO) === 6 && await sh(OIL) === 8.5, null);
check('the same item twice in one paper → MS_ITEM_TWICE', /MS_ITEM_TWICE/.test(await post('K', { kind: 'receive', store_id: STORE, lines: [{ item_id: FO, qty: 1 }, { item_id: FO, qty: 1 }] })), null);
check('a date tomorrow → MS_DATE_FUTURE', /MS_DATE_FUTURE/.test(await post('K', { kind: 'receive', store_id: STORE, moved_on: '2099-01-01', lines: [{ item_id: FO, qty: 1 }] })), null);
const rt = await post('K', { kind: 'return', store_id: STORE, party: 'Mech One', lines: [{ item_id: FO, qty: 1 }] });
check('a return puts it back: 7', rt && rt.ok && /^RET-/.test(rt.no) && await sh(FO) === 7, rt);
const tr = await post('K', { kind: 'transfer', store_id: STORE, to_store_id: SITE, lines: [{ item_id: GR, qty: 2 }] });
check('a transfer: 3 here, 2 at Site A', tr && tr.ok && /^TRF-/.test(tr.no) && await sh(GR) === 3 && await sh(GR, SITE) === 2, tr);
check('a transfer to itself → MS_SAME_STORE', /MS_SAME_STORE/.test(await post('K', { kind: 'transfer', store_id: STORE, to_store_id: STORE, lines: [{ item_id: GR, qty: 1 }] })), null);
const ad = await post('K', { kind: 'adjust', store_id: STORE, note: 'monthly count', lines: [{ item_id: FO, counted: 6 }, { item_id: OIL, counted: 8.5 }, { item_id: GR, counted: 4 }] });
check('a count: the filters −1, the oil as the books say (no line), the grinders +1', ad && ad.ok && ad.lines === 2 && await sh(FO) === 6 && await sh(GR) === 4, ad);
const adl = await q(`select l.qty, l.counted, l.before_qty from ms_move_lines l join ms_moves m on m.id = l.move_id where m.no = $1 order by l.id`, [ad.no]);
check('the count keeps what was found and what the books said', Number(adl[0].qty) === -1 && Number(adl[0].counted) === 6 && Number(adl[0].before_qty) === 7, adl);
check('a count where every shelf is right → MS_NOTHING_CHANGED', /MS_NOTHING_CHANGED/.test(await post('K', { kind: 'adjust', store_id: STORE, lines: [{ item_id: FO, counted: 6 }] })), null);

// ---------- cancel ----------
check('a storekeeper cannot cancel', /FORBIDDEN/.test(await val('K', `select ms_void($1, 'x')`, [rc.id])), null);
check('no reason → MS_REASON_REQUIRED', /MS_REASON_REQUIRED/.test(await val('A', `select ms_void($1, '  ')`, [is.id])), null);
check('cancelling the receipt would take the grinders below zero at… no: the oil below zero → refused', /MS_VOID_NOT_ENOUGH/.test(await val('A', `select ms_void($1, 'wrong supplier')`, [rc.id]))
  && await sh(OIL) === 8.5, null);
const vd = await val('A', `select ms_void($1, 'wrong plate')`, [is.id]);
check('cancelling the issue: back on the shelf, struck through, who and why', vd && vd.ok && await sh(FO) === 8 && await sh(OIL) === 10
  && (await one(`select status, void_by_name, void_reason from ms_moves where id = $1`, [is.id])).void_by_name === 'Ali Admin', vd);
check('twice → MS_ALREADY_VOID', /MS_ALREADY_VOID/.test(await val('A', `select ms_void($1, 'again')`, [is.id])), null);
await post('K', { kind: 'issue', store_id: STORE, plate: '74522', party: 'Mech One', lines: [{ item_id: FO, qty: 3 }] });

// ---------- reads ----------
const h = await run('C', `select * from ms_history($1)`, [FO]);
check('the history (a mechanic reads it): newest first, the balance after each, the cancelled line not counted',
  Array.isArray(h) && h.length === 5 && Number(h[0].balance) === 5 && h.find(x => x.status === 'void') && Number(h[h.length - 1].balance) === 8, h);
const hg = await q(`select * from ms_history($1) order by at`, [GR]);
check('a transfer shows twice: out of the main store, into Site A', hg.filter(x => x.kind === 'transfer').length === 2, hg);
const sl = await run('C', `select * from ms_stock_list() where item_id = $1`, [GR]);
check('the stock list: 6 grinders in all, each store its own', Number(sl[0].qty) === 6 && Number(sl[0].by_store[STORE]) === 4 && Number(sl[0].by_store[SITE]) === 2, sl);
await as(null); await db.query(`update ms_items set min_qty = 10 where id = $1`, [FO]);
check('below its minimum → low', (await val('C', `select low from ms_stock_list() where item_id = $1`, [FO])) === true, null);
check('the stock matches its movements (ms_stock_check empty)', (await run('A', `select * from ms_stock_check()`)).length === 0, null);
const mi = await run('V', `select * from ms_moves_in(current_date - 1, current_date)`);
check('the movements of the period (a viewer reads): 6, each with its lines', mi.length === 6 && mi.every(m => Array.isArray(m.lines)), mi.length);
check('ms_plates: the store\'s equipment, once each', (await run('K', `select count(*)::int n from ms_plates() where plate = '74522'`))[0].n === 1, null);

// ---------- deletes and the log ----------
check('an item that moved is never deleted', /MS_ITEM_IN_USE/.test(await run('A', `delete from ms_items where id = $1`, [FO])), null);
check('a store that moved is never deleted', /MS_STORE_IN_USE/.test(await run('A', `delete from ms_stores where id = $1`, [SITE])), null);
check('a storekeeper cannot delete an item', (await run('K', `delete from ms_items where name = 'TORQUE WRENCH' returning id`)).length === 0, null);
check('an admin deletes an unused one', (await run('A', `delete from ms_items where name = 'TORQUE WRENCH' returning id`)).length === 1, null);
await run('K', `update ms_items set shelf = 'a-3' where id = $1`, [GR]);
const lg = await run('C', `select * from ms_log where row_id = $1 and action = 'edit'`, [GR]);
check('the log: the shelf change, old → new, by the storekeeper', lg.length === 1 && lg[0].changes.shelf[1] === 'A-3' && lg[0].by_name === 'Karim Store', lg);
check('a code never changes', (await run('K', `update ms_items set code = 'ZZZ' where id = $1 returning code`, [GR]))[0].code === 'MCH-0001', null);
check('anon reaches nothing', !(await one(`select has_table_privilege('anon', 'public.ms_moves', 'select') x`)).x, null);
check('ms_shelf is internal', !(await one(`select has_function_privilege('authenticated', 'ms_shelf(uuid,uuid,numeric,text)', 'execute') x`)).x, null);


// ---------- accounts ----------
check('a mechanic reads only his own profile', (await val('C', `select count(*)::int from profiles`)) === 1, null);
check('the admin reads every profile', (await val('A', `select count(*)::int from profiles`)) >= 5, null);
check('nobody writes profiles from a page', /row-level security|permission/.test(await run('A', `update profiles set role = 'admin' where name = 'Mech One' returning id`)) || (await run('A', `update profiles set role = 'admin' where name = 'Mech One' returning id`)).length === 0, null);
check('the manager: ms_user_list and ms_admin', Array.isArray(await run('M', `select * from ms_user_list()`)) && /true/.test(JSON.stringify(await run('M', `select ms_admin() as a`))) && /MS_REASON_REQUIRED/.test(await val('M', `select ms_void($1, ' ')`, [is.id])), null);
check('the deputy: ms_user_list, ms_admin, ms_editor, ms_reader', Array.isArray(await run('D', `select * from ms_user_list()`)) && /true/.test(JSON.stringify(await run('D', `select ms_admin() and ms_editor() and ms_reader() as a`))) && /MS_REASON_REQUIRED/.test(await val('D', `select ms_void($1, ' ')`, [is.id])), null);
check('ms_user_list: admin, manager, deputy in that order', (await run('A', `select role from ms_user_list()`)).map(r => r.role).filter(r => ['admin', 'manager', 'deputy'].includes(r)).join() === 'admin,manager,deputy', null);
check('ms_user_list: the admin only', Array.isArray(await run('A', `select * from ms_user_list()`)) && /MS_FORBIDDEN/.test(await run('K', `select * from ms_user_list()`)), null);
// the super admin is hidden from everyone else (21 Dec 2026)
for (const k of ['M', 'D']) {
  check(`${k === 'M' ? 'the manager' : 'the deputy'}: no super admin in ms_user_list`, !(await run(k, `select role from ms_user_list()`)).some(r => r.role === 'admin') && (await run(k, `select role from ms_user_list()`)).length >= 4, await run(k, `select name, role from ms_user_list()`));
  check(`${k === 'M' ? 'the manager' : 'the deputy'}: no super admin in profiles`, (await val(k, `select count(*)::int from profiles where role = 'admin'`)) === 0 && (await val(k, `select count(*)::int from profiles`)) >= 4, null);
}
check('the super admin sees himself and every account', (await val('A', `select count(*)::int from ms_user_list() where role = 'admin'`)) >= 1 && (await val('A', `select count(*)::int from profiles where role = 'admin'`)) >= 1, null);
check('ms_super: the super admin only', (await val('A', `select ms_super()`)) === true && (await val('M', `select ms_super()`)) === false && (await val('D', `select ms_super()`)) === false, null);
// an account shown as «سوبر أدمن» (badge, 23 Dec 2026)
await as(null); await db.query(`update profiles set badge = 'admin' where id = $1`, [U.D]);
check('badge: a deputy shown as super admin — in ms_user_list and ms_bootstrap', (await run('M', `select badge from ms_user_list() where name = 'Dina Deputy'`))[0]?.badge === 'admin' && (await val('D', `select ms_bootstrap()->'profile'->>'badge'`)) === 'admin', null);
check('badge: listed first, with the super admins', (await run('M', `select name from ms_user_list()`))[0]?.name === 'Dina Deputy', await run('M', `select name from ms_user_list()`));
check('badge: its powers stay a deputy\'s', (await val('D', `select ms_super()`)) === false && (await val('D', `select ms_admin()`)) === true, null);
check('badge: never on a real super admin, nor any other value', /profiles_badge_check/.test(await run(null, `update profiles set badge = 'admin' where id = '${U.A}'`)) && /profiles_badge_check/.test(await run(null, `update profiles set badge = 'boss' where id = '${U.K}'`)), null);
await as(null); await db.query(`update profiles set badge = null where id = $1`, [U.D]);
check('ms_bootstrap: my profile', (await val('K', `select ms_bootstrap()->'profile'->>'role'`)) === 'storekeeper', null);
check('ms_set_first_admin: refused once an admin exists, and internal', /MS_ADMIN_EXISTS/.test(await run(null, `select ms_set_first_admin('k@orioncc.com', 'x')`))
  && !(await one(`select has_function_privilege('authenticated', 'ms_set_first_admin(text,text)', 'execute') x`)).x, null);

// ---------- the projects (sites): each one a store of its own ----------
check('the main store is marked once, and it is the first', (await one(`select count(*)::int n, min(name) nm from ms_stores where kind = 'main'`)).nm === 'Main store'
  && (await one(`select kind from ms_stores where id = $1`, [STORE])).kind === 'main', null);
check('a second main store → MS_MAIN_STORE', /MS_MAIN_STORE/.test(await run('A', `insert into ms_stores (name, kind) values ('Main two', 'main')`)), null);
check('the main store is never stopped nor made a project', /MS_MAIN_STORE/.test(await run('A', `update ms_stores set active = false where id = $1`, [STORE]))
  && /MS_MAIN_STORE/.test(await run('A', `update ms_stores set kind = 'project' where id = $1`, [STORE])), null);
check('a storekeeper cannot make a project', /row-level security/.test(await run('K', `insert into ms_stores (name, kind) values ('Tower 9', 'project')`)), null);
const P1 = await val('M', `insert into ms_stores (name, kind, code, location, started_on, sort) values (' Al Barsha   Villas ', 'project', ' prj-01 ', ' Dubai ', '2026-11-01', 500) returning id`);
const P2 = await val('A', `insert into ms_stores (name, kind, code, sort) values ('Tower 9', 'project', 'PRJ-02', 500) returning id`);
const pr = await one(`select name, code, location, kind, closed_on from ms_stores where id = $1`, [P1]);
check('a manager makes a project: name and code cleaned, its own store', pr.name === 'Al Barsha Villas' && pr.code === 'PRJ-01' && pr.location === 'Dubai' && pr.kind === 'project' && pr.closed_on === null, pr);
check('the same code another way → MS_STORE_CODE_DUP', /MS_STORE_CODE_DUP/.test(await run('A', `insert into ms_stores (name, kind, code) values ('Other', 'project', 'prj-01')`)), null);
const so = await post('K', { kind: 'transfer', store_id: STORE, to_store_id: P1, lines: [{ item_id: GR, qty: 2 }, { item_id: OIL, qty: 4 }] });
check('materials sent to a project: off the main store, on the project\'s shelves', so && so.ok && /^TRF-/.test(so.no) && await sh(GR) === 2 && await sh(GR, P1) === 2 && await sh(OIL, P1) === 4, so);
check('more than the main store holds → MS_NOT_ENOUGH, nothing sent', /MS_NOT_ENOUGH/.test(await post('K', { kind: 'transfer', store_id: STORE, to_store_id: P1, lines: [{ item_id: GR, qty: 50 }] })) && await sh(GR, P1) === 2, null);
const pp = await post('K', { kind: 'transfer', store_id: P1, to_store_id: P2, lines: [{ item_id: OIL, qty: 1.5 }] });
check('from one project to another', pp && pp.ok && await sh(OIL, P1) === 2.5 && await sh(OIL, P2) === 1.5, pp);
const isP = await post('K', { kind: 'issue', store_id: P1, plate: '74522', party: 'Site mech', lines: [{ item_id: OIL, qty: 0.5 }] });
check('an issue on the site, from the project\'s own store', isP && isP.ok && await sh(OIL, P1) === 2, isP);
check('closing a project that still holds materials → MS_PROJECT_HAS_STOCK', /MS_PROJECT_HAS_STOCK/.test(await run('A', `update ms_stores set active = false where id = $1`, [P1])), null);
const bk = await post('K', { kind: 'transfer', store_id: P1, to_store_id: STORE, lines: [{ item_id: GR, qty: 2 }, { item_id: OIL, qty: 2 }] });
check('everything back to the main store: the project empty', bk && bk.ok && await sh(GR, P1) === 0 && await sh(OIL, P1) === 0 && await sh(GR) === 4, bk);
const cl = await run('A', `update ms_stores set active = false where id = $1 returning closed_on`, [P1]);
check('… then it closes, the day kept', Array.isArray(cl) && cl.length === 1 && cl[0].closed_on !== null, cl);
check('a closed project takes nothing in → MS_STORE_INACTIVE', /MS_STORE_INACTIVE/.test(await post('K', { kind: 'transfer', store_id: STORE, to_store_id: P1, lines: [{ item_id: GR, qty: 1 }] })), null);
check('cancelling the return would refill a closed project → MS_PROJECT_CLOSED, nothing moved', /MS_PROJECT_CLOSED/.test(await val('A', `select ms_void($1, 'oops')`, [bk.id])) && await sh(GR) === 4, null);
const ro = await run('A', `update ms_stores set active = true where id = $1 returning closed_on`, [P1]);
check('a project reopens, its closing day cleared', Array.isArray(ro) && ro[0].closed_on === null, ro);
const sm = await run('V', `select * from ms_store_summary() where store_id in ($1, $2) order by store_id = $1 desc`, [P1, P2]);
check('ms_store_summary (a viewer reads): each project\'s items, units, movements', sm.length === 2 && sm[0].items === 0 && sm[0].moves === 4 && sm[0].sent_in === 1 && sm[0].sent_out === 2
  && sm[1].items === 1 && Number(sm[1].units) === 1.5, sm);
check('the stock still matches its movements', (await run('A', `select * from ms_stock_check()`)).length === 0, null);
check('ms_stock_before_write is internal', !(await one(`select has_function_privilege('authenticated', 'ms_stock_before_write()', 'execute') x`)).x, null);
const r3 = await runFile('schema.sql');
check('schema.sql runs again over the projects: one main, the projects kept', !r3.err && (await one(`select count(*)::int n from ms_stores where kind = 'main'`)).n === 1
  && (await one(`select count(*)::int n from ms_stores where kind = 'project'`)).n === 2, r3.err);


// ---------- the equipment at the sites (the owner's sheet), the job cards ----------
const e1 = await runFile('site-equipment.sql'); const e2 = await runFile('site-equipment.sql');
const ec = await one(`select (select count(*)::int from ms_site_equipment) n, (select count(*)::int from ms_stores where kind = 'project' and code like 'RAK%') p`);
check('site-equipment.sql runs twice: 759 lines over the 26 sites, not twice', !e1.err && !e2.err && ec.n === 759 && ec.p >= 20, [e1.err, e2.err, ec]);
const r66 = await one(`select count(*)::int n, count(*) filter (where section = 'mep')::int mep from ms_site_equipment e join ms_stores s on s.id = e.store_id where s.code = 'RAK266'`);
check('RAK266: its civil and MEP logs, side by side in the sheet, both in', r66.n === 81 && r66.mep === 13, r66);
const gq = await one(`select qty, tag, sent_on::text d from ms_site_equipment where src = 'rak270!B23'`);
check('«2new» read as 2, tagged new, with its date', Number(gq.qty) === 2 && gq.tag === 'new' && gq.d === '2026-08-25', gq);
check('a viewer reads the site equipment', (await val('V', `select count(*)::int from ms_site_equipment`)) === 759, null);
const SITE6 = (await one(`select id from ms_stores where code = 'RAK266'`)).id;
check('a mechanic cannot add site equipment', /row-level security/.test(await run('C', `insert into ms_site_equipment (store_id, name, qty) values ($1, 'x', 1)`, [SITE6])), null);
const se = await run('K', `insert into ms_site_equipment (store_id, name, ref, qty, sent_on, tag) values ($1, '  Tower   Light ', ' TL-9 ', 1, current_date, 'NEW') returning id, name, ref, tag, created_by_name`, [SITE6]);
check('a storekeeper adds a line: cleaned, tagged, stamped', Array.isArray(se) && se[0].name === 'Tower Light' && se[0].ref === 'TL-9' && se[0].tag === 'new' && se[0].created_by_name === 'Karim Store', se);
check('a line needs its name and a real tag', /MS_NAME_REQUIRED/.test(await run('K', `insert into ms_site_equipment (store_id, name) values ($1, ' ')`, [SITE6]))
  && /check/.test(await run('K', `insert into ms_site_equipment (store_id, name, tag) values ($1, 'x', 'lost')`, [SITE6])), null);
check('a storekeeper cannot delete a line, an admin can', (await run('K', `delete from ms_site_equipment where id = $1 returning id`, [se[0].id])).length === 0
  && (await run('A', `delete from ms_site_equipment where id = $1 returning id`, [se[0].id])).length === 1, null);
check('a site holding equipment is never deleted', /MS_STORE_IN_USE/.test(await run('A', `delete from ms_stores where id = $1`, [SITE6])), null);
const card = { store_id: SITE6, plate: ' 74522 ', make_model: 'Bobcat S650', eq_type: 'Skid steer', driver: 'Ravi', in_time: '08:30', reading: 1520.5, reading_unit: 'hr', fuel: 50,
  checks: { tyres: 'ok', brakes: 'bad' }, oils: [{ type: 'hydraulic', qty: 20 }, { type: 'diesel_engine', qty: 9.5 }],
  filters: [{ type: 'oil', part_no: 'FO-3143', action: 'change' }, { type: 'air', part_no: 'FOA-2579', action: 'clean' }], work: ['routine', 'hydraulic'],
  diagnosis: 'Hydraulic hose leaking', parts: 'Hose 1/2"', mechanic: 'Mech One' };
const ins = (who, c) => { const ks = Object.keys(c).join(', '); return run(who, `insert into ms_job_cards (${ks}) select ${ks} from jsonb_populate_record(null::ms_job_cards, $1::jsonb) returning id, no, plate, created_by_name, status`, [JSON.stringify(c)]); };
const j1 = await ins('C', card);
check('a mechanic opens a job card: JC-000001, the plate cleaned, his name on it', Array.isArray(j1) && j1[0].no === 'JC-000001' && j1[0].plate === '74522' && j1[0].created_by_name === 'Mech One' && j1[0].status === 'open', j1);
const j2 = await ins('K', { ...card, plate: null, make_model: 'Generator 110kv', oils: [], filters: [], checks: {}, work: [] });
check('… the next one is JC-000002', Array.isArray(j2) && j2[0].no === 'JC-000002', j2);
check('a viewer cannot open one', /row-level security/.test(await ins('V', card)), null);
check('nothing to work on → MS_JOB_WHAT_REQUIRED', /MS_JOB_WHAT_REQUIRED/.test(await ins('C', { ...card, plate: null, make_model: null })), null);
check('an unknown oil, filter action, check or work → MS_JOB_INVALID', /MS_JOB_INVALID/.test(await ins('C', { ...card, oils: [{ type: 'olive', qty: 1 }] }))
  && /MS_JOB_INVALID/.test(await ins('C', { ...card, filters: [{ type: 'air', action: 'burn' }] })) && /MS_JOB_INVALID/.test(await ins('C', { ...card, checks: { tyres: 'maybe' } }))
  && /MS_JOB_INVALID/.test(await ins('C', { ...card, work: ['painting'] })), null);
check('out before in → MS_OUT_BEFORE_IN; a fuel level off the gauge refused', /MS_OUT_BEFORE_IN/.test(await ins('C', { ...card, in_on: '2026-11-10', out_on: '2026-11-09' }))
  && /check/.test(await ins('C', { ...card, fuel: 40 })), null);
check('the number never changes, nor who opened it', (await run('A', `update ms_job_cards set no = 'X', seq = 99, created_by_name = 'Y' where id = $1 returning no, created_by_name`, [j1[0].id]))[0].no === 'JC-000001'
  && (await one(`select created_by_name from ms_job_cards where id = $1`, [j1[0].id])).created_by_name === 'Mech One', null);
await as(null); await mk('C2', 'mechanic', 'Mech Two');
check('a mechanic edits his own card, not another\'s', (await run('C', `update ms_job_cards set status = 'done', out_on = in_on where id = $1 returning status`, [j1[0].id]))[0]?.status === 'done'
  && (await run('C2', `update ms_job_cards set status = 'open' where id = $1 returning id`, [j1[0].id])).length === 0, null);
check('a storekeeper edits any card', (await run('K', `update ms_job_cards set supervisor = 'Boss' where id = $1 returning supervisor`, [j1[0].id]))[0]?.supervisor === 'Boss', null);
const lj = await run('V', `select action, tbl from ms_log where row_id = $1 order by at`, [j1[0].id]);
check('the job card in the log: added, edited', Array.isArray(lj) && lj[0].tbl === 'job_card' && lj.some(l => l.action === 'edit'), lj);
check('a mechanic cannot delete a card, an admin can', (await run('C', `delete from ms_job_cards where id = $1 returning id`, [j2[0].id])).length === 0
  && (await run('A', `delete from ms_job_cards where id = $1 returning id`, [j2[0].id])).length === 1, null);
check('ms_job_cards_before_write and ms_site_equipment_before_write are internal', !(await one(`select has_function_privilege('authenticated', 'ms_job_cards_before_write()', 'execute') x`)).x
  && !(await one(`select has_function_privilege('authenticated', 'ms_site_equipment_before_write()', 'execute') x`)).x, null);
check('anon reaches neither', !(await one(`select has_table_privilege('anon', 'public.ms_job_cards', 'select') x`)).x && !(await one(`select has_table_privilege('anon', 'public.ms_site_equipment', 'select') x`)).x, null);
const r4 = await runFile('schema.sql');
check('schema.sql runs again over them: the lines and the cards kept', !r4.err && (await one(`select count(*)::int n from ms_site_equipment`)).n === 759 && (await one(`select count(*)::int n from ms_job_cards`)).n === 1, r4.err);

// ---------- the maintenance types, the change reminders, the phones (25 Nov 2026) ----------
const ty = async (who, row) => run(who, `insert into ms_maint_types (name, kind, part, interval_days) values ($1, $2, $3, $4) returning id, name, kind, part, interval_days, created_by_name`, [row.name, row.kind, row.part, row.days]);
const tBad = await ty('M', { name: '  Quartz   20W-50 ', kind: 'oil', part: 'diesel_engine', days: 15 });
check('a manager adds a type: cleaned, stamped', Array.isArray(tBad) && tBad[0].name === 'Quartz 20W-50' && tBad[0].interval_days === 15 && tBad[0].created_by_name === 'Mona Manager', tBad);
const tGood = await ty('D', { name: 'Rimula R4 15W-40', kind: 'oil', part: 'diesel_engine', days: 30 });
const tAir = await ty('A', { name: 'Air filter', kind: 'filter', part: 'air', days: 60 });
check('a deputy and an admin add types too', Array.isArray(tGood) && Array.isArray(tAir), [tGood, tAir]);
check('a storekeeper or a mechanic cannot add a type', /row-level security/.test(await ty('K', { name: 'x', kind: 'oil', days: 5 })) && /row-level security/.test(await ty('C', { name: 'y', kind: 'oil', days: 5 })), null);
check('a type: a name once, days 1..3650, a known part', /MS_TYPE_DUP/.test(await ty('A', { name: 'quartz 20w-50', kind: 'oil', days: 5 }))
  && /MS_DAYS_INVALID/.test(await ty('A', { name: 'z', kind: 'oil', days: 0 })) && /MS_TYPE_INVALID/.test(await ty('A', { name: 'z', kind: 'oil', part: 'air', days: 5 })), null);
check('a viewer reads the types', (await val('V', `select count(*)::int from ms_maint_types`)) === 3, null);
const TB = tBad[0].id, TG = tGood[0].id, TA = tAir[0].id;
const jr = await ins('C', { ...card, in_on: '2026-11-01', out_on: '2026-11-02', maint_types: [TB, TA, TB] });
const rem = async id => run('V', `select type_name, due_on::text due, status from ms_reminders_list(true) where job_card_id = $1 order by type_name`, [id]);
let rr = await rem(jr[0].id);
check('a card with two types (one twice): two reminders, due on the day out + their days', rr.length === 2 && rr[0].type_name === 'Air filter' && rr[0].due === '2027-01-01'
  && rr[1].type_name === 'Quartz 20W-50' && rr[1].due === '2026-11-17' && rr.every(x => x.status === 'open'), rr);
check('an unknown type on a card → MS_TYPE_INVALID', /MS_TYPE_INVALID/.test(await ins('C', { ...card, maint_types: ['00000000-0000-0000-0000-000000000000'] })), null);
await run('C', `update ms_job_cards set out_on = '2026-11-05' where id = $1`, [jr[0].id]);
rr = await rem(jr[0].id);
check('the day out moved: the reminders moved with it', rr[1].due === '2026-11-20' && rr[0].due === '2027-01-04', rr);
await run('C', `update ms_job_cards set maint_types = $2 where id = $1`, [jr[0].id, [TB]]);
check('a type taken off the card: its reminder gone', (await rem(jr[0].id)).length === 1, null);
const jr2 = await ins('K', { ...card, plate: '74-522', in_on: '2026-11-20', maint_types: [TG] });
const r1b = (await rem(jr[0].id))[0], r2b = (await rem(jr2[0].id))[0];
check('the better oil on the same plate: the old reminder «renewed», the new one due in 30 days', r1b.status === 'renewed' && r2b.status === 'open' && r2b.due === '2026-12-20', [r1b, r2b]);
const jr3 = await ins('K', { ...card, plate: 'OTHER 1', in_on: '2026-11-20', maint_types: [TB] });
check('another plate renews nothing', (await rem(jr2[0].id))[0].status === 'open', null);
const RID = (await one(`select id from ms_reminders where job_card_id = $1`, [jr3[0].id])).id;
check('a storekeeper cannot close a reminder, a manager can, and reopen it', /MS_FORBIDDEN/.test(await val('K', `select ms_reminder_set($1, 'done')`, [RID]))
  && (await val('M', `select ms_reminder_set($1, 'done')`, [RID])).status === 'done' && (await one(`select closed_by_name from ms_reminders where id = $1`, [RID])).closed_by_name === 'Mona Manager'
  && (await val('D', `select ms_reminder_set($1, 'open')`, [RID])).status === 'open', null);
check('nobody writes ms_reminders straight', /permission denied|row-level security/.test(await run('A', `update ms_reminders set status = 'done' where id = $1`, [RID]))
  || (await run('A', `update ms_reminders set status = 'done' where id = $1 returning id`, [RID])).length === 0, null);
check('the open list: soonest first, days left counted', (await run('V', `select due_on, days_left from ms_reminders_list()`)).every((x, i, a) => !i || a[i - 1].due_on <= x.due_on), null);
check('a type a card did is never deleted, an unused one is', /MS_TYPE_IN_USE/.test(await run('A', `delete from ms_maint_types where id = $1`, [TB]))
  && (await run('A', `insert into ms_maint_types (name, interval_days) values ('Temp', 9) returning id`)).length === 1
  && (await run('A', `delete from ms_maint_types where name = 'Temp' returning id`)).length === 1, null);
await run('A', `update ms_maint_types set active = false where id = $1`, [TG]);
check('a stopped type: not on a new card, kept on the card that has it', /MS_TYPE_INVALID/.test(await ins('C', { ...card, maint_types: [TG] }))
  && (await run('K', `update ms_job_cards set driver = 'Z' where id = $1 returning id`, [jr2[0].id])).length === 1, null);
await run('A', `delete from ms_job_cards where id = $1`, [jr3[0].id]);
check('a card deleted: its reminders with it', (await one(`select count(*)::int n from ms_reminders where job_card_id = $1`, [jr3[0].id])).n === 0, null);
const sub = ['https://fcm.googleapis.com/fcm/send/abc', 'BPkey', 'authkey'];
check('a manager saves his phone, a storekeeper cannot', (await val('M', `select ms_push_save($1, $2, $3, 'ar', 'test')`, sub)).ok === true
  && /MS_FORBIDDEN/.test(await val('K', `select ms_push_save($1, $2, $3)`, ['https://x.y/1', 'a', 'b'])), null);
check('a phone that is not https → MS_PUSH_INVALID', /MS_PUSH_INVALID/.test(await val('A', `select ms_push_save('http://x', 'a', 'b')`)), null);
check('each one reads his own phones only', (await run('M', `select count(*)::int n from ms_push_subs`))[0].n === 1 && (await run('A', `select count(*)::int n from ms_push_subs`))[0].n === 0, null);
check('the same phone signed in by another admin moves to him', (await val('A', `select ms_push_save($1, $2, $3, 'en')`, sub)).ok && (await run('A', `select lang from ms_push_subs`))[0]?.lang === 'en', null);
check('his phone off', (await val('A', `select ms_push_drop($1)`, [sub[0]])).n === 1, null);
check('ms_push_conf: a secret made, unreadable by a signed-in account', (await val(null, `select char_length(cron_secret) n from ms_push_conf`)) === 48 && /permission denied/.test(await run('A', `select * from ms_push_conf`)), null);
check('the trigger functions are internal', !(await one(`select has_function_privilege('authenticated', 'ms_job_cards_remind()', 'execute') x`)).x
  && !(await one(`select has_function_privilege('authenticated', 'ms_maint_types_before_write()', 'execute') x`)).x, null);
check('anon reaches none of it', !(await one(`select has_table_privilege('anon', 'public.ms_reminders', 'select') x`)).x && !(await one(`select has_function_privilege('anon', 'ms_reminders_list(boolean)', 'execute') x`)).x, null);
const r5 = await runFile('schema.sql');
check('schema.sql runs again over them: the types, the reminders, the secret kept', !r5.err && (await one(`select count(*)::int n from ms_maint_types`)).n === 3 && (await one(`select count(*)::int n from ms_reminders`)).n === 2, r5.err);

// ---------- the meter, the oils from the list, the merge (25 Nov 2026, second round) ----------
const tHr = await run('A', `insert into ms_maint_types (name, kind, part, interval_hr) values ('Bobcat engine oil 250h', 'oil', 'diesel_engine', 250) returning id, interval_days`);
check('a type by running hours only (no days)', Array.isArray(tHr) && tHr[0].interval_days === null, tHr);
check('a type with no interval at all → MS_DAYS_INVALID; 0 km → MS_METER_INVALID', /MS_DAYS_INVALID/.test(await run('A', `insert into ms_maint_types (name) values ('none')`))
  && /MS_METER_INVALID|check/.test(await run('A', `insert into ms_maint_types (name, interval_km) values ('zero', 0)`)), null);
const TH = tHr[0].id;
check('a typed oil name on a new card → MS_JOB_NOTE_LOCKED', /MS_JOB_NOTE_LOCKED/.test(await ins('C', { ...card, oils: [{ type: 'diesel_engine', qty: 9, note: 'RIDA' }] })), null);
check('an oil picked from a filter type → MS_TYPE_INVALID', /MS_TYPE_INVALID/.test(await ins('C', { ...card, oils: [{ type: 'diesel_engine', qty: 9, type_id: TA }] })), null);
const jm = await ins('C', { ...card, plate: 'HR 1', in_on: '2026-11-01', reading: 1000, reading_unit: 'hr', oils: [{ type: 'diesel_engine', qty: 9, type_id: TH }], filters: [{ type: 'air', action: 'change' }] });
const jmt = await one(`select maint_types from ms_job_cards where id = $1`, [jm[0].id]);
check('the oil\'s type and the changed air filter\'s type become reminders by themselves', jmt.maint_types.length === 2 && jmt.maint_types.includes(TH) && jmt.maint_types.includes(TA), jmt);
let rh = (await run('V', `select * from ms_reminders_list() where job_card_id = $1 and type_id = $2`, [jm[0].id, TH]))[0];
check('by hours: due at 1250 hr, no day', Number(rh.due_reading) === 1250 && rh.due_on === null && rh.reading_unit === 'hr' && Number(rh.meter_left) === 250 && rh.due === false, rh);
await ins('K', { ...card, plate: 'HR-1', in_on: '2026-11-20', reading: 1300, reading_unit: 'hr', oils: [], filters: [], work: [] });
rh = (await run('V', `select * from ms_reminders_list() where job_card_id = $1 and type_id = $2`, [jm[0].id, TH]))[0];
check('a later card reads 1300 hr: the reminder is due, 50 hr over', Number(rh.cur_reading) === 1300 && Number(rh.meter_left) === -50 && rh.due === true, rh);
check('the due ones first in the open list', (await run('V', `select due from ms_reminders_list()`))[0].due === true, null);
await as(null); await db.exec(`alter table ms_job_cards disable trigger trg_ms_job_cards_maint`);
const old = (await q(`insert into ms_job_cards (plate, in_on, oils) values ('OLD 1', '2026-11-03', '[{"type":"diesel_engine","qty":8,"note":"RIDA ENGINE OIL + GREASE"},{"type":"petrol_engine","qty":4,"note":"QUARTZ20W-50"},{"type":"coolant","note":"blue stuff"}]') returning id`))[0];
await db.exec(`alter table ms_job_cards enable trigger trg_ms_job_cards_maint`);
check('an old card keeps its typed name on an edit, a new name refused', Array.isArray(await run('K', `update ms_job_cards set driver = 'Z' where id = $1 returning id`, [old.id]))
  && /MS_JOB_NOTE_LOCKED/.test(await run('K', `update ms_job_cards set oils = '[{"type":"coolant","note":"red stuff"}]' where id = $1`, [old.id])), null);
// the merge: the typed names onto the types (the owner's sheet-made types, linked to the store's oils)
await as(null);
const OI = async (code, name, cat) => (await q(`insert into ms_items (code, name, category, unit) values ($1, $2, $3, 'can') on conflict do nothing returning id`, [code, name, cat]));
for (const [c, n] of [['OIL-9265', 'RIDA DIESEL ENGINE OIL'], ['OIL-9009', 'QUARTZ 20W-50'], ['OIL-9021', 'GREASE(DRUM)']]) await OI(c, n, 'oil');
const idOf = async c => (await one(`select id from ms_items where code = $1`, [c])).id;
await q(`insert into ms_maint_types (name, kind, part, interval_days, item_id) values ('RIDA', 'oil', 'diesel_engine', 30, $1), ('QUARTZ', 'oil', 'petrol_engine', 15, $2), ('Grease', 'service', null, 7, $3)`,
  [await idOf('OIL-9265'), await idOf('OIL-9009'), await idOf('OIL-9021')]);
const merge = fs.readFileSync(path.join(ROOT, 'supabase', 'maint-merge.sql'), 'utf8').replace(/'OIL-0265'/g, "'OIL-9265'").replace(/'OIL-0009'/g, "'OIL-9009'").replace(/'OIL-0021'/g, "'OIL-9021'");
let me = null; try { for (const st of splitSql(merge)) await db.query(st); } catch (e) { me = e.message; }
const om = await one(`select oils, maint_types from ms_job_cards where id = $1`, [old.id]);
const tn = async id => (await one(`select name from ms_maint_types where id = $1`, [id])).name;
check('maint-merge.sql: «RIDA … + GREASE» → RIDA + the grease reminder, «QUARTZ20W-50» → QUARTZ, an unknown name kept', !me && om.oils[0].type_id && await tn(om.oils[0].type_id) === 'RIDA' && !om.oils[0].note
  && await tn(om.oils[1].type_id) === 'QUARTZ' && om.oils[2].note === 'blue stuff' && om.maint_types.length === 3, [me, om]);
let me2 = null; try { for (const st of splitSql(merge)) await db.query(st); } catch (e) { me2 = e.message; }
check('maint-merge.sql runs again: nothing changes', !me2 && JSON.stringify((await one(`select oils from ms_job_cards where id = $1`, [old.id])).oils) === JSON.stringify(om.oils), me2);
check('ms_vkey is the same key the reminders store', (await one(`select vkey from ms_reminders where job_card_id = $1 limit 1`, [jm[0].id])).vkey === 'P:HR1', null);
const r6 = await runFile('schema.sql');
check('schema.sql runs again over section 13', !r6.err, r6.err);

console.log(`\n${T.filter(Boolean).length} of ${T.length} passed`);
process.exit(T.every(Boolean) ? 0 : 1);

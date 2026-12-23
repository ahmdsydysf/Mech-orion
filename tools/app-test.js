// jsdom test for the mechanic store (public/), over the in-memory server of tools/preview.js. The storekeeper: the stock, a new item,
// an issue to a plate with its filters, a receipt, a transfer, a count, the history and a voucher; the admin cancelling a movement and
// managing the accounts (create, refusals in words, edit, stop, password, delete on a second tap, never himself); the mechanic and the
// viewer reading; a stopped account; the database not set up; the page not configured; English. Prints a pass/fail line per check.
//
//   node tools/app-test.js
const { JSDOM } = require('jsdom');
const fs = require('fs'), path = require('path');
const { build } = require(path.join(__dirname, 'preview.js'));
const html = build().replace(/<link[^>]+>/g, '');
const T = []; const check = (n, ok, got) => T.push({ n, ok: !!ok, got: ok ? undefined : got });

async function boot(role, opt = {}) {
  const errors = [], printed = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://x.test/?role=' + role + (opt.qs || ''), beforeParse(w) {
    w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {};
    if (opt.lang) w.localStorage.setItem('lang', opt.lang);
    w.open = () => ({ document: { write(h) { printed.push(h); }, close() {} }, close() {}, location: {} });
    w.prompt = () => opt.prompt || null;
  } });
  dom.window.addEventListener('error', e => errors.push(e.message + ' @' + (e.lineno || '')));
  const w = dom.window, d = w.document, wait = ms => new Promise(r => setTimeout(r, ms));
  const click = el => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const set = (id, v) => { const el = typeof id === 'string' ? d.getElementById(id) : id; el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const txt = el => (el?.textContent || '').replace(/\s+/g, ' ');
  const active = () => [...d.querySelectorAll('.screen')].find(s => s.classList.contains('active'))?.id;
  const tabs = () => d.getElementById('nav').classList.contains('hidden') ? '' : [...d.querySelectorAll('nav button')].filter(b => !b.classList.contains('hidden')).map(b => b.dataset.s).join();
  const open = id => !d.getElementById(id).classList.contains('hidden');
  const nav = s => click(d.querySelector(`nav button[data-s="${s}"]`));
  await wait(300);
  // «print» asks the paper's language: pl('ar' | 'en') taps it
  const pl = async l => { click(d.querySelector(`#pickOpts .opt[data-v="${l}"]`)); await wait(20); };
  return { w, d, errors, printed, wait, click, set, txt, active, tabs, open, nav, pl, calls: () => w.__calls, db: w.__db };
}
const AR = /[؀-ۿ]/;

(async () => {
  // ---------------- the storekeeper ----------------
  {
    const B = await boot('storekeeper'), { w, d, errors, printed, wait, click, set, txt, active, tabs, open, nav, pl, db } = B;
    check('storekeeper: lands on the stock, six tabs (projects second, maintenance last)', active() === 'scr-stock' && tabs() === 'stock,projects,move,moves,filters,jobs', active() + ' ' + tabs());
    const hero = txt(d.getElementById('skHero'));
    check('the hero: 11 items (the stopped one with nothing left out), 5 in stock, 1 below minimum, 6 at zero', /11\s*صنف/.test(hero) && /5\s*فيها رصيد/.test(hero) && /1\s*تحت الحد/.test(hero) && /6\s*رصيدها صفر/.test(hero), hero);
    const rows = () => [...d.querySelectorAll('#skList .frow')];
    check('the list: 12 rows, each with its code and quantity', rows().length === 12 && /MCH-0001/.test(txt(rows()[0])) && txt(rows()[0].querySelector('.qty')) === '4', rows().length + ' ' + txt(rows()[0]));
    check('the store chips (the main store, two projects marked 🏗) and the category chips', d.querySelectorAll('#skStores .chip').length === 4 && /🏗 Site A/.test(txt(d.getElementById('skStores'))) && /الفلاتر/.test(txt(d.getElementById('skCats'))), txt(d.getElementById('skStores')));
    set('skSearch', 'fo3143'); await wait(20);
    check('search: «fo3143» finds FO-3143', rows().length === 1 && /FO-3143/.test(txt(rows()[0])), rows().map(r => txt(r)));
    set('skSearch', ''); click(d.querySelector('#skCats [data-v="low"]')); await wait(20);
    check('«below minimum»: the tape alone (6 under its 10)', rows().length === 1 && /ELECTRICAL TAPE/.test(txt(rows()[0])), rows().map(r => txt(r.querySelector('.fn'))));
    click(d.querySelector('#skCats [data-v="all"]')); await wait(20);
    // an item opened
    click(rows().find(r => /FO-3143/.test(txt(r))).querySelector('.fb')); await wait(80);
    const sh = txt(d.getElementById('editBody'));
    check('an item opened: its code, stock by store, the equipment it fits, its history', open('editSheet') && /FLT-0008/.test(sh) && /Main store/.test(sh) && /74522/.test(sh) && /ADJ-000001/.test(sh) && /\+5/.test(sh), sh.slice(0, 400));
    check('… with «issue it», «receive», edit and stop for the storekeeper, no delete', !!d.getElementById('iGoIssue') && !!d.getElementById('iEditB') && !d.getElementById('iDelB'), null);
    click(d.getElementById('iGoIssue')); await wait(60);
    check('«issue it» opens a new issue with the item on it', active() === 'scr-move' && d.querySelector('#mvKind [data-k="issue"]').classList.contains('on') && d.querySelectorAll('#mvLines .lrow').length === 1, active());
    // the issue: the plate's filters
    set('mvPlate', '74522'); await wait(20);
    const chips = [...d.querySelectorAll('#mvFits .fitchip')];
    check('the plate picked: its filters as chips, FO-3143 on (already a line), FO-57 and FF-5200 offered', chips.length === 3 && chips.find(c => /FO-3143/.test(txt(c))).classList.contains('on') && /بالمخزن 3/.test(txt(chips.find(c => /FF-5200/.test(txt(c))))), chips.map(c => txt(c)));
    click(chips.find(c => /FF-5200/.test(txt(c)))); await wait(80);
    check('a chip tapped adds the filter as a line', d.querySelectorAll('#mvLines .lrow').length === 2, d.querySelectorAll('#mvLines .lrow').length);
    const ins = () => [...d.querySelectorAll('#mvLines .lqin')];
    set(ins()[0], '2'); set(ins()[1], '9'); await wait(30);
    check('a quantity over the shelf is marked on its line', d.querySelectorAll('#mvLines .lrow.over').length === 1, d.querySelectorAll('#mvLines .lrow.over').length);
    set('mvParty', 'Mech One'); set('mvRef', 'jc-5');
    click(d.getElementById('btnMvSave')); await wait(80);
    check('the server refuses it in words: only 3 of FLT-0010, nothing moved', /لا يكفي الرصيد: الصنف FLT-0010 المتاح منه 3 فقط/.test(txt(d.getElementById('mvMsg'))) && db.have('s1', 'i-FLT-0008') === 5, txt(d.getElementById('mvMsg')));
    set(ins()[1], '1'); await wait(20);
    click(d.getElementById('btnMvSave')); await wait(100);
    const sent = B.calls().filter(c => c.rpc === 'ms_post').pop();
    check('saved: ISS-000002, the shelves 3 and 2, the form emptied', /ISS-000002/.test(txt(d.getElementById('mvMsg'))) && db.have('s1', 'i-FLT-0008') === 3 && db.have('s1', 'i-FLT-0010') === 2 && d.querySelectorAll('#mvLines .lrow').length === 0, txt(d.getElementById('mvMsg')));
    check('what was sent: issue, the main store, the plate, the person, the job card, two lines with numbers', sent && sent.a.p.kind === 'issue' && sent.a.p.plate === '74522' && sent.a.p.party === 'Mech One' && sent.a.p.ref_no === 'jc-5' && sent.a.p.lines.length === 2 && sent.a.p.lines[0].qty === 2, sent && sent.a);
    // a receipt
    click(d.querySelector('#mvKind [data-k="receive"]')); await wait(20);
    check('«receive»: no plate box, the supplier and the LPO labels', !open('mvPlateBox') && /المورد/.test(txt(d.getElementById('mvPartyL'))) && /LPO/.test(txt(d.getElementById('mvRefL'))), null);
    set('mvAdd', 'i-CON-0005'); await wait(80); set(ins()[0], '24'); set('mvParty', 'Al Futtaim');
    click(d.getElementById('btnMvSave')); await wait(100);
    check('a receipt: RCV-, 24 brake cleaners on the shelf', /RCV-000003/.test(txt(d.getElementById('mvMsg'))) && db.have('s1', 'i-CON-0005') === 24, txt(d.getElementById('mvMsg')));
    // a stopped item is not offered for a receipt
    check('a stopped item is not offered for a receipt', ![...d.querySelectorAll('#mvAdd option')].some(o => o.value === 'i-MCH-0012'), null);
    // a transfer
    click(d.querySelector('#mvKind [data-k="transfer"]')); await wait(20);
    check('«transfer»: the «to store» box, no person, no plate', open('mvToBox') && !open('mvPartyBox') && !open('mvPlateBox') && d.getElementById('mvTo').value === 's2', d.getElementById('mvTo').value);
    set('mvAdd', 'i-MCH-0001'); await wait(80); set(ins()[0], '1');
    click(d.getElementById('btnMvSave')); await wait(100);
    check('a transfer: 3 grinders here, 1 at Site A', db.have('s1', 'i-MCH-0001') === 3 && db.have('s2', 'i-MCH-0001') === 1, [db.have('s1', 'i-MCH-0001'), db.have('s2', 'i-MCH-0001')]);
    // a count
    click(d.querySelector('#mvKind [data-k="adjust"]')); await wait(20);
    set('mvAdd', 'i-OIL-0006'); await wait(80);
    check('a count line says what the books hold', /في الدفتر 12/.test(txt(d.querySelector('#mvLines .lrow'))), txt(d.querySelector('#mvLines .lrow')));
    set(ins()[0], '10'); await wait(30);
    check('… and the difference once typed', /الفرق -2/.test(txt(d.querySelector('#mvLines .lrow'))), txt(d.querySelector('#mvLines .lrow')));
    click(d.getElementById('btnMvSave')); await wait(100);
    check('the count: ADJ-, 10 cans', /ADJ-000005/.test(txt(d.getElementById('mvMsg'))) && db.have('s1', 'i-OIL-0006') === 10, txt(d.getElementById('mvMsg')));
    click(d.getElementById('btnMvSave')); await wait(60);
    check('nothing on the paper → refused before sending', /أضف صنفًا/.test(txt(d.getElementById('mvMsg'))), txt(d.getElementById('mvMsg')));
    // the history
    nav('moves'); await wait(120);
    const hr = () => [...d.querySelectorAll('#hsList .frow')];
    check('the history: five movements, newest first', hr().length === 5 && /ADJ-000005/.test(txt(hr()[0])), hr().map(r => txt(r.querySelector('.fn'))));
    click(d.querySelector('#hsKinds [data-v="issue"]')); await wait(30);
    check('the «issue» chip: one', hr().length === 1 && /74522/.test(txt(hr()[0])), hr().length);
    click(d.querySelector('#hsKinds [data-v="all"]')); set('hsSearch', 'brake'); await wait(30);
    check('search by an item\'s name', hr().length === 1 && /RCV-000003/.test(txt(hr()[0])), hr().length);
    set('hsSearch', ''); await wait(20);
    click(hr().find(r => /ISS-000002/.test(txt(r))).querySelector('.fb')); await wait(40);
    check('a movement opened: its lines, a print button, no cancel for the storekeeper', /FLT-0008/.test(txt(d.getElementById('editBody'))) && !!d.getElementById('mPrint') && !d.getElementById('mVoid'), txt(d.getElementById('editBody')).slice(0, 200));
    const p0 = printed.length; click(d.getElementById('mPrint')); await wait(20);
    const po = [...d.querySelectorAll('#pickOpts .opt')];
    check('«print» asks the paper\'s language first: Arabic or English, nothing printed yet', open('pickSheet') && /لغة الورقة/.test(txt(d.getElementById('pickTitle'))) && po.map(o => o.dataset.v).join() === 'ar,en' && printed.length === p0, [po.map(o => o.dataset.v), printed.length - p0]);
    await pl('ar');
    const P = printed.pop() || '';
    check('the voucher: its number, the plate, the lines, the signatures, print.js and its base', /ISS-000002/.test(P) && /74522/.test(P) && /FLT-0010/.test(P) && /أمين المخزن/.test(P) && /<script src="print.js"><\/script>/.test(P) && /<base href=/.test(P), P.length);
    // the one search: every word, any order; Arabic read loosely; codes however spaced; Arabic digits
    const qh = (q, ...f) => w.qHit(q, ...f);
    check('the search: each word in any order, أ/ة/ى read loosely, a code however dashed, Arabic digits, a word missing → no',
      qh('دوريه صيانه', 'صيانة دورية') && qh('اسماعيل', 'إسماعيل') && qh('مستشفي', 'مستشفى') && qh('rak 1234', 'RAK-1234') && qh('٧٤٥٢٢', 'plate 74522') && qh('oil filter', ['Filter', 'engine oil']) && !qh('oil air', 'oil filter') && qh('', 'x'), null);
    check('an item is found by its category / filter type in either language (the stock list)', (() => { set('skSearch', 'فلتر زيت'); const n = d.querySelectorAll('#skList .frow').length; set('skSearch', ''); return n === 2; })(), null);
    check('the «add» buttons sit in the bar on top, beside the search', ['btnAddItem', 'btnPjNew', 'btnJbNew', 'btnSeAdd', 'btnUserNew'].every(id => d.getElementById(id).parentElement.classList.contains('topbar'))
      && d.getElementById('skSearch').parentElement === d.getElementById('btnAddItem').parentElement, null);
    // a new item
    nav('stock'); await wait(30); click(d.getElementById('btnAddItem')); await wait(30);
    set('iName', 'torque wrench');
    const cat = d.getElementById('iCat'), cb = cat.nextElementSibling;
    check('a list in a form opens as a picker: the select hidden, its button showing the choice', cat.classList.contains('picked') && cb?.classList.contains('picker') && /مستهلك/.test(txt(cb)), txt(cb));
    click(cb); await wait(10);
    check('… the picker: titled by its label, a search box (six choices or more)', open('pickSheet') && txt(d.getElementById('pickTitle')) === 'الفئة' && open('pickSearch') && d.querySelectorAll('#pickOpts .opt').length === 6, d.querySelectorAll('#pickOpts .opt').length);
    set('pickSearch', 'فلتر'); await wait(10);
    const fo = [...d.querySelectorAll('#pickOpts .opt')];
    check('… the search narrows it; Enter takes the first found', fo.length === 1 && fo[0].dataset.v === 'filter', fo.map(o => o.dataset.v));
    d.getElementById('pickSearch').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(10);
    check('… picked: the form\'s value, the button\'s label, the sheet closed', cat.value === 'filter' && /فلتر/.test(txt(cb)) && !open('pickSheet'), [cat.value, txt(cb)]);
    check('a filter shows its filter type box', open('iFtBox'), null);
    set('iPart', 'fo 3143'); click(d.getElementById('btnEditSave')); await wait(60);
    check('the same part number another way → said with the item it belongs to', /FLT-0008/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('iCat', 'tool'); set('iPart', ''); click(d.getElementById('btnEditSave')); await wait(80);
    check('a new item saved: in the list, upper case, a TOL- code', [...d.querySelectorAll('#skList .frow')].some(r => /TORQUE WRENCH/.test(txt(r)) && /TOL-/.test(txt(r))), null);
    // filters screen
    nav('filters'); await wait(30);
    check('the filters screen: groups, 74522 with its oil and fuel filters and the stock', /Bobcat/.test(txt(d.getElementById('ftGroups'))) && /74522/.test(txt(d.getElementById('ftList'))) && d.querySelectorAll('#ftList .fitchip').length === 5, d.querySelectorAll('#ftList .fitchip').length);
    set('ftSearch', 'foa2579'); await wait(20);
    check('search by a filter number finds GEN-05', d.querySelectorAll('#ftList .frow').length === 1 && /GEN-05/.test(txt(d.getElementById('ftList'))), txt(d.getElementById('ftList')).slice(0, 100));
    check('the storekeeper: no «stores» row in the account sheet, the log row', !open('rowStores') && open('rowLog'), null);
    // the projects: send materials, move between projects, return everything
    nav('projects'); await wait(80);
    const pr = () => [...d.querySelectorAll('#pjList .frow')];
    check('projects: the two open sites, code, location, what each holds; no «new project» for the storekeeper', pr().length === 2 && /PRJ-01/.test(txt(pr()[0])) && /Dubai Marina/.test(txt(pr()[0])) && /1 صنف/.test(txt(pr()[0])) && !open('btnPjNew'), pr().map(r => txt(r)));
    click(pr()[0].querySelector('.fb')); await wait(80);
    check('a project opened: its store, its movements, the send / move / return buttons, no close for the storekeeper', /ANGLE GRINDER/.test(txt(d.getElementById('editBody'))) && /TRF-000004/.test(txt(d.getElementById('pjMoves')))
      && !!d.getElementById('pjGoSend') && !!d.getElementById('pjGoBackAll') && !d.getElementById('pjTogB'), txt(d.getElementById('editBody')).slice(0, 300));
    click(d.getElementById('pjGoSend')); await wait(60);
    check('«send materials»: a transfer from the main store to the project, the route said', active() === 'scr-move' && d.querySelector('#mvKind [data-k="transfer"]').classList.contains('on')
      && d.getElementById('mvStore').value === 's1' && d.getElementById('mvTo').value === 's2' && /صرف مواد من Main store إلى المشروع Site A/.test(txt(d.getElementById('mvRoute'))), [d.getElementById('mvStore').value, d.getElementById('mvTo').value, txt(d.getElementById('mvRoute'))]);
    set('mvAdd', 'i-CON-0005'); await wait(80); set(ins()[0], '10');
    click(d.getElementById('btnMvSave')); await wait(100);
    check('sent: 14 brake cleaners left in the main store, 10 at Site A', db.have('s1', 'i-CON-0005') === 14 && db.have('s2', 'i-CON-0005') === 10, [db.have('s1', 'i-CON-0005'), db.have('s2', 'i-CON-0005')]);
    nav('projects'); await wait(80); click(pr()[0].querySelector('.fb')); await wait(80);
    click(d.getElementById('pjGoMove')); await wait(60);
    check('«move to another project»: from Site A to Site B', d.getElementById('mvStore').value === 's2' && d.getElementById('mvTo').value === 's3' && /من المشروع Site A إلى المشروع Site B/.test(txt(d.getElementById('mvRoute'))), [d.getElementById('mvStore').value, d.getElementById('mvTo').value]);
    set('mvAdd', 'i-CON-0005'); await wait(80); set(ins()[0], '4'); click(d.getElementById('btnMvSave')); await wait(100);
    check('moved: 6 at Site A, 4 at Site B', db.have('s2', 'i-CON-0005') === 6 && db.have('s3', 'i-CON-0005') === 4, [db.have('s2', 'i-CON-0005'), db.have('s3', 'i-CON-0005')]);
    nav('projects'); await wait(80); click(pr()[0].querySelector('.fb')); await wait(80);
    click(d.getElementById('pjGoBackAll')); await wait(60);
    check('«return everything»: back to the main store, every item with its full quantity', d.getElementById('mvTo').value === 's1' && d.querySelectorAll('#mvLines .lrow').length === 2 && ins().map(x => x.value).sort().join() === '1,6', ins().map(x => x.value));
    click(d.getElementById('btnMvSave')); await wait(100);
    check('returned: Site A empty, the main store 20 cleaners and 4 grinders', db.have('s2', 'i-CON-0005') === 0 && db.have('s2', 'i-MCH-0001') === 0 && db.have('s1', 'i-CON-0005') === 20 && db.have('s1', 'i-MCH-0001') === 4, null);
    nav('moves'); await wait(120);
    check('the history names each route: to project, project to project, back to main', ['صرف لمشروع', 'نقل بين مشاريع', 'إرجاع للرئيسي'].every(w => txt(d.getElementById('hsList')).includes(w)), txt(d.getElementById('hsList')).slice(0, 300));
    // the maintenance: the job cards and the site equipment (17 Nov 2026)
    nav('jobs'); await wait(80);
    const jr = () => [...d.querySelectorAll('#jbList .frow')];
    check('maintenance: the open job card, its plate, its work, «new card» for the storekeeper', active() === 'scr-jobs' && jr().length === 1 && /JC-000001/.test(txt(jr()[0])) && /74522/.test(txt(jr()[0])) && /صيانة دورية/.test(txt(jr()[0])) && open('btnJbNew'), jr().map(r => txt(r)));
    click(jr()[0].querySelector('.fb')); await wait(40);
    check('a card opened: plate, make, oils, filters, diagnosis; print, edit, close, issue the filters; no delete for the storekeeper', /Bobcat S650/.test(txt(d.getElementById('editBody'))) && /FOA-2579/.test(txt(d.getElementById('editBody')))
      && /Hydraulic hose leaking/.test(txt(d.getElementById('editBody'))) && !!d.getElementById('jbPrintB') && !!d.getElementById('jbEditB') && !!d.getElementById('jbTogB') && !!d.getElementById('jbIssueB') && !d.getElementById('jbDelB'), txt(d.getElementById('editBody')).slice(0, 300));
    click(d.getElementById('jbIssueB')); await wait(80);
    check('«issue the filters»: a new issue with the card\'s stocked filters, its plate, the card number as the reference', active() === 'scr-move' && d.querySelector('#mvKind [data-k="issue"]').classList.contains('on')
      && d.querySelectorAll('#mvLines .lrow').length === 2 && d.getElementById('mvPlate').value === '74522' && d.getElementById('mvRef').value === 'JC-000001' && d.getElementById('mvStore').value === 's2', [d.querySelectorAll('#mvLines .lrow').length, d.getElementById('mvPlate').value, d.getElementById('mvRef').value]);
    nav('jobs'); await wait(60); click(d.getElementById('btnJbNew')); await wait(40);
    check('a new card: the nine sections, the eight safety checks, five oils, five filters', d.querySelectorAll('#editBody .jsec').length === 9 && d.querySelectorAll('#jfChecks .ckc').length === 8 && d.querySelectorAll('#editBody [id^="jo_"]').length === 5 && d.querySelectorAll('#editBody [id^="jp_"]').length === 5, d.querySelectorAll('#editBody .jsec').length);
    const mt = () => [...d.querySelectorAll('#jfMaint .mtchip')];
    check('the card offers the active maintenance types with their days or hours (the stopped one not)', mt().length === 4 && /Quartz 20W-50/.test(txt(mt()[0])) && /كل 15 يوم/.test(txt(mt()[0])) && /كل 250 ساعة/.test(txt(mt().find(b => /HV46/.test(txt(b))))) && !mt().some(b => /Old grease/.test(txt(b))), mt().map(b => txt(b)));
    const oo = id => [...d.getElementById(id).options].map(o => o.value).join();
    check('no free typing of the oil: each oil row picks from its oil types (the stopped and other parts not)', !d.getElementById('jn_diesel_engine') && oo('jt_diesel_engine') === ',t1,t2' && oo('jt_hydraulic') === ',t5', [oo('jt_diesel_engine'), oo('jt_hydraulic')]);
    click(mt().find(b => /Rimula/.test(txt(b))));
    check('a type picked: its next change shown (in + 30 days)', mt().find(b => /Rimula/.test(txt(b))).classList.contains('on') && /Rimula R4 15W-40: التغيير القادم/.test(txt(d.getElementById('jfNext'))), txt(d.getElementById('jfNext')));
    click(d.getElementById('btnEditSave')); await wait(40);
    check('nothing to work on → said in words', /اكتب رقم اللوحة أو الماركة والموديل/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('jfPlate', '52676'); set('jfMake', 'Bobcat S450'); set('jfDriver', 'Anil'); set('jfReading', '880'); set('jfSite', 's3');
    click(d.querySelector('#jfFuel [data-v="75"]')); click(d.querySelector('#jfChecks [data-k="tyres"]')); click(d.querySelector('#jfChecks [data-k="horn"]')); click(d.querySelector('#jfChecks [data-k="horn"]'));
    set('jo_hydraulic', '12'); set('jo_diesel_engine', '9.5'); set('jt_diesel_engine', 't2'); set('jp_air', 'foa-2579'); set('ja_air', 'clean'); set('jp_oil', 'FO-3143');
    click(d.querySelector('#jfWork [data-v="routine"]')); click(d.querySelector('#jfWork [data-v="electrical"]')); set('jfDiag', 'Horn not working'); set('jfMech', 'Mech One');
    click(d.getElementById('btnEditSave')); await wait(100);
    const j2 = db.JOBS.find(c => c.no === 'JC-000002');
    check('saved as JC-000002: the plate, the fuel, the checks, the oils, the filters (part upper, action), the work', !!j2 && j2.plate === '52676' && j2.fuel === 75 && j2.checks.tyres === 'ok' && j2.checks.horn === 'bad'
      && j2.oils.length === 2 && j2.oils[1].qty === 9.5 && j2.oils[1].type_id === 't2' && !j2.oils[1].note && j2.filters.find(f => f.type === 'air').part_no === 'FOA-2579' && j2.filters.find(f => f.type === 'air').action === 'clean'
      && j2.filters.find(f => f.type === 'oil').action === 'change' && j2.work.join() === 'electrical,routine' && j2.equipment_id === 'e2' && j2.store_id === 's3' && j2.reading === 880, j2);
    check('… and opened after saving', /JC-000002/.test(txt(d.getElementById('editTitle'))) && !!d.getElementById('jbPrintB'), txt(d.getElementById('editTitle')));
    check('the type went with the card, its reminder made (30 days on), shown on the card', j2.maint_types.join() === 't2' && db.REMS.some(r => r.job_card_id === j2.id && r.type_id === 't2' && r.status === 'open')
      && /Rimula R4 15W-40/.test(txt(d.getElementById('editBody'))) && /نوع الصيانة والتذكير/.test(txt(d.getElementById('editBody'))), j2.maint_types);
    check('storekeeper: no bell', !open('btnBell'), null);
    const pn = printed.length; click(d.getElementById('jbPrintB')); await wait(20); await pl('ar');
    const pj = printed[pn] || '';
    check('the job card\'s paper in Arabic: Orion\'s own (jc), its number, Arabic only, the fuel gauge, the ticks, the filters, the policy, the print script', /class="jc"/.test(pj) && /JC-000002/.test(pj) && /dir="rtl"/.test(pj) && /كارت عمل صيانة/.test(pj) && !/Job card|WORKSHOP|ENGINE OIL|Hydraulic oil|Sign-off|class="l2"/i.test(pj)
      && (pj.match(/class="on /g) || []).length === 4 && /class="ck ok"/.test(pj) && /class="ck bad"/.test(pj) && /FOA-2579/.test(pj) && /act clean/.test(pj) && /تعليمات الصيانة الداخلية/.test(pj) && /<script src="print.js"><\/script>/.test(pj) && !/onclick=/.test(pj), pj.slice(0, 200));
    click(d.getElementById('jbPrintB')); await wait(20); await pl('en');
    const pe = printed[pn + 1] || '', peText = pe.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    check('the paper: the next change', /مواعيد التغيير القادمة/.test(pj) && /Rimula R4 15W-40/.test(pj), null);
    check('… and in English: English only, left to right; the page itself stays Arabic', /dir="ltr"/.test(pe) && /<h1>Job card<\/h1>/.test(pe) && /FOA-2579/.test(pe) && !AR.test(peText) && w.eval('lang') === 'ar' && /طباعة/.test(txt(d.getElementById('jbPrintB'))), peText.match(/[؀-ۿ]+/g));
    click(d.getElementById('jbTogB')); await wait(60);
    check('closing the card: done, the day out filled', j2.status === 'done' && !!j2.out_on, [j2.status, j2.out_on]);
    // the site equipment
    click(d.getElementById('editBackdrop')); click(d.querySelector('#jbPane [data-p="equip"]')); await wait(60);
    const sr = () => [...d.querySelectorAll('#seList .frow')];
    check('site equipment: every site\'s lines under its name, the returned one marked', sr().length === 4 && /Site A/.test(txt(d.getElementById('seList'))) && /110kv/.test(txt(d.getElementById('seList'))) && d.querySelectorAll('#seList .frow.off').length === 1, sr().map(r => txt(r)));
    click(d.querySelector('#seSites [data-v="s2"]')); await wait(20);
    check('a site chip: its three lines, the sheet button', sr().length === 3 && open('btnSePdf'), sr().length);
    const pn2 = printed.length; click(d.getElementById('btnSePdf')); await wait(20); await pl('ar');
    check('the site\'s equipment sheet: its lines by section', /كشف معدات الموقع/.test(printed[pn2] || '') && /heat gun/.test(printed[pn2] || '') && /MEP/.test(printed[pn2] || ''), (printed[pn2] || '').slice(0, 100));
    click(d.getElementById('btnSeAdd')); await wait(30);
    set('seName', 'Plate Compactor'); set('seQty', '2'); set('seTag', 'new'); click(d.getElementById('btnEditSave')); await wait(60);
    check('a line added to the site', db.SITE_EQ.some(r => r.name === 'Plate Compactor' && r.store_id === 's2' && r.qty === 2 && r.tag === 'new') && sr().length === 4, db.SITE_EQ.map(r => r.name));
    click(sr().find(r => /110kv/.test(txt(r))).querySelector('.fb')); await wait(30);
    check('a line opened: its form, a job card button, no delete for the storekeeper', d.getElementById('seName').value === 'Generator' && !!d.getElementById('seJobB') && !d.getElementById('seDelB'), null);
    click(d.getElementById('seJobB')); await wait(30);
    check('… its job card: linked, the site and the machine filled in', /مرتبط بمعدة الموقع/.test(txt(d.getElementById('editBody'))) && d.getElementById('jfSite').value === 's2' && d.getElementById('jfMake').value === 'Generator 110kv', d.getElementById('jfMake').value);
    click(d.getElementById('btnEditSave')); await wait(80);
    check('saved as JC-000003, tied to the line', db.JOBS.some(c => c.no === 'JC-000003' && c.site_equipment_id === 'se1'), db.JOBS.map(c => c.no));
    nav('projects'); await wait(80); click(pr()[1].querySelector('.fb')); await wait(80); click(d.getElementById('pjEquipB')); await wait(60);
    check('a project\'s «site equipment» opens its lines', active() === 'scr-jobs' && d.querySelector('#seSites .chip.on')?.dataset.v === 's3' && sr().length === 1 && /TL-4/.test(txt(d.getElementById('seList'))), [active(), sr().length]);
    click(d.querySelector('#jbPane [data-p="rem"]')); await wait(80);
    check('storekeeper: the reminders read, no phone box', d.querySelectorAll('#remList .frow').length === 1 && d.getElementById('pushBox').innerHTML === '', d.querySelectorAll('#remList .frow').length);
    click(d.querySelector('#remList .frow .fb')); await wait(60);
    check('… a reminder opened: «new card» for him, no close nor dismiss', !!d.getElementById('remNewB') && !d.getElementById('remDoneB') && !d.getElementById('remDisB'), null);
    click(d.getElementById('editBackdrop')); click(d.querySelector('#jbPane [data-p="types"]')); await wait(60);
    check('storekeeper: the types read, nothing to add', d.querySelectorAll('#tyList .frow').length === 5 && !open('btnTyNew'), null);
    check('storekeeper: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- the manager: the bell, the reminders, the types, the phone (25 Nov 2026) ----------------
  {
    const B = await boot('manager'), { d, errors, wait, click, txt, set, open, active, db } = B;
    await wait(60);
    check('manager: the bell with one change due', open('btnBell') && txt(d.getElementById('bellN')) === '1', txt(d.getElementById('bellN')));
    click(d.getElementById('btnBell')); await wait(100);
    const rr = () => [...d.querySelectorAll('#remList .frow')];
    check('the bell opens the reminders: the late one, 2 days late', active() === 'scr-jobs' && open('jbRem') && rr().length === 1 && /Quartz 20W-50/.test(txt(rr()[0])) && /متأخر 2 يوم/.test(txt(rr()[0])) && rr()[0].classList.contains('late'), rr().map(r => txt(r)));
    check('… the phone box says this browser has none (jsdom)', /لا يدعم الإشعارات/.test(txt(d.getElementById('pushBox'))), txt(d.getElementById('pushBox')));
    click(d.querySelector('#remShow [data-v="soon"]')); await wait(20);
    check('«coming»: the air filter in 10 days', rr().length === 1 && /Air filter/.test(txt(rr()[0])) && /بعد 10 يوم/.test(txt(rr()[0])), rr().map(r => txt(r)));
    click(d.querySelector('#remShow [data-v="due"]')); await wait(20); click(rr()[0].querySelector('.fb')); await wait(60);
    check('a reminder opened: its card, «new card», changed, dismiss', !!d.getElementById('remJobB') && !!d.getElementById('remNewB') && !!d.getElementById('remDoneB') && !!d.getElementById('remDisB'), null);
    click(d.getElementById('remNewB')); await wait(60);
    const mt = () => [...d.querySelectorAll('#jfMaint .mtchip')];
    check('«new card for the same vehicle»: the plate, the make, the site, the same type ticked', d.getElementById('jfPlate').value === '74522' && d.getElementById('jfMake').value === 'Bobcat S650' && d.getElementById('jfSite').value === 's2'
      && mt().filter(b => b.classList.contains('on')).map(b => b.dataset.v).join() === 't1', mt().filter(b => b.classList.contains('on')).map(b => b.dataset.v));
    click(mt().find(b => b.dataset.v === 't1')); click(mt().find(b => b.dataset.v === 't2'));
    click(d.getElementById('btnEditSave')); await wait(120);
    const r1 = db.REMS.find(r => r.id === 'r1');
    check('the better oil on the same plate: the late reminder renewed, the bell quiet', r1.status === 'renewed' && r1.closed_by_name === 'JC-000002' && d.getElementById('bellN').classList.contains('hidden'), [r1.status, txt(d.getElementById('bellN'))]);
    click(d.getElementById('editBackdrop')); B.nav('jobs'); await wait(20); click(d.querySelector('#jbPane [data-p="rem"]')); await wait(100);
    click(d.querySelector('#remShow [data-v="closed"]')); await wait(20);
    check('«closed»: renewed by card JC-000002', rr().length === 1 && /تجدد بالكارت JC-000002/.test(txt(rr()[0])), rr().map(r => txt(r)));
    click(rr()[0].querySelector('.fb')); await wait(60); click(d.getElementById('remOpenB')); await wait(100);
    check('reopened', r1.status === 'open' && txt(d.getElementById('bellN')) === '1', r1.status);
    click(d.querySelector('#remShow [data-v="due"]')); await wait(20); click(rr()[0].querySelector('.fb')); await wait(60); click(d.getElementById('remDoneB')); await wait(100);
    check('«changed»: closed with his name', r1.status === 'done' && r1.closed_by_name === 'Mona Manager', [r1.status, r1.closed_by_name]);
    // the types
    click(d.querySelector('#jbPane [data-p="types"]')); await wait(60);
    const tr = () => [...d.querySelectorAll('#tyList .frow')];
    check('the types: five, the stopped one marked, «add» for him', tr().length === 5 && d.querySelectorAll('#tyList .frow.off').length === 1 && open('btnTyNew'), tr().map(r => txt(r)));
    click(d.getElementById('btnTyNew')); await wait(40);
    set('tyName', 'Gear oil 80W-90'); set('tyKind', 'oil'); set('tyPart', 'gear'); set('tyDays', '0'); click(d.getElementById('btnEditSave')); await wait(40);
    check('days 0 → said in words', /من 1 إلى 3650/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('tyDays', '45'); click(d.getElementById('btnEditSave')); await wait(80);
    check('a type added: oil, gear, 45 days', db.TYPES.some(x => x.name === 'Gear oil 80W-90' && x.kind === 'oil' && x.part === 'gear' && x.interval_days === 45) && tr().length === 6, db.TYPES.map(x => x.name));
    click(d.getElementById('btnTyNew')); await wait(40); set('tyName', 'Engine oil by km'); set('tyKind', 'oil'); set('tyDays', ''); click(d.getElementById('btnEditSave')); await wait(40);
    check('no days, no km, no hours → said in words', /اكتب الأيام أو الكيلومترات أو الساعات/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('tyKm', '10000'); click(d.getElementById('btnEditSave')); await wait(80);
    check('a type by km only: no days, 10000 km, shown «every 10,000 km»', db.TYPES.some(x => x.name === 'Engine oil by km' && x.interval_days == null && x.interval_km === 10000) && tr().some(r => /كل 10[,٬]?000 كم/.test(txt(r))), tr().map(r => txt(r)));
    click(d.getElementById('editBackdrop'));
    click(d.getElementById('btnTyNew')); await wait(40); set('tyName', 'air FILTER'); set('tyDays', '10'); click(d.getElementById('btnEditSave')); await wait(60);
    check('the same name twice → said in words', /يوجد نوع بنفس الاسم/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    click(d.getElementById('editBackdrop')); click(tr().find(r => /Quartz/.test(txt(r))).querySelector('.fb')); await wait(40);
    check('a type opened for editing: the kind\'s parts offered', d.getElementById('tyName').value === 'Quartz 20W-50' && d.getElementById('tyPart').value === 'diesel_engine' && !!d.getElementById('tyDelB'), null);
    set('tyKind', 'filter'); await wait(10);
    check('… another kind: its parts', [...d.getElementById('tyPart').options].map(o => o.value).join() === ',hydraulic,oil,fuel,air,cabin', [...d.getElementById('tyPart').options].map(o => o.value));
    set('tyKind', 'oil'); click(d.getElementById('tyDelB')); click(d.getElementById('tyDelB')); await wait(60);
    check('a type cards used is never deleted — said in words', /أوقفه بدلًا من حذفه/.test(txt(d.getElementById('editMsg'))) && db.TYPES.some(x => x.id === 't1'), txt(d.getElementById('editMsg')));
    set('tyDays', '20'); d.getElementById('tyActive').checked = false; click(d.getElementById('btnEditSave')); await wait(80);
    check('edited: 20 days, stopped', db.TYPES.find(x => x.id === 't1').interval_days === 20 && db.TYPES.find(x => x.id === 't1').active === false, db.TYPES.find(x => x.id === 't1'));
    check('manager: no runtime errors', errors.length === 0, errors);
  }
  {
    const B = await boot('admin', { qs: '&tab=jobs&pane=rem' }); await B.wait(80);
    check('a notification\'s link opens the reminders', B.active() === 'scr-jobs' && B.open('jbRem') && B.d.querySelectorAll('#remList .frow').length === 1, [B.active(), B.open('jbRem')]);
  }
  // ---------------- the oils from the list, the meter, the vehicle file (25 Nov 2026, round 2) ----------------
  {
    const B = await boot('admin'), { d, errors, wait, click, txt, set, nav, db, active } = B;
    nav('jobs'); await wait(80); const j1 = db.JOBS.find(c => c.id === 'j1');
    click(d.querySelector('#jbList .frow .fb')); await wait(40); click(d.getElementById('jbEditB')); await wait(40);
    check('an oil typed before: kept as its own choice, marked «typed before»', d.getElementById('jt_hydraulic').value === '__note' && /asico hydraulic \(مكتوب قديمًا\)/.test(txt(d.getElementById('jt_hydraulic'))), d.getElementById('jt_hydraulic').value);
    click(d.getElementById('btnEditSave')); await wait(100);
    check('… saved untouched: the old name stays', j1.oils[0].note === 'asico hydraulic' && !j1.oils[0].type_id && !d.getElementById('editMsg')?.textContent, j1.oils);
    click(d.getElementById('jbEditB')); await wait(40); set('jt_hydraulic', 't5');
    check('an oil picked: its type ticked for the reminder, the next change by the hours (1520.5 + 250)', d.querySelector('#jfMaint .mtchip[data-v="t5"]').classList.contains('on') && /Hydraulic HV46: عند 1[,٬]?770[.٫]5 ساعة/.test(txt(d.getElementById('jfNext'))), txt(d.getElementById('jfNext')));
    click(d.getElementById('btnEditSave')); await wait(100);
    const r5 = db.REMS.find(r => r.job_card_id === 'j1' && r.type_id === 't5');
    check('… saved: the type instead of the name, its reminder by the meter (no date)', j1.oils[0].type_id === 't5' && !j1.oils[0].note && j1.maint_types.includes('t5') && !!r5 && r5.due_reading === 1770.5 && r5.due_on === null, [j1.oils, r5]);
    check('the card: the oil by its type\'s name; «issue» brings the oil too', /Hydraulic HV46/.test(txt(d.getElementById('editBody'))) && !!d.getElementById('jbIssueB'), null);
    click(d.getElementById('jbIssueB')); await wait(80);
    check('«issue»: the two stocked filters and the type\'s oil item', active() === 'scr-move' && d.querySelectorAll('#mvLines .lrow').length === 3 && /GREASE/.test(txt(d.getElementById('mvLines'))), d.querySelectorAll('#mvLines .lrow').length);
    nav('jobs'); await wait(60); click(d.getElementById('btnJbNew')); await wait(40);
    set('jfPlate', '74522'); set('jfMake', 'Bobcat S650'); set('jfReading', '1800'); set('jfUnit', 'hr'); set('jfMech', 'Mech One'); click(d.getElementById('btnEditSave')); await wait(120);
    check('a newer card on the same plate, 1800 hours, saved', db.JOBS.length === 2 && db.JOBS[1].reading === 1800 && db.JOBS[1].reading_unit === 'hr', db.JOBS.length);
    check('a new typed oil name refused by the server → said in words', B.w.eval("errText({ message: 'MS_JOB_NOTE_LOCKED' })") === 'اختر الزيت من القائمة — الكتابة الحرة غير مسموحة', B.w.eval("errText({ message: 'MS_JOB_NOTE_LOCKED' })"));
    click(d.getElementById('editBackdrop')); click(d.querySelector('#jbPane [data-p="rem"]')); await wait(100);
    const rr = () => [...d.querySelectorAll('#remList .frow')];
    check('the reminders: the hydraulic oil due by the meter, «at 1,770.5 hours (now 1,800)»', rr().some(r => /Hydraulic HV46/.test(txt(r)) && /تجاوز العداد بـ 29[.٫]5 ساعة/.test(txt(r)) && /عند 1[,٬]?770[.٫]5 ساعة \(الآن 1[,٬]?800\)/.test(txt(r))), rr().map(r => txt(r)));
    click(rr().find(r => /Hydraulic HV46/.test(txt(r))).querySelector('.fb')); await wait(60); click(d.getElementById('remVehB')); await wait(100);
    check('the vehicle file: its open reminders, its two cards, what was issued to it', /ملف المعدة/.test(txt(d.getElementById('editTitle'))) && d.querySelectorAll('#vhCardsL .frow').length === 2 && /Hydraulic HV46/.test(txt(d.getElementById('editBody'))) && !!d.getElementById('vhMoves'), txt(d.getElementById('editBody')).slice(0, 300));
    click(d.querySelector('#vhCardsL .frow[data-job="j1"]')); await wait(40);
    check('… a card in it opens', /JC-000001/.test(txt(d.getElementById('editTitle'))), txt(d.getElementById('editTitle')));
    check('oils & meter: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- the admin cancels ----------------
  {
    const B = await boot('admin'), { d, errors, wait, click, txt, nav, db, set, open } = B;
    nav('jobs'); await wait(80); click(d.querySelector('#jbList .frow .fb')); await wait(40);
    click(d.getElementById('jbDelB')); await wait(10);
    check('admin: a job card\'s delete asks a second tap', db.JOBS.length === 1 && /اضغط مرة أخرى/.test(txt(d.getElementById('jbDelB'))), txt(d.getElementById('jbDelB')));
    click(d.getElementById('jbDelB')); await wait(60);
    check('… then it is gone', db.JOBS.length === 0 && /لا كروت صيانة بعد/.test(txt(d.getElementById('jbList'))), db.JOBS.length);
    // make a movement first
    nav('move'); await wait(30); click(d.querySelector('#mvKind [data-k="receive"]')); await wait(10);
    set('mvAdd', 'i-FLT-0009'); await wait(60); set(d.querySelector('#mvLines .lqin'), '4'); click(d.getElementById('btnMvSave')); await wait(80);
    nav('moves'); await wait(100);
    click([...d.querySelectorAll('#hsList .frow')].find(r => /RCV-/.test(txt(r))).querySelector('.fb')); await wait(30);
    check('admin: a cancel button on a movement', !!d.getElementById('mVoid'), null);
    click(d.getElementById('mVoid')); await wait(20); click(d.getElementById('btnEditSave')); await wait(30);
    check('no reason → said', /اكتب سبب الإلغاء/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('vReason', 'wrong item'); click(d.getElementById('btnEditSave')); await wait(120);
    check('cancelled: the shelf back to 0, the row struck', db.have('s1', 'i-FLT-0009') === 0 && [...d.querySelectorAll('#hsList .frow.void')].length === 1, db.have('s1', 'i-FLT-0009'));
    check('admin: the «stores» row', open('rowStores'), null);
    // the accounts
    check('admin: seven tabs, «users» last', B.tabs() === 'stock,projects,move,moves,filters,jobs,users', B.tabs());
    nav('users'); await wait(80);
    const ur = () => [...d.querySelectorAll('#usList .frow')];
    check('users: four accounts, «you» on his own, no 🗑 on it', ur().length === 4 && /أنت|You/.test(txt(ur()[0])) && !ur()[0].querySelector('[data-act="del"]') && !!ur()[1].querySelector('[data-act="del"]'), ur().map(r => txt(r)));
    check('admin: the super admin sees the super admin accounts and their role help', /سوبر أدمن/.test(txt(d.getElementById('usList'))) && /سوبر/.test(txt(d.getElementById('usRoles'))), txt(d.getElementById('usRoles')));
    click(d.getElementById('btnUserNew')); await wait(30);
    check('a new account: a password made for him, the role picker', d.getElementById('unPass').value.length >= 8 && !!d.getElementById('unRole'), null);
    set('unName', 'New Keeper'); set('unUser', 'Karim'); set('unRole', 'storekeeper'); click(d.getElementById('btnEditSave')); await wait(60);
    check('a username taken → said in words', /مستخدم|taken/i.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('unUser', ' New.Keeper '); click(d.getElementById('btnEditSave')); await wait(80);
    const cr = B.calls().filter(c => c.fn === 'admin-users').pop();
    check('created: admin-users create with the cleaned username, the sign-in details shown', cr && cr.body.action === 'create' && cr.body.username === 'new.keeper' && cr.body.role === 'storekeeper' && /new\.keeper/.test(txt(d.getElementById('editBody'))), cr && cr.body);
    d.getElementById('editSheet').classList.add('hidden'); await wait(60);
    check('… and in the list', ur().some(r => /New Keeper/.test(txt(r))), ur().length);
    click(d.getElementById('btnUserNew')); await wait(30);
    check('admin: the «shown as super admin» box on a new account', !!d.getElementById('unBadge'), null);
    set('unName', 'Super Admin'); set('unUser', 'super'); set('unRole', 'deputy'); d.getElementById('unBadge').checked = true; click(d.getElementById('btnEditSave')); await wait(80);
    d.getElementById('editSheet').classList.add('hidden'); await wait(60);
    const sa = db.USERS.find(u => u.username === 'super'), saRow = ur().find(r => /Super Admin/.test(txt(r)));
    check('admin: a deputy shown as super admin — badge sent, «سوبر أدمن» and «فعليًا: أدمن» on its row', sa && sa.role === 'deputy' && sa.badge === 'admin' && saRow && /سوبر أدمن/.test(txt(saRow)) && /فعليًا: أدمن/.test(txt(saRow)), sa && txt(saRow));
    click(saRow.querySelector('[data-act="edit"]')); await wait(30);
    check('admin: its edit sheet has the box ticked', d.getElementById('ueBadge')?.checked === true, null);
    d.getElementById('editSheet').classList.add('hidden'); await wait(20);
    click(ur().find(r => /Mech One/.test(txt(r))).querySelector('[data-act="edit"]')); await wait(30);
    set('ueRole', 'viewer'); d.getElementById('ueActive').checked = false; click(d.getElementById('btnEditSave')); await wait(80);
    check('edited: viewer and stopped', db.USERS.find(u => u.username === 'mech1').role === 'viewer' && db.USERS.find(u => u.username === 'mech1').active === false, db.USERS.find(u => u.username === 'mech1'));
    click(ur()[0].querySelector('[data-act="edit"]')); await wait(30);
    check('his own account: «active» cannot be unticked', d.getElementById('ueActive').disabled, null);
    set('ueRole', 'mechanic'); click(d.getElementById('btnEditSave')); await wait(60);
    check('demoting himself → refused in words', d.getElementById('editMsg').textContent.trim().length > 0 && db.USERS[0].role === 'admin', txt(d.getElementById('editMsg')));
    d.getElementById('editSheet').classList.add('hidden');
    const del = () => ur().find(r => /Karim Store/.test(txt(r))).querySelector('[data-act="del"]');
    click(del()); await wait(30);
    check('🗑 asks first (nothing deleted)', db.USERS.some(u => u.username === 'karim'), null);
    click(del()); await wait(80);
    check('… a second tap deletes', !db.USERS.some(u => u.username === 'karim') && !ur().some(r => /Karim Store/.test(txt(r))), ur().length);
    // the projects: make one, close it only empty, reopen
    nav('projects'); await wait(80);
    check('admin: «new project»', open('btnPjNew'), null);
    click(d.getElementById('btnPjNew')); await wait(30);
    set('pjName', 'Tower 9'); set('pjCode', 'prj-01'); click(d.getElementById('btnEditSave')); await wait(60);
    check('a code taken → said in words', /الكود مستخدم/.test(txt(d.getElementById('editMsg'))), txt(d.getElementById('editMsg')));
    set('pjCode', 'prj-03'); set('pjLocation', 'Business Bay'); click(d.getElementById('btnEditSave')); await wait(80);
    const nw = db.STORES.find(x => x.name === 'Tower 9');
    check('a project made: kind project, code upper, in the list', nw && nw.kind === 'project' && nw.code === 'PRJ-03' && [...d.querySelectorAll('#pjList .frow')].some(r => /Tower 9/.test(txt(r))), nw);
    click([...d.querySelectorAll('#pjList .frow')].find(r => /Site A/.test(txt(r))).querySelector('.fb')); await wait(80);
    click(d.getElementById('pjGoSend')); await wait(60); set('mvAdd', 'i-MCH-0001'); await wait(80); set(d.querySelector('#mvLines .lqin'), '1'); click(d.getElementById('btnMvSave')); await wait(100);
    nav('projects'); await wait(80);
    click([...d.querySelectorAll('#pjList .frow')].find(r => /Site A/.test(txt(r))).querySelector('.fb')); await wait(80);
    check('a project holding materials: the close hint', /لا يُغلق المشروع وفيه مواد/.test(txt(d.getElementById('editBody'))), null);
    click(d.getElementById('pjTogB')); await wait(80);
    check('closing it → refused in words, still open', /قبل الإغلاق/.test(txt(d.getElementById('editMsg'))) && db.STORES.find(x => x.id === 's2').active, txt(d.getElementById('editMsg')));
    d.getElementById('editSheet').classList.add('hidden');
    click([...d.querySelectorAll('#pjList .frow')].find(r => /Tower 9/.test(txt(r))).querySelector('.fb')); await wait(80);
    click(d.getElementById('pjTogB')); await wait(100);
    check('an empty project closes: under «closed», with its day', !db.STORES.find(x => x.name === 'Tower 9').active && ![...d.querySelectorAll('#pjList .frow')].some(r => /Tower 9/.test(txt(r))), null);
    click(d.querySelector('#pjShow [data-v="closed"]')); await wait(30);
    check('… listed under «closed»', [...d.querySelectorAll('#pjList .frow')].some(r => /Tower 9/.test(txt(r)) && /أُغلق/.test(txt(r))), txt(d.getElementById('pjList')));
    click([...d.querySelectorAll('#pjList .frow')].find(r => /Tower 9/.test(txt(r))).querySelector('.fb')); await wait(80);
    check('a closed project: no send / return buttons, «reopen»', !d.getElementById('pjGoSend') && /إعادة فتح/.test(txt(d.getElementById('pjTogB'))), null);
    click(d.getElementById('pjTogB')); await wait(100);
    check('reopened', db.STORES.find(x => x.name === 'Tower 9').active, null);
    d.getElementById('editSheet').classList.add('hidden');
    check('admin: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- the manager: everything but admin accounts ----------------
  {
    const B = await boot('manager'), { d, errors, wait, click, txt, nav, db, set, open } = B;
    check('manager: seven tabs, «users» last', B.tabs() === 'stock,projects,move,moves,filters,jobs,users', B.tabs());
    check('manager: the «stores» row', open('rowStores'), null);
    nav('users'); await wait(80);
    const ur = () => [...d.querySelectorAll('#usList .frow')];
    check('manager: the super admin is not in the list, nor its role chip', !ur().some(r => /Ali Khan|سوبر/.test(txt(r))) && !/سوبر/.test(txt(d.getElementById('usRoles'))), ur().map(r => txt(r)));
    const fnS = B.w.supabase.createClient().functions, aid = db.USERS.find(u => u.role === 'admin').id;
    const pr = [(await fnS.invoke('admin-users', { body: { action: 'update', id: aid, name: 'x' } })).data.error, (await fnS.invoke('admin-users', { body: { action: 'delete', id: aid } })).data.error,
      (await fnS.invoke('admin-users', { body: { action: 'create', name: 'X', username: 'sneaky', password: 'abcdefgh1', role: 'admin' } })).data.error];
    check('manager: the super admin NOT_FOUND to admin-users, its role ROLE_INVALID', pr.join() === 'NOT_FOUND,NOT_FOUND,ROLE_INVALID', pr);
    check('manager: other rows editable', !!ur().find(r => /Karim Store/.test(txt(r))).querySelector('[data-act="edit"]'), null);
    click(d.getElementById('btnUserNew')); await wait(30);
    const opts = [...d.getElementById('unRole').options].map(o => o.value);
    check('manager: no «admin» in the role picker, «manager» there', !opts.includes('admin') && opts.includes('manager'), opts);
    check('manager: the role help names no super admin', !/سوبر|super/i.test(txt(d.getElementById('editBody'))), txt(d.getElementById('editBody')));
    set('unName', 'Second Mgr'); set('unUser', 'mgr2'); set('unRole', 'manager'); click(d.getElementById('btnEditSave')); await wait(80);
    check('manager: makes a manager account', db.USERS.some(u => u.username === 'mgr2' && u.role === 'manager'), db.USERS.map(u => u.username));
    check('manager: no «shown as super admin» box for him', !d.getElementById('unBadge'), null);
    d.getElementById('editSheet').classList.add('hidden'); await wait(20);
    db.USERS.push({ id: '00000000-0000-0000-0000-0000000000b1', name: 'Shown Boss', username: 'shown', role: 'deputy', badge: 'admin', active: true, created_at: '2026-12-23T08:00:00Z', last_sign_in_at: null });
    nav('stock'); await wait(30); nav('users'); await wait(80);
    const sb = ur().find(r => /Shown Boss/.test(txt(r)));
    check('manager: the badged deputy reads «سوبر أدمن», locked, under the «سوبر أدمن» chip', sb && /سوبر أدمن/.test(txt(sb)) && !/فعليًا/.test(txt(sb)) && /🔒/.test(txt(sb)) && !sb.querySelector('button[data-act]') && /سوبر أدمن/.test(txt(d.getElementById('usRoles'))), sb && txt(sb));
    const pb = [(await fnS.invoke('admin-users', { body: { action: 'update', id: '00000000-0000-0000-0000-0000000000b1', name: 'x' } })).data.error, (await fnS.invoke('admin-users', { body: { action: 'update', id: db.USERS.find(u => /Karim/.test(u.name)).id, badge: 'admin' } })).data.error];
    check('manager: the badged account ADMIN_ONLY, and he sets no badge', pb.join() === 'ADMIN_ONLY,FORBIDDEN', pb);
    check('manager: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- the deputy («أدمن»): everything but the manager and admin accounts ----------------
  {
    const B = await boot('deputy'), { d, errors, wait, click, txt, nav, db, set, open } = B;
    check('deputy: seven tabs, «users» last', B.tabs() === 'stock,projects,move,moves,filters,jobs,users', B.tabs());
    check('deputy: the «stores» row', open('rowStores'), null);
    check('deputy: shown as «أدمن», the admin as «سوبر أدمن»', /أدمن/.test(txt(d.getElementById('who'))) && !/سوبر/.test(txt(d.getElementById('who'))), txt(d.getElementById('who')));
    nav('users'); await wait(80);
    const ur = () => [...d.querySelectorAll('#usList .frow')];
    const mgr = ur().find(r => /Omar Boss/.test(txt(r)));
    check('deputy: the super admin is not in the list', !ur().some(r => /Ali Khan|سوبر/.test(txt(r))) && !/سوبر/.test(txt(d.getElementById('usRoles'))), ur().map(r => txt(r)));
    check('deputy: the manager row locked', mgr && /🔒/.test(txt(mgr)) && !mgr.querySelector('button[data-act]'), mgr && txt(mgr));
    check('deputy: other rows editable', !!ur().find(r => /Karim Store/.test(txt(r))).querySelector('[data-act="edit"]'), null);
    click(d.getElementById('btnUserNew')); await wait(30);
    const opts = [...d.getElementById('unRole').options].map(o => o.value);
    check('deputy: no «admin» nor «manager» in the role picker, «deputy» there', !opts.includes('admin') && !opts.includes('manager') && opts.includes('deputy'), opts);
    set('unName', 'Second Dep'); set('unUser', 'dep2'); set('unRole', 'deputy'); click(d.getElementById('btnEditSave')); await wait(80);
    check('deputy: makes a deputy account', db.USERS.some(u => u.username === 'dep2' && u.role === 'deputy'), db.USERS.map(u => u.username));
    check('deputy: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- a deputy shown as «سوبر أدمن» (badge, 23 Dec 2026) ----------------
  {
    const B = await boot('deputy', { qs: '&badge=admin' }), { d, errors, txt } = B;
    check('badged deputy: shown as «سوبر أدمن» at the top and in the menu', /سوبر أدمن/.test(txt(d.getElementById('who'))) && /سوبر أدمن/.test(txt(d.getElementById('sheetRole'))), txt(d.getElementById('who')));
    check('badged deputy: still the deputy\'s tabs', B.tabs() === 'stock,projects,move,moves,filters,jobs,users', B.tabs());
    check('badged deputy: no runtime errors', errors.length === 0, errors);
  }
  // ---------------- readers ----------------
  for (const role of ['mechanic', 'viewer']) {
    const B = await boot(role), { d, errors, wait, click, txt, tabs, open } = B;
    check(role + ': five tabs, no «move»', tabs() === 'stock,projects,moves,filters,jobs', tabs());
    check(role + ': no «add item»', !open('btnAddItem'), null);
    click([...d.querySelectorAll('#skList .frow')][0].querySelector('.fb')); await wait(60);
    check(role + ': an item opened shows no button that writes', !d.getElementById('iGoIssue') && !d.getElementById('iEditB') && !d.getElementById('iDelB') && /حركات الصنف/.test(txt(d.getElementById('editBody'))), null);
    B.nav('projects'); await wait(80);
    click([...d.querySelectorAll('#pjList .frow')][0].querySelector('.fb')); await wait(80);
    B.nav('jobs'); await wait(80);
    check(role + ': the job cards read; «new card» for the mechanic only', /JC-000001/.test(txt(d.getElementById('jbList'))) && open('btnJbNew') === (role === 'mechanic'), open('btnJbNew'));
    click(d.querySelector('#jbList .frow .fb')); await wait(40);
    check(role + ': the card opened: print for all, edit for its mechanic only, never issue nor delete', !!d.getElementById('jbPrintB') && !!d.getElementById('jbEditB') === (role === 'mechanic') && !d.getElementById('jbIssueB') && !d.getElementById('jbDelB'), null);
    if (role === 'mechanic') { click(d.getElementById('jbEditB')); await wait(30); B.set('jfOutOn', '2026-11-16'); click(d.getElementById('btnEditSave')); await wait(80);
      check('mechanic: edits his own card', B.db.JOBS[0].out_on === '2026-11-16', B.db.JOBS[0].out_on); }
    click(d.getElementById('editBackdrop')); click(d.querySelector('#jbPane [data-p="equip"]')); await wait(60);
    check(role + ': the site equipment read, nothing to add', d.querySelectorAll('#seList .frow').length === 4 && !open('btnSeAdd'), null);
    check(role + ': no bell, no «add type»', !open('btnBell') && !open('btnTyNew'), null);
    B.nav('projects'); await wait(80);
    click([...d.querySelectorAll('#pjList .frow')][0].querySelector('.fb')); await wait(80);
    check(role + ': a project opened shows its store and no button that writes', /مخزن المشروع/.test(txt(d.getElementById('editBody'))) && !d.getElementById('pjGoSend') && !d.getElementById('pjTogB') && !B.open('btnPjNew'), null);
    check(role + ': no runtime errors', errors.length === 0, errors);
  }
  {
    const B = await boot('stopped');
    check('a stopped account: «not here», no tabs', B.active() === 'scr-noaccess' && B.tabs() === '', B.active());
  }
  {
    const B = await boot('storekeeper', { qs: '&noschema=1' });
    check('the database not set up says so in words', B.active() === 'scr-noaccess' && /schema\.sql/.test(B.txt(B.d.getElementById('noAccessMsg'))), B.txt(B.d.getElementById('noAccessMsg')));
  }
  {
    const dom = new JSDOM(build().replace(/<link[^>]+>/g, '').replace(/window\.MS_CONFIG=\{[^}]*\};/, "window.MS_CONFIG={SUPABASE_URL:'https://YOUR_PROJECT.supabase.co',SUPABASE_ANON_KEY:'YOUR_ANON_KEY'};"), { runScripts: 'dangerously', url: 'https://x.test/', beforeParse(w) { w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {}; } });
    await new Promise(r => setTimeout(r, 200));
    const d = dom.window.document;
    check('not configured: the sign-in says config.js, the button disabled', d.getElementById('btnLogin').disabled && /config\.js/.test(d.getElementById('loginMsg').textContent), d.getElementById('loginMsg').textContent);
  }
  {
    const B = await boot('storekeeper', { lang: 'en' }), { d, txt, errors, wait } = B;
    check('English: ltr, the hero and the tabs in English, no Arabic left on the stock screen', d.documentElement.dir === 'ltr' && /items/.test(txt(d.getElementById('skHero'))) && !AR.test(txt(d.getElementById('scr-stock'))) && !AR.test(txt(d.getElementById('nav'))), txt(d.getElementById('scr-stock')).match(/[؀-ۿ]+/g));
    B.nav('projects'); await wait(80);
    check('English: the projects screen in English', /Open/.test(txt(d.getElementById('pjShow'))) && /Site A/.test(txt(d.getElementById('pjList'))) && !AR.test(txt(d.getElementById('scr-projects'))), txt(d.getElementById('scr-projects')).match(/[؀-ۿ]+/g));
    B.nav('jobs'); await wait(80);
    check('English: the maintenance screen in English', /Job cards/.test(txt(d.getElementById('jbPane'))) && /Routine service/.test(txt(d.getElementById('jbList'))) && !AR.test(txt(d.getElementById('scr-jobs'))), txt(d.getElementById('scr-jobs')).match(/[؀-ۿ]+/g));
    B.click(d.querySelector('#jbList .frow .fb')); await wait(40); const pn = B.printed.length; B.click(d.getElementById('jbPrintB')); await wait(20);
    check('English: the paper\'s language offered is the page\'s (English ticked)', /Paper language/.test(txt(d.getElementById('pickTitle'))) && d.querySelector('#pickOpts .opt.on')?.dataset.v === 'en', txt(d.getElementById('pickTitle')));
    await B.pl('ar');
    check('English: a paper asked in Arabic is Arabic only, right to left', /dir="rtl"/.test(B.printed[pn] || '') && /<h1>كارت عمل صيانة<\/h1>/.test(B.printed[pn] || '') && !/Job card|WORKSHOP/.test(B.printed[pn] || '') && B.w.eval('lang') === 'en', (B.printed[pn] || '').slice(0, 120));
    check('English: no runtime errors', errors.length === 0, errors);
  }
  const bad = T.filter(x => !x.ok);
  T.forEach(x => console.log((x.ok ? 'PASS ' : 'FAIL ') + x.n + (x.ok ? '' : '  → ' + JSON.stringify(x.got))));
  console.log(`\n${T.length - bad.length} of ${T.length} passed`);
  process.exit(bad.length ? 1 : 0);
})().catch(e => { T.forEach(x => console.log((x.ok ? 'PASS ' : 'FAIL ') + x.n + (x.ok ? '' : '  → ' + JSON.stringify(x.got)))); console.error(e); process.exit(1); });

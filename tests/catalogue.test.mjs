import {readFileSync,existsSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const home = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');

test('navigation anchors resolve and IDs are unique',()=>{
  const ids=[...home.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,anchor] of home.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(anchor),anchor);
  assert.ok(ids.includes('software'));
  assert.ok(ids.includes('contact-form'));
});
test('the catalogue copy has unique CMS-compatible keys',()=>{
  const keys=[...home.matchAll(/data-k="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(keys.length,new Set(keys).size);
  for(const k of keys) assert.match(k,/^[a-z]+\.\d{2}$/);
  assert.equal(keys.filter(k=>k.startsWith('software.')).length,13);
});
test('real product screenshots remain referenced and present',()=>{
  for(const path of ['images/rapido-main.png','images/security-demo.png']){
    assert.ok(home.includes(path));
    assert.ok(existsSync(new URL('../'+path,import.meta.url)));
  }
});
test('Rapido stable version and honest status',()=>{
  assert.ok(home.includes('https://github.com/shimon3/rapido/releases/latest'));
  assert.ok(home.includes('https://github.com/shimon3/rapido/releases"'));
  assert.equal((home.match(/data-rapido-version(?:[ >])/g)||[]).length,2);
  assert.ok(home.includes('גרסה אחרונה ידועה'));
  assert.ok(home.includes('גרסה 1.2.2 אינו חתום דיגיטלית'));
  assert.ok(!home.includes('https://github.com/shimon3/rapido/releases/tag/v1.2.2'));
  assert.ok(home.includes('הכלים האלה עדיין אינם זמינים לרכישה.'));
});
test('existing contact and service prices remain available',()=>{
  assert.ok(home.includes('id="contact-form"'));
  for (const amount of ['150 ₪','400 ₪','1,500 ₪','2,500 ₪']) assert.ok(home.includes(amount));
  assert.ok(css.includes('.top nav{display:flex;gap:8px 16px'));
});

test('Leonid Studio is presented as a solution in preparation without an unverified sales or demo URL',()=>{
  assert.ok(home.includes('id="leonid-studio"'));
  const section=home.split('id="leonid-studio"')[1].split('</article>')[0];
  assert.ok(section.includes('Leonid Studio'));
  assert.ok(section.includes('עדיין לא זמין לרכישה'));
  assert.ok(section.includes('https://wa.me/'));
  assert.ok(!section.includes('leon-heder-cocher.pages.dev'));
});

test('Central Kosher is a verified design demo, clearly distinguished from a live shop',()=>{
 const card=home.split('id="central-kosher"')[1].split('</article>')[0];
 assert.ok(card.includes('https://mendygrocery.pages.dev/'));
 assert.ok(card.includes('לא האתר הרשמי של החנות'));
 assert.ok(card.includes('הזמנות ותשלומים אינם מתבצעים בהדגמה'));
 assert.ok(card.includes('https://wa.me/'));
});

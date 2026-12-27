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
test('contact forms and navigation remain available in both languages',()=>{
  const fr = readFileSync(new URL('../fr/index.html', import.meta.url), 'utf8');
  for (const page of [home,fr]) assert.ok(page.includes('id="contact-form"'));
  assert.ok(css.includes('.top nav{display:flex;gap:8px 16px'));
});

test('approved 2027 pricing, units and tier order match in both languages',()=>{
  const fr = readFileSync(new URL('../fr/index.html', import.meta.url),'utf8');
  const prices = page => {
    const section = page.match(/<section id="prices">([\s\S]*?)<\/section>/)?.[1];
    assert.ok(section, 'pricing section exists');
    return [...section.matchAll(/<td class="price"[^>]*>([^<]+)<\/td>/g)].map(m=>m[1]);
  };
  assert.deepEqual(prices(home), [
    '100 ₪','200 ₪','300 ₪','200 ₪','250 ₪ לשעה','250 ₪ לשעה','החל מ־350 ₪','החל מ־250 ₪',
    'החל מ־100 ₪','החל מ־100 ₪','החל מ־300 ₪','החל מ־250 ₪','החל מ־250 ₪ לתיבה',
    'לפי הצעת מחיר','400 ₪ לחודש','60 ₪ נוספים לחודש','400 ₪ לחודש','550 ₪ לחודש',
    '700 ₪ לחודש','120 ₪ נוספים לחודש','לפי הצעת מחיר','החל מ־1,500 ₪',
    'החל מ־2,500 ₪','לפי הצעת מחיר','לפי הצעת מחיר','לפי הצעת מחיר'
  ]);
  assert.deepEqual(prices(fr), [
    '100 ₪','200 ₪','300 ₪','200 ₪','250 ₪/h','250 ₪/h','Dès 350 ₪','Dès 250 ₪',
    'Dès 100 ₪','Dès 100 ₪','Dès 300 ₪','Dès 250 ₪','Dès 250 ₪/boîte',
    'Sur devis','400 ₪/mois','+60 ₪/mois','400 ₪/mois','550 ₪/mois','700 ₪/mois',
    '+120 ₪/mois','Sur devis','Dès 1 500 ₪','Dès 2 500 ₪','Sur devis','Sur devis','Sur devis'
  ]);
  assert.ok(home.includes('מ־6 עד 30') && fr.includes('6 à 30'));
  assert.ok(home.includes('1,300 ₪ לחודש') && fr.includes('1 300 ₪/mois'));
  assert.ok(!home.includes('data-k="prices.'), 'old CMS keys do not override the new pricing');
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('French and Hebrew pages reference each other and are listed for crawlers',()=>{
 const fr=read('fr/index.html'),he=read('index.html');
 assert.match(fr,/<html dir="ltr" lang="fr">/);
 for(const page of [fr,he])for(const lang of ['he','fr'])assert.ok(page.includes('hreflang="'+lang+'" rel="alternate"'));
 assert.match(he,/href="\/fr\/" hreflang="fr"/);
 assert.match(read('sitemap.xml'),/shmueldigital\.com\/fr\//);
});
test('prices stay identical in both languages',()=>{
 const amounts=html=>[...html.split('id="prices"')[1].split('</section>')[0].matchAll(/(\d[\d,\s]*)\s₪/g)].map(m=>m[1].replace(/\D/g,'')).sort();
 assert.deepEqual(amounts(read('fr/index.html')),amounts(read('index.html')));
});

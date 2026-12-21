// Public display metadata, not an authorization to install or execute software.
export const API='https://api.github.com/repos/shimon3/rapido/releases/latest';
const RELEASES='https://github.com/shimon3/rapido/releases';
const VERSION=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export function validVersion(v) {return typeof v==='string' && v.length<=32 && VERSION.test(v);}
function validDate(s) {return typeof s==='string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s) && Number.isFinite(Date.parse(s));}
export function stableVersion(release) {
  if(!release || release.draft!==false || release.prerelease!==false ||
      !validDate(release.published_at) || typeof release.tag_name!=='string' ||
      !release.tag_name.startsWith('v') || !validVersion(release.tag_name.slice(1)) ||
      release.html_url!==RELEASES+'/tag/'+release.tag_name || !Array.isArray(release.assets)) return null;
  const version=release.tag_name.slice(1);
  for(const name of ['Rapido-Setup-'+version+'.exe','Rapido-'+version+'-portable.zip']){
    if(!release.assets.some(a=>a && a.name===name && a.state==='uploaded' &&
      Number.isSafeInteger(a.size) && a.size>0 &&
      a.browser_download_url===RELEASES+'/download/'+release.tag_name+'/'+name))return null;
  }
  return version;
}
export function snapshotRelease(release) {
  const version=stableVersion(release);
  if(!version || !Number.isSafeInteger(release.id) || release.id<=0) throw new Error('Invalid stable release metadata');
  return {schema:1,version,release_id:release.id,published_at:release.published_at};
}
export function validateSnapshot(s) {
  return !!(s && s.schema===1 && validVersion(s.version) && Number.isSafeInteger(s.release_id) &&
    s.release_id>0 && validDate(s.published_at) && Object.keys(s).length===4);
}
export function compareVersions(a,b) {
  if(!validVersion(a)||!validVersion(b))throw new Error('Invalid version');
  const x=a.split('.').map(BigInt),y=b.split('.').map(BigInt);
  for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]?1:-1;}
  return 0;
}
export function nextSnapshot(previous, release) {
  if(!validateSnapshot(previous))throw new Error('Invalid existing snapshot');
  const next=snapshotRelease(release);
  const order=compareVersions(next.version,previous.version);
  if(order<0 || (order===0&&(next.release_id!==previous.release_id||next.published_at!==previous.published_at)))
    throw new Error('Version rollback or replacement requires manual review');
  return order===0?previous:next;
}

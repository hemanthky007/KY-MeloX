(() => {
'use strict';
const $ = id => document.getElementById(id);
const audio = $('audio');
const DB_NAME = 'kymelox-library';
const DB_VERSION = 1;
let db, tracks = [], playlists = [], queue = [], currentId = null;
let audioContext = null, sourceNode = null, eqFilters = [];
let toastTimer;

function notify(message) {
  const el = $('toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;
}
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('tracks')) database.createObjectStore('tracks', {keyPath:'id'});
      if (!database.objectStoreNames.contains('playlists')) database.createObjectStore('playlists', {keyPath:'id'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function store(name, mode='readonly') { return db.transaction(name, mode).objectStore(name); }
function getAll(name) {
  return new Promise((resolve,reject) => {
    const r = store(name).getAll(); r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error);
  });
}
function put(name, value) {
  return new Promise((resolve,reject) => {
    const tx=db.transaction(name,'readwrite'); tx.objectStore(name).put(value);
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error);
  });
}
function remove(name, key) {
  return new Promise((resolve,reject) => {
    const tx=db.transaction(name,'readwrite'); tx.objectStore(name).delete(key);
    tx.oncomplete=()=>resolve(); tx.onerror=()=>reject(tx.error);
  });
}
function showView(name) {
  document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
  $(name+'View').classList.remove('hidden');
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));
$('addMusicButton').onclick=()=>$('fileInput').click();
$('heroAdd').onclick=()=>$('fileInput').click();
$('libraryAdd').onclick=()=>$('fileInput').click();

async function addFiles(files) {
  const valid=[...files].filter(f=>f.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(f.name));
  if(!valid.length){notify('Please choose audio files.');return;}
  for(const file of valid) {
    const record={id:crypto.randomUUID(),name:file.name.replace(/\.[^.]+$/,''),artist:'Local audio',language:'Other',type:file.type||'audio/mpeg',blob:file,addedAt:Date.now(),favorite:false};
    await put('tracks',record);
  }
  await refreshLibrary(); notify(`${valid.length} song(s) saved on this device.`);
  if(!currentId && tracks.length) playLocal(tracks[0].id);
}
$('fileInput').addEventListener('change',async e=>{await addFiles(e.target.files);e.target.value='';});

function trackRow(t) {
  return `<div class="track">
    <div class="track-cover">♫</div>
    <div class="track-info"><b title="${escapeHtml(t.name)}">${escapeHtml(t.name)}</b><span>${escapeHtml(t.artist||'Unknown artist')} · ${escapeHtml(t.language||'Other')}</span></div>
    <button data-play="${t.id}" title="Play">▶</button>
    <button data-fav="${t.id}" title="Favourite">${t.favorite?'♥':'♡'}</button>
  </div>`;
}
function bindTrackRows(root) {
  root.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>playLocal(b.dataset.play));
  root.querySelectorAll('[data-fav]').forEach(b=>b.onclick=async()=>{
    const t=tracks.find(x=>x.id===b.dataset.fav); if(!t)return;
    t.favorite=!t.favorite; await put('tracks',t); await refreshLibrary();
  });
}
function renderTrackList(element, list, emptyText) {
  if(!list.length){element.className='track-list empty-state';element.textContent=emptyText;return;}
  element.className='track-list';element.innerHTML=list.map(trackRow).join('');bindTrackRows(element);
}
async function refreshLibrary() {
  tracks=await getAll('tracks'); tracks.sort((a,b)=>b.addedAt-a.addedAt);
  const recent=[...tracks].slice(0,5);
  renderTrackList($('recentTracks'),recent,'Your songs will appear here after you add music.');
  renderLibrary();
  await renderPlaylists();
}
function renderLibrary() {
  const q=$('librarySearch').value.trim().toLowerCase(), lang=$('libraryLanguage').value;
  const list=tracks.filter(t=>(lang==='All'||t.language===lang)&&(`${t.name} ${t.artist}`).toLowerCase().includes(q));
  renderTrackList($('libraryTracks'),list,'No matching songs. Add music or change your filters.');
}
$('librarySearch').addEventListener('input',renderLibrary);
$('libraryLanguage').addEventListener('change',renderLibrary);

function setNow(name,artist) {$('nowTitle').textContent=name||'Unknown';$('nowArtist').textContent=artist||'Local audio';$('nowCover').textContent='♫';}
function playLocal(id) {
  const t=tracks.find(x=>x.id===id); if(!t)return;
  if(audio.dataset.trackId) URL.revokeObjectURL(audio.dataset.objectUrl||'');
  const url=URL.createObjectURL(t.blob); audio.src=url; audio.dataset.trackId=id; audio.dataset.objectUrl=url; audio.dataset.externalStream='false';
  currentId=id; queue=tracks.map(x=>x.id); audio.play().catch(()=>notify('Press play to start audio.'));
  setNow(t.name,t.artist);
}
function playByQueue(direction) {
  if(!tracks.length)return;
  const index=tracks.findIndex(t=>t.id===currentId);
  const next=(index+direction+tracks.length)%tracks.length; playLocal(tracks[next].id);
}
$('playBtn').onclick=()=>{
  if(!audio.src){if(tracks.length)playLocal(tracks[0].id);return;}
  if(audio.paused)audio.play().catch(()=>{});else audio.pause();
};
$('prevBtn').onclick=()=>playByQueue(-1);
$('nextBtn').onclick=()=>playByQueue(1);
audio.addEventListener('play',()=>{$('playBtn').textContent='Ⅱ';});
audio.addEventListener('pause',()=>{$('playBtn').textContent='▶';});
audio.addEventListener('ended',()=>playByQueue(1));
audio.addEventListener('timeupdate',()=>{
  $('currentTime').textContent=formatTime(audio.currentTime);
  $('duration').textContent=formatTime(audio.duration);
  $('seekBar').value=audio.duration?audio.currentTime/audio.duration*100:0;
});
audio.addEventListener('loadedmetadata',()=>$('duration').textContent=formatTime(audio.duration));
audio.addEventListener('error',()=>{if(audio.currentSrc)notify('Audio stream failed to load. Try another track or check your connection.');});
$('seekBar').oninput=e=>{if(audio.duration)audio.currentTime=audio.duration*Number(e.target.value)/100;};
$('volumeBar').oninput=e=>audio.volume=Number(e.target.value);
$('muteBtn').onclick=()=>{audio.muted=!audio.muted;$('muteBtn').textContent=audio.muted?'×':'◖))';};

function setupEQ() {
  if(audioContext)return;
  const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
  try{
    audioContext=new Ctx();sourceNode=audioContext.createMediaElementSource(audio);
    const frequencies=[60,250,1000,4000,12000];let previous=sourceNode;
    frequencies.forEach((freq,i)=>{
      const filter=audioContext.createBiquadFilter();
      filter.type=i===0?'lowshelf':i===4?'highshelf':'peaking';filter.frequency.value=freq;filter.Q.value=1;
      previous.connect(filter);previous=filter;eqFilters.push(filter);
    });
    previous.connect(audioContext.destination);
    if(audioContext.state==='suspended')audioContext.resume();
  }catch(error){console.warn('Equalizer unavailable',error);}
}
const bands=[60,250,1000,4000,12000];
$('eqSliders').innerHTML=bands.map((f,i)=>`<label class="eq-band"><span>${f>=1000?f/1000+'k':f+'Hz'}</span><input type="range" min="-12" max="12" value="0" step="1" data-band="${i}"><output>0 dB</output></label>`).join('');
document.querySelectorAll('[data-band]').forEach(input=>input.addEventListener('input',()=>{
  const i=Number(input.dataset.band),value=Number(input.value);input.nextElementSibling.textContent=value+' dB';
  if(eqFilters[i])eqFilters[i].gain.value=value;
}));
function setEQ(values){document.querySelectorAll('[data-band]').forEach((input,i)=>{input.value=values[i];input.dispatchEvent(new Event('input'));});}
$('eqReset').onclick=()=>setEQ([0,0,0,0,0]);
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{
  const presets={flat:[0,0,0,0,0],bass:[8,5,0,1,2],vocal:[-2,2,5,3,0],treble:[-2,-1,0,5,7]};setEQ(presets[b.dataset.preset]);
});

async function renderPlaylists() {
  playlists=await getAll('playlists');const box=$('playlistArea');
  if(!playlists.length){box.innerHTML='<div class="empty-state">Create a playlist, then add songs from your library.</div>';return;}
  box.innerHTML=playlists.map(p=>{
    const items=(p.trackIds||[]).map(id=>tracks.find(t=>t.id===id)).filter(Boolean);
    return `<article class="playlist-card"><h3>${escapeHtml(p.name)}</h3><p>${items.length} song(s)</p><div>${items.map(t=>`<button class="text-button" data-play="${t.id}">▶ ${escapeHtml(t.name)}</button>`).join('')}</div><button class="ghost-button" data-add-to="${p.id}">Add library songs</button><button class="ghost-button" data-delete-playlist="${p.id}">Delete</button></article>`;
  }).join('');
  box.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>playLocal(b.dataset.play));
  box.querySelectorAll('[data-delete-playlist]').forEach(b=>b.onclick=async()=>{await remove('playlists',b.dataset.deletePlaylist);await renderPlaylists();});
  box.querySelectorAll('[data-add-to]').forEach(b=>b.onclick=async()=>{
    const p=playlists.find(x=>x.id===b.dataset.addTo);if(!p||!tracks.length){notify('Add songs to your library first.');return;}
    const options=tracks.map((t,i)=>`${i+1}. ${t.name}`).join('\n');
    const answer=prompt(`Enter song numbers separated by commas:\n${options}`);
    if(answer===null)return;
    const ids=answer.split(',').map(x=>tracks[Number(x.trim())-1]?.id).filter(Boolean);
    p.trackIds=[...new Set([...(p.trackIds||[]),...ids])];await put('playlists',p);await renderPlaylists();notify('Playlist updated.');
  });
}
$('createPlaylist').onclick=async()=>{
  const name=$('playlistName').value.trim();if(!name){notify('Enter a playlist name.');return;}
  await put('playlists',{id:crypto.randomUUID(),name,trackIds:[],createdAt:Date.now()});$('playlistName').value='';await renderPlaylists();notify('Playlist created.');
};

const AUDIUS_HOSTS = ['https://api.audius.co/v1', 'https://discoveryprovider.audius.co/v1'];
const AUDIUS_APP_NAME = 'KYMelox';
let lastAudiusResults = [];

async function audiusRequest(path) {
  let lastError;
  for (const host of AUDIUS_HOSTS) {
    try {
      const response = await fetch(host + path, {headers:{'Accept':'application/json'}});
      if (!response.ok) throw new Error(`Audius returned ${response.status}`);
      const json = await response.json();
      if (json && json.data !== undefined) return {data:json.data, host};
      throw new Error('Unexpected Audius response');
    } catch (error) { lastError=error; }
  }
  throw lastError || new Error('Audius unavailable');
}
function audiusImage(track) {
  const art=track.artwork;
  if(typeof art==='string') return art;
  return art?.['480x480'] || art?.['150x150'] || art?.['1000x1000'] || '';
}
function audiusStreamUrl(track, host) {
  return `${host}/tracks/${encodeURIComponent(track.id)}/stream?app_name=${encodeURIComponent(AUDIUS_APP_NAME)}`;
}
let audiusSearchState={term:'',queries:[],page:0,host:null,seen:new Set(),loading:false};
const INDIAN_ARTIST_ALIASES={
  'kannada':['Vijay Prakash','Sonu Nigam Kannada','Sanjith Hegde','Vasuki Vaibhav','Raghu Dixit','Arjun Janya','Charan Raj','Ajaneesh Loknath'],
  'telugu':['Sid Sriram Telugu','Anurag Kulkarni','Shreya Ghoshal Telugu','SPB Telugu','Anirudh Telugu','Devi Sri Prasad'],
  'tamil':['Anirudh Ravichander','Sid Sriram Tamil','A R Rahman Tamil','Yuvan Shankar Raja','D Imman','Shreya Ghoshal Tamil'],
  'hindi':['Arijit Singh','Sonu Nigam','Shreya Ghoshal','KK singer','Mohit Chauhan','Pritam']
};
function audiusTrackText(t){
  return [t.title,t.user?.name,t.genre,t.mood,t.tags,t.description].flat().filter(Boolean).join(' ').toLowerCase();
}
function rankAudiusResults(items,term){
  const words=term.toLowerCase().split(/[\s,.-]+/).filter(w=>w.length>2);
  return items.map((t,index)=>{
    const text=audiusTrackText(t);
    let score=0;
    words.forEach(w=>{if(text.includes(w))score+=3;});
    if(/kannada|sandalwood/.test(text))score+=2;
    if(/telugu|tollywood/.test(text))score+=2;
    if(/tamil|kollywood/.test(text))score+=2;
    if(/hindi|bollywood|india|indian/.test(text))score+=1;
    return {t,index,score};
  }).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.t);
}
function renderAudiusTracks(items, host, append=false) {
  const out=$('onlineResults');
  if(!append){out.className='song-grid';out.innerHTML='';lastAudiusResults=[];}
  const startIndex=lastAudiusResults.length;
  const fresh=items.filter(t=>t.id&&!audiusSearchState.seen.has(String(t.id)));
  fresh.forEach(t=>audiusSearchState.seen.add(String(t.id)));
  lastAudiusResults.push(...fresh);
  if(!lastAudiusResults.length){
    out.className='empty-state';
    out.textContent='No matching tracks found in Audius. Try the exact singer name, song title, or a broader search.';
    return;
  }
  const cards=fresh.map((t,i)=>{
    const resultIndex=startIndex+i;
    const title=t.title||'Untitled track', artist=t.user?.name||t.artist||'Audius artist';
    const image=audiusImage(t), duration=formatTime(Number(t.duration)||0);
    const artistUrl=t.user?.handle&&t.permalink?`https://audius.co/${encodeURIComponent(t.user.handle)}/${encodeURIComponent(t.permalink)}`:'https://audius.co';
    return `<article class="song-card">
      ${image?`<img src="${escapeHtml(image)}" alt="" loading="lazy">`:'<div class="track-cover" style="width:100%;aspect-ratio:1;font-size:50px">♫</div>'}
      <h3 title="${escapeHtml(title)}">${escapeHtml(title)}</h3>
      <p>${escapeHtml(artist)} · ${escapeHtml(t.genre||'Independent')} · ${duration}</p>
      <div class="card-actions"><button class="listen" data-audius-play="${resultIndex}">▶ Play full track</button><a href="${artistUrl}" target="_blank" rel="noopener">Artist ↗</a></div>
    </article>`;
  }).join('');
  out.insertAdjacentHTML('beforeend',cards);
  out.querySelectorAll('[data-audius-play]').forEach(b=>{
    if(b.dataset.bound)return;b.dataset.bound='1';
    b.onclick=()=>{
      const t=lastAudiusResults[Number(b.dataset.audiusPlay)];if(!t)return;
      if(audio.dataset.objectUrl){URL.revokeObjectURL(audio.dataset.objectUrl);audio.dataset.objectUrl='';}
      audio.pause();audio.removeAttribute('src');audio.load();audio.muted=false;
      audio.volume=Math.max(Number($('volumeBar')?.value??0.8),0.01);
      audio.dataset.trackId='';audio.dataset.externalStream='true';currentId=null;
      resolveAudiusStream(t,host).then(streamUrl=>{audio.src=streamUrl;audio.load();return audio.play();})
        .then(()=>setNow(t.title||'Audius track',t.user?.name||'Audius artist'))
        .catch(error=>{console.error('Audius playback error:',error);notify('This track could not play. Try another track.');});
    };
  });
  let more=$('audiusLoadMore');
  if(!more){
    more=document.createElement('button');more.id='audiusLoadMore';more.className='primary-button';
    more.textContent='Load more tracks';more.style.cssText='display:block;margin:18px auto;padding:12px 22px;';
    out.insertAdjacentElement('afterend',more);more.onclick=()=>loadMoreAudius();
  }
  more.hidden=fresh.length===0;
}
function buildAudiusQueries(term){
  const q=term.trim(),lower=q.toLowerCase(),variants=[q];
  const detected=['kannada','telugu','tamil','hindi'].find(k=>lower.includes(k));
  if(detected){
    const labels={
      kannada:['Kannada songs','Kannada music','Sandalwood songs','Kannada soundtrack','Kannada independent music'],
      telugu:['Telugu songs','Telugu music','Tollywood songs','Telugu soundtrack'],
      tamil:['Tamil songs','Tamil music','Kollywood songs','Tamil soundtrack'],
      hindi:['Hindi songs','Hindi music','Bollywood songs','Hindi soundtrack']
    };
    const aliases={
      kannada:['Vijay Prakash','Sonu Nigam Kannada','Sanjith Hegde','Vasuki Vaibhav','Raghu Dixit','Arjun Janya','Charan Raj','Ajaneesh Loknath'],
      telugu:['Sid Sriram Telugu','Anurag Kulkarni','Shreya Ghoshal Telugu','SPB Telugu','Anirudh Telugu','Devi Sri Prasad'],
      tamil:['Anirudh Ravichander','Sid Sriram Tamil','A R Rahman Tamil','Yuvan Shankar Raja','D Imman','Shreya Ghoshal Tamil'],
      hindi:['Arijit Singh','Sonu Nigam','Shreya Ghoshal','KK singer','Mohit Chauhan','Pritam']
    };
    variants.push(...labels[detected],...aliases[detected]);
  }
  const cleaned=q.replace(/\b(latest|new|trending|hits|songs|song|music)\b/ig,' ').replace(/\s+/g,' ').trim();
  if(cleaned&&cleaned.toLowerCase()!==q.toLowerCase())variants.push(cleaned);
  if(/\b(indian|india)\b/i.test(q))variants.push('Indian independent music','Indian pop');
  return [...new Set(variants.filter(Boolean))].slice(0,12);
}
async function runAudiusSearchBatch(queries,offset=0){
  const collected=new Map();let lastHost=null,lastError=null;
  for(const query of queries){
    for(const host of AUDIUS_HOSTS){
      try{
        const url=host+'/tracks/search?query='+encodeURIComponent(query)+'&limit=20&offset='+offset+'&app_name='+encodeURIComponent(AUDIUS_APP_NAME);
        const response=await fetch(url,{headers:{'Accept':'application/json'}});
        if(!response.ok)throw new Error('HTTP '+response.status);
        const json=await response.json(),items=Array.isArray(json.data)?json.data:[];
        if(items.length){lastHost=host;items.forEach(t=>{if(t.id)collected.set(String(t.id),t);});break;}
      }catch(error){lastError=error;console.warn('Audius provider/query failed:',host,query,error);}
    }
    if(collected.size>=60)break;
  }
  return {items:[...collected.values()],host:lastHost,error:lastError};
}
async function searchOnline(term){
  const out=$('onlineResults'),oldMore=$('audiusLoadMore');if(oldMore)oldMore.remove();
  out.className='song-grid';out.innerHTML='<div class="empty-state">Searching across Audius for '+escapeHtml(term)+'…</div>';
  audiusSearchState={term,queries:buildAudiusQueries(term),page:0,host:null,seen:new Set(),loading:false};lastAudiusResults=[];
  const result=await runAudiusSearchBatch(audiusSearchState.queries,0);
  if(result.items.length){
    audiusSearchState.host=result.host;
    renderAudiusTracks(rankAudiusResults(result.items,term).slice(0,40),result.host);return;
  }
  out.className='empty-state';
  out.textContent=result.error?'Audius search is temporarily unavailable. Try again.':'No close matches in Audius. This catalogue does not contain most commercial Indian film releases.';
}
async function loadMoreAudius(){
  if(audiusSearchState.loading||!audiusSearchState.queries.length)return;
  audiusSearchState.loading=true;const button=$('audiusLoadMore');
  if(button){button.disabled=true;button.textContent='Loading…';}
  const result=await runAudiusSearchBatch(audiusSearchState.queries.slice(0,4),(audiusSearchState.page+1)*20);
  if(result.items.length){audiusSearchState.page++;audiusSearchState.host=result.host;renderAudiusTracks(rankAudiusResults(result.items,audiusSearchState.term),result.host,true);}
  else if(button){button.textContent='No more tracks';button.disabled=true;}
  audiusSearchState.loading=false;
  const current=$('audiusLoadMore');if(current&&current.textContent==='Loading…'){current.disabled=false;current.textContent='Load more tracks';}
}
async function loadAudiusTrending() {
  const oldMore=$('audiusLoadMore');if(oldMore)oldMore.remove();
  audiusSearchState={term:'Trending',queries:[],page:0,host:null,seen:new Set(),loading:false};lastAudiusResults=[];
  const out=$('onlineResults');out.className='song-grid';out.innerHTML='<div class="empty-state">Loading trending music…</div>';
  try {
    const result=await audiusRequest('/tracks/trending?limit=24');
    renderAudiusTracks(result.data||[],result.host);
  } catch(error) {
    console.error(error);
    out.className='empty-state';out.textContent='Could not load Audius trending tracks. Try searching for an artist or song.';
  }
}
$('audiusTrending')?.addEventListener('click',loadAudiusTrending);
loadAudiusTrending();

let searchTimer;
$('globalSearch').addEventListener('input',e=>{
  const q=e.target.value.trim();clearTimeout(searchTimer);
  if(!q)return;
  showView('discover');searchTimer=setTimeout(()=>searchOnline(q),400);
});
document.querySelectorAll('[data-query]').forEach(b=>b.onclick=()=>{showView('discover');$('globalSearch').value=b.dataset.query;searchOnline(b.dataset.query);});
document.querySelectorAll('[data-language]').forEach(b=>b.onclick=()=>{const q=b.dataset.language+' songs';showView('discover');$('globalSearch').value=q;searchOnline(q);});

(async()=>{
  try{db=await openDB();await refreshLibrary();}
  catch(error){console.error(error);notify('Browser storage unavailable. Try a current browser or private-window off.');}
})();
})();

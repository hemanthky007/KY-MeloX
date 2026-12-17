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
function renderAudiusTracks(items, host) {
  const out=$('onlineResults'); out.className='song-grid';
  lastAudiusResults=items;
  if(!items.length){out.className='empty-state';out.textContent='No Audius tracks found. Try another search.';return;}
  out.innerHTML=items.map((t,i)=>{
    const title=t.title||'Untitled track', artist=t.user?.name||t.artist||'Audius artist';
    const image=audiusImage(t);
    return `<article class="song-card">
      ${image?`<img src="${escapeHtml(image)}" alt="" loading="lazy">`:'<div class="track-cover" style="width:100%;aspect-ratio:1;font-size:50px">♫</div>'}
      <h3 title="${escapeHtml(title)}">${escapeHtml(title)}</h3>
      <p>${escapeHtml(artist)} · ${escapeHtml(t.genre||'Independent')}</p>
      <div class="card-actions"><button class="listen" data-audius-play="${i}">▶ Play full track</button><a href="https://audius.co/${encodeURIComponent(t.user?.handle||'')}/${encodeURIComponent(t.permalink||'')}" target="_blank" rel="noopener">Artist ↗</a></div>
    </article>`;
  }).join('');
  out.querySelectorAll('[data-audius-play]').forEach(b=>b.onclick=()=>{
    const t=lastAudiusResults[Number(b.dataset.audiusPlay)];
    if(audio.dataset.objectUrl){URL.revokeObjectURL(audio.dataset.objectUrl);audio.dataset.objectUrl='';}
    audio.src=audiusStreamUrl(t,host);audio.dataset.trackId='';audio.dataset.externalStream='true';currentId=null;
    audio.play().then(()=>setNow(t.title||'Audius track',t.user?.name||'Audius artist')).catch(()=>notify('This track could not be streamed. Try another track.'));
  });
}
function buildAudiusQueries(term) {
  const q=term.trim();
  const lower=q.toLowerCase();
  const variants=[q];
  const languageMap={
    'kannada':['Kannada songs','Kannada music','Sandalwood'],
    'telugu':['Telugu songs','Telugu music','Tollywood'],
    'tamil':['Tamil songs','Tamil music','Kollywood'],
    'hindi':['Hindi songs','Bollywood','Indian music']
  };
  for(const [key,terms] of Object.entries(languageMap)){
    if(lower.includes(key)) variants.push(...terms);
  }
  if(/\b(latest|new|trending)\b/i.test(q)) variants.push(q.replace(/\b(latest|new|trending)\b/ig,'').trim());
  return [...new Set(variants.filter(Boolean))].slice(0,5);
}
async function searchOnline(term) {
  const out=$('onlineResults');out.className='song-grid';out.innerHTML='<div class="empty-state">Searching Audius for '+escapeHtml(term)+'…</div>';
  const queries=buildAudiusQueries(term);
  const merged=new Map();
  let workingHost=null, lastError=null;
  for(const query of queries){
    let foundForQuery=false;
    for(const host of AUDIUS_HOSTS){
      try{
        const response=await fetch(host+'/tracks/search?query='+encodeURIComponent(query)+'&limit=18&app_name='+encodeURIComponent(AUDIUS_APP_NAME),{headers:{'Accept':'application/json'}});
        if(!response.ok)throw new Error('HTTP '+response.status);
        const json=await response.json();
        const items=Array.isArray(json.data)?json.data:[];
        if(items.length){
          workingHost=host;foundForQuery=true;
          items.forEach(t=>{if(t.id&&!merged.has(String(t.id)))merged.set(String(t.id),t);});
          break;
        }
      }catch(error){lastError=error;console.warn('Audius search failed',host,query,error);}
    }
    if(merged.size>=30)break;
  }
  const results=[...merged.values()];
  if(results.length){
    renderAudiusTracks(results.slice(0,30),workingHost);
    return;
  }
  // A failed exact/language search should not leave the Discover page empty.
  try{
    const trending=await audiusRequest('/tracks/trending?limit=24');
    if((trending.data||[]).length){
      renderAudiusTracks(trending.data,trending.host);
      notify('No exact matches for '+term+'. Showing trending independent music.');
      return;
    }
  }catch(error){lastError=error;}
  console.warn('Audius search returned no tracks',lastError);
  out.className='empty-state';
  out.textContent=lastError?'Audius is temporarily unavailable. Try again.':'No matching tracks found. Try the artist name or a broader genre.';
}
async function loadAudiusTrending() {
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
document.querySelectorAll('[data-language]').forEach(b=>b.onclick=()=>{const q=b.dataset.language+' Indian film songs';showView('discover');$('globalSearch').value=q;searchOnline(q);});

(async()=>{
  try{db=await openDB();await refreshLibrary();}
  catch(error){console.error(error);notify('Browser storage unavailable. Try a current browser or private-window off.');}
})();
})();

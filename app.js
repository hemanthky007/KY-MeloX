const audio = document.getElementById('audio');
const fileInput = document.getElementById('fileInput');
const tracks = [];
let currentIndex = -1;
let activeFilter = 'All';
let audioContext, sourceNode, filters = [];

const $ = id => document.getElementById(id);
const fmt = s => { if (!Number.isFinite(s)) return '0:00'; return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`; };

function showView(view) {
  document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
  $(`${view}View`).classList.remove('hidden');
  document.querySelectorAll('.nav-link').forEach(b => b.classList.toggle('active', b.dataset.view === view));
}
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

function addFiles(fileList) {
  [...fileList].filter(f => f.type.startsWith('audio/')).forEach(file => {
    const url = URL.createObjectURL(file);
    tracks.push({file, url, title: file.name.replace(/\.[^.]+$/, ''), artist: 'Local audio file', language: 'Other'});
  });
  renderAll();
  if (tracks.length && currentIndex === -1) playTrack(0);
}
fileInput.addEventListener('change', e => { addFiles(e.target.files); e.target.value=''; });
$('heroAdd').addEventListener('click', () => fileInput.click());

function trackMarkup(t, i) {
  return `<div class="track"><div class="track-cover">♫</div><div class="track-info"><b title="${escapeHtml(t.title)}">${escapeHtml(t.title)}</b><span>${escapeHtml(t.artist)} · ${escapeHtml(t.language)}</span></div><button data-play="${i}" title="Play">▶</button><button data-fav="${i}" title="Favourite">♡</button></div>`;
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function bindTrackButtons(root) {
  root.querySelectorAll('[data-play]').forEach(b => b.addEventListener('click', () => playTrack(Number(b.dataset.play))));
  root.querySelectorAll('[data-fav]').forEach(b => b.addEventListener('click', () => { b.textContent = b.textContent === '♥' ? '♡' : '♥'; b.style.color = '#c5a8ff'; }));
}
function renderAll() {
  const home = $('homeTracks'), lib = $('libraryTracks');
  if (!tracks.length) {
    home.className = 'track-list empty-state'; home.innerHTML = '<div class="empty-icon">♫</div><b>Your music collection starts here</b><p>Add audio files from your device to see them in your library.</p>';
    lib.className = 'track-list empty-state'; lib.textContent = 'No songs added yet. Select “Add music files” to begin.';
  } else {
    home.className = 'track-list'; home.innerHTML = tracks.slice(-5).map((t) => trackMarkup(t, tracks.indexOf(t))).join('');
    const shown = tracks.map((t,i)=>({t,i})).filter(x => activeFilter === 'All' || x.t.language === activeFilter);
    lib.className = 'track-list'; lib.innerHTML = shown.length ? shown.map(x=>trackMarkup(x.t,x.i)).join('') : '<div class="empty-state">No songs in this filter yet.</div>';
    bindTrackButtons(home); bindTrackButtons(lib);
  }
}
function playTrack(index) {
  if (!tracks[index]) return;
  currentIndex = index; audio.src = tracks[index].url; audio.play().catch(()=>{});
  $('nowTitle').textContent = tracks[index].title; $('nowArtist').textContent = tracks[index].artist;
  $('nowCover').textContent = '♫'; $('playBtn').textContent = 'Ⅱ';
}
$('playBtn').addEventListener('click', () => {
  if (currentIndex < 0) { if (tracks.length) playTrack(0); return; }
  if (audio.paused) { audio.play(); $('playBtn').textContent='Ⅱ'; }
  else { audio.pause(); $('playBtn').textContent='▶'; }
});
$('prevBtn').addEventListener('click',()=>{if(tracks.length)playTrack((currentIndex-1+tracks.length)%tracks.length)});
$('nextBtn').addEventListener('click',()=>{if(tracks.length)playTrack((currentIndex+1)%tracks.length)});
audio.addEventListener('ended',()=>{if(tracks.length)playTrack((currentIndex+1)%tracks.length)});
audio.addEventListener('timeupdate',()=>{$('currentTime').textContent=fmt(audio.currentTime);$('duration').textContent=fmt(audio.duration);$('seekBar').value=audio.duration?audio.currentTime/audio.duration*100:0});
audio.addEventListener('loadedmetadata',()=>{$('duration').textContent=fmt(audio.duration)});
$('seekBar').addEventListener('input',e=>{if(audio.duration)audio.currentTime=audio.duration*Number(e.target.value)/100});
$('volumeBar').addEventListener('input',e=>audio.volume=Number(e.target.value));
$('volumeIcon').addEventListener('click',()=>audio.muted=!audio.muted);

document.querySelectorAll('[data-language]').forEach(b=>b.addEventListener('click',()=>{
  activeFilter=b.dataset.language; showView('library');
  document.querySelectorAll('.filter-chip').forEach(c=>c.classList.toggle('selected',c.dataset.filter===activeFilter));
  renderAll();
}));
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{
  activeFilter=b.dataset.filter;
  document.querySelectorAll('.filter-chip').forEach(c=>c.classList.toggle('selected',c===b));
  renderAll();
}));
$('searchInput').addEventListener('input',e=>{
  const q=e.target.value.toLowerCase();
  if(q) showView('search');
  const matches=tracks.map((t,i)=>({t,i})).filter(x=>(x.t.title+' '+x.t.artist).toLowerCase().includes(q));
  $('searchResults').className='track-list'+(matches.length?'':' empty-state');
  $('searchResults').innerHTML=matches.length?matches.map(x=>trackMarkup(x.t,x.i)).join(''):(q?'No matching songs in your local library.':'Add music files, then search by title or filename.');
  bindTrackButtons($('searchResults'));
});

// Web Audio equalizer: connect only after the user starts playback and browser permits it.
function setupEQ() {
  if (audioContext) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audioContext = new Ctx();
  sourceNode = audioContext.createMediaElementSource(audio);
  const freqs=[60,250,1000,4000,12000];
  let previous=sourceNode;
  freqs.forEach((freq,i)=>{
    const f=audioContext.createBiquadFilter();
    f.type=i===0?'lowshelf':i===4?'highshelf':'peaking'; f.frequency.value=freq; f.Q.value=1;
    previous.connect(f); previous=f; filters.push(f);
  });
  previous.connect(audioContext.destination);
}
audio.addEventListener('play',()=>{try{setupEQ();if(audioContext?.state==='suspended')audioContext.resume()}catch(e){console.warn('Equalizer unavailable',e)}});
const bands=[60,250,1000,4000,12000];
$('eqSliders').innerHTML=bands.map((f,i)=>`<label class="eq-band"><span>${f>=1000?f/1000+'k':f+'Hz'}</span><input type="range" min="-12" max="12" value="0" step="1" data-band="${i}"><output>0 dB</output></label>`).join('');
document.querySelectorAll('[data-band]').forEach(input=>input.addEventListener('input',()=>{
  const i=Number(input.dataset.band), value=Number(input.value);
  input.nextElementSibling.textContent=value+' dB';
  if(filters[i])filters[i].gain.value=value;
}));
function setPreset(values){document.querySelectorAll('[data-band]').forEach((input,i)=>{input.value=values[i];input.dispatchEvent(new Event('input'))})}
$('eqReset').addEventListener('click',()=>setPreset([0,0,0,0,0]));
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>{
  const presets={flat:[0,0,0,0,0],bass:[8,5,0,1,2],vocal:[-2,2,5,3,0],treble:[-2,-1,0,5,7]};
  setPreset(presets[b.dataset.preset]);
}));
renderAll();

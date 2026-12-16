import './style.css'
import {createGame,briefs,skills} from './game.js'
import {createView,makeDoll,angle,sin,cos} from './view.js'
import {makeAudio} from './audio.js'
import {paths,region,rooms,stations,seals,treasures,dist,clamp} from './map.js'

const $=s=>document.querySelector(s)
const el=(tag,cls,parent)=>{
  const node=document.createElement(tag)
  node.className=cls
  parent.append(node)
  return node
}
const icons={
  bag:'<path d="M6 8h12l2 12H4zM9 8V6a3 3 0 0 1 6 0v2M5 11q7 6 14 0M12 12v4"/>',
  sound:'<path d="M3 9h4l6-5v16l-6-5H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  mute:'<path d="M3 9h4l6-5v16l-6-5H3zM16 9l6 6M22 9l-6 6"/>',
  menu:'<path d="M5 6h14M5 12h14M5 18h14"/><path d="M2 6h1M2 12h1M2 18h1"/>',
  drop:'<path d="M12 2Q9 7 6 12a7 7 0 1 0 12 0Q15 7 12 2ZM8.5 14q0 3 2.5 3.5"/>',
  guard:'<path d="M12 2l8 4v6q0 5-8 10-8-5-8-10V6zM8.7 11.7l2.3 2.5 4.7-5"/>',
  brief:'<path fill="currentColor" opacity=".19" d="M2 5q10 2 20 0l-1 8q-5 1-6 6H9q-1-5-6-6z"/><path d="M2 5q10 2 20 0l-1 8q-5 1-6 6H9q-1-5-6-6zM2.5 8q9 2 19 0M3 11q6 1 8 8M21 11q-6 1-8 8M3 9.5l3 .6M21 9.5l-3 .6"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  rotate:'<path d="M2 11l4-4 4 4M6 8v5a6 6 0 1 0 9-5"/>',
  star:'<path fill="currentColor" d="m12 1 2 8 6-5-5 6 8 2-8 2 5 6-6-5-2 8-2-8-6 5 5-6-8-2 8-2-5-6 6 5z"/>'
}
function icon(key){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[key]+'</svg>'}
function briefIcon(equipped){
  const wet=equipped&&player.wet,soil=equipped&&player.soiled
  if(!wet&&!soil)return icon('brief')
  return icon('brief').replace('opacity=".19"','opacity=".94"').replace('</svg>',
    (wet?'<path stroke="none" fill="#dc9410" d="M5 10Q9 12 10 9L14 11 15 16 12 18H10Q9 14 5 12Z"/>':'')+
    (soil?'<path stroke="none" fill="#632609" d="M10 14L12 11 15 12 18 10 19 13Q15 14 14 18H11Z"/>':'')+'</svg>')
}
function art(i){return '<i class="art" style="background-position:'+i%3*50+'% '+Math.floor(i/3)*50+'%"></i>'}
const wing=`<svg class="wing" viewBox="0 0 105 92">
<defs><linearGradient id="filigree" x2=".42" y2="1"><stop stop-color="#fff1ba"/><stop offset=".22" stop-color="#b79053"/><stop offset=".4" stop-color="#432a1a"/><stop offset=".56" stop-color="#f9ca7d"/><stop offset=".84" stop-color="#573921"/><stop offset="1" stop-color="#e4c084"/></linearGradient></defs>
<g fill="#1e1d20" stroke="url(#filigree)" stroke-width="2">
<path d="M104 13Q75 26 60 37T5 19 Q17 42 39 51L22 48Q39 65 68 68L52 74Q85 83 103 72Z"/>
<path d="M103 27Q79 23 64 12 Q69 25 88 36L77 35Q56 29 42 10Q50 34 65 41Q37 40 19 12Q27 42 59 50L48 51Q55 59 77 57Q62 63 48 60Q69 73 89 63L103 58Z"/>
<path d="M98 42C57 33 80 84 94 57Q96 48 87 52C82 54 89 61 89 55M98 38Q89 40 71 53Q87 52 98 63Z"/>
</g><path d="M99 35L87 50 99 66 104 49Z" fill="#4c1c17" stroke="#bd9253"/><path d="M98 39L91 50 98 54Z" fill="#eb844a"/>
</svg>`
const port=(i,cls='')=>`<div class="portrait ${cls}">${art(i)}<b></b></div>`
$('#ui').innerHTML=`
<div id="shade"></div><div id="warning"></div><div id="floating"></div>
<section id="hud">
  <div id="party">
    <button class="hero" data-action="inventory" aria-label="Xenaria III, inventory" data-tip="inventory">
      ${port(0)}
      <div class="info"><h2>Xenaria III</h2>
        <div class="bar health"><i></i><span></span></div>
        <div class="bar fear"><i></i><span></span></div>
      </div>
    </button>
    <div class="hero companion" data-tip="squire">
      ${port(1,'sm')}
      <div class="info"><h2>Aldric</h2><div class="bar charge"><i></i></div></div>
    </div>
  </div>
  <div id="location"><h1></h1><div class="rule">${icon('star')}</div></div>
  <div id="boss" hidden><h2>The Hollow Prelate</h2><div class="bar health"><i></i></div></div>
  <button id="compass" aria-label="Open map" data-action="map" data-tip="map">
    <canvas width="376" height="376"></canvas>
    <i></i><span>N</span><kbd>M</kbd>
  </button>
  <div id="quest"><h3>The Hollow Choir</h3><p></p></div>
  <button id="condition" data-action="inventory" data-tip="care">
    <div class="condition-icon">${icon('brief')}</div>
    <div><h3></h3><div class="labels"></div></div>
  </button>
  <div id="dock">
    ${wing}
    <div id="abilities">${skills.map(([key,name,,i],j)=>`<button class="skill" data-tip="${j}" aria-label="${name}" data-action="skill${j}">${art(i)}<span class="cd"></span><b></b><kbd>${key}</kbd>${j===5?'<small id="count"></small>':''}</button>`).join('')}</div>
    <div class="crest"></div>
    <div class="reflected">${wing}</div>
  </div>
  <div id="buttons">
    <button data-action="inventory" data-tip="inventory" aria-label="Inventory" class="round bag">${art(8)}<kbd>I</kbd></button>
    <button data-action="sound" aria-label="Sound" data-tip="sound" class="round" id="sound">${icon('sound')}</button>
    <button data-action="menu" aria-label="Pause and controls" data-tip="menu" class="round">${icon('menu')}<kbd>Esc</kbd></button>
  </div>
  <div id="toast" role="status"></div>
  <button id="prompt" data-action="interact" hidden></button>
</section>
<div id="tip" hidden></div>
<div id="modal" hidden></div>
`
const canvas=$('#world'),sound=makeAudio(),view=createView(canvas)
const keys=new Set(),floaters=[],bars=new Map()
let timer=0,muted=false,selected=0,yaw=0,doll=null,dollCanvas,drag=null
let lastMode,hovered,stepTime=0
const showTip={
  inventory:['Inventory  ·  I','Inspect Xenaria’s equipment and choose a protective brief.'],
  care:['Protective brief','Cyan signals a bladder accident at 55 fear. Amber signals a bowel accident at 90. Visit a turquoise cross to change.'],
  squire:['Aldric  ·  Squire','Fights alongside you. His blue bar shows when Hammerfall is ready.'],
  map:['Cathedral map  ·  M','Locate the three seals and changing stations.'],
  sound:['Sound  ·  P','Toggle music and effects.'],
  menu:['Game menu  ·  Esc','Pause and view the controls.']
}
function notice(message){
  $('#toast').textContent=message
  $('#toast').classList.add('visible')
  clearTimeout(timer)
  timer=setTimeout(()=>$('#toast').classList.remove('visible'),2900)
}
function float(p,amount,cls){
  const node=el('span','float '+cls,$('#floating'))
  node.textContent=amount
  floaters.push({node,x:p.x,z:p.z,h:p.boss?3.9:2.26,t:0})
}
const game=createGame(sound,view.fx,notice,float)
const player=game.player
function status(){
  return '<span class="'+(player.wet?'cyan':'')+'">'+icon('drop')+(player.wet?'Wet':'Dry')+'</span><span class="'+(player.soiled?'amber':'')+'">'+icon('guard')+(player.soiled?'Soiled':'Clean')+'</span>'
}

function drawMap(node,big=false){
  const c=node.getContext('2d'),s=node.width
  const scale=big?6.64:8.13
  const cx=big?0:player.x,cz=big?-23:player.z
  const coord=(p)=>{
    const x=(p.x-cx)*scale,y=(p.z-cz)*scale
    return [x*cos-y*sin+s/2,y*cos+x*sin+s/2]
  }
  c.clearRect(0,0,s,s)
  c.save()
  c.translate(s/2,s/2)
  c.rotate(angle)
  c.translate(-cx*scale,-cz*scale)
  for(const pass of [true,false])for(const p of paths){
    c.beginPath()
    c.rect((p.x-p.w/2)*scale,(p.z-p.d/2)*scale,p.w*scale,p.d*scale)
    if(pass){
      c.lineWidth=5
      c.strokeStyle='#b2996f'
      c.stroke()
    }else{
      c.fillStyle='#363c41'
      c.fill()
    }
  }
  c.lineWidth=1
  c.strokeStyle='#b3a18278'
  for(const p of rooms){
    for(const r of [4,4.7]){
      c.beginPath();c.arc(p.x*scale,p.z*scale,r*scale,0,Math.PI*2);c.stroke()
    }
    c.strokeRect((p.x-8)*scale,(p.z-8)*scale,16*scale,16*scale)
  }
  c.restore()
  function mark(p,type,color,size){
    let [x,y]=coord(p)
    const d=Math.hypot(x-s/2,y-s/2)
    if(!big&&type==='seal'&&d>s*.42){
      x=s/2+(x-s/2)*s*.42/d
      y=s/2+(y-s/2)*s*.42/d
    }
    c.save()
    c.translate(x,y)
    c.fillStyle=color;c.strokeStyle='#101319';c.lineWidth=3
    c.shadowColor=color;c.shadowBlur=9
    c.beginPath()
    if(type==='me'){
      c.rotate(-player.yaw+angle+Math.PI)
      c.moveTo(0,-16);c.lineTo(11,12);c.lineTo(0,7);c.lineTo(-11,12)
    }else if(type==='seal'){
      c.rotate(Math.PI/4)
      c.rect(-size/2,-size/2,size,size)
    }else if(type==='station'){
      c.rect(-4,-size,8,2*size)
      c.rect(-size,-4,2*size,8)
    }else c.arc(0,0,size,0,Math.PI*2)
    c.closePath()
    if(type!=='station')c.stroke()
    c.fill();c.restore()
  }
  for(const f of game.foes)if(f.hp>0)mark(f,'enemy','#fa5b46',f.boss?10:4.5)
  for(const p of stations)mark(p,'station','#5cf4de',10)
  for(const p of treasures)if(!game.found.has(p)&&dist(player,p)<13)mark(p,'gem','#cd85ff',7)
  seals.forEach((p,i)=>{if(!game.broken.has(i))mark(p,'seal','#ffd883',15)})
  if(game.broken.size===3)mark({x:0,z:-52},'seal','#ffbb5e',16)
  if(big){
    c.font="600 19px Cinzel"
    c.textAlign='center'
    c.fillStyle='#fff0c5'
    c.lineWidth=5
    c.strokeStyle='#060609'
    for(const p of rooms){
      const [x,y]=coord(p)
      c.strokeText(p.name,x,y-48)
      c.fillText(p.name,x,y-48)
    }
  }
  mark(game.squire,'aid','#72bdff',6)
  mark(player,'me','#fff5cc')
}
function tooltip(node){
  const t=$('#tip')
  if(!node||game.mode!=='play'){t.hidden=true;return}
  const k=node.dataset.tip
  let [title,desc]=showTip[k]||skills[k].slice(1)
  if(k==='1'&&game.found.has(treasures[2]))desc=desc.replace('3 seconds','5 seconds')
  t.innerHTML='<h3>'+title+'</h3>'+desc
  t.hidden=false
  const r=node.getBoundingClientRect()
  t.style.left=clamp(r.left+r.width/2-t.offsetWidth/2,12,innerWidth-t.offsetWidth-12)+'px'
  t.style.top=(r.y<innerHeight*.5?r.bottom+12:r.top-t.offsetHeight-12)+'px'
}
const modal=$('#modal')
const panel=(name,body,css='')=>`<section class="panel ${css}" role="dialog" aria-label="${name}"><button class="close" aria-label="Close" data-action="close">${icon('close')}</button><h1>${name}</h1><div class="rule">${icon('star')}</div>${body}</section>`
function inventory(){
  const post=game.mode==='station',used=player.wet||player.soiled
  const action=post?
    '<button class="primary" data-action="assist">Change with Aldric</button><button class="plain" data-action="alone">Change alone</button>':
    used?'<p class="note">Visit a changing station to replace a used brief.</p>':
    '<button class="primary" data-action="equip">Equip brief</button>'
  modal.innerHTML=panel(post?'Changing Station':'Inventory',`
    <div class="columns">
      <div class="doll"><h2>Xenaria III</h2><p>Grandmaster of the Teutonic Knights</p>
        <div id="model"></div>
        <div class="turn"><button data-action="turn" aria-label="Rotate character">${icon('rotate')} Rotate</button><span>7′ 4″</span></div>
        <div class="labels">${status()}</div>
      </div>
      <div class="equipment">
        <h3>Incontinence briefs</h3>
        <div class="list">${briefs.map((b,i)=>`<button data-choice="${i}" style="--tint:${b.color}"><span>${briefIcon(player.brief===i)}</span><div><h4>${b.name}</h4><small>${b.type}</small></div>${player.brief===i?'<em>Equipped</em>':''}</button>`).join('')}</div>
        <p class="description"></p>
        <div class="act">${action}</div>
        <small class="hint">${post?'Refresh health and elixirs. Aldric halves the time.':'At 55 fear the brief becomes wet. At 90 it becomes soiled. Change at a turquoise cross.'}</small>
      </div>
    </div>
    ${post?'':'<div class="recovered">'+(game.found.size?[...game.found].map(t=>'<p><strong>✦ '+t.name+'</strong> · '+t.gift+'<br><i>'+t.lore+'</i></p>').join(''):'Find violet relics in the three wings to gain lasting blessings.')+'</div>'}`,'inventory')
  if(!doll){
    dollCanvas=document.createElement('canvas')
    doll=makeDoll(dollCanvas)
    dollCanvas.onpointerdown=e=>{drag=e.clientX;dollCanvas.setPointerCapture(e.pointerId)}
    dollCanvas.onpointermove=e=>{if(drag!==null){yaw+=(e.clientX-drag)*.018;drag=e.clientX}}
    dollCanvas.onlostpointercapture=()=>drag=null
  }
  $('#model').append(dollCanvas)
  choose(selected)
}
function choose(i){
  selected=i
  document.querySelectorAll('[data-choice]').forEach((b,n)=>b.classList.toggle('selected',n===i))
  $('.description').textContent=briefs[i].desc
  const button=$('[data-action="equip"]')
  if(button){
    button.disabled=player.brief===i
    button.textContent=button.disabled?'Currently equipped':'Equip '+briefs[i].name
  }
}
function panels(){
  const mode=game.mode
  if(lastMode===mode)return
  lastMode=mode
  keys.clear()
  tooltip(null)
  modal.hidden=mode==='play'
  $('#hud').hidden=mode!=='play'
  $('#floating').hidden=mode!=='play'
  if(mode==='play'){modal.innerHTML='';return}
  if(mode==='inventory'||mode==='station'){
    selected=player.brief
    yaw=-.17
    inventory()
  }else if(mode==='map'){
    modal.innerHTML=panel('Cathedral map','<canvas id="large" width="720" height="720"></canvas><div class="legend"><span class="gold">◆ Seal</span><span class="cyan">✚ Changing station</span><span class="red">● Enemy</span></div><p>Select a destination to travel</p>','map')
    drawMap($('#large'),true)
  }else if(mode==='menu'){
    modal.innerHTML=panel('Vesperfall',`
      <h3>The Hollow Choir</h3>
      <p>Defeat the guards and break three celestial seals to reach the Hollow Prelate. Aldric fights beside you. Use his hammer to shatter groups.</p>
      <div class="controls">
        <b>WASD / Click</b> Move or target a foe
        <b>Space / Shift</b> Strike / Dodge
        <b>Q · E · R</b> Ward · Hammerfall · Nova
        <b>1 / F</b> Elixir / Interact
        <b>I / M</b> Inventory / Map
        <b>Scroll / P</b> Zoom / Sound
      </div>
      <p>Fear builds in combat. At 55, Xenaria loses bladder control. At 90, she loses bowel control. Each lit belt gem slows her. Change briefs at a turquoise cross.</p>
      <button class="primary" data-action="close">Resume</button>`,'menu')
  }else{
    const won=mode==='won'
    modal.innerHTML=panel(won?'Choir silenced':'Fallen in battle',`
      <h3>${won?'The cathedral stands free':'The order awaits your return'}</h3>
      <p>${game.kills} vanquished &nbsp; · &nbsp; ${game.broken.size} seals broken &nbsp; · &nbsp; ${game.found.size} relics</p>
      <p>Xenaria dealt ${game.damage} damage.<br>Aldric dealt ${game.aid} damage.</p>
      <button class="primary" data-action="${won?'again':'retry'}">${won?'New expedition':'Return to checkpoint'}</button>`,'menu end')
  }
}
function toggle(mode){
  if(['dead','won'].includes(game.mode))return
  if(player.changing&&mode!=='menu')return
  sound.play('ui')
  game.mode=game.mode===mode?'play':mode
  panels()
}
function mute(){
  muted=!muted
  sound.mute(muted)
  $('#sound').innerHTML=icon(muted?'mute':'sound')
  $('#sound').setAttribute('aria-pressed',String(muted))
}
function direction(){
  const x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))
  const y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'))
  if(!x&&!y)return null
  return {yaw:Math.atan2(x,y)+angle}
}
function action(key){
  if(key==='close'){toggle(game.mode);return}
  if(key==='sound'){mute();return}
  if(key==='retry'){game.respawn();view.snap(player)}
  else if(key==='again')location.reload()
  else if(key==='equip'){game.equip(selected);game.mode='play'}
  else if(key==='turn')yaw+=Math.PI/2
  else if(key==='assist'||key==='alone')game.startChange(selected,key==='assist')
  else if(key==='interact')game.interact()
  else if(key.startsWith('skill'))game.use(+key.slice(-1),direction())
  else toggle(key)
  panels()
}
const actions={KeyI:'inventory',KeyM:'map',KeyP:'sound',KeyF:'interact',Space:'skill0',KeyQ:'skill1',KeyE:'skill2',KeyR:'skill3',ShiftLeft:'skill4',ShiftRight:'skill4',Digit1:'skill5'}
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  sound.start()
  if(e.repeat)return
  if(e.code==='Escape'){action(game.mode==='play'?'menu':'close');return}
  if(e.code==='Space'&&game.mode==='play')e.preventDefault()
  keys.add(e.code)
  if(actions[e.code])action(actions[e.code])
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>keys.clear())
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&game.mode==='play')toggle('menu')
})
addEventListener('pointerdown',()=>sound.start(),true)
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(b){
    b.blur()
    if(b.dataset.action)action(b.dataset.action)
    if(b.dataset.choice!=null){choose(+b.dataset.choice);sound.play('ui')}
  }else if(e.target===modal)action('close')
  else if(e.target.id==='large'){
    const r=e.target.getBoundingClientRect()
    const x=((e.clientX-r.left)/r.width-.5)*720/6.64,y=((e.clientY-r.top)/r.height-.5)*720/6.64
    action('close')
    const pos={x:x*cos+y*sin,z:y*cos-x*sin-23}
    const prop=interactables().find(p=>dist(p,pos)<2.8)
    game.command(prop||pos,null,prop)
  }
})
function interactables(){
  return [...stations,...seals.filter((p,i)=>!game.broken.has(i)),...treasures.filter(p=>!game.found.has(p))]
}
function pointed(x,y){
  const candidates=[...game.foes.filter(f=>f.hp>0),...interactables()]
  for(const p of candidates){
    const k=view.project(p,p.boss?1.75:1.05),base=view.project(p,0)
    const dy=Math.max(23,base.y-k.y)
    if(Math.hypot((k.x-x)/(dy*1.07),(k.y-y)/(dy*1.18))<1)return p
  }
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onpointerdown=e=>{
  if(e.button===2)return game.use(0)
  const p=pointed(e.clientX,e.clientY)
  game.command(p||view.unproject(e.clientX,e.clientY),p?.kind?p:null,p&&!p.kind?p:null)
}
canvas.onwheel=e=>{if(game.mode==='play')view.zoom(Math.sign(e.deltaY)*.07)}
document.onpointermove=e=>{
  const active=e.target.closest('[data-tip]')
  if(active!==hovered){hovered=active;tooltip(active)}
  if(e.target===canvas)canvas.style.cursor=pointed(e.clientX,e.clientY)?'pointer':'default'
}
const dom={
  warning:$('#warning'),health:$('.hero .health i'),hp:$('.hero .health span'),
  fear:$('.fear i'),fearLabel:$('.fear span'),charge:$('.charge i'),boss:$('#boss'),loc:$('#location'),
  quest:$('#quest p'),care:$('#condition'),prompt:$('#prompt'),count:$('#count'),mini:$('#compass canvas'),
  slots:[...document.querySelectorAll('.skill')].map(n=>[n.children[1],n.children[2]])
}
function replace(node,text){if(node.textContent!==text)node.textContent=text}
function at(n,x,y){n.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px) translate(-50%,-50%)'}
let careKey=''
function hud(dt){
  dom.health.style.width=player.hp/player.max*100+'%'
  replace(dom.hp,Math.ceil(player.hp)+' / '+player.max)
  dom.fear.style.width=player.fear+'%'
  replace(dom.fearLabel,'Fear  '+Math.round(player.fear)+'%')
  dom.charge.style.width=(1-game.cool[2]/7)*100+'%'
  dom.warning.style.opacity=player.hit*.55+clamp(.32-player.hp/player.max)
  dom.loc.hidden=!!game.boss
  dom.boss.hidden=!game.boss
  if(game.boss)$('#boss i').style.width=game.boss.hp/game.boss.max*100+'%'
  else replace(dom.loc.firstChild,region(player).name)
  const n=game.broken.size
  replace(dom.quest,n<3?'Break the seals   '+n+' / 3':'Defeat the Hollow Prelate')
  const id=[player.brief,player.wet,player.soiled].join()
  if(careKey!==id){
    careKey=id
    $('.condition-icon').innerHTML=briefIcon(true)
    replace($('#condition h3'),briefs[player.brief].name)
    $('#condition .labels').innerHTML=status()
    dom.care.style.setProperty('--tint',briefs[player.brief].color)
  }
  replace(dom.count,''+game.potions)
  dom.slots.forEach(([shade,label],i)=>{
    const cd=game.cool[i]
    shade.style.height=clamp(cd/skills[i][4])*100+'%'
    replace(label,cd>.52?String(Math.ceil(cd)):'')
  })
  const near=game.nearby()
  let hint=''
  if(player.changing)hint=game.progressLabel+'  ·  '+Math.round(game.progress*100)+'%'
  else if(near)hint='<kbd>F</kbd> '+near.label
  dom.prompt.hidden=!hint
  if(hint!==dom.prompt.innerHTML)dom.prompt.innerHTML=hint
  drawMap(dom.mini)
  for(const f of game.foes){
    let bar=bars.get(f)
    if(f.hp>0&&!f.boss&&f.active&&dist(player,f)<12){
      if(!bar){
        bar=el('div','enemy',$('#floating'));el('i','',bar);bars.set(f,bar)
      }
      bar.hidden=false
      const pos=view.project(f,f.kind==='sentinel'?3.21:2.57)
      at(bar,pos.x,pos.y)
      bar.firstChild.style.width=f.hp/f.max*100+'%'
    }else if(bar)bar.hidden=true
  }
  for(let i=floaters.length-1;i>=0;i--){
    const f=floaters[i]
    f.t+=dt
    if(f.t>.84){f.node.remove();floaters.splice(i,1);continue}
    const k=view.project(f,f.h)
    at(f.node,k.x,k.y-f.t*58)
    f.node.style.opacity=clamp(2.4-3*f.t)
  }
}
let prev=performance.now()
function tick(now){
  const dt=Math.min(.12,(now-prev)/1000)
  prev=now
  if(game.mode==='play'){
    const dir=direction()
    for(let remaining=dt;remaining>0;remaining-=1/45)game.update(Math.min(remaining,1/45),dir,keys.has('Space'))
    view.draw(game,game.time,dt)
    hud(dt)
  }
  panels()
  if(game.mode==='inventory'||game.mode==='station'){
    stepTime+=dt
    doll(player,selected,yaw,stepTime,dt)
  }
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)

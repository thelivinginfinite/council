import {dist,walkable,move,obstacles,stations,seals,treasures,clamp} from './map.js'

export const briefs=[
  {name:'Ivory Vigil',type:'Field brief',color:'#f5e5c5',fear:1,speed:1,penalty:.10,desc:'Balanced protection. Reduces the delay between dodges by 25%.'},
  {name:'Azure Bulwark',type:'Guard brief',color:'#63c4ee',fear:1,speed:.98,penalty:.02,desc:'High absorbency. Move 2% slower, plus 2% for each lit gem.'},
  {name:'Amethyst Veil',type:'Warded brief',color:'#c994f9',fear:.72,speed:1,penalty:.13,desc:'Dampens fear gain by 28%. Less protection once used.'}
]
export const skills=[
  ['Space','Sunsteel','Slash nearby enemies. Hold to repeat.',3,.52],
  ['Q','Holy ward','Block all harm for 3 seconds and dispel 35 fear.',4,11],
  ['E','Hammerfall','Send Aldric to strike the nearest foe for heavy area damage.',5,7],
  ['R','Astral nova','Strike and stun every enemy within 6 meters.',6,13],
  ['Shift','Featherstep','Dodge in your movement direction. Evades attacks.',2,2.4],
  ['1','Elixir','Restore 65 health. Refill at a changing station.',7,12]
]
const types={
  wraith:[70,2.17,1.62,12,1.76,1],
  sentinel:[164,1.52,2.25,19,2.22,1.4],
  prelate:[895,1.69,3.1,28,2.11,1.7]
}
function makeFoes(){
  return [
    [0,-8.45],[-10.2,0],[10.6,-.3],
    [-20,1,0,0],[-23,-3,0,0],[-25,1.3,1,0],[-28,-4.5,0,0],
    [21,1,0,1],[23,-2,1,1],[27,-1,0,1],[29,1.7,1,1],
    [1,-19,0,2],[-1.7,-22,0,2],[1.4,-25,1,2],[-4.5,-26,1,2],
    [0,-53,2,3],[-4,-52,0,3],[4,-52,0,3]
  ].map(([x,z,n=0,guard=-1],i)=>{
    const kind=Object.keys(types)[n], [hp,speed,range,damage,interval,duration]=types[kind]
    return {x,z,yaw:Math.atan2(-x,-z),home:{x,z},kind,guard,hp,max:hp,speed,range,damage,interval,duration,phase:i*1.241,death:0,hit:0,attack:0,cd:0,stun:0,active:false,boss:n===2}
  })
}
function toward(a,b){return Math.atan2(b.x-a.x,b.z-a.z)}
function nearest(p,list,max=Infinity){
  let hit=null
  for(const x of list){
    const d=dist(p,x)
    if(d<max){hit=x;max=d}
  }
  return hit
}
// An eight-neighbour navigation grid runs only on new click orders or when
// a combatant loses its direct path. The same clearance is used by movement.
function clear(p,open,r=.41){
  return walkable(p.x,p.z,open,r)&&!obstacles.some(o=>dist(o,p)<o.r+r)
}
function direct(a,b,open){
  const steps=Math.ceil(dist(a,b)*3)
  for(let i=1;i<=steps;i++){
    const t=i/steps
    if(!clear({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t},open,.35))return false
  }
  return true
}
function route(p,target,open){
  if(direct(p,target,open))return [target]
  const start={x:Math.round(p.x),z:Math.round(p.z)},queue=[start],visited=new Set()
  let best=start
  for(let i=0;i<queue.length;i++){
    const v=queue[i]
    if(dist(v,target)<dist(best,target))best=v
    if(dist(best,target)<.8)break
    for(let j=0;j<8;j++){
      const q={x:v.x+Math.round(Math.sin(j*Math.PI/4)),z:v.z+Math.round(Math.cos(j*Math.PI/4)),prev:v}
      const key=q.x+q.z*101
      if(visited.has(key))continue
      visited.add(key)
      if(clear(q,open,.49))queue.push(q)
    }
  }
  const path=[]
  if(clear(target,open)&&direct(best,target,open))path.push(target)
  for(let v=best;v.prev;v=v.prev)path.push({x:v.x,z:v.z})
  return path.reverse()
}
function follow(p,q,amount,open){
  if(!q)return false
  if(p.repath<=0||!p.repath){
    p.walk=direct(p,q,open)?null:route(p,q,open)
    p.repath=.45
  }
  while(p.walk?.length&&dist(p,p.walk[0])<.38)p.walk.shift()
  p.yaw=toward(p,p.walk?.[0]||q)
  move(p,Math.sin(p.yaw)*amount,Math.cos(p.yaw)*amount,open)
  return true
}
export function createGame(sound,fx,notice,float){
  const p={x:0,z:.34,yaw:.83,hp:140,max:140,fear:16,brief:0,soiled:false,wet:false,attack:0,hit:0,dodge:0,ward:0,changing:false}
  const a={x:-1.77,z:1.45,yaw:.87,hp:1,squire:true,attack:0,cd:0}
  const g={player:p,squire:a,foes:makeFoes(),broken:new Set(),found:new Set(),cool:skills.map(()=>0),potions:3,mode:'play',time:0,kills:0,damage:0,aid:0}
  let path=[],targetFoe,interacting=null,checkpoint={x:0,z:0},change,step=0,warding=0
  const play=name=>sound.play(name)
  function cancel(){
    path=[]
    g.target=targetFoe=interacting=null
  }
  function startChange(i,assisted){
    if(!nearest(p,stations,3.25))return
    cancel()
    g.mode='play'
    p.changing=true
    p.attack=p.dodge=0
    p.yaw=toward(p,nearest(p,stations))
    if(assisted){a.attack=0;a.repath=0}
    change={elapsed:0,duration:assisted?1.6:3.2,i,assisted}
    g.progress=0
    g.progressLabel=assisted?'Aldric is assisting':'Changing brief'
    play('change')
  }
  function equip(i){
    if(p.wet||p.soiled)return
    p.brief=i
    play('ui')
    notice(briefs[i].name+' equipped')
  }
  function nearby(){
    const treasure=nearest(p,treasures.filter(t=>!g.found.has(t)),2.45)
    if(treasure)return {point:treasure,label:'Recover '+treasure.name,treasure:true}
    const post=nearest(p,stations,3.25)
    if(post)return {point:post,label:'Changing station',station:true}
    const point=nearest(p,seals.filter((_,i)=>!g.broken.has(i)),3.05)
    if(point)return {point,label:'Break seal',i:seals.indexOf(point)}
    if(p.z< -31.85&&p.z> -35.8&&Math.abs(p.x)<3.4&&g.broken.size<3)return {label:'Gate sealed',gate:true}
    return null
  }
  function interact(){
    if(p.changing||g.mode!=='play')return
    const item=nearby()
    if(!item)return
    cancel()
    if(item.gate)return notice('Break all three seals to enter')
    if(item.treasure){
      const t=item.point
      g.found.add(t)
      if(t===treasures[0]){p.max+=24;p.hp+=24}
      fx(t,0xc997ff,'wave',3)
      play('loot')
      notice(t.name+'  ·  '+t.gift)
      return
    }
    if(item.station){
      g.mode='station'
      play('ui')
      return
    }
    const left=g.foes.filter(f=>f.guard===item.i&&f.hp>0)
    if(left.length){
      for(const f of left)f.active=true
      notice('Defeat the remaining guards  ·  '+left.length)
      return
    }
    g.broken.add(item.i)
    checkpoint={x:p.x,z:p.z}
    p.max+=15
    p.hp=p.max
    g.potions=3
    fx(item.point,0xffb659,'wave',5)
    play('seal')
    notice(g.broken.size===3?'The eclipse gate has opened':'Seal broken  ·  +15 maximum health')
  }
  function command(q,foe,prop){
    if(g.mode!=='play'||p.changing)return
    cancel()
    if(foe){targetFoe=foe;return}
    if(prop)interacting=prop
    if(q.z< -34.8&&g.broken.size<3)notice('The eclipse gate is sealed')
    path=route(p,q,g.broken.size===3)
    g.target=path.at(-1)
    if(!path.length&&interacting&&dist(p,prop)<3)interact()
  }
  function harm(f,damage,fromAid=false){
    if(f.hp<=0)return
    const n=Math.min(f.hp,damage+(fromAid&&g.found.has(treasures[1])?12:0))
    g[fromAid?'aid':'damage']+=n
    f.hp-=n
    f.hit=1
    f.active=true
    fx(f,fromAid?0x63dbff:0xffbe60,'hit',1.6)
    float(f,n,fromAid?'cyan':'gold')
    if(f.hp===0){
      g.kills++
      play('death')
      if(f===targetFoe)cancel()
      if(f.guard>=0&&f.guard<3&&!g.foes.some(o=>o.guard===f.guard&&o.hp>0))notice('Seal exposed  ·  approach the astrolabe')
      if(f.boss){g.won=1.28;play('victory')}
    }else play('impact')
  }
  function fear(n){
    if(p.ward>0||p.changing)return
    p.fear=clamp(p.fear+n*briefs[p.brief].fear,0,100)
    if(p.fear>=90&&!p.soiled){
      p.soiled=true
      play('fear')
      notice('Bowel accident  ·  amber indicator lit')
      fx(p,0xffb43b,'wave',1.4)
    }else if(p.fear>=55&&!p.wet){
      p.wet=true
      play('fear')
      notice('Bladder accident  ·  cyan indicator lit')
      fx(p,0x40d9ff,'wave',1.4)
    }
  }
  function hurt(f,damage){
    if(p.dodge>0||p.ward>0||p.changing||g.won)return
    p.hp=Math.max(0,p.hp-damage)
    p.hit=1
    fear(f.boss?19:12)
    play('hurt')
    float(p,'−'+damage,'red')
    fx(p,0xff3429,'hit')
    if(p.hp===0){g.mode='dead';cancel();play('death')}
  }
  function use(i,dir){
    if(g.mode!=='play'||p.changing||g.cool[i]>0||p.dodge||g.won)return
    const living=g.foes.filter(f=>f.hp>0)
    const close=nearest(p,living,3.15)
    if(i===0){
      if(close)p.yaw=toward(p,close)
      p.attack=.01
      play('strike')
      fx(p,0xffc16a,'swipe',2.48)
      for(const f of living)if(dist(p,f)<2.94&&Math.cos(toward(p,f)-p.yaw)>-.24)harm(f,12+2*g.broken.size)
    }else if(i===1){
      p.ward=g.found.has(treasures[2])?5:3
      p.fear=Math.max(0,p.fear-35)
      play('ward')
      fx(p,0xffd68a,'wave',3.55)
    }else if(i===2){
      const foe=nearest(p,living,10)
      if(!foe)return notice('No enemies in range')
      a.yaw=toward(a,foe)
      a.x=foe.x-Math.sin(a.yaw)
      a.z=foe.z-Math.cos(a.yaw)
      a.attack=.01
      a.cd=.64
      play('hammer')
      fx(a,0x55dfff,'wave',3.65)
      for(const f of living)if(dist(a,f)<3.75)harm(f,67+g.broken.size*5,true)
    }else if(i===3){
      play('nova')
      fx(p,0xb583ff,'wave',6)
      for(const f of living)if(dist(p,f)<6){
        harm(f,29)
        f.stun=f.boss?.55:2
        f.attack=0
      }
    }else if(i===4){
      p.dodge=.001
      if(dir)p.yaw=dir.yaw
      fx(p,0xffdfb2,'wave',1.8)
      play('dash')
    }else{
      if(p.hp===p.max)return notice('Health is full')
      if(!g.potions)return notice('Restock at a changing station')
      p.hp=Math.min(p.max,p.hp+65)
      g.potions--
      play('heal')
      fx(p,0x6effbd,'wave',2)
      float(p,'+65','cyan')
    }
    g.cool[i]=skills[i][4]*(i===4&&p.brief===0?.75:1)
  }

  function update(dt,dir,slashing){
    if(g.mode!=='play')return
    g.time+=dt
    if(g.won){
      g.won-=dt
      if(g.won<=0){g.mode='won';return}
    }
    const open=g.broken.size===3
    for(let i=0;i<g.cool.length;i++)g.cool[i]=Math.max(0,g.cool[i]-dt)
    p.ward=Math.max(0,p.ward-dt)
    p.hit=Math.max(0,p.hit-dt*3)
    for(const unit of [a,p]){
      if(unit.attack>0){
        unit.attack+=dt/(unit===p?.48:.57)
        if(unit.attack>=1)unit.attack=0
      }
      unit.moving=false
    }
    if(p.changing){
      change.elapsed+=dt
      g.progress=clamp(change.elapsed/change.duration)
      if(g.progress===1){
        p.changing=false
        p.wet=p.soiled=false
        p.fear=0
        p.brief=change.i
        p.hp=p.max
        p.ward=3
        g.potions=3
        checkpoint={x:p.x,z:p.z}
        play('chime')
        fx(p,0x5fffe6,'wave',3)
        notice('Fresh '+briefs[p.brief].name+'  ·  supplies restored')
      }
    }else if(p.dodge){
      p.dodge+=dt*3.38
      move(p,Math.sin(p.yaw)*dt*13,Math.cos(p.yaw)*dt*13,open)
      if(p.dodge>=1)p.dodge=0
    }else{
      const brief=briefs[p.brief]
      const speed=5.65*brief.speed*(1-brief.penalty*(Number(p.wet)+Number(p.soiled)))*(p.attack?.66:1)
      if(dir)cancel()
      if(targetFoe){
        if(dist(p,targetFoe)>2.38){
          p.repath=(p.repath||0)-dt
          p.moving=follow(p,targetFoe,dt*speed,open)
        }else slashing=true
      }else if(path.length||dir){
        const q=path[0]
        if(dir||dist(p,q)>.18){
          p.yaw=dir?dir.yaw:toward(p,q)
          const stride=dir?dt*speed:Math.min(dt*speed,dist(p,q))
          move(p,Math.sin(p.yaw)*stride,Math.cos(p.yaw)*stride,open)
          p.moving=true
        }else{
          path.shift()
          if(!path.length)g.target=null
        }
      }
      if(interacting){
        if(nearby()?.point===interacting)interact()
        else if(!path.length)interacting=null
      }
      if(slashing)use(0)
      if(p.moving&&(step-=dt)<=0){play('step');step=.29}
    }
    const live=[]
    let dread=0
    for(const f of g.foes){
      if(f.hp<=0){f.death=clamp(f.death+dt*1.45);continue}
      const d=dist(p,f)
      if(d>17&&!f.active)continue
      f.hit=clamp(f.hit-dt*4.2)
      f.cd-=dt
      f.stun-=dt
      f.repath=(f.repath||0)-dt
      f.moving=false
      if(!f.active&&d<(f.boss?10.9:6.85)){
        f.active=true
        fear(f.boss?26:14)
      }
      if(!f.active)continue
      if(d>15||dist(f,f.home)>14){
        f.active=false
        f.x=f.home.x; f.z=f.home.z
        f.attack=0
        continue
      }
      live.push(f)
      if(d<1.12&&d>.001){
        const separation=(1.12-d)*dt*7/d
        move(f,(f.x-p.x)*separation,(f.z-p.z)*separation,open)
      }
      if(d<7)dread+=f.boss?26:f.kind==='sentinel'?19:15
      if(f.stun>0)continue
      if(f.attack>0){
        f.attack+=dt/f.duration
        if(!f.struck&&f.attack>=.65){
          f.struck=true
          fx(f,0xfe4b28,'wave',f.radius)
          if(d<f.radius+.19)hurt(f,f.damage)
        }
        if(f.attack>=1)f.attack=0
      }else if(d>f.range){
        f.moving=follow(f,p,f.speed*dt,open)
      }else{
        f.yaw=toward(f,p)
        if(f.cd<=0&&!p.changing){
          f.attack=.01
          f.cd=f.interval
          f.struck=false
          f.radius=f.range+(f.boss?1.75:.51)
          fx(f,0xff3922,'danger',f.radius)
        }
      }
      for(const other of live){
        if(f===other)continue
        const dd=dist(f,other)
        if(dd<1.37&&dd>.0001){
          const offset=(1.37-dd)*dt*4/dd
          move(f,(f.x-other.x)*offset,(f.z-other.z)*offset,open)
        }
      }
    }
    if(dread>0)fear(Math.min(dread,38)*dt)
    else p.fear=clamp(p.fear-dt*7,0,100)
    if(!live.length)warding+=dt
    else warding=0
    if(warding>5&&p.hp>0)p.hp=Math.min(p.max,p.hp+dt*3)
    a.cd-=dt
    a.repath=(a.repath||0)-dt
    const attacker=nearest(a,live.filter(f=>dist(p,f)<9.3))
    a.changing=!!(p.changing&&change.assisted)
    if(attacker&&!a.changing){
      if(dist(a,attacker)>2.08){
        a.moving=follow(a,attacker,6.97*dt,open)
      }else if(a.cd<=0){
        a.attack=.01
        a.yaw=toward(a,attacker)
        a.cd=.82
        play('hammer')
        fx(a,0x60e5ff,'swipe',2.64)
        for(const f of live)if(dist(a,f)<2.78)harm(f,41+g.broken.size*4,true)
      }
    }else if(a.changing){
      if(dist(a,p)>1.42)a.moving=follow(a,p,9.5*dt,open)
      else a.yaw=toward(a,p)
    }else{
      const q={x:p.x-1.77,z:p.z+1.11}
      if(dist(a,p)>10){a.x=p.x;a.z=p.z;a.repath=0}
      if(!clear(q,open)){q.x=p.x+1.4;q.z=p.z-1}
      if(!clear(q,open)){q.x=p.x;q.z=p.z}
      if(dist(a,q)>.54)a.moving=follow(a,q,5.96*dt,open)
      else a.yaw=p.yaw+.23
    }
    g.boss=live.find(f=>f.boss)
    sound.mood(g.boss?'boss':live.length?'battle':'calm')
  }
  function respawn(){
    cancel()
    Object.assign(p,checkpoint,{hp:p.max,fear:0,wet:false,soiled:false,ward:3,dodge:0,hit:0,attack:0})
    Object.assign(a,{x:p.x,z:p.z,repath:0,attack:0,cd:0})
    move(a,-1.1,1.1,g.broken.size===3)
    p.repath=warding=0
    g.boss=null
    for(const f of g.foes)if(f.hp>0)Object.assign(f,f.home,{active:false,hp:f.max,attack:0,cd:0})
    g.potions=3
    g.cool.fill(0)
    g.mode='play'
    play('chime')
  }
  return Object.assign(g,{update,command,nearby,interact,startChange,equip,use,respawn,cancel})
}

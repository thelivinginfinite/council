export const rooms = [
  {x:0,z:0,name:'The Astral Nave',doors:[0,1,3]},
  {x:-26,z:0,name:'Chapel of Ash',doors:[1]},
  {x:26,z:0,name:'The Star Reliquary',doors:[3]},
  {x:0,z:-26,name:'The Choir Steps',doors:[0,2]},
  {x:0,z:-52,name:'Throne of the Eclipse',doors:[2]}
]
export const stations=[{x:-6.1,z:-1.95},{x:-20,z:5},{x:20,z:5},{x:6,z:-31},{x:-6,z:-46}]
export const seals=[{x:-30,z:-3},{x:30,z:-3},{x:-3,z:-29}]
export const treasures=[
  {x:-31.9,z:4.83,name:'Cinder heart',gift:'Gain 24 maximum health',lore:'They kept the last spark of Earth burning in a censer.'},
  {x:31.9,z:4.83,name:'Astral lens',gift:'Aldric deals 12 more damage per hit',lore:'Through this lens, Aldric can see a fault line in the stars.'},
  {x:-6,z:-21,name:'Choir bell',gift:'Holy ward lasts 2 seconds longer',lore:'The bell fell silent the night the Prelate swallowed the moon.'}
]
export const bridges=[{x:-13,z:0,w:10,d:7},{x:13,z:0,w:10,d:7},{x:0,z:-13,w:7,d:10},{x:0,z:-39,w:7,d:10}]
export const paths=[...rooms.map(r=>({...r,w:18,d:18})), ...bridges]
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(x,hi))
export const elevation=z=>.84*(clamp((-z-6)/3)+clamp((-z-32)/3))
export function region(p){
  return rooms.reduce((a,b)=>dist(a,p)<dist(b,p)?a:b)
}
export const obstacles=[...stations.map(p=>({...p,r:1})),...seals.map(p=>({...p,r:1}))]
for (const room of rooms) {
  for(const side of room.doors){
    for(const sign of [-1,1]){
      const a=side*Math.PI/2
      for(const [x,z,r] of [[3.81,-8.4,.86],[3.83,-5.94,.62]]){
        obstacles.push({x:room.x+Math.cos(a)*x*sign-Math.sin(a)*z,z:room.z+Math.sin(a)*x*sign+Math.cos(a)*z,r})
      }
    }
  }
}
export function walkable(x,z,open,r=.4){
  if(!open && z< -34.8) return false
  return paths.some(p=>Math.abs(p.x-x)<=p.w/2-r && Math.abs(p.z-z)<=p.d/2-r)
}
export function move(p,dx,dz,open,r=.4){
  let x=p.x+dx,z=p.z+dz
  for(const o of obstacles){
    const d=Math.hypot(x-o.x,z-o.z)
    if(d<o.r+r && d>.0001){
      x=o.x+(x-o.x)*(o.r+r)/d
      z=o.z+(z-o.z)*(o.r+r)/d
    }
  }
  if(walkable(x,p.z,open,r))p.x=x
  if(walkable(p.x,z,open,r))p.z=z
}

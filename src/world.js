import * as T from 'three'
import {rooms,bridges,seals,stations,elevation,clamp,dist,treasures} from './map.js'
import {makeStation,makeSeal} from './relics.js'

const TAU=Math.PI*2
let seed=41
const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
export function canvasMap(size,draw){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  draw(canvas.getContext('2d'),size)
  return new T.CanvasTexture(canvas)
}
export const glowMap=canvasMap(128,(c,s)=>{
  const g=c.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2)
  for(const [r,v] of [[0,1],[.11,.73],[.24,.42],[.5,.13],[.78,.03],[1,0]])g.addColorStop(r,'rgba(255,255,255,'+v+')')
  c.fillStyle=g
  c.fillRect(0,0,s,s)
})
export function flatGlow(parent,x,y,z,w,h,color,opacity=.6,additive=true){
  const mat=new T.MeshBasicMaterial({map:glowMap,color,opacity,transparent:true,depthWrite:false,blending:additive?T.AdditiveBlending:T.NormalBlending})
  const obj=new T.Mesh(new T.PlaneGeometry(w,h),mat)
  obj.rotation.x=-Math.PI/2
  obj.position.set(x,y,z)
  parent.add(obj)
  return obj
}
export function halo(parent,x,y,z,size,color,opacity){
  const s=new T.Sprite(new T.SpriteMaterial({map:glowMap,color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  s.position.set(x,y,z)
  s.scale.setScalar(size)
  parent.add(s)
  return s
}

export function buildWorld(scene){
  const texture=(file)=>{
    const map=new T.TextureLoader().load(file)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=8
    return map
  }
  const slate=texture('/slate.png'),inlay=texture('/inlay.png')
  const banner=canvasMap(512,(c,s)=>{
    c.fillStyle='#861427'
    c.fillRect(0,0,s,s)
    c.fillStyle='#d6aa5a'
    for(const x of [12,30,475,493])c.fillRect(x,0,5,s)
    c.translate(256,183)
    c.scale(1,.57)
    c.strokeStyle='#ffcc81'
    for(const r of [136,142,189]){
      c.beginPath()
      c.arc(0,0,r,0,TAU)
      c.lineWidth=3
      c.stroke()
    }
    for(let i=0;i<48;i++){
      c.fillRect(-2,144,4,i%4?13:39)
      c.rotate(TAU/48)
    }
    c.fillStyle='#ead3a1'
    for(let i=0;i<4;i++){
      c.beginPath()
      c.moveTo(20,13)
      c.lineTo(59,115)
      c.quadraticCurveTo(0,90,-59,115)
      c.lineTo(-20,13)
      c.fill()
      c.rotate(TAU/4)
    }
    for(let i=0;i<4000;i++){
      c.fillStyle='rgba(40,3,8,'+rnd()*.5+')'
      c.fillRect(rnd()*512-256,rnd()*900-330,rnd()*25,1)
    }
  })
  banner.colorSpace=T.SRGBColorSpace
  const pennant=new T.PlaneGeometry(1,1,28,16)
  const pos=pennant.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),f=.5-y
    pos.setZ(i,(Math.cos(16*x+f*2)*.056+Math.sin(35*x)*.027+f*.11)*(.45+f))
    pos.setY(i,y+Math.pow(f,6)*(.48*Math.abs(x)+rnd()*.07+(i%23===0?.13:0)))
  }
  pennant.computeVertexNormals()
  const materials={
    stone:new T.MeshStandardMaterial({map:slate,roughness:.91,bumpMap:slate,bumpScale:.12}),
    solid:new T.MeshStandardMaterial({roughness:.73}),
    metal:new T.MeshStandardMaterial({metalness:.53,roughness:.36}),
    ember:new T.MeshBasicMaterial(),
    cloth:new T.MeshStandardMaterial({map:banner,side:T.DoubleSide,roughness:1})
  }
  // Fade masonry in front of the party, preserving opaque depth and shadows.
  for(const mat of Object.values(materials)){
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 cameraSpace;\n'+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\ncameraSpace = mvPosition.xyz;')
      shader.fragmentShader='varying vec3 cameraSpace;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        float nearCamera=smoothstep(-32.6,-31.25,cameraSpace.z);
        float focus=length(cameraSpace.xy*vec2(.92,1.));
        float fade=nearCamera*(1.-smoothstep(2.15,4.5,focus));
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(fade>dither) discard;
      `)
    }
  }
  const box=new T.BoxGeometry()
  const oct=new T.CylinderGeometry(1,1,1,8)
  const cone=new T.CylinderGeometry(.01,1,1,7)
  const bowl=new T.CylinderGeometry(1,.53,1,10)
  const ball=new T.IcosahedronGeometry(1,0)
  const chip=new T.IcosahedronGeometry(1,0)
  const hoop=new T.TorusGeometry(1,.038,6,32)
  const chunks=[],fires=[],relics=[],shafts=[]
  const matrix=new T.Object3D()
  let batch,group,ox,oz,a,base
  const gold=0xbe8a46, brass=0x80522d, iron=0x34303a, marble=0xcad0d6
  function begin(x,z){
    group=new T.Group()
    scene.add(group)
    batch=new Map()
    ox=x;oz=z;a=0;base=elevation(z)
    chunks.push({x,z,group})
  }
  function loc(x,z){
    return [ox+Math.cos(a)*x-Math.sin(a)*z,oz+Math.sin(a)*x+Math.cos(a)*z]
  }
  function add(geo,mat,color,x,y,z,w,h,d,yaw=0,roll=0,pitch=0){
    const [px,pz]=loc(x,z)
    matrix.position.set(px,base+y,pz)
    matrix.rotation.set(pitch,-a+yaw,roll,'YXZ')
    matrix.scale.set(w,h,d)
    matrix.updateMatrix()
    const id=mat+geo.id
    if(!batch.has(id))batch.set(id,{mat,geo,items:[]})
    batch.get(id).items.push([matrix.matrix.clone(),new T.Color(color)])
  }
  function finish(){
    for(const {mat,geo,items} of batch.values()){
      const m=new T.InstancedMesh(geo,materials[mat],items.length)
      items.forEach(([mx,c],i)=>{m.setMatrixAt(i,mx);m.setColorAt(i,c)})
      m.castShadow=mat!=='ember'&&geo!==chip
      m.receiveShadow=mat!=='ember'
      group.add(m)
    }
  }
  function block(x,y,z,w,h,d,color=marble,yaw=0){add(box,'stone',color,x,y,z,w,h,d,yaw)}
  function trim(x,y,z,w,h,d,color=gold){add(box,'metal',color,x,y,z,w,h,d)}
  function pillar(x,y,z,h,scale=1,splinter=false){
    const r=.69*scale
    for(const [dy,b,w] of [[.12,.24,2.75],[.36,.25,2.4],[.56,.19,2.09]]){
      block(x,y+dy,z,r*w,b,r*w,0xb5b5ae)
    }
    add(oct,'stone',0xced0cb,x,y+h*.5,z,r,h,r)
    for(let i=0;i<8;i++){
      const k=i*TAU/8
      const d=r*.91
      add(oct,'stone',0xe2e2de,x+Math.sin(k)*d,y+h*.51,z+Math.cos(k)*d,r*.25,h*.91,r*.25)
    }
    for(const [dy,b,w] of [[.69,.13,1.28],[.8,.045,1.24],[h-.41,.12,1.21],[h-.19,.29,1.36]]){
      add(oct,'metal',dy===.8||dy===h-.41?gold:brass,x,y+dy,z,r*w,b,r*w)
    }
    if(!splinter)block(x,y+h+.08,z,r*2.9,.23,r*2.9)
    else for(let j=0;j<9;j++)add(chip,'stone',0xabb5b8,x+(rnd()-.5)*r*1.6,y+h,z+(rnd()-.5)*r*1.6,r*.52,.12+.29*rnd(),r*.46,rnd()*3)
  }
  function hanging(x,y,z,s=1){
    trim(x,y+.035,z,2.17*s,.058,.07)
    for(const k of [-1,1])add(ball,'metal',gold,x+k*1.11*s,y+.05,z,.11,.15,.11)
    add(pennant,'cloth',ox>20?0x529bef:oz< -40?0x9e4477:0xffffff,x,y-1.85*s,z,1.66*s,3.7*s,1.65*s)
  }
  function votives(x,z,y,n){
    const [px,pz]=loc(x,z)
    for(let i=0;i<n;i++){
      const h=.09+rnd()*.38,r=.034+rnd()*.04
      const cx=x+(rnd()-.5)*1.45,cz=z+(rnd()-.5)*.85
      add(oct,'solid',0xffdba0,cx,y+h/2,cz,r,h,r)
      add(ball,'ember',0xffedac,cx,y+h+.068,cz,.033,.081,.033)
    }
    flatGlow(group,px,base+y+.04,pz,2.8,2.8,0xff8117,.66)
    halo(group,px,base+y+.34,pz,2.2,0xff770d,.42)
  }
  function brazier(x,z,y,s=1){
    const [px,pz]=loc(x,z)
    add(oct,'stone',0x87838a,x,y+.41*s,z,.49*s,.82*s,.49*s)
    for(const [dy,b,r,c] of [[.11,.17,.66,brass],[.27,.065,.54,gold],[.81,.17,.53,brass],[1.12,.11,.57,gold],[1.22,.056,.61,brass]]){
      add(oct,'metal',c,x,y+dy*s,z,r*s,b*s,r*s)
    }
    add(bowl,'metal',iron,x,y+.99*s,z,.61*s,.39*s,.61*s)
    for(let i=0;i<10;i++){
      const k=TAU*i/10
      add(cone,'metal',0x4f3d2c,x+Math.sin(k)*.56*s,y+1.35*s,z+Math.cos(k)*.56*s,.079*s,.54*s,.079*s)
      add(oct,'metal',brass,x+Math.sin(k)*.47*s,y+.55*s,z+Math.cos(k)*.47*s,.053*s,.66*s,.053*s)
      add(ball,'metal',gold,x+Math.sin(k)*.62*s,y+1.16*s,z+Math.cos(k)*.62*s,.034*s,.073*s,.034*s)
    }
    add(oct,'ember',0xff800a,x,y+1.23*s,z,.53*s,.052*s,.53*s)
    const glow=halo(group,px,base+y+1.9*s,pz,4*s,0xff6d12,.79)
    flatGlow(group,px,base+y+.047,pz,3.4*s,3.4*s,0x060309,1,false)
    flatGlow(group,px,base+y+.036,pz,5.8*s,5.8*s,0xfa600f,.47)
    fires.push({x:px,y:base+y+1.64*s,z:pz,s,glow})
  }
  function crystal(x,z,y,h){
    const [px,pz]=loc(x,z)
    for(let j=0;j<7;j++){
      const s=j===0?1:.25+rnd()*.53
      const k=TAU*j/6
      const r=j===0?0:.43
      add(newShard,'solid',j%2?0x427da1:0x5bbbbc,x+r*Math.sin(k),y+h*.42*s,z+r*Math.cos(k),h*.19*s,h*s,h*.17*s,k,0,r)
    }
    halo(group,px+.32,base+y+h*.61,pz+.42,h*1.7,0x1ac6ff,.51)
    flatGlow(group,px,base+y+.037,pz,4.8,4.8,0x2aaecf,.55)
  }
  const newShard=new T.OctahedronGeometry(1)
  // Soft, irregular rays falling from the clerestory.
  const lightVeil=canvasMap(256,(ctx,size)=>{
    const pixels=ctx.createImageData(size,size)
    for(let i=0;i<pixels.data.length;i+=4){
      const x=((i/4)%size)/size,y=Math.floor(i/(4*size))/size
      const u=(x-.5)/(1.25-.55*y)+.5
      const rays=Math.max(0,Math.sin(u*23)+.34*Math.sin(u*89)+.12*Math.sin(u*357)+.65)
      const alpha=clamp(rays*.51)*Math.sin(y*3.14)**.8*Math.sin(Math.PI*x)**2
      pixels.data.set([255,255,255,Math.round(alpha*255)],i)
    }
    ctx.putImageData(pixels,0,0)
  })
  function lightShaft(x,z,w,h,color,alpha){
    const obj=new T.Sprite(new T.SpriteMaterial({map:lightVeil,color,opacity:alpha,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending,rotation:.51}))
    obj.position.set(ox+x,base+h*.38,oz+z)
    obj.scale.set(w,h,1)
    group.add(obj)
    shafts.push({alpha,obj})
  }
  // Graduated vaulted tracery. Broken sections leave the play route visible.
  function arch(x,y,z,r,layers=3){
    for(let j=0;j<layers;j++){
      const radius=r+j*.21
      for(const k of [-1,1])for(let i=0;i<10;i++){
        const u=(i+.5)*1.24/10
        const t=radius*1.5
        add(box,j===1?'metal':'stone',j===1?brass:marble,x+k*(Math.cos(u)*t-radius*.5),y+Math.sin(u)*t,z,.23,radius*.192,.62-j*.12,0,k*u)
      }
    }
  }
  function wall(x,z,r,y,windows){
    for(const k of [-1,1]){
      pillar(x+k*r,y,z,5,.86)
      add(cone,'metal',0x625442,x+k*r,y+6.3,z,.55,2.7,.55)
      add(ball,'metal',gold,x+k*r,y+7.6,z,.12,.27,.12)
    }
    arch(x,y+5,z,r)
    if(!windows)return
    for(let i=-2;i<=2;i++){
      const cx=x+r*.355*i
      const h=5+r*1.1-Math.abs(i)*.51
      trim(cx,y+h/2,z,.085,h,.2,iron)
      for(const k of [-1,1]){
        const l=2.05+rnd()*.52
        add(box,'ember',i%2?0x6bc6e9:0x4782aa,cx+k*.13,y+1.7+l/2,z-.1,.106,l,.06)
      }
    }
    for(let j=0;j<2;j++)add(hoop,'metal',gold,x,y+5.31,z+.37,.99-j*.15,.99-j*.15,1)
    for(let i=0;i<8;i++){
      const u=i*TAU/8
      add(hoop,'metal',gold,x+.6*Math.cos(u),y+5.31+.6*Math.sin(u),z+.4,.24,.24,1)
    }
    halo(group,loc(x,z)[0],base+y+5.3,loc(x,z)[1],3.7,0x49caff,.4)
  }
  function floor(x,z,y,w,d,diameter){
    const material=new T.MeshStandardMaterial({map:slate,roughness:.68,bumpMap:slate,bumpScale:.048,metalness:.09,vertexColors:true})
    const geometry=new T.PlaneGeometry(w,d,Math.round(w*5),Math.round(d*5))
    const attrib=geometry.attributes
    const colors=[]
    for(let i=0;i<attrib.position.count;i++){
      const px=attrib.position.getX(i),pz=-attrib.position.getY(i)
      const noise=.97+.17*Math.sin(px*1.73+pz)*Math.cos(pz*1.24)+.28*Math.sin(pz*.73-px*.32)+.1*rnd()
      const edge=Math.min(w/2-Math.abs(px),d/2-Math.abs(pz))
      const c=noise*(.52+.48*clamp(edge*.65))
      colors.push(c*.78,c*.94,c)
      attrib.uv.setXY(i,(px+w/2)*.103,1-(pz+d/2)*.103)
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    const mesh=new T.Mesh(geometry,material)
    mesh.rotation.x=-Math.PI/2
    mesh.position.set(x,y,z)
    mesh.receiveShadow=true
    group.add(mesh)
    if(!diameter)return
    const mosaic=new T.Mesh(new T.CircleGeometry(diameter*.5,96),new T.MeshStandardMaterial({map:inlay,bumpMap:inlay,bumpScale:.046,metalness:.18,roughness:.52,color:0xe1dcce}))
    mosaic.rotation.x=-Math.PI/2
    mosaic.position.set(x,y+.018,z)
    mosaic.receiveShadow=true
    group.add(mosaic)
    for(const [rad,thick,c] of [[.501,.026,0xae8251],[.509,.045,0x191d26],[.522,.024,0x98724c]]){
      const ring=new T.Mesh(new T.RingGeometry(diameter*rad,diameter*rad+thick,96),new T.MeshStandardMaterial({color:c,roughness:.42,metalness:.53}))
      ring.rotation.x=-Math.PI/2
      ring.position.set(x,y+.016,z)
      ring.receiveShadow=true
      group.add(ring)
    }
  }

  const gate=new T.Group()
  for(const [i,room] of rooms.entries()){
    begin(room.x,room.z)
    floor(ox,oz,base,18.2,18.2,i===0?9.1:i===4?11:6.8)
    const sky=[0x87cdff,0xff8c53,0x6bfaff,0xa07afe,0xff3260][i]
    lightShaft(-3.6,-1.4,6.1,14.2,sky,.15)
    lightShaft(3.3,-5.3,8.5,17,sky,.12)
    if(i>0){
      flatGlow(group,ox,base+.045,oz,18,18,sky,.155)
      halo(group,ox,base+2,oz-8.7,15,sky,.45)
    }
    block(0,-2.54,0,18.2,5,18.2)
    for(let side=0;side<4;side++){
      a=side*Math.PI*.5
      const door=room.doors.includes(side)
      const back=side===0||side===3
      const steps=(i===0||i===3)&&side===0
      const rise=steps?.84:0
      if(steps){
        for(let j=0;j<8;j++){
          const y=(j+1)*.105
          block(0,y-.102,-6.2-j*.381,7.12,.2,.4,0xc1c4c9)
          trim(0,y-.034,-5.99-j*.381,7.04,.024,.026,brass)
          for(const k of [-1,1]){
            trim(k*2.76,y+.003,-6.2-j*.381,.05,.01,.4)
            block(k*3.42,y+.04,-6.2-j*.381,.38,.28,.42,0x919393)
          }
        }
      }
      if(door){
        for(const k of [-1,1]){
          const tall=back && (side===0||k===1)
          const h=tall?(5.5+rnd()*2.3):1.06+rnd()*.68
          pillar(3.81*k,rise,-8.4,h,1.08,!tall)
          if(tall){
            hanging(3.82*k,rise+h-.19,-7.46,.96)
            for(const sign of [-1,1]){
              add(cone,'metal',brass,3.81*k+sign*.62,h+rise+1,-8.4,.23,1.85,.23)
            }
          }
          const [bx,bz]=loc(k*3.83,-5.94)
          if(stations.some(p=>Math.hypot(p.x-bx,p.z-bz)<2.45)||(i===0&&((side===3&&k>0)||(side===1&&k<0)))){
            block(k*3.83,.26,-5.94,1.04,.51,1.04)
            trim(k*3.83,.5,-5.94,1.05,.06,1.05,brass)
            votives(k*3.83,-5.94,.53,11)
          }else brazier(k*3.83,-5.94,0,1)
          votives(k*4.83,-5.95,0,8)
          for(let j=0;j<3;j++)trim(k*(3.47+j*.105),.014,-4.46,j===1?.046:.018,.006,1.98,brass)
        }
      }else if(back){
        wall(0,-9.3,2.5,-.37,true)
        for(const k of [-1,1]){
          hanging(k*4.8,5.6,-8.55,1.2)
          pillar(k*4.8,0,-9,5.7)
          brazier(k*2.45,-7.64,0)
        }
      }
      for(let j=-8;j<=8;j++){
        if(door&&Math.abs(j)<=4)continue
        const h=rnd()>.66?.68:.27
        block(j,-.04,-8.89,.98,h+.18,.65,0xa6a9ac)
        if(j%3===0){
          block(j,.36,-8.91,.88,.81,.88)
          trim(j,.74,-8.91,.91,.077,.91,brass)
          add(cone,'metal',brass,j,1.01,-8.91,.22,.59,.22)
        }
      }
      if(back){
        for(const sign of [-1,1]){
          pillar(sign*7.9,-2,-9.53,7+rnd()*6,1.5)
          if(side===0)wall(6.31*sign,-11.2,1.65,-.98,true)
        }
      }
      for(const k of [-1,1]){
        if(back){
          for(let j=0;j<12;j++){
            const x=k*(5.15+3.56*rnd())
            const y=.18+rnd()*.22
            block(x,y*.55,-7.88+rnd()*.81,.55+rnd()*.8,y*1.46,.54+rnd()*.43,0x959ca4,rnd()*1.7)
          }
        }
        if((k===1)!==back)crystal(k*7.45,-6.26,0,1.3+1.8*rnd())
        if(!door||!back)votives(k*5.5,-7.25,0,9)
        for(let j=0;j<105;j++){
          const z=-8.65+Math.pow(rnd(),1.6)*4.4
          const x=k*(door?4.64+4*rnd():8.6*rnd())
          if(Math.hypot(x,z)<4.9)continue
          const r=.026+Math.pow(rnd(),5)*.39*clamp((-z-5)/2)
          add(chip,'solid',[0x303237,0x524e4a,0x70655a,0x25252a,0x636365][j%5],x,.21*r,z,r,.5*r,.7*r,rnd()*3,rnd()*.63)
        }
      }
    }
    a=0
    if(i===1){
      // Ember chapel. Concentric rings of votives and burned brass standards.
      for(let j=0;j<8;j++){
        const t=TAU*j/8
        votives(6.58*Math.cos(t),6.58*Math.sin(t),0,13)
      }
      for(const k of [-1,1]){
        for(let j=0;j<7;j++){
          const h=1.7+Math.cos(j*.8)*.66
          add(oct,'metal',brass,k*7.9,h/2,j*.53-.78,.078,h,.078)
          add(cone,'metal',gold,k*7.9,h+.22,j*.53-.78,.146,.61,.146)
        }
      }
    }
    if(i===2){
      // A shattered observatory. Gold meridians hang in the air near the walls.
      for(let j=0;j<7;j++){
        const x=5.75*Math.sin(j*.56),z=-7.45*Math.cos(j*.56)
        if(j!==2)crystal(x,z,0,1.55+rnd()*2.35)
      }
      for(let j=0;j<6;j++){
        add(hoop,'metal',gold,3.35,3.48,-7.91,2.42-j*.21,2.42-j*.21,.6,j*.35,0,.3)
      }
      halo(group,ox+3.35,base+3.48,oz-7.91,5,sky,.67)
    }
    if(i===4){
      for(const k of [-1,1])for(let j=0;j<12;j++){
        const h=2.8+Math.cos(j*.57)*1.5
        const x=k*(.7+j*.54)
        add(oct,'metal',j%2?iron:brass,x,h/2,-7.86,.25,h,.25)
        add(cone,'metal',gold,x,h+.58,-7.86,.25,1.16,.25)
        add(oct,'ember',0xbe123d,x,h-.62,-7.86,.26,.083,.26)
      }
      add(ball,'solid',0x07020a,0,4.52,-7.78,2.34,2.34,.26)
      for(const r of [2.36,2.56,3.04])add(hoop,'ember',r<2.5?0xff613c:0xcb1934,0,4.52,-7.78,r,r,.52)
      halo(group,ox,base+4.5,oz-7.9,12,sky,.86)
    }
    // Broader slabs, tiny fragments, and gold flecks break up the open floor.
    for(let j=0;j<260;j++){
      const x=(rnd()-.5)*17,z=(rnd()-.5)*17,r=.012+rnd()**5*.08
      add(chip,'solid',j%5===0?0xb89360:0x26272a,x,elevation(room.z+z)-base+.016,z,r,r*.48,r*.72,rnd()*6)
    }
    finish()
  }
  for(const b of bridges){
    begin(b.x,b.z)
    floor(ox,oz,base,b.w,b.d)
    if(b.w>b.d)a=Math.PI/2
    block(0,-1.1,0,7,2.15,9.74)
    for(const k of [-1,1]){
      trim(k*2.82,.012,0,.051,.022,9.55)
      for(let j=-4;j<=4;j++){
        block(k*3.32,.073,j,.4,.21,.99)
        if(j%2===0)block(k*3.3,.26,j,.5,.53,.51)
        if(j%4===0)votives(k*3.12,j,0,6)
      }
      brazier(k*3.34,0,.48,.77)
      // Tall receding architecture suspended in blue haze across the chasm.
      if(k===-1||b.w>b.d)for(let j=-2;j<=2;j++){
        const h=15+rnd()*11
        pillar(k*(9+rnd()*4),-19,j*4.2,h,1.32)
      }
    }
    finish()
  }
  for(const x of [-40,-14,14,40]){
    begin(x,-24)
    for(let j=-1;j<=7;j++){
      const z=-j*4.55
      const h=15+rnd()*16
      pillar((rnd()-.5)*3.1,-22,z,h,1.98)
      add(cone,'stone',0x89888e,0,h-19,z,1.23,6,1.23)
      for(let i=0;i<12;i++)add(box,'ember',0xc2783e,-.5+i%4*.33,h-24-Math.floor(i/4)*2,z+1.4,.08,.71,.1)
    }
    finish()
  }

  const barrier=new T.Mesh(new T.PlaneGeometry(6.68,6),new T.ShaderMaterial({
    uniforms:{time:{value:0}},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float time;varying vec2 p;
      void main(){
        vec2 pos=p-.5;
        float r=length(pos);
        float angle=atan(pos.y,pos.x);
        float rings=(1.-smoothstep(.0,.013,abs(r-.305)))+.7*(1.-smoothstep(.0,.004,abs(r-.351)));
        float spokes=pow(abs(cos(8.*angle+time*.45)),22.)*(1.-smoothstep(0.,.04,abs(r-.31)));
        float column=sin(pos.x*71.+.48*sin(time*3.+pos.y*14.))*.5+.5;
        float beam=pow(column,8.)*(.24+.17*cos(pos.y*19.-time*3.+column));
        float core=1.-smoothstep(.01,.12,r);
        float glow=(rings+spokes+beam+core+.23)*smoothstep(0.,.18,1.-p.y);
        gl_FragColor=vec4(1.,.06+rings*.17+core*.3,.11,glow);
      }`
  }))
  barrier.position.set(0,4.47,-34.86)
  gate.add(barrier)
  halo(gate,0,2.22,-34.86,6,0xff1923,.48)
  scene.add(gate)
  for(const list of [stations,seals])list.forEach((p,i)=>{
    const station=list===stations
    const obj=station?makeStation():makeSeal()
    const y=elevation(p.z)
    obj.root.position.set(p.x,y,p.z)
    obj.root.rotation.y=station?.66:0
    scene.add(obj.root)
    const pool=flatGlow(scene,p.x,y+.05,p.z,5,5,station?0x12e9db:0xff5312,.61)
    relics.push({...p,obj,i,station,pool})
  })

  const caches=treasures.map(t=>{
    const root=new T.Group()
    root.position.set(t.x,elevation(t.z)+.09,t.z)
    const crystal=new T.Mesh(new T.OctahedronGeometry(.29),new T.MeshStandardMaterial({color:0xc2b0fa,emissive:0x7d28a9,flatShading:true}))
    crystal.scale.y=1.96
    const haloRing=new T.Mesh(hoop, new T.MeshStandardMaterial({color:0xffdc98,emissive:0x936b2f}))
    haloRing.scale.set(.53,.53,.4)
    haloRing.rotation.y=.56
    const plume=new T.Mesh(new T.CylinderGeometry(.015,.067,3.8,6),new T.MeshBasicMaterial({color:0xcdaeef,transparent:true,opacity:.45,depthWrite:false,blending:T.AdditiveBlending}))
    plume.position.y=1.9
    root.add(crystal,haloRing,plume)
    flatGlow(root,0,0,0,3,3,0xad73fa,.9)
    halo(root,0,.9,.14,2.8,0xbb7cff,.74)
    scene.add(root)
    return {t,root,crystal,haloRing}
  })
  const lights=Array.from({length:5},()=>{
    const light=new T.PointLight(0xff8323,9,6,2)
    scene.add(light)
    return light
  })
  const sparks=new T.BufferGeometry(),coords=[],meta=[]
  for(const fire of fires){
    for(let j=0;j<60;j++){
      coords.push(fire.x,fire.y-.4*fire.s,fire.z)
      meta.push(rnd(),rnd(),rnd(),fire.s*(j<40?1:-1))
    }
  }
  for(let i=0;i<950;i++){
    coords.push((rnd()-.5)*34,rnd()*13-1,(rnd()-.5)*34)
    meta.push(rnd(),rnd(),rnd(),0)
  }
  sparks.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  sparks.setAttribute('param',new T.Float32BufferAttribute(meta,4))
  const emberMat=new T.ShaderMaterial({
    uniforms:{time:{value:0},pixel:{value:1},center:{value:new T.Vector3()}},
    vertexShader:`
      uniform float time,pixel;
      uniform vec3 center;
      attribute vec4 param;
      varying vec4 tint;
      void main(){
        vec3 p=position;
        float s=abs(param.w);
        if(s>0.){
          float spark=step(param.w,0.);
          float age=fract(time*(1.05+param.z*.45)*(1.-.73*spark)+param.x);
          float rad=(.13+param.y*.35)*(1.05-age*.74+spark*1.2);
          float a=param.z*41.+age;
          p+=vec3(cos(a)*rad+.18*sin(age*4.+time*5.+p.x)*age+age*age*spark, age*(1.45-param.y*.7+spark*2.6),sin(a)*rad)*s;
          tint=vec4(mix(vec3(1.,.92,.29),vec3(1.,.12,.005),sqrt(age)),(1.-age)*1.3);
          gl_PointSize=pixel*s*mix(.51*(1.-age)+.12,.054,spark);
        }else{
          p+=vec3(time*.38+sin(param.x*12.+time*.7),-time*(.35+param.x*.5),cos(param.y*18.+time*.6));
          p=mod(p-center+vec3(17.,3.,17.),vec3(34.,13.,34.))-vec3(17.,3.,17.)+center;
          tint=vec4(mix(vec3(.61,.81,1.),vec3(1.,.64,.22),step(.86,param.x)),(.39+.31*sin(param.z*91.+time*1.8))*smoothstep(.0,2.,p.y));
          gl_PointSize=pixel*(.036+.088*param.z);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 uv=(gl_PointCoord-.5)*2.;
        float f=max(0.,1.-dot(uv,uv));
        gl_FragColor=vec4(tint.rgb,tint.a*f*f);
      }`,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  })
  const motes=new T.Points(sparks,emberMat)
  motes.frustumCulled=false
  scene.add(motes)
  return (time,player,broken,changing,pixel,found)=>{
    for(const {t,root,crystal,haloRing} of caches){
      root.visible=!found.has(t)&&dist(player,t)<20
      crystal.rotation.y=time*1.78
      haloRing.rotation.x=Math.sin(time*.82)*.78
      crystal.position.y=haloRing.position.y=.97+.11*Math.sin(time*2.7)
    }
    const u=emberMat.uniforms
    u.time.value=time
    u.pixel.value=pixel
    u.center.value.set(player.x,0,player.z)
    gate.visible=broken.size<3
    barrier.material.uniforms.time.value=time
    shafts.forEach(({obj,alpha},j)=>{obj.material.opacity=alpha*(1+.19*Math.sin(j*3+time*.71))})
    for(const chunk of chunks)chunk.group.visible=dist(player,chunk)<(chunk.z===-24?40:23)
    for(const r of relics){
      r.pool.visible=r.obj.root.visible=dist(player,r)<20
      if(!r.pool.visible)continue
      const brokenSeal=!r.station&&broken.has(r.i)
      r.obj.update(time,r.station?changing&&dist(player,r)<4:brokenSeal)
      r.pool.material.color.set(r.station||brokenSeal?0x17cabc:0xff4816)
    }
    const flicker=f=>1+.085*Math.sin(f.x*1.6+time*11)+.05*Math.sin(f.z*2.5+time*16)
    for(const f of fires)f.glow.scale.setScalar(f.s*4.1*flicker(f))
    const nearest=fires.slice().sort((a,b)=>dist(player,a)-dist(player,b))
    lights.forEach((l,i)=>{
      const f=nearest[i]
      l.position.set(f.x,f.y+.36,f.z)
      l.intensity=26*f.s*flicker(f)*clamp((14-dist(player,f))*.38)
    })
  }
}

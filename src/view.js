import * as T from 'three'
import {buildWorld,flatGlow,halo} from './world.js'
import {makeKnight} from './knights.js'
import {makeFiend} from './fiends.js'
import {elevation,dist,clamp} from './map.js'

export const angle=.57, sin=Math.sin(angle), cos=Math.cos(angle)
const rotation=new T.Vector3(sin,.82,cos).normalize()
const normal=new T.Vector3(0,1,0)
const up=new T.Vector3()
export function createView(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-12,12,7,-7,.5,96)
  const focus=new T.Vector3(0,.8,0)
  const hemi=new T.HemisphereLight(0xa7cbff,0x5c5776,1.32)
  const moon=new T.DirectionalLight(0x9acaff,2.13)
  moon.castShadow=true
  moon.shadow.mapSize.set(2048,2048)
  Object.assign(moon.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:75})
  moon.shadow.normalBias=.028
  moon.shadow.bias=-.00024
  const fill=new T.DirectionalLight(0xffe6c4,.87)
  fill.position.set(2,5,6)
  const key=new T.PointLight(0xffeed1,6,4,2)
  scene.add(hemi,moon,moon.target,fill,key)
  scene.fog=new T.Fog(0x304e71,34,51)
  scene.background=new T.Color(0x15243b)
  const updateWorld=buildWorld(scene)
  const ambience=[
    [0xa7cbff,0x9acaff,0x304e71], [0xffba8c,0xff9263,0x702f32],
    [0x83fffc,0x69c6ff,0x146780], [0xb0a6ff,0xb9a5ff,0x40407e], [0xff86a1,0xff9875,0x761b41]
  ].map(row=>row.map(c=>new T.Color(c)))
  let span=14.4,zoom=1,shake=0,pixels=1
  function resize(){
    const aspect=innerWidth/innerHeight
    span=Math.max(14.4,14.8/aspect)*zoom
    const h=span/2,w=h*aspect
    const ratio=Math.min(devicePixelRatio,1.65,Math.sqrt(3100000/(innerWidth*innerHeight)))
    pixels=ratio*innerHeight/span
    renderer.setPixelRatio(ratio)
    renderer.setSize(innerWidth,innerHeight,false)
    Object.assign(camera,{left:-w,right:w,top:h,bottom:-h})
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize',resize)
  const effects=[]
  const models=new Map()
  const glow=new T.PointLight(0xffa135,0,6,2)
  scene.add(glow)
  function circle(radius,color,start=0,length=Math.PI*2,width=.04){
    const ring=new T.Mesh(new T.RingGeometry(radius-width,radius,80,1,start,length),new T.MeshBasicMaterial({color,blending:T.AdditiveBlending,transparent:true,depthWrite:false,side:T.DoubleSide}))
    ring.rotation.x=-Math.PI/2
    return ring
  }
  function actor(p){
    const model=p.kind?makeFiend(p.kind):makeKnight(!!p.squire)
    const size=p.kind==='prelate'?4:p.kind==='sentinel'?2.8:2.1
    flatGlow(model.root,0,.062,0,size,size,0x000007,.98,false)
    flatGlow(model.root,0,.054,0,size*1.45,size*1.45,0x000007,.67,false)
    if(!p.kind&&!p.squire){
      const ring=circle(.78,0xffd77c,0,Math.PI*2,.02)
      ring.material.opacity=.69
      ring.position.y=.071
      model.root.add(ring)
      const ward=new T.Mesh(new T.SphereGeometry(1.44,28,20),new T.ShaderMaterial({
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        vertexShader:'varying float f;void main(){f=pow(1.-abs((normalMatrix*normal).z),2.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying float f;void main(){gl_FragColor=vec4(1.,.73,.28,f*.82);}'
      }))
      ward.position.y=1.05
      model.ward=ward
      model.root.add(ward)
    }
    scene.add(model.root)
    models.set(p,model)
    return model
  }
  function sync(p,time,dt,player){
    let model=models.get(p)
    if(!model&&dist(p,player)>20)return
    model??=actor(p)
    const root=model.root
    root.visible=dist(p,player)<20&&!(p.death>=1)
    if(!root.visible)return
    root.position.set(p.x,elevation(p.z)+.047,p.z)
    const turn=p.yaw-root.rotation.y
    root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(p.attack?.93:1-Math.exp(-dt*16))
    if(model.ward)model.ward.visible=p.ward>0
    model.update(dt,{...p,time:time+(p.phase||0),fear:(p.fear||0)/100,dead:p.hp<=0})
  }
  const cursor=circle(.42,0xffd17e)
  cursor.visible=false
  scene.add(cursor)
  function fx(p,color,type='wave',radius=2){
    const root=new T.Group(),duration=type==='swipe'?.27:type==='hit'?.24:type==='danger'?.72:.61
    const danger=type==='danger',swipe=type==='swipe'
    root.position.set(p.x,elevation(p.z)+.105,p.z)
    root.rotation.y=p.yaw||0
    scene.add(root)
    if(swipe){
      for(let j=0;j<6;j++){
        const arc=circle(radius-j*.105,color,-2.86+j*.11,2.25-j*.12,j?.081:.051)
        arc.position.y=1+j*.018
        arc.rotation.y=.09
        root.add(arc)
      }
    }else if(danger){
      root.add(circle(radius,color,0,Math.PI*2,.054))
      const disc=circle(radius,color,0,Math.PI*2,radius)
      disc.material.opacity=.14
      root.add(disc)
    }else if(type!=='hit'){
      for(let i=0;i<3;i++){
        const ring=circle(radius*(1-i*.08),color,0,Math.PI*2,.067-i*.015)
        ring.position.y=.08+i*.04
        root.add(ring)
      }
      flatGlow(root,0,0,0,radius*2,radius*2,color,.69)
    }
    if(!danger){
      halo(root,0,.93,0,type==='hit'?2.4:3,color,.86)
      glow.position.copy(root.position)
      glow.position.y+=1.66
      glow.color.set(color)
      glow.intensity=18
      if(type==='hit')shake=.06
      const s=new T.BufferGeometry(),arr=[]
      for(let j=0;j<35;j++){
        const a=Math.random()*Math.PI*2,r=Math.random()*radius*.68
        arr.push(Math.sin(a)*r,Math.random()*2,Math.cos(a)*r)
      }
      s.setAttribute('position',new T.Float32BufferAttribute(arr,3))
      const burst=new T.Points(s,new T.PointsMaterial({color,size:.07,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
      root.add(burst)
    }
    effects.push({root,duration,age:0,swipe,danger})
  }
  function draw(game,time,dt){
    const {player,squire,foes,target,broken}=game
    const f=1-Math.exp(-dt*10)
    focus.lerp(up.set(player.x,elevation(player.z)+1.36,player.z),f)
    camera.position.copy(focus).addScaledVector(rotation,34)
    camera.lookAt(focus)
    camera.position.x+=Math.sin(time*138)*shake
    camera.position.z+=Math.cos(time*96)*shake
    camera.updateMatrixWorld()
    shake*=Math.exp(-dt*19)
    moon.target.position.copy(focus)
    moon.position.copy(focus).add(up.set(-11,19,-10))
    key.position.set(player.x+.84,elevation(player.z)+2.94,player.z+1.24)
    glow.intensity*=Math.exp(-dt*8)
    const zone=player.z< -39?4:player.z< -13?3:player.x>13?2:player.x< -13?1:0
    const colors=ambience[zone]
    const blend=1-Math.exp(-dt*2.12)
    hemi.color.lerp(colors[0],blend)
    moon.color.lerp(colors[1],blend)
    scene.fog.color.lerp(colors[2],blend)
    updateWorld(time,player,broken,player.changing,pixels,game.found)
    cursor.visible=!!target
    if(target)cursor.position.set(target.x,elevation(target.z)+.1,target.z)
    sync(player,time,dt,player)
    sync(squire,time,dt,player)
    for(const foe of foes)sync(foe,time,dt,player)
    for(let i=effects.length-1;i>=0;i--){
      const e=effects[i],root=e.root,t=clamp((e.age+=dt)/e.duration)
      if(t===1){
        scene.remove(root)
        for(const o of root.children){
          if(!o.isSprite)o.geometry.dispose()
          o.material.dispose()
        }
        effects.splice(i,1)
      }else{
        if(e.swipe)root.rotation.y+=dt*6
        else if(!e.danger)root.scale.setScalar(.15+.85*Math.sqrt(t))
        for(const o of root.children){
          o.userData.alpha??=o.material.opacity
          o.material.opacity=o.userData.alpha*(e.danger?.45+t*.55:1-t)
          if(o.isPoints)o.position.y=t*.68
        }
      }
    }
    renderer.render(scene,camera)
  }
  const ray=new T.Raycaster(),plane=new T.Plane(normal,0)
  function unproject(x,y){
    ray.setFromCamera({x:2*x/innerWidth-1,y:1-2*y/innerHeight},camera)
    const v=new T.Vector3()
    for(let i=0;i<3;i++){
      plane.constant=i===0?0:-elevation(v.z)
      ray.ray.intersectPlane(plane,v)
    }
    return {x:v.x,z:v.z}
  }
  function project(p,h=0){
    const v=up.set(p.x,elevation(p.z)+h,p.z).project(camera)
    return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2}
  }
  return {draw,project,unproject,fx,zoom(d){zoom=clamp(zoom+d,.64,1.42);resize()},
    snap(p){focus.set(p.x,elevation(p.z)+.88,p.z)},stats:renderer.info}
}

export function makeDoll(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  const model=makeKnight()
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1.47,-1.47,.1,20)
  camera.position.set(0,1.35,6)
  const sun=new T.DirectionalLight(0xffe5b6,2.27),rim=new T.DirectionalLight(0xb0e6ff,3.5)
  sun.position.set(-3,4,5)
  rim.position.set(2,4,-2)
  scene.add(model.root,new T.HemisphereLight(0xe1edff,0xe4caba,1.78),sun,rim)
  let w,h
  return (p,brief,yaw,time,dt)=>{
    if(w!==canvas.clientWidth||h!==canvas.clientHeight){
      w=canvas.clientWidth;h=canvas.clientHeight
      if(!w||!h)return
      renderer.setSize(w,h,false)
      camera.top=Math.max(1.47,1.12*h/w)
      camera.bottom=-camera.top
      camera.right=camera.top*w/h
      camera.left=-camera.right
      camera.updateProjectionMatrix()
    }
    model.root.rotation.y=yaw
    model.update(dt,{time,paperDoll:true,brief,wet:p.wet,soiled:p.soiled,fear:p.fear/100})
    renderer.render(scene,camera)
  }
}

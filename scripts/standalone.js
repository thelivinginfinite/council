// Package the Vite build as a single file that also runs from a file:// URL.
import {readFileSync,writeFileSync} from 'node:fs'
import {extname} from 'node:path'
const read=path=>readFileSync(path,'utf8')
const mime={'.png':'image/png','.woff':'font/woff','.woff2':'font/woff2'}
const embed=path=>'data:'+mime[extname(path)]+';base64,'+readFileSync('dist'+path).toString('base64')
const entry=read('dist/index.html')
const script=/<script type="module" crossorigin src="([^"]+)"><\/script>/
const link=/<link rel="stylesheet" crossorigin href="([^"]+)">/
const textures={atlas:embed('/atlas.png'),inlay:embed('/inlay.png'),slate:embed('/slate.png')}
const css=read('dist'+entry.match(link)[1]).replace(/url\(["']?(\/[^'")]+)["']?\)/g,(_,path)=>{
  if(path.endsWith('.png'))return 'var(--'+path.slice(1,-4)+')'
  return 'url('+embed(path)+')'
})
let js=read('dist'+entry.match(script)[1])
for(const name of ['slate','inlay']){
  const path=JSON.stringify('/'+name+'.png')
  if(!js.includes(path))throw new Error('Missing texture '+name)
  js=js.replaceAll(path,'embeddedImages.'+name)
}
// Blob URLs let CSS and Three share the same bytes, including on engines
// that limit the size of a CSS custom property.
js='const embeddedImages='+JSON.stringify(textures)+';\n'+`
for(const [name,encoded] of Object.entries(embeddedImages)){
  const binary=atob(encoded.slice(encoded.indexOf(',')+1))
  const bytes=new Uint8Array(binary.length)
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i)
  const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}))
  document.documentElement.style.setProperty('--'+name,'url('+url+')')
  embeddedImages[name]=url
}
`+js
const notices=['three','@fontsource/cinzel','@fontsource/eb-garamond']
  .map(name=>name+'\n'+read('node_modules/'+name+'/LICENSE')).join('\n\n')
const result=entry
  .replace(script,()=>'<script type="module">'+js.replaceAll('</script','<\\/script')+'</script>')
  .replace(link,()=>'<style>'+css+'</style>')
  .replace('</body>',()=>'<script type="text/plain" id="licenses">'+notices+'</script>\n</body>')
writeFileSync('dist/Vesperfall.html',result)
console.log('Created dist/Vesperfall.html · '+(result.length/1e6).toFixed(1)+' MB')

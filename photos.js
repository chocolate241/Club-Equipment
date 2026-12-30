const fs=require('node:fs/promises')
const path=require('node:path')
const sharp=require('sharp')
const bucket='lab-equipment'
const root=path.join(__dirname,'uploads')
const {url,key}=require('./config')
async function storage(route,body){
 const json=body&&!Buffer.isBuffer(body)
 const r=await fetch(url+'/storage/v1/'+route,{method:body?'POST':'GET',headers:{apikey:key,...(body?{'Content-Type':json?'application/json':'image/jpeg'}:{})},body:json?JSON.stringify(body):body,signal:AbortSignal.timeout(25000)})
 if(!r.ok)throw Object.assign(Error('Storage '+route.split('/')[0]+' '+r.status),{code:r.status})
 return route.startsWith('object/')&&!body?Buffer.from(await r.arrayBuffer()):r.json()
}
const route=name=>'object/'+bucket+'/'+name
const thumbnail=buf=>sharp(buf).resize(192,192,{fit:'inside',withoutEnlargement:true}).jpeg({quality:76}).toBuffer()
async function read(id,small=false){
 const name=id+(small?'.thumb':'')+'.jpg'
 const file=path.join(root,name)
 try{return await fs.readFile(file)}catch(e){if(e.code!=='ENOENT')throw e}
 let buf
 try{buf=await storage(route(name))}catch(e){if(!small)throw e;buf=await thumbnail(await read(id))}
 await fs.writeFile(file,buf,{flag:'wx'}).catch(()=>{})
 return buf
}
async function save(id,photo,verify=false){
 if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid photo id')
 const thumb=await thumbnail(photo)
 await Promise.all([[id+'.jpg',photo],[id+'.thumb.jpg',thumb]].map(async ([name,data])=>{
  if(verify){
   let found
   try{found=await storage(route(name))}catch(e){if(![400,404].includes(e.code))throw e}
   if(!found)await storage(route(name),data)
   const cloud=found||await storage(route(name))
   if(!data.equals(cloud))throw Error('Ảnh không trùng khớp')
  }else await storage(route(name),data)
  try{await fs.writeFile(path.join(root,name),data,{flag:'wx',flush:true})}
  catch(e){if(e.code!=='EEXIST'||!(await fs.readFile(path.join(root,name))).equals(data))throw e}
 }))
}
async function migrate(){
 let info
 try{info=await storage('bucket/'+bucket)}catch(e){
  if(![400,404].includes(e.code))throw e
  await storage('bucket',{id:bucket,name:bucket,public:false,allowed_mime_types:['image/jpeg']})
  info=await storage('bucket/'+bucket)
 }
 if(info.public!==false)throw Error('Bucket not private')
 const [row]=await require('./cloud').db('lab_inventory?id=eq.1')
 const items=(row?.payload.items||[]).filter(i=>i.photo)
 for(const i of items)await save(i.uuid,await read(i.uuid),true)
 console.log('Verified private photos and thumbnails:',items.length)
}
if(require.main===module)migrate().catch(e=>{console.error(e.message);process.exitCode=1})
module.exports={save,read}

const {DatabaseSync}=require('node:sqlite')
const {randomBytes,createHash,createHmac,scrypt,timingSafeEqual}=require('node:crypto')
const {check}=require('./inventory')
const cloud=require('./cloud')
const db=new DatabaseSync(require('node:path').join(__dirname,'data','sessions.sqlite'))
db.exec(`create table if not exists settings(k text primary key,v text);
create table if not exists sessions(token text primary key,uid text,gen integer,expires integer);
create table if not exists events(at integer, label text);`)
const run=(s,...p)=>db.prepare(s).run(...p)
const random=n=>randomBytes(n).toString('hex')
function setting(k,n){
 run('insert or ignore into settings values(?,?)',k,random(n))
 return db.prepare('select v from settings where k=?').get(k).v
}
const pepper=setting('pepper',32)
const hash=t=>createHash('sha256').update(t).digest('hex')
const accounts=new Map(), attempts=new Map()
async function init(){
 let start=0
 for(;;){
  const rows=await cloud.db('lab_members?order=id&limit=200&offset='+start)
  if(!rows.length)break
  for(const row of rows)accounts.set(row.id,row)
  start+=rows.length
 }
 await syncLog()
 run('delete from sessions where expires<=?',Date.now())
}
let uploading=false
async function syncLog(){
 if(uploading)return
 uploading=true
 try{
  const prefix=setting('logsource',12)
  for(;;){
   const batch=db.prepare("select rowid as seq,at,label from events where rowid>? order by rowid limit 100").all(Number(db.prepare("select v from settings where k='logcursor'").get()?.v||0))
   if(!batch.length)break
   await cloud.db('lab_member_history','POST',batch.map(({seq,at,label})=>({id:prefix+'-'+seq,at,label})))
   run("insert or replace into settings values('logcursor',?)",String(batch.at(-1).seq))
  }
 }catch(e){console.error('Nhật ký đang chờ đồng bộ:',e.message)}finally{uploading=false}
}
setInterval(syncLog,60000).unref()
function log(label){run('insert into events values(?,?)',Date.now(),label);return syncLog()}
function limit(key,max,ms){
 const now=Date.now(),a=(attempts.get(key)||[]).filter(t=>now-t<ms)
 check(a.length<max,'Quá nhiều lần thử. Vui lòng thử lại sau '+Math.ceil((a[0]+ms-now)/60000)+' phút.',429)
 a.push(now);attempts.set(key,a)
}
function allowAI(user){
 check(user.ai,'Quản lý đã tắt AI. Bạn vẫn có thể nhập tay.',403)
 limit('ai'+user.id,10,60000)
 limit('hour'+user.id,60,3600000)
}
function token(req){return hash(req.headers.cookie?.match(/(?:^|; )member=([a-f0-9]{64})(?:;|$)/)?.[1]||'')}
function current(req){
 const s=db.prepare('select * from sessions where token=? and expires>?').get(token(req),Date.now())
 const u=s&&accounts.get(s.uid)
 return u&&!u.blocked&&u.generation===s.gen?u:null
}
function logout(req,res){
 run('delete from sessions where token=?',token(req))
 res.setHeader('Set-Cookie','member=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0')
}
const label=u=>u.name+' · '+u.student
let hashing=0
async function digest(pin,salt=random(16)){
 check(typeof pin==='string'&&/^\d{4}$/.test(pin),'PIN phải gồm 4 chữ số.')
 check(hashing<2,'Đang xử lý đăng nhập, vui lòng thử lại.',429)
 hashing++
 try{
 const input=createHmac('sha256',pepper).update(pin).digest()
 const buf=await new Promise((ok,no)=>scrypt(input,salt,32,{N:131072,r:8,p:1,maxmem:180*1024*1024},(e,b)=>e?no(e):ok(b)))
 return salt+':'+buf.toString('hex')
 }finally{hashing--}
}
function studentId(b){
 const v=String(b.student||'').trim().toUpperCase()
 check(/^[A-Z0-9_-]{3,24}$/.test(v),'MSSV cần 3–24 ký tự chữ hoặc số.')
 return v
}
const find=student=>[...accounts.values()].find(u=>u.student===student)
let busy=false
async function manage(b){
 check(!busy,'Đang cập nhật tài khoản, vui lòng thử lại.',409)
 busy=true
 try{
 const u=accounts.get(b.id)
 const create=b.action==='create'
 check(create||u,'Không tìm thấy thành viên.')
 const path='lab_members'+(create?'':'?id=eq.'+u.id)
 if(b.action==='delete'){
  const rows=await cloud.db(path,'DELETE')
  check(rows.length,'Tài khoản đã thay đổi.')
  accounts.delete(u.id);run('delete from sessions where uid=?',u.id);await log('Xóa · '+label(u));return
 }
 const fields={}
 if(create||b.action==='edit'){
  fields.student=studentId(b)
  fields.name=String(b.name||'').trim()
  check(fields.name.length>=2&&fields.name.length<=80,'Họ tên cần 2–80 ký tự.')
  const existing=find(fields.student)
  check(!existing||(!create&&existing.id===u.id),'MSSV đã được sử dụng.')
  if(create||b.pin)fields.digest=await digest(b.pin)
 }else if(b.action==='block')fields.blocked=!u.blocked
 else if(b.action==='ai')fields.ai=!u.ai
 else check(b.action==='revoke','Thao tác không hợp lệ.')
 if(!create&&b.action!=='ai')fields.generation=u.generation+1
 const [row]=await cloud.db(path,create?'POST':'PATCH',fields)
 check(row,'Không tìm thấy thành viên.')
 accounts.set(row.id,row)
 if(fields.generation)run('delete from sessions where uid=?',row.id)
 const action={create:'Tạo',edit:b.pin?'Sửa và đặt lại PIN':'Sửa',block:row.blocked?'Chặn':'Mở khóa',ai:row.ai?'Bật AI':'Tắt AI',revoke:'Đăng xuất mọi thiết bị'}[b.action]
 await log(action+' · '+label(row))
 return row
 }finally{busy=false}
}
async function login(req,res,b){
 check(b && !b.register && !Object.hasOwn(b,'invite'),'Chỉ quản lý được cấp tài khoản.',403)
 limit('ip'+req.socket.remoteAddress,30,600000)
 const student=studentId(b)
 limit('pin'+student,5,600000)
 const u=find(student)
  const candidate=await digest(b.pin,u?.digest.split(':')[0])
  check(u&&accounts.get(u.id)===u&&!u.blocked&&timingSafeEqual(Buffer.from(candidate),Buffer.from(u.digest)),'MSSV hoặc PIN không đúng, hoặc tài khoản đã bị khóa.',401)

 attempts.delete('pin'+student)
 const t=random(32)
 logout(req,res)
 run('insert into sessions values(?,?,?,?)',hash(t),u.id,u.generation,Date.now()+2592000000)
 res.setHeader('Set-Cookie','member='+t+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000')
}
async function list(){
 const events=await cloud.db('lab_member_history?select=at,label&order=at.desc&limit=50').catch(()=>db.prepare('select * from events order by rowid desc limit 50').all())
 return {rows:[...accounts.values()].map(({id,name,student,blocked,ai})=>({id,name,student,blocked,ai})),events}
}
module.exports={init,manage,login,logout,current,list,allowAI,label}

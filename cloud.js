const {url,key}=require('./config')
const {check}=require('./inventory');
async function db(path,method='GET',body){
 const r=await fetch(url+'/rest/v1/'+path,{method,headers:{apikey:key,'Content-Type':'application/json',Prefer:path==='lab_member_history'?'resolution=ignore-duplicates,return=representation':'return=representation'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 check(r.ok,'Không thể kết nối kho Supabase ('+r.status+').',503);
 return r.json()
}
async function load(seed){
 const [row]=await db('lab_inventory?id=eq.1');
 if(row)return row.payload;
 check(seed,'Kho chưa khởi tạo.',503);
 await db('lab_inventory','POST',{id:1,revision:seed.revision,payload:seed,event:{kind:'import',actor:'Máy quản lý',title:seed.items.length+' hồ sơ từ JSON'}});
 return seed
}
async function save(payload,event){
 const rows=await db('lab_inventory?id=eq.1&revision=eq.'+(payload.revision-1),'PATCH',{payload,revision:payload.revision,event});
 check(rows.length,'Kho đã thay đổi. Hãy tải lại.',409)
}
function view(s,admin){
 if(admin)return s;
 return {revision:s.revision,shelves:s.shelves,loans:[],items:s.items.map(({id,name,qty,tags,brand,model,location,photo})=>({id,name,qty,tags,brand,model,location,photo,available:qty-s.loans.reduce((n,l)=>n+(l.item===id?l.qty:0),0)}))}
}
module.exports={load,save,view,db}

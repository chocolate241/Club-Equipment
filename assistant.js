const {check,apply}=require('./inventory')
const {randomUUID}=require('node:crypto')
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date())
const clean=x=>typeof x==='string'?x.trim():''
const norm=x=>clean(x).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim()
const code=i=>'LAB-'+String(i.id+1).padStart(3,'0')
const plans=new Map()
let processing=false
async function parse(text,key){
 check(key,'Chưa cấu hình DeepSeek.',503)
 check(!processing,'DeepSeek đang xử lý câu trước.',429)
 processing=true
 try{
 const prompt=`Bộ phân tích lệnh kho AI LAB. Hôm nay ${day()}. Chỉ trả 1 JSON {action,item,who,qty,shelf,due}. Bỏ trường không có. action: find (tra kho, số lượng, vị trí, thống kê), loans (ai mượn), overdue, move (chuyển kệ), set (đặt tổng), plus (tăng), minus (giảm), borrow (cho mượn), return (nhận trả), shelf (tạo kệ), help (khác). Câu hỏi chỉ dùng find/loans/overdue. item là tên hoặc mã LAB-xxx nguyên văn, không kèm số lượng, không thêm thông tin, bỏ nếu toàn kho. Với "nó", "cái đó" dùng @. who tên người mượn, shelf tên kệ giữ đúng chữ Tủ hay Kệ, qty số nguyên không âm, due YYYY-MM-DD. Không đoán số lượng, tên hay hạn. Chỉ một thao tác. Nhiều lệnh thì help.`
 const r=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'deepseek-flash',thinking:{type:'disabled'},response_format:{type:'json_object'},max_tokens:180,messages:[{role:'system',content:prompt},{role:'user',content:text}]}),signal:AbortSignal.timeout(20000),redirect:'error'})
 check(r.ok,'DeepSeek chưa sẵn sàng ('+r.status+'). Thử lại sau.',502)
 const data=await r.json()
 return JSON.parse(data.choices[0].message.content)
 }catch(e){if(e.status)throw e;check(false,'Không đọc được phản hồi DeepSeek. Thử lại nhé.',502)}
 finally{processing=false}
}
function plan(state,p,context){
 const {items,shelves,loans}=state
 const action=p?.action,who=clean(p?.who),shelf=clean(p?.shelf),term=clean(p?.item)
 const free=i=>i.qty-loans.reduce((n,l)=>n+(l.item===i.id?l.qty:0),0)
 const title=i=>code(i)+' · '+i.name
 const detail=i=>title(i)+' · '+i.location+' · Còn '+free(i)+'/'+i.qty
 const matches=shelves.filter(s=>norm(s)===norm(shelf))
 const target=matches.length===1?matches[0]:null
 const ref=term.match(/^lab[ -]*0*(\d+)$/i)
 const single=term==='@'?context:ref?Number(ref[1])-1:null
 const words=norm(term).split(' ')
 let found=items.filter(i=>{
  if(term==='@'||ref)return i.id===single
  if(!term)return true
  const fields=norm([i.name,i.brand,i.model,i.serial,...i.tags].join(' '))
  return !!norm(term)&&words.every(w=>fields.includes(w))
 })
 if(action==='find'&&shelf)found=found.filter(i=>i.location===target)
 const reply=(text,rows=[])=>({text,rows:rows.slice(0,30),focus:rows.length===1?rows[0].id:null})
 const choices=()=>reply(found.length?'Có nhiều kết quả. Chọn thiết bị rồi gửi lại lệnh.':'Không tìm thấy thiết bị. Thử dùng mã LAB hoặc tên ngắn hơn.',found.map(i=>({id:i.id,text:detail(i)})))
 if(action==='find'){
  if(!found.length)return choices()
  return reply(found.length+' hồ sơ · Còn '+found.reduce((n,i)=>n+free(i),0)+' / '+found.reduce((n,i)=>n+i.qty,0)+' thiết bị'+(found.length>30?' · Hiện 30 kết quả đầu':''),found.map(i=>({id:i.id,text:detail(i)})))
 }
 const records=loans.map((l,id)=>({l,id,i:items[l.item]})).filter(({i,l})=>l.qty&&found.includes(i)&&(!who||norm(l.who).includes(norm(who)))&&(action!=='overdue'||l.due&&l.due<day()))
 const loanRows=()=>records.map(({i,l})=>({id:i.id,text:l.who+' · '+title(i)+' × '+l.qty+' · '+(l.due||'Chưa hẹn')}))
 if(['loans','overdue'].includes(action))return reply(records.length+' phiếu '+(action==='loans'?'đang mượn':'quá hạn')+(records.length>30?' · Hiện 30 kết quả đầu':''),loanRows())
 let change,text
 const qty=p?.qty
 if(action==='shelf'){
  if(!shelf)return reply('Bạn muốn đặt tên kệ là gì?')
  change={kind:'shelf',shelf};text='Tạo kệ “'+shelf+'”'
 }else if(action==='return'){
  if(!who&&!term)return reply('Nhập tên người trả hoặc mã thiết bị.')
  if(records.length!==1)return reply(records.length?'Cần đúng một phiếu. Ghi rõ người trả và mã thiết bị.':'Không tìm thấy phiếu đang mượn.',loanRows())
  const {i,l,id}=records[0]
  change={kind:'return',record:id,item:i.id,qty:qty??l.qty}
  text='Nhận từ '+l.who+' · '+title(i)+' × '+change.qty+' · Cất ở '+i.location
 }else{
  if(!['move','plus','minus','set','borrow'].includes(action))return reply('Mình có thể tra kho, xem phiếu, tạo kệ, chuyển thiết bị, chỉnh số lượng và ghi mượn trả. Hãy gửi từng lệnh.')
  if(!term)return reply('Bạn muốn thao tác với thiết bị nào? Nhập tên hoặc mã LAB.')
  if(found.length!==1)return choices()
  const i=found[0]
  if(action==='borrow'){
   if(!who)return reply('Hãy ghi tên người mượn trong lệnh.')
   change={kind:'borrow',item:i.id,who,qty:qty??1,due:clean(p.due)}
   text='Cho '+who+' mượn '+title(i)+' × '+change.qty+' · '+(change.due?'Hạn '+change.due:'Chưa hẹn trả')
  }else{
   if(action==='move'&&!target)return reply('Chọn đúng tên kệ đích: '+shelves.join(', '))
   if(action!=='move'&&(!Number.isInteger(qty)||qty<0))return reply('Ghi rõ số lượng cần thay đổi.')
   const total=action==='plus'?i.qty+qty:action==='minus'?i.qty-qty:action==='set'?qty:i.qty
   change={kind:'edit',item:i.id,name:i.name,brand:i.brand,model:i.model,report:i.report,serial:i.serial,tags:i.tags.join(' '),qty:total,location:action==='move'?target:i.location}
   if(total===i.qty&&change.location===i.location)return reply('Thiết bị đã đúng như yêu cầu.')
   text=title(i)+' · '+(action==='move'?i.location+' → '+target:'Tổng '+i.qty+' → '+total+' · Đang mượn '+(i.qty-free(i)))
  }
 }
 apply(structuredClone(state),change,false)
 const ticket=randomUUID()
 for(const [k,v] of plans)if(v.until<Date.now())plans.delete(k)
 if(plans.size>=50)plans.delete(plans.keys().next().value)
 plans.set(ticket,{change:{...change,revision:state.revision},until:Date.now()+180000})
 return {text,ticket,focus:change.item}
}
function take(id){
 const entry=plans.get(id)
 plans.delete(id)
 check(entry&&entry.until>Date.now(),'Lệnh đã hết hạn. Gửi lại để kiểm tra kho.',409)
 return entry.change
}
async function ask(state,b,key){
 const text=clean(b?.text)
 check(text.length&&text.length<=400,'Nhập yêu cầu tối đa 400 ký tự.')
 const quick={'Tổng quan kho':'find','Đang mượn':'loans','Quá hạn':'overdue'}[text]
 const p=typeof quick==='string'?{action:quick}:await parse(text,key)
 if(p&&typeof p==='object'&&Number.isInteger(b.focus)&&state.items[b.focus]&&(!clean(p.item)||p.item==='@')&&(b.pinned||['plus','minus','set','move','borrow'].includes(p.action)))p.item='@'
 return plan(state,p,b.focus)
}
module.exports={plan,take,ask,parse}

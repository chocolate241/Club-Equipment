const fs = require('node:fs')
const path = require('node:path')
const dir = path.join(__dirname, 'data')
fs.mkdirSync(dir, {recursive:true})
function read(name, file) {
    const value = process.env[name] || (fs.existsSync(path.join(dir,file)) && fs.readFileSync(path.join(dir,file),'utf8'))
    if (!value || !value.trim()) throw Error('Thiếu '+name+' hoặc data/'+file)
    return value.trim()
}
const url = read('SUPABASE_URL','supabase-url.txt').replace(/\/+$/, '')
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw Error('SUPABASE_URL không hợp lệ.')
const key = read('SUPABASE_SECRET_KEY','supabase-key.txt')
module.exports = { url, key }

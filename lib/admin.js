const crypto=require('crypto');
const secret=()=>process.env.HAPP_SESSION_SECRET||'';
function safe(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function token(){const exp=Date.now()+8*60*60*1000,payload=Buffer.from(JSON.stringify({exp})).toString('base64url'),sig=crypto.createHmac('sha256',secret()).update(payload).digest('base64url');return `${payload}.${sig}`}
function authorized(req){try{const raw=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('happ_admin='))?.slice(11),[payload,sig]=decodeURIComponent(raw||'').split('.'),expected=crypto.createHmac('sha256',secret()).update(payload).digest('base64url');return safe(sig,expected)&&JSON.parse(Buffer.from(payload,'base64url')).exp>Date.now()}catch{return false}}
module.exports={safe,token,authorized};

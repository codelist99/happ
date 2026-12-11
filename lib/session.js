const crypto = require('crypto');
const secret = () => process.env.HAPP_SESSION_SECRET || '';
function sign(payload){const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');const signature=crypto.createHmac('sha256',secret()).update(encoded).digest('base64url');return `${encoded}.${signature}`}
function verify(token){try{const [encoded,signature]=String(token||'').split('.');const expected=crypto.createHmac('sha256',secret()).update(encoded).digest('base64url');if(!crypto.timingSafeEqual(Buffer.from(signature||''),Buffer.from(expected)))return null;const payload=JSON.parse(Buffer.from(encoded,'base64url').toString());return payload.exp>Date.now()?payload:null}catch{return null}}
function cookies(req){return Object.fromEntries(String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(Boolean).map(v=>{const index=v.indexOf('=');if(index<1)return null;return[decodeURIComponent(v.slice(0,index)),decodeURIComponent(v.slice(index+1))]}).filter(Boolean))}
module.exports={sign,verify,cookies};

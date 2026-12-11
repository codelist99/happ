const { defineConfig } = require('vite');
const { resolve } = require('path');
module.exports = defineConfig({build:{rollupOptions:{input:{home:resolve(__dirname,'index.html'),checkout:resolve(__dirname,'checkout.html'),oto:resolve(__dirname,'oto.html'),thankyou:resolve(__dirname,'thankyou.html'),admin:resolve(__dirname,'admin.html'),adminLogin:resolve(__dirname,'admin-login.html')}}}});

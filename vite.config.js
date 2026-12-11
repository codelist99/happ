const { defineConfig } = require('vite');
const { resolve } = require('path');
module.exports = defineConfig({build:{rollupOptions:{input:{home:resolve(__dirname,'index.html'),oto:resolve(__dirname,'oto.html'),thankyou:resolve(__dirname,'thankyou.html')}}}});

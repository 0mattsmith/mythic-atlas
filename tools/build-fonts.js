// Embeds OFL fonts (from @fontsource) as base64 so the app works from file:// with no server.
const fs=require('fs');const p=require('path');const d=p.join(__dirname,'..','assets','fonts');
const f=[['MedievalSharp','medievalsharp-latin-400-normal.woff2',400,'normal'],['IM Fell English','im-fell-english-latin-400-normal.woff2',400,'normal'],['IM Fell English','im-fell-english-latin-400-italic.woff2',400,'italic'],['Cinzel','cinzel-latin-400-normal.woff2',400,'normal'],['Cinzel','cinzel-latin-700-normal.woff2',700,'normal']];
let css='/* Fonts: MedievalSharp, IM Fell English, Cinzel - SIL Open Font License 1.1 */\n';
for(const [fam,file,w,s] of f){css+=`@font-face{font-family:'${fam}';font-style:${s};font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(p.join(d,file)).toString('base64')}) format('woff2');}\n`;}
fs.writeFileSync(p.join(__dirname,'..','css','fonts.css'),css);console.log('fonts.css',css.length);

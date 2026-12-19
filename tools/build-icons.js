// Generates js/icons.js from @iconify-json/game-icons (CC BY 3.0, game-icons.net)
const fs=require('fs');const path=require('path');
const src=process.argv[2];const out=process.argv[3];
const j=JSON.parse(fs.readFileSync(src,'utf8'));
const names=fs.readFileSync(path.join(__dirname,'icon-list.txt'),'utf8').split(/\s+/).filter(Boolean);
const res={};const miss=[];
for(const n of names){const ic=j.icons[n];if(!ic){miss.push(n);continue;}
  const ds=[...ic.body.matchAll(/ d="([^"]+)"/g)].map(m=>m[1]);
  if(!ds.length){miss.push(n+'(nopath)');continue;}
  if((ic.width||j.width||512)!==512||(ic.height||j.height||512)!==512) miss.push(n+'(size)');
  res[n]=ds;}
if(miss.length){console.error('MISSING',miss.join(' '));process.exit(1);}
fs.writeFileSync(out,'/* Icons from game-icons.net by Lorc, Delapouite and contributors - CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) */\nwindow.GAME_ICONS='+JSON.stringify(res)+';\n');
console.log('wrote',Object.keys(res).length,'icons',fs.statSync(out).size,'bytes');

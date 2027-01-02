'use strict';
// Pig Oink by qubodup, CC0. https://freesound.org/people/qubodup/sounds/442906/
// Fetch during the image build so no visitor has to contact the CDN.
const fs=require('node:fs/promises');
const file=__dirname+'/oink.mp3';
async function download(){
  const url='https://cdn.freesound.org/previews/442/442906_71257-lq.mp3';
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
  if(!response.ok)throw Error('Sound download failed: '+response.status);
  const bytes=Buffer.from(await response.arrayBuffer());
  const mp3=bytes.toString('ascii',0,3)==='ID3'||bytes[0]===255&&(bytes[1]&224)===224;
  if(!mp3||bytes.length<1500||bytes.length>100000)throw Error('Unexpected MP3 data');
  return bytes;
}
let audio;
function readOink(){
  // npm start can run directly from a checkout without a Docker build.
  return audio??=fs.readFile(file).catch(err=>{
    if(err.code==='ENOENT')return download();
    throw err;
  }).catch(err=>{audio=null;throw err;});
}
if(require.main===module)download().then(data=>fs.writeFile(file,data));
module.exports={readOink};

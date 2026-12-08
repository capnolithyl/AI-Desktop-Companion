import { readdir, open, rename, writeFile, unlink, lstat } from "node:fs/promises";
import { constants } from "node:fs";
import { join, basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

const MAX_BYTES=32*1024*1024, MAX_NFO=256*1024, MAX_ALBUMS=25000, MAX_DIRS=100000;
const audio=/\.(mp3|flac|ogg|opus|m4a|aac|wav|wma|ape|alac|aiff)$/i;
const hidden=name=>name.startsWith(".")||name.startsWith("@")||name==="#recycle";
const discFolder=name=>/^(?:cd|disc|disk)[ _.-]*\d+$/i.test(name);
const clean=(v,max=300)=>typeof v==="string"?v.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,max):"";
function decode(value){
  return clean(value.replace(/&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-f]{1,6});/gi,entity=>{
    const named={"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"};
    if(Object.hasOwn(named,entity))return named[entity];
    if(!entity.startsWith("&#"))return entity;
    const n=entity.startsWith("&#x")?parseInt(entity.slice(3,-1),16):Number(entity.slice(2,-1));
    return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):"";
  }));
}
function tag(xml,name){
  const match=xml.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+"\\s*>","i"));
  return match?decode(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]*>/g,"")):"";
}
export function parseAlbumNfo(xml){
  // Jellyfin album.nfo subset only; no general XML processing or entity expansion.
  if(typeof xml!=="string"||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<album(?:\s[^>]*)?>/i.test(xml))return null;
  xml=xml.replace(/<!--[\s\S]*?-->/g,"");
  const tracks=[];
  for(const match of xml.matchAll(/<track(?:\s[^>]*)?>([\s\S]*?)<\/track\s*>/gi)){
    if(tracks.length>=200)break;
    const title=tag(match[1],"title");if(!title)continue;
    const position=Number(tag(match[1],"position"));
    const duration=tag(match[1],"duration");
    tracks.push({title,position:Number.isInteger(position)&&position>0?position:null,duration:/^\d{1,3}:\d{2}(?::\d{2})?$/.test(duration)?duration:null});
  }
  const album=xml.replace(/<track(?:\s[^>]*)?>[\s\S]*?<\/track\s*>/gi,"").replace(/<actor(?:\s[^>]*)?>[\s\S]*?<\/actor\s*>/gi,"");
  const year=Number(tag(album,"year"));
  return {artist:tag(album,"albumartist")||tag(album,"artist"),title:tag(album,"title"),year:Number.isInteger(year)&&year>=1000&&year<=9999?year:null,genre:tag(album,"genre"),tracks};
}
async function readBounded(file,cap){
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>cap)throw Error("Invalid metadata file");
    const data=Buffer.alloc(stat.size+1);
    let offset=0;
    while(offset<data.length){
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset);
      if(!bytesRead)break;offset+=bytesRead;
    }
    if(offset>cap||offset!==stat.size)throw Error("Metadata file changed while reading");
    return data.subarray(0,offset).toString("utf8");
  }finally{await handle.close();}
}
export async function scanMusicLibrary(root){
  root=resolve(root);
  if(!(await lstat(root)).isDirectory())throw Error("Music root must be a directory");
  const albums=[];let visited=0,unreadableNfos=0,bytes=0;
  async function walk(dir,depth){
    if(++visited>MAX_DIRS)throw Error("Music directory limit exceeded");
    const entries=(await readdir(dir,{withFileTypes:true})).filter(e=>!hidden(e.name));
    const dirs=entries.filter(e=>e.isDirectory());
    const nfo=entries.find(e=>e.isFile()&&e.name.toLowerCase()==="album.nfo");
    const files=entries.filter(e=>e.isFile()&&audio.test(e.name));
    let discAudio=false;
    if(!nfo&&!files.length&&depth>=2){
      for(const d of dirs.filter(e=>discFolder(e.name))){
        const items=await readdir(join(dir,d.name),{withFileTypes:true});
        if(items.some(e=>e.isFile()&&audio.test(e.name))){discAudio=true;break;}
      }
    }
    const isAlbum=depth>=2&&(nfo||files.length||discAudio);
    if(isAlbum){
      let meta=null;
      if(nfo){try{meta=parseAlbumNfo(await readBounded(join(dir,nfo.name),MAX_NFO));if(!meta)unreadableNfos++;}catch{unreadableNfos++;}}
      const artist=meta?.artist||clean(basename(dirname(dir)));
      const title=meta?.title||clean(basename(dir));
      if(artist&&title){
        if(albums.length>=MAX_ALBUMS)throw Error("Music album limit exceeded");
        const entry={artist,title,year:meta?.year??null,genre:meta?.genre||null,tracks:meta?.tracks||[],source:meta?.artist&&meta?.title?"nfo":"folder"};
        bytes+=Buffer.byteLength(JSON.stringify(entry))+1;
        if(bytes>MAX_BYTES-1024)throw Error("Music catalog exceeds size limit");
        albums.push(entry);
      }
    }
    if(depth>=6)return;
    for(const d of dirs){if(isAlbum&&discFolder(d.name))continue;await walk(join(dir,d.name),depth+1);}
  }
  await walk(root,0);
  albums.sort((a,b)=>a.artist.localeCompare(b.artist)||a.title.localeCompare(b.title)||((a.year??0)-(b.year??0)));
  return {schema:"mikan-music-library",version:1,generatedAt:new Date().toISOString(),unreadableNfos,albums};
}
export async function writeMusicCatalog(root,file){
  const catalog=await scanMusicLibrary(root);
  const body=JSON.stringify(catalog);
  if(Buffer.byteLength(body)>MAX_BYTES)throw Error("Music catalog exceeds size limit");
  const temp=file+"."+randomUUID()+".tmp";
  try{await writeFile(temp,body,{mode:0o600,flag:"wx"});await rename(temp,file);}
  finally{await unlink(temp).catch(()=>{});}
  return {albums:catalog.albums.length,unreadableNfos:catalog.unreadableNfos};
}
function safeAlbum(a){
  if(!a||typeof a!=="object")return null;
  const artist=clean(a.artist),title=clean(a.title);
  if(!artist||!title)return null;
  return {artist,title,year:Number.isInteger(a.year)&&a.year>=1000&&a.year<=9999?a.year:null,genre:clean(a.genre)||null,source:a.source==="nfo"?"nfo":"folder",
    tracks:Array.isArray(a.tracks)?a.tracks.slice(0,200).filter(t=>t&&clean(t.title)).map(t=>({title:clean(t.title),position:Number.isInteger(t.position)&&t.position>0?t.position:null,duration:typeof t.duration==="string"&&/^\d{1,3}:\d{2}(?::\d{2})?$/.test(t.duration)?t.duration:null})):[]};
}
const fail=(status,message)=>Object.assign(new Error(message),{status});
export async function queryMusicCatalog(file,params){
  const q=params.get("q")||"",limitText=params.get("limit")??"50",offsetText=params.get("offset")??"0";
  const limit=Number(limitText),offset=Number(offsetText);
  if(q.length>200||!/^\d+$/.test(limitText)||!/^\d+$/.test(offsetText)||!Number.isSafeInteger(limit)||limit<1||limit>200||!Number.isSafeInteger(offset)||offset<0)throw fail(400,"Invalid music catalog query");
  let catalog;
  try{catalog=JSON.parse(await readBounded(file,MAX_BYTES));}
  catch(error){if(error.code==="ENOENT")throw fail(503,"Music catalog not generated yet");throw fail(503,"Music catalog unavailable");}
  if(catalog?.schema!=="mikan-music-library"||catalog.version!==1||!Array.isArray(catalog.albums)||catalog.albums.length>MAX_ALBUMS)throw fail(503,"Music catalog unavailable");
  const needle=q.trim().toLowerCase();
  const matches=catalog.albums.map(safeAlbum).filter(a=>a&&(!needle||[a.artist,a.title,a.genre,...a.tracks.map(t=>t.title)].some(value=>value?.toLowerCase().includes(needle))));
  const albums=matches.slice(offset,offset+limit);
  return {schema:catalog.schema,version:1,generatedAt:clean(catalog.generatedAt,40),unreadableNfos:Number.isSafeInteger(catalog.unreadableNfos)&&catalog.unreadableNfos>=0?catalog.unreadableNfos:0,total:matches.length,offset,limit,nextOffset:offset+albums.length<matches.length?offset+albums.length:null,albums};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [root,file]=process.argv.slice(2);
  if(!root||!file){console.error("Usage: node music-library.mjs MUSIC_ROOT OUTPUT_JSON");process.exitCode=1;}
  else try{console.log(JSON.stringify(await writeMusicCatalog(root,file)));}
  catch{console.error("Music catalog export failed; previous catalog preserved.");process.exitCode=1;}
}

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseAlbumNfo, writeMusicCatalog, queryMusicCatalog } from "../music-library.mjs";
import { makeServer } from "../server.mjs";
import { openStore } from "../storage.mjs";

test("music catalog retains only allowlisted album metadata, supports search and paging",async()=>{
  const root=await mkdtemp(join(tmpdir(),"mikan-music-"));
  try{
    const music=join(root,"music"),album=join(music,"S","Sons of Ember","Reign of Fire");
    await mkdir(album,{recursive:true});
    await writeFile(join(album,"album.nfo"),'<album><title>Reign of Fire (EP)</title><albumartist>Sons of Ember</albumartist><dateadded>2023-01-25</dateadded><art><poster>/private/path.jpg</poster></art><track><position>4</position><title>Wer Feuer S&#228;t</title><duration>04:58</duration></track></album>');
    const other=join(music,"A","Artist & Friends","Demo","CD 1");
    await mkdir(other,{recursive:true});await writeFile(join(other,"01.flac"),"audio data not to be read");
    await mkdir(join(music,"@eaDir"),{recursive:true});
    await symlink(album,join(music,"symlink"),"dir");
    const output=join(root,"catalog.json");
    assert.deepEqual(await writeMusicCatalog(music,output),{albums:2,unreadableNfos:0});
    const raw=await readFile(output,"utf8");
    assert.doesNotMatch(raw,/private\/path|audio data|dateadded|01\.flac|symlink/);
    const page=await queryMusicCatalog(output,new URLSearchParams("limit=1"));
    assert.equal(page.total,2);assert.equal(page.nextOffset,1);
    const second=await queryMusicCatalog(output,new URLSearchParams("limit=1&offset=1"));
    assert.equal(second.nextOffset,null);
    const found=await queryMusicCatalog(output,new URLSearchParams("q=wer%20feuer"));
    assert.equal(found.total,1);assert.equal(found.albums[0].year,null);
    assert.deepEqual(found.albums[0].tracks,[{title:"Wer Feuer Sät",position:4,duration:"04:58"}]);
    assert.equal(page.albums[0].artist,"Artist & Friends");assert.equal(page.albums[0].title,"Demo");
    assert.equal(page.albums[0].source,"folder");
    await assert.rejects(queryMusicCatalog(output,new URLSearchParams("limit=201")),e=>e.status===400);
    await assert.rejects(queryMusicCatalog(join(root,"missing"),new URLSearchParams()),e=>e.status===503);
    assert.equal(parseAlbumNfo('<!DOCTYPE album [<!ENTITY x SYSTEM "file:///etc/passwd">]><album><title>&x;</title></album>'),null);
  }finally{await rm(root,{recursive:true,force:true});}
});

test("NAS music API is authenticated, read-only and does not expose raw snapshot fields",async()=>{
  const root=await mkdtemp(join(tmpdir(),"mikan-music-api-"));
  const store=openStore(join(root,"db.sqlite3")),key="01234567890123456789012345678901",file=join(root,"catalog.json");
  const server=makeServer({store,key,musicCatalogFile:file,config:{provider:"nvidia",model:"test",key:"synthetic-test-key"}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/api/music-library",headers={Authorization:"Bearer "+key};
  try{
    assert.equal((await fetch(url)).status,401);
    assert.equal((await fetch(url,{headers})).status,503);
    await writeFile(file,JSON.stringify({schema:"mikan-music-library",version:1,generatedAt:"2026-12-07T00:00:00Z",albums:[{artist:"Mort",title:"Hydra",year:2006,source:"nfo",path:"/private/audio.flac",tracks:[]}]}));
    const res=await fetch(url+"?q=hydra",{headers});assert.equal(res.status,200);
    const data=await res.json();assert.equal(data.total,1);assert.equal(data.albums[0].artist,"Mort");assert.equal(Object.hasOwn(data.albums[0],"path"),false);
    assert.equal((await fetch(url+"?offset=-1",{headers})).status,400);
    assert.equal((await fetch(url,{method:"POST",headers})).status,405);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();await rm(root,{recursive:true,force:true});}
});

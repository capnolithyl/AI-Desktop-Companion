package dev.capnolithyl.mikan.launcher;

import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.LruCache;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

/** Read-only user-scoped Jellyfin client. Only runs on the cinema worker. */
final class CinemaClient {
    private static final String KEY="mikan.cinema.session.v1",BASE="cinemaBase",SECRET="cinemaSessionEncrypted";
    private static final int LIMIT=12,MAX_JSON=2*1024*1024,MAX_IMAGE=512*1024;
    private final SharedPreferences prefs;
    private final String device;
    private String base="",token="",user="",server="";
    private boolean loaded;
    private List<Library> libraries=Collections.emptyList();
    private long librariesAt;
    private final LruCache<String,Bitmap> posters=new LruCache<String,Bitmap>(6*1024*1024){
        @Override protected int sizeOf(String key,Bitmap value){return value.getAllocationByteCount();}
    };
    CinemaClient(SharedPreferences p){prefs=p;String id=p.getString("cinemaDevice","");if(!CinemaRules.id(id)){id=UUID.randomUUID().toString();p.edit().putString("cinemaDevice",id).apply();}device=id;}
    static final class Failure extends IOException {
        final int status;
        Failure(int code,String message){super(message);status=code;}
    }
    static final class Library {
        final String id,name;
        Library(String id,String name){this.id=id;this.name=name;}
    }
    static final class Item {
        final String id,name,detail,image;
        final int progress;
        final long left;
        Item(JSONObject j){
            id=j.optString("Id");String type=j.optString("Type"),series=CinemaRules.clean(j.optString("SeriesName")),title=CinemaRules.clean(j.optString("Name"));
            boolean episode="Episode".equals(type);name=episode&&!series.isEmpty()?series:title;
            String ep=episode&&j.has("IndexNumber")?"S"+j.optInt("ParentIndexNumber",1)+" · E"+j.optInt("IndexNumber"):"";
            detail=episode?(ep.isEmpty()?title:ep+" · "+title):j.optInt("ProductionYear",0)>0?j.optInt("ProductionYear")+" · "+type:type;
            String poster=j.optString("SeriesId");image=episode&&CinemaRules.id(poster)?poster:id;
            JSONObject data=j.optJSONObject("UserData");long runtime=j.optLong("RunTimeTicks",0),position=data==null?0:data.optLong("PlaybackPositionTicks",0);
            progress=CinemaRules.percent(position,runtime,data==null?0:data.optDouble("PlayedPercentage",0));left=position>0?CinemaRules.minutesLeft(position,runtime):-1;
        }
    }
    static final class Result {
        final int tab;
        final String library,server;
        final List<Library> libraries;
        final List<Item> items;
        final Map<String,Bitmap> art;
        final long at;
        Result(int tab,String library,String server,List<Library> libraries,List<Item> items,Map<String,Bitmap> art,long at){
            this.tab=tab;this.library=library;this.server=server;this.libraries=Collections.unmodifiableList(new ArrayList<>(libraries));this.items=Collections.unmodifiableList(new ArrayList<>(items));this.art=Collections.unmodifiableMap(new HashMap<>(art));this.at=at;
        }
    }
    private SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        java.security.Key old=ks.getKey(KEY,null);if(old instanceof SecretKey)return (SecretKey)old;
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return gen.generateKey();
    }
    private void load(){
        if(loaded)return;loaded=true;base=CinemaRules.base(prefs.getString(BASE,""));String value=prefs.getString(SECRET,"");
        if(base.isEmpty()||value.isEmpty())return;
        try{
            String[] fields=value.split(":",-1);if(fields.length!=2)throw new IOException();
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(fields[0],Base64.NO_WRAP)));c.updateAAD(base.getBytes(StandardCharsets.UTF_8));
            JSONObject json=new JSONObject(new String(c.doFinal(Base64.decode(fields[1],Base64.NO_WRAP)),StandardCharsets.UTF_8));
            token=json.getString("token");user=json.getString("user");server=json.optString("server");
            if(!CinemaRules.token(token)||!CinemaRules.id(user))throw new IOException();
        }catch(Exception e){forget();}
    }
    private void save() throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());c.updateAAD(base.getBytes(StandardCharsets.UTF_8));
        byte[] bytes=new JSONObject().put("token",token).put("user",user).put("server",server).toString().getBytes(StandardCharsets.UTF_8);
        String value=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(bytes),Base64.NO_WRAP);
        if(!prefs.edit().putString(BASE,base).putString(SECRET,value).commit())throw new IOException("Could not save secure session.");
    }
    private void forget(){token="";user="";server="";libraries=Collections.emptyList();librariesAt=0;posters.evictAll();prefs.edit().remove(SECRET).remove("cinemaLibrary").apply();}
    void connect(String address,String username,String password) throws Exception{
        load();String next=CinemaRules.base(address);
        if(next.isEmpty()||username.trim().isEmpty()||username.length()>128||password.length()>512)throw new Failure(400,"Enter an HTTPS server and username.");
        forget();base=next;prefs.edit().putString(BASE,base).apply();
        try{
            JSONObject json=new JSONObject(new String(request("POST","/Users/AuthenticateByName",new JSONObject().put("Username",username.trim()).put("Pw",password),MAX_JSON,false),StandardCharsets.UTF_8));
            token=json.optString("AccessToken");user=json.getJSONObject("User").optString("Id");server=json.optString("ServerId");
            if(!CinemaRules.token(token)||!CinemaRules.id(user))throw new Failure(401,"No usable Jellyfin user session returned.");
            save();
        }catch(Exception e){forget();throw e;}
    }
    void disconnect(){load();try{if(!token.isEmpty())request("POST","/Sessions/Logout",null,MAX_JSON,false);}catch(Exception ignored){}finally{forget();base="";prefs.edit().remove(BASE).apply();}}
    private void session() throws Failure{load();if(base.isEmpty()||token.isEmpty()||!CinemaRules.id(user))throw new Failure(401,"Connect Jellyfin first.");}
    private byte[] request(String method,String path,JSONObject body,int max,boolean image) throws Exception{
        if(base.isEmpty()||!path.startsWith("/"))throw new Failure(400,"Invalid server.");
        HttpsURLConnection c=(HttpsURLConnection)new URL(base+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(image?4000:8000);c.setUseCaches(false);c.setRequestMethod(method);
            String auth="MediaBrowser Client=\"Mikan Launcher\", Device=\"Android\", DeviceId=\""+device+"\", Version=\"1.3.0\"";
            if(!token.isEmpty())auth+=", Token=\""+token+"\"";
            c.setRequestProperty("Authorization",auth);c.setRequestProperty("Accept",image?"image/*":"application/json");
            if(body!=null){byte[] payload=body.toString().getBytes(StandardCharsets.UTF_8);c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setFixedLengthStreamingMode(payload.length);try(OutputStream out=c.getOutputStream()){out.write(payload);}}
            int status=c.getResponseCode();
            if(status==401){if(!token.isEmpty())forget();throw new Failure(401,method.equals("POST")&&path.equals("/Users/AuthenticateByName")?"Login rejected. Check your Jellyfin username and password.":"Session expired. Reconnect Jellyfin.");}
            if(status==403)throw new Failure(403,"This Jellyfin user is not allowed to access that content.");
            if(status>=300&&status<400)throw new Failure(status,"Server redirected the request. Use its final HTTPS base URL.");
            if(status<200||status>=300)throw new Failure(status,"Jellyfin returned HTTP "+status+".");
            if(status==204)return new byte[0];
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new Failure(413,"Jellyfin response exceeded widget limit.");out.write(buf,0,n);}return out.toByteArray();
            }
        }finally{c.disconnect();}
    }
    private JSONArray array(String modern,String legacy) throws Exception{
        byte[] bytes;
        try{bytes=request("GET",modern,null,MAX_JSON,false);}catch(Failure e){if(legacy==null||e.status!=404&&e.status!=405)throw e;bytes=request("GET",legacy,null,MAX_JSON,false);}
        Object value=new JSONTokener(new String(bytes,StandardCharsets.UTF_8)).nextValue();
        if(value instanceof JSONArray)return (JSONArray)value;
        if(value instanceof JSONObject)return ((JSONObject)value).getJSONArray("Items");
        throw new IOException("Unexpected Jellyfin response.");
    }
    private List<Library> views() throws Exception{
        long now=System.currentTimeMillis();if(CinemaRules.fresh(librariesAt,now))return libraries;
        JSONArray rows=array("/UserViews?userId="+user,"/Users/"+user+"/Views");List<Library> result=new ArrayList<>();
        for(int i=0;i<Math.min(100,rows.length());i++){JSONObject r=rows.getJSONObject(i);String id=r.optString("Id"),name=CinemaRules.clean(r.optString("Name")),kind=r.optString("CollectionType");if(CinemaRules.id(id)&&!name.isEmpty()&&!Arrays.asList("music","books","photos","playlists","livetv").contains(kind))result.add(new Library(id,name));}
        libraries=result;librariesAt=now;return result;
    }
    Result refresh(int tab,String library,int page) throws Exception{
        session();List<Library> all=views();
        if(!library.isEmpty()&&all.stream().noneMatch(l->l.id.equals(library)))throw new Failure(404,"Library unavailable. Select another library.");
        String parent=library.isEmpty()?"":"&parentId="+library,q="&limit="+LIMIT+"&enableUserData=true"+parent;
        JSONArray rows;
        switch(tab){
            case 0:rows=array("/UserItems/Resume?userId="+user+q+"&mediaTypes=Video","/Users/"+user+"/Items/Resume?"+q.substring(1)+"&mediaTypes=Video");break;
            case 1:rows=array("/Shows/NextUp?userId="+user+"&limit="+LIMIT+"&enableResumable=false"+parent,null);break;
            case 2:rows=array("/Items/Latest?userId="+user+q+"&groupItems=false&includeItemTypes=Movie,Episode","/Users/"+user+"/Items/Latest?"+q.substring(1)+"&groupItems=false&includeItemTypes=Movie,Episode");break;
            case 3:rows=array("/Items?userId="+user+q+"&recursive=true&includeItemTypes=Movie,Series,Episode&isFavorite=true&sortBy=SortName","/Users/"+user+"/Items?"+q.substring(1)+"&recursive=true&includeItemTypes=Movie,Series,Episode&isFavorite=true&sortBy=SortName");break;
            default:rows=array("/Items?userId="+user+"&limit=3&recursive=true&includeItemTypes=Movie,Episode&isPlayed=false&sortBy=Random"+parent,"/Users/"+user+"/Items?limit=3&recursive=true&includeItemTypes=Movie,Episode&isPlayed=false&sortBy=Random"+parent);
        }
        List<Item> items=new ArrayList<>();
        for(int i=0;i<Math.min(LIMIT,rows.length());i++){Item item=new Item(rows.getJSONObject(i));if(CinemaRules.id(item.id)&&!item.name.isEmpty())items.add(item);}
        return withArt(new Result(tab,library,server,all,items,Collections.emptyMap(),System.currentTimeMillis()),page);
    }
    Result withArt(Result r,int page) throws Exception{
        session();int p=CinemaRules.page(page,r.items.size());Map<String,Bitmap> images=new HashMap<>();
        for(int i=p*3;i<Math.min(r.items.size(),p*3+3);i++){
            Item item=r.items.get(i);Bitmap bitmap=posters.get(item.image);
            if(bitmap==null){
                try{
                    byte[] data=request("GET","/Items/"+item.image+"/Images/Primary?maxWidth=180&maxHeight=270&format=jpg",null,MAX_IMAGE,true);
                    BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(data,0,data.length,bounds);
                    if(bounds.outWidth>0&&bounds.outHeight>0&&bounds.outWidth<=1000&&bounds.outHeight<=1500){bitmap=BitmapFactory.decodeByteArray(data,0,data.length);if(bitmap!=null)posters.put(item.image,bitmap);}
                }catch(Failure e){if(e.status==401)throw e;}catch(Exception ignored){}
            }
            if(bitmap!=null)images.put(item.image,bitmap);
        }
        return new Result(r.tab,r.library,r.server,r.libraries,r.items,images,r.at);
    }
}

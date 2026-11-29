package dev.capnolithyl.mikan.launcher;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalDate;
import java.util.*;

/** Existing family PIN API; separate encrypted native session, no saved PIN or recipe import token. Worker-thread only. */
final class FeastClient {
    private static final String KEY="mikan.heroesfeast.session.v1",COOKIE="heroes_feast_session",ORIGIN="feastOrigin",TOKEN="feastSessionEncrypted";
    private static final int MAX=8*1024*1024;
    private final SharedPreferences prefs;
    private String origin="",cookie="",csrf="";
    private boolean loaded;
    FeastClient(SharedPreferences prefs){this.prefs=prefs;}
    static final class Failure extends IOException {
        final int status;
        Failure(int status,String message){super(message);this.status=status;}
    }
    static final class Recipe {
        final String id,name,kind;
        final int age;
        Recipe(String id,String name,String kind,int age){this.id=id;this.name=name;this.kind=kind;this.age=age;}
    }
    static final class Grocery {
        final String id,name,category;
        final int quantity;
        final boolean checked;
        Grocery(String id,String name,String category,int quantity,boolean checked){this.id=id;this.name=name;this.category=category;this.quantity=quantity;this.checked=checked;}
    }
    static final class Snapshot {
        final LocalDate week,today;
        final Map<String,Recipe> recipes;
        final Map<LocalDate,String> meals;
        final List<Grocery> groceries;
        final String tonight;
        final long received;
        Snapshot(LocalDate week,LocalDate today,Map<String,Recipe> recipes,Map<LocalDate,String> meals,List<Grocery> groceries,String tonight){
            this.week=week;this.today=today;this.recipes=Collections.unmodifiableMap(new LinkedHashMap<>(recipes));this.meals=Collections.unmodifiableMap(new HashMap<>(meals));this.groceries=Collections.unmodifiableList(new ArrayList<>(groceries));this.tonight=tonight;received=System.currentTimeMillis();
        }
        int remaining(){int n=0;for(Grocery g:groceries)if(!g.checked)n++;return n;}
        List<Recipe> collection(String kind,int age){List<Recipe> out=new ArrayList<>();for(Recipe r:recipes.values())if(kind.equals(r.kind)&&(!"baby".equals(kind)||FeastRules.ageMatches(r.age,age)))out.add(r);out.sort(Comparator.comparing(r->r.name,String.CASE_INSENSITIVE_ORDER));return out;}
    }
    private SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        java.security.Key existing=store.getKey(KEY,null);if(existing instanceof SecretKey)return (SecretKey)existing;
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private void load(){
        if(loaded)return;loaded=true;origin=FeastRules.origin(prefs.getString(ORIGIN,""));if(origin.isEmpty())return;
        String value=prefs.getString(TOKEN,"");
        if(value.isEmpty())return;
        try{
            String[] parts=value.split(":",-1);if(parts.length!=2)throw new IOException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
            cipher.updateAAD(origin.getBytes(StandardCharsets.UTF_8));
            cookie=new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
            if(!FeastRules.validSession(cookie))throw new IOException();
        }catch(Exception e){forgetToken();}
    }
    private void saveToken() throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());cipher.updateAAD(origin.getBytes(StandardCharsets.UTF_8));
        String value=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(cookie.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if(!prefs.edit().putString(ORIGIN,origin).putString(TOKEN,value).commit())throw new IOException("Could not save the secure session.");
    }
    private void forgetToken(){cookie="";csrf="";prefs.edit().remove(TOKEN).apply();}
    private void ensureSession() throws Exception {
        load();if(origin.isEmpty()||cookie.isEmpty())throw new Failure(401,"Connect Heroes' Feast first.");
        JSONObject session=request("GET","/session",null,false);
        if(!session.optBoolean("authenticated")||session.optString("csrf","").isEmpty()){forgetToken();throw new Failure(401,"Session expired. Please reconnect.");}
        csrf=session.getString("csrf");
    }
    void connect(String address,String pin) throws Exception {
        load();String next=FeastRules.origin(address);
        if(next.isEmpty()||pin.isEmpty()||pin.length()>128)throw new Failure(400,"Enter an HTTPS site address and family PIN.");
        forgetToken();origin=next;prefs.edit().putString(ORIGIN,origin).apply();
        try{
            JSONObject result=request("POST","/login",new JSONObject().put("pin",pin),true);
            csrf=result.optString("csrf","");
            if(!result.optBoolean("authenticated")||!FeastRules.validSession(cookie)||csrf.isEmpty())throw new Failure(401,"No authenticated session was returned.");
            saveToken();
        }catch(Exception e){forgetToken();throw e;}
    }
    void disconnect(){
        load();try{if(!cookie.isEmpty()){ensureSession();request("POST","/logout",new JSONObject(),false);}}catch(Exception ignored){}
        finally{forgetToken();origin="";prefs.edit().remove(ORIGIN).apply();}
    }
    private JSONObject request(String method,String path,JSONObject body,boolean login) throws Exception {
        if(origin.isEmpty()||!path.startsWith("/"))throw new Failure(400,"Invalid site address.");
        HttpsURLConnection c=(HttpsURLConnection)new URL(origin+"/api"+path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(6000);c.setReadTimeout(8000);c.setUseCaches(false);c.setRequestMethod(method);c.setRequestProperty("Accept","application/json");
            if(!cookie.isEmpty())c.setRequestProperty("Cookie",COOKIE+"="+cookie);
            if(!csrf.isEmpty()&&!method.equals("GET")&&!login)c.setRequestProperty("X-CSRF-Token",csrf);
            if(body!=null){byte[] payload=body.toString().getBytes(StandardCharsets.UTF_8);c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.setFixedLengthStreamingMode(payload.length);try(OutputStream out=c.getOutputStream()){out.write(payload);}}
            int status=c.getResponseCode();
            if(status>=300&&status<400)throw new Failure(status,"The site redirected this request. Check the HTTPS address.");
            if(status==401&&!login){forgetToken();throw new Failure(401,"Session expired. Please reconnect.");}
            if(status==429)throw new Failure(status,"Too many PIN attempts. Try again later.");
            if(status<200||status>=300)throw new Failure(status,login&&status==401?"Incorrect family PIN.":status==403?"Session token rejected. Refresh and try again.":"Heroes' Feast returned HTTP "+status+".");
            if(login){
                for(Map.Entry<String,List<String>> h:c.getHeaderFields().entrySet()){
                    if(h.getKey()==null||!h.getKey().equalsIgnoreCase("Set-Cookie"))continue;
                    for(String raw:h.getValue()){String pair=raw.split(";",2)[0].trim();if(pair.startsWith(COOKIE+"=")){String candidate=pair.substring(COOKIE.length()+1);if(FeastRules.validSession(candidate))cookie=candidate;}}
                }
            }
            try(InputStream in=c.getInputStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(bytes.size()+n>MAX)throw new Failure(413,"Kitchen response too large.");bytes.write(buf,0,n);}
                return new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
            }
        }finally{c.disconnect();}
    }
    private Map<LocalDate,String> plan(LocalDate week) throws Exception {
        JSONArray rows=request("GET","/meal-plan?from="+week+"&to="+week.plusDays(6),null,false).getJSONArray("plan");
        Map<LocalDate,String> result=new HashMap<>();for(int i=0;i<rows.length();i++){JSONObject r=rows.getJSONObject(i);LocalDate day=LocalDate.parse(r.getString("date"));String id=r.getString("recipeId");if(FeastRules.validId(id)&&!day.isBefore(week)&&!day.isAfter(week.plusDays(6)))result.put(day,id);}return result;
    }
    Snapshot refresh(LocalDate selected) throws Exception {
        ensureSession();LocalDate today=LocalDate.now(),week=FeastRules.monday(selected);
        JSONArray rs=request("GET","/recipes",null,false).getJSONArray("recipes");
        Map<String,Recipe> recipes=new LinkedHashMap<>();
        for(int i=0;i<rs.length();i++){
            JSONObject r=rs.getJSONObject(i);String id=r.optString("id"),name=FeastRules.cleanName(r.optString("name")),kind=r.optString("kind","meal");
            if(!FeastRules.validId(id)||name.isEmpty()||!Arrays.asList("meal","coffee","baby").contains(kind))continue;
            ArrayList<String> tags=new ArrayList<>();JSONArray ts=r.optJSONArray("tags");if(ts!=null)for(int j=0;j<ts.length();j++)tags.add(ts.optString(j,""));
            recipes.put(id,new Recipe(id,name,kind,FeastRules.age(tags)));
        }
        JSONArray cs=request("GET","/categories",null,false).getJSONArray("categories");Map<String,String> categories=new HashMap<>();
        for(int i=0;i<cs.length();i++){JSONObject cat=cs.getJSONObject(i);categories.put(cat.optString("id"),FeastRules.cleanName(cat.optString("name")));}
        JSONArray gs=request("GET","/groceries",null,false).getJSONArray("groceries");List<Grocery> groceries=new ArrayList<>();
        for(int i=0;i<gs.length();i++){JSONObject g=gs.getJSONObject(i);String id=g.optString("id"),name=FeastRules.cleanName(g.optString("name"));if(FeastRules.validId(id)&&!name.isEmpty())groceries.add(new Grocery(id,name,categories.getOrDefault(g.optString("categoryId"),"Uncategorized"),Math.max(1,g.optInt("quantity",1)),g.optBoolean("checked")));}
        groceries.sort(Comparator.comparing((Grocery g)->g.checked).thenComparing(g->g.category,String.CASE_INSENSITIVE_ORDER).thenComparing(g->g.name,String.CASE_INSENSITIVE_ORDER));
        Map<LocalDate,String> meals=plan(week);LocalDate current=FeastRules.monday(today);
        String todayId=(week.equals(current)?meals:plan(current)).get(today);Recipe dinner=recipes.get(todayId);
        return new Snapshot(week,today,recipes,meals,groceries,dinner==null?"":dinner.name);
    }
    Snapshot check(String id,boolean value,LocalDate week) throws Exception {
        if(!FeastRules.validId(id))throw new Failure(400,"Invalid grocery item.");
        ensureSession();request("PATCH","/groceries/"+id,new JSONObject().put("checked",value),false);
        return refresh(week);
    }
}

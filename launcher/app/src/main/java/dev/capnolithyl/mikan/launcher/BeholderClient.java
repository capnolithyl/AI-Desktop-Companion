package dev.capnolithyl.mikan.launcher;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

/** Only sends a scoped Beholder read-only credential, never the owner's NAS key. */
final class BeholderClient {
    enum Scope {
        STATS("mikan.beholder.stats.v1","beholderBase","beholderStatsEncrypted","mikan-beholder-stats-v1","/api/beholder/stats"),
        BRIEFING("mikan.briefing.remark.v1","briefingBase","briefingScopedEncrypted","mikan-briefing-remark-v1","/api/briefing/remark"),
        WORKSHOP("mikan.workshop.tasks.v1","workshopBase","workshopScopedEncrypted","mikan-workshop-tasks-v1","/api/workshop/tasks");
        final String key, base, secret, context, path;
        Scope(String key,String base,String secret,String context,String path){
            this.key=key;this.base=base;this.secret=secret;this.context=context;this.path=path;
        }
        boolean accepts(JSONObject data){
            if(data.optInt("schema")!=1)return false;
            switch(this){
                case STATS:return "kernel-and-data-filesystem".equals(data.optString("scope"));
                case BRIEFING:return data.has("refreshing");
                case WORKSHOP:return data.has("status")&&data.has("snapshot");
                default:return false;
            }
        }
    }
    private final SharedPreferences prefs;
    private final Scope scope;
    BeholderClient(SharedPreferences prefs){this(prefs,Scope.STATS);}
    BeholderClient(SharedPreferences prefs,Scope scope){this.prefs=prefs;this.scope=scope;}
    static final class Failure extends IOException{final int status;Failure(int status,String message){super(message);this.status=status;}}
    boolean connected(){return !CinemaRules.base(prefs.getString(scope.base,"")).isEmpty()&&prefs.contains(scope.secret);}
    String base(){return CinemaRules.base(prefs.getString(scope.base,""));}
    private SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        java.security.Key old=ks.getKey(scope.key,null);if(old instanceof SecretKey)return (SecretKey)old;
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(scope.key,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return gen.generateKey();
    }
    private String token(String base)throws Exception{
        String value=prefs.getString(scope.secret,"");
        try{
            String[] parts=value.split(":",-1);if(parts.length!=2)throw new IOException();
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));c.updateAAD(base.getBytes(StandardCharsets.UTF_8));
            String t=new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);if(!t.matches("[a-f0-9]{64}"))throw new IOException();return t;
        }catch(Exception e){disconnect();throw new Failure(401,"Reconnect Beholder.");}
    }
    JSONObject connect(String address,String ownerKey)throws Exception{
        String base=CinemaRules.base(address);
        if(base.isEmpty()||ownerKey.length()<32||ownerKey.length()>512)throw new Failure(400,"Enter the HTTPS Mikan NAS address and access key.");
        Mac h=Mac.getInstance("HmacSHA256");h.init(new SecretKeySpec(ownerKey.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        StringBuilder hex=new StringBuilder();for(byte b:h.doFinal(scope.context.getBytes(StandardCharsets.UTF_8)))hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        String scoped=hex.toString();JSONObject data=request(base,scoped);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());c.updateAAD(base.getBytes(StandardCharsets.UTF_8));
        String value=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(scoped.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if(!prefs.edit().putString(scope.base,base).putString(scope.secret,value).commit())throw new IOException("Could not save the scoped connection.");
        return data;
    }
    void disconnect(){prefs.edit().remove(scope.secret).remove(scope.base).apply();}
    JSONObject refresh()throws Exception{
        String base=base();if(!connected())throw new Failure(401,"Connect Beholder first.");
        try{return request(base,token(base));}catch(Failure e){if(e.status==401)disconnect();throw e;}
    }
    JSONObject remark(JSONObject context)throws Exception{
        if(scope!=Scope.BRIEFING||!connected())throw new Failure(401,"Connect Briefing first.");
        return request(base(),token(base()),context);
    }
    private JSONObject request(String base,String token)throws Exception{return request(base,token,null);}
    private JSONObject request(String base,String token,JSONObject context)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(base+scope.path).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(scope==Scope.WORKSHOP?13000:7000);c.setUseCaches(false);
            c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");
            if(context!=null){
                if(scope!=Scope.BRIEFING)throw new IOException("Invalid scope");
                c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                byte[] payload=context.toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(payload.length);try(OutputStream out=c.getOutputStream()){out.write(payload);}
            }
            int status=c.getResponseCode();
            if(status==401)throw new Failure(status,"Key rejected or NAS update required.");
            if(status==404)throw new Failure(status,"Update Mikan on Beholder first.");
            if(status<200||status>=300)throw new Failure(status,"Beholder returned HTTP "+status+".");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                int limit=scope==Scope.WORKSHOP?400*1024:32768;
                byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new Failure(413,"Response too large.");out.write(buf,0,n);}
                JSONObject result=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));if(!scope.accepts(result))throw new Failure(422,"Unsupported Beholder response.");return result;
            }
        }finally{c.disconnect();}
    }
}

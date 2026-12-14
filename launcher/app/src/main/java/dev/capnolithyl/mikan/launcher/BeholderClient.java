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
    private final String KEY,BASE,SECRET;private final boolean briefing;
    private final SharedPreferences prefs;
    BeholderClient(SharedPreferences prefs){this(prefs,false);}
    BeholderClient(SharedPreferences prefs,boolean briefing){this.prefs=prefs;this.briefing=briefing;KEY=briefing?"mikan.briefing.remark.v1":"mikan.beholder.stats.v1";BASE=briefing?"briefingBase":"beholderBase";SECRET=briefing?"briefingScopedEncrypted":"beholderStatsEncrypted";}
    static final class Failure extends IOException{final int status;Failure(int status,String message){super(message);this.status=status;}}
    boolean connected(){return !CinemaRules.base(prefs.getString(BASE,"")).isEmpty()&&prefs.contains(SECRET);}
    String base(){return CinemaRules.base(prefs.getString(BASE,""));}
    private SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        java.security.Key old=ks.getKey(KEY,null);if(old instanceof SecretKey)return (SecretKey)old;
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return gen.generateKey();
    }
    private String token(String base)throws Exception{
        String value=prefs.getString(SECRET,"");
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
        StringBuilder hex=new StringBuilder();for(byte b:h.doFinal((briefing?"mikan-briefing-remark-v1":"mikan-beholder-stats-v1").getBytes(StandardCharsets.UTF_8)))hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        String scoped=hex.toString();JSONObject data=request(base,scoped);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());c.updateAAD(base.getBytes(StandardCharsets.UTF_8));
        String value=Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(scoped.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if(!prefs.edit().putString(BASE,base).putString(SECRET,value).commit())throw new IOException("Could not save the scoped connection.");
        return data;
    }
    void disconnect(){prefs.edit().remove(SECRET).remove(BASE).apply();}
    JSONObject refresh()throws Exception{
        String base=base();if(!connected())throw new Failure(401,"Connect Beholder first.");
        try{return request(base,token(base));}catch(Failure e){if(e.status==401)disconnect();throw e;}
    }
    JSONObject remark(JSONObject context)throws Exception{
        if(!briefing||!connected())throw new Failure(401,"Connect Briefing first.");
        return request(base(),token(base()),context);
    }
    private JSONObject request(String base,String token)throws Exception{return request(base,token,null);}
    private JSONObject request(String base,String token,JSONObject context)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(base+(briefing?"/api/briefing/remark":"/api/beholder/stats")).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(7000);c.setUseCaches(false);
            c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept","application/json");
            if(context!=null){
                if(!briefing)throw new IOException("Invalid scope");
                c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
                byte[] payload=context.toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(payload.length);try(OutputStream out=c.getOutputStream()){out.write(payload);}
            }
            int status=c.getResponseCode();
            if(status==401)throw new Failure(status,"Key rejected or NAS update required.");
            if(status==404)throw new Failure(status,"Update Mikan on Beholder first.");
            if(status<200||status>=300)throw new Failure(status,"Beholder returned HTTP "+status+".");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(out.size()+n>32768)throw new Failure(413,"Invalid stats response.");out.write(buf,0,n);}
                JSONObject result=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));if(result.optInt("schema")!=1||(!briefing&&!"kernel-and-data-filesystem".equals(result.optString("scope")))||(briefing&&!result.has("refreshing")))throw new Failure(422,"Unsupported stats response.");return result;
            }
        }finally{c.disconnect();}
    }
}

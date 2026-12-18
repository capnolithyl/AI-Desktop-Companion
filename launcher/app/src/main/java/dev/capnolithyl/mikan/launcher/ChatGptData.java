package dev.capnolithyl.mikan.launcher;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.StatusBarNotification;
import org.json.*;
import java.util.*;

/** Device-only data. The launcher layout export intentionally excludes these preferences. */
final class ChatGptData {
    static final String PACKAGE="com.openai.chatgpt";
    static SharedPreferences store(Context c){return c.getSharedPreferences("chatgpt_widget_private",Context.MODE_PRIVATE);}
    static boolean enabled(Context c){return store(c).getBoolean("capture",false);}
    static JSONArray array(SharedPreferences p,String key){try{return new JSONArray(p.getString(key,"[]"));}catch(JSONException e){return new JSONArray();}}
    static void put(JSONObject o,String k,Object v){try{o.put(k,v);}catch(JSONException ignored){}}
    static boolean eligible(StatusBarNotification n){return n!=null&&PACKAGE.equals(n.getPackageName())&&n.getNotification()!=null&&!n.isOngoing()&&(n.getNotification().flags&Notification.FLAG_GROUP_SUMMARY)==0;}
    static String id(StatusBarNotification n){return n.getKey()+":"+n.getPostTime();}
    static synchronized void record(Context c,StatusBarNotification n){
        if(!eligible(n)||!enabled(c))return;
        SharedPreferences p=store(c);
        JSONArray old=array(p,"history"),next=new JSONArray();
        String id=id(n);JSONObject entry=new JSONObject();put(entry,"id",id);put(entry,"at",n.getPostTime());put(entry,"read",false);
        if(p.getBoolean("previews",false)&&n.getNotification().extras!=null){
            CharSequence title=n.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence body=n.getNotification().extras.getCharSequence(Notification.EXTRA_TEXT);
            put(entry,"title",ChatGptLinks.label(title==null?"":title.toString()));put(entry,"body",ChatGptLinks.label(body==null?"":body.toString()));
        }
        for(int i=0;i<old.length();i++){JSONObject item=old.optJSONObject(i);if(item!=null&&id.equals(item.optString("id"))){return;}}
        next.put(entry);
        for(int i=0;i<old.length()&&next.length()<40;i++){JSONObject item=old.optJSONObject(i);if(item!=null)next.put(item);}
        p.edit().putString("history",next.toString()).apply();
    }
    static synchronized void mark(SharedPreferences p,String id){
        JSONArray a=array(p,"history");for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o!=null&&(id==null||id.equals(o.optString("id"))))put(o,"read",true);}
        p.edit().putString("history",a.toString()).apply();
    }
    static synchronized void stripPreviews(SharedPreferences p){
        JSONArray a=array(p,"history");for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o!=null){o.remove("title");o.remove("body");}}
        p.edit().putBoolean("previews",false).putString("history",a.toString()).apply();
    }
    static int unread(SharedPreferences p){int count=0;JSONArray a=array(p,"history");for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o!=null&&!o.optBoolean("read"))count++;}return count;}
    static JSONObject link(String title,String input){
        String url=ChatGptLinks.canonical(input),label=ChatGptLinks.label(title);if(url.isEmpty()||label.isEmpty())return null;
        JSONObject o=new JSONObject();put(o,"title",label);put(o,"url",url);return o;
    }
    static boolean pin(SharedPreferences p,JSONObject item){
        JSONArray a=array(p,"pins"),next=new JSONArray();String url=item.optString("url");next.put(item);
        for(int i=0;i<a.length()&&next.length()<60;i++){JSONObject o=a.optJSONObject(i);if(o!=null&&!url.equals(o.optString("url")))next.put(o);}
        p.edit().putString("pins",next.toString()).apply();return true;
    }
    static void unpin(SharedPreferences p,String url){JSONArray a=array(p,"pins"),next=new JSONArray();for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o!=null&&!url.equals(o.optString("url")))next.put(o);}p.edit().putString("pins",next.toString()).apply();}
    static boolean pinned(SharedPreferences p,String url){JSONArray a=array(p,"pins");for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o!=null&&url.equals(o.optString("url")))return true;}return false;}
    static int importSnapshot(SharedPreferences p,String input)throws JSONException{
        if(input.length()>100000)throw new JSONException("Snapshot is too large");
        JSONObject root=new JSONObject(input);if(root.optInt("version")!=1||!"mikan-chatgpt-sidebar".equals(root.optString("schema")))throw new JSONException("Not a Mikan sidebar snapshot");
        JSONArray a=root.getJSONArray("links"),next=new JSONArray();Set<String> seen=new HashSet<>();
        for(int i=0;i<a.length()&&next.length()<100;i++){JSONObject x=a.optJSONObject(i);if(x==null)continue;JSONObject o=link(x.optString("title"),x.optString("url"));if(o!=null&&seen.add(o.optString("url")))next.put(o);}
        if(next.length()==0)throw new JSONException("No valid links found");
        p.edit().putString("snapshot",next.toString()).putLong("importedAt",System.currentTimeMillis()).apply();return next.length();
    }
    static List<JSONObject> links(SharedPreferences p,boolean projects){
        List<JSONObject> out=new ArrayList<>();Set<String> seen=new HashSet<>();
        for(String key:new String[]{"pins","snapshot"}){JSONArray a=array(p,key);for(int i=0;i<a.length();i++){JSONObject o=a.optJSONObject(i);if(o==null)continue;String url=ChatGptLinks.canonical(o.optString("url"));if(!url.isEmpty()&&ChatGptLinks.project(url)==projects&&seen.add(url))out.add(o);}}
        return out;
    }
}

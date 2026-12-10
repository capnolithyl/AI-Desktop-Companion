package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import java.util.UUID;

/** Local-only scene files; IDs follow logical page swaps, not spatial map cells. */
final class HouseScenes {
    static final int IMPORT_BASE=2100;
    private final Context context;
    private final SharedPreferences prefs;
    HouseScenes(Context context,SharedPreferences prefs){this.context=context.getApplicationContext();this.prefs=prefs;}
    static boolean isImport(int request){return request>=IMPORT_BASE&&request<IMPORT_BASE+HomePageMap.CAPACITY;}
    private String key(int page){return "houseScene:"+page;}
    private String id(int page){return prefs.getString(key(page),"");}
    private PortraitStore store(String id){return new PortraitStore(context,"house-"+id+".webp",new String[]{},2048);}
    boolean has(int page){return !id(page).isEmpty();}
    Drawable art(int page){String id=id(page);return id.isEmpty()?null:store(id).get();}
    synchronized boolean importArt(int page,Uri uri){
        if(page<0||page>=HomePageMap.CAPACITY)return false;
        String old=id(page),next=UUID.randomUUID().toString();PortraitStore target=store(next);
        if(!target.importImage(uri))return false;
        if(!prefs.edit().putString(key(page),next).commit()){target.reset();return false;}
        if(!old.isEmpty())store(old).reset();return true;
    }
    void remove(int page){String old=id(page);prefs.edit().remove(key(page)).apply();if(!old.isEmpty())store(old).reset();}
    private void assign(SharedPreferences.Editor e,int page,String value){if(value.isEmpty())e.remove(key(page));else e.putString(key(page),value);}
    void swap(int a,int b){String first=id(a),second=id(b);SharedPreferences.Editor e=prefs.edit();assign(e,a,second);assign(e,b,first);e.apply();}
    void removePage(int page,int count){
        String old=id(page);SharedPreferences.Editor e=prefs.edit();
        for(int i=page;i<count-1;i++)assign(e,i,id(i+1));e.remove(key(count-1));e.apply();
        if(!old.isEmpty())store(old).reset();
    }
}

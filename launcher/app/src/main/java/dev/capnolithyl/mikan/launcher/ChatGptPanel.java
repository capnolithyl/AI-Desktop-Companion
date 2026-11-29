package dev.capnolithyl.mikan.launcher;

import android.app.*;
import android.content.*;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Optional ChatGPT workspace with explicit local-only notification capture and saved links. */
final class ChatGptPanel {
    private static final int CREAM=0xffffe9d5,MUTED=0xffe1bda9,PEACH=0xffffbf88;
    private final Activity a;private final SharedPreferences p;private final Runnable requestAccess;
    private LinearLayout card;private int tab,page;private String previous="";
    ChatGptPanel(Activity a,Runnable access){this.a=a;this.p=ChatGptData.store(a);requestAccess=access;tab=Math.max(0,Math.min(2,p.getInt("tab",0)));}
    void detach(){card=null;previous="";}
    void tick(){if(card!=null){String now=signature();if(!now.equals(previous))render();}}
    private String signature(){return p.getString("history","[]")+"|"+p.getString("pins","[]")+"|"+p.getString("snapshot","[]")+"|"+p.getBoolean("capture",false)+"|"+p.getBoolean("previews",false)+"|"+LauncherNotifications.allowed(a)+"|"+LauncherNotifications.ready();}
    private int dp(float v){return Math.round(v*a.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout l=new LinearLayout(a);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout horizontal(){LinearLayout l=new LinearLayout(a);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String s,int size,int color,boolean bold){TextView t=new TextView(a);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setIncludeFontPadding(false);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private GradientDrawable surface(int color){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(12));return d;}
    private TextView button(String s,boolean selected,Runnable action){TextView t=text(s,13,selected?CREAM:PEACH,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(44));t.setPadding(dp(5),dp(4),dp(5),dp(4));t.setBackground(surface(selected?0xff654636:0xff382a29));t.setFocusable(true);t.setOnClickListener(v->action.run());return t;}
    private void weight(LinearLayout row,View v){LinearLayout.LayoutParams q=new LinearLayout.LayoutParams(0,-2,1);q.setMargins(dp(2),0,dp(2),0);row.addView(v,q);}
    private void gap(int n){card.addView(new View(a),new LinearLayout.LayoutParams(1,dp(n)));}
    View view(){card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));card.setBackground(MikanTheme.panel(a,22));render();return card;}
    private void select(int t){tab=t;page=0;p.edit().putInt("tab",t).apply();render();}
    private void launchApp(){
        try{Intent i=a.getPackageManager().getLaunchIntentForPackage(ChatGptData.PACKAGE);if(i!=null){a.startActivity(i);return;}}catch(RuntimeException ignored){}
        open(ChatGptLinks.HOME);
    }
    private void open(String url){
        if(!ChatGptLinks.HOME.equals(url)){url=ChatGptLinks.canonical(url);if(url.isEmpty())return;}
        try{Intent i=new Intent(Intent.ACTION_VIEW,Uri.parse(url));i.addCategory(Intent.CATEGORY_BROWSABLE);a.startActivity(i);}
        catch(RuntimeException e){Toast.makeText(a,"No app can open this ChatGPT link.",Toast.LENGTH_SHORT).show();}
    }
    private void row(String title,String sub,Runnable action,Runnable longAction){
        LinearLayout line=vertical();line.setPadding(dp(9),dp(5),dp(9),dp(5));line.setMinimumHeight(dp(52));line.setBackground(surface(0xff382b2b));
        TextView t=text(title,14,CREAM,true);t.setSingleLine(true);t.setEllipsize(TextUtils.TruncateAt.END);line.addView(t);
        TextView detail=text(sub,11,MUTED,false);detail.setMaxLines(2);detail.setEllipsize(TextUtils.TruncateAt.END);line.addView(detail);
        if(action!=null){line.setFocusable(true);line.setOnClickListener(v->action.run());}
        if(longAction!=null)line.setOnLongClickListener(v->{longAction.run();return true;});
        card.addView(line);gap(4);
    }
    private String date(long ms){return android.text.format.DateFormat.getMediumDateFormat(a).format(new Date(ms))+" "+android.text.format.DateFormat.getTimeFormat(a).format(new Date(ms));}
    private void render(){
        if(card==null)return;previous=signature();card.removeAllViews();LinearLayout head=horizontal(),words=vertical();words.addView(text("ChatGPT ♡",17,CREAM,true));
        int unread=ChatGptData.unread(p);words.addView(text(unread>0?unread+" unread in Mikan":"Your AI workspace",11,MUTED,false));
        head.addView(words,new LinearLayout.LayoutParams(0,-2,1));head.addView(button("Open",false,this::launchApp));head.addView(button("+ Chat",false,()->open(ChatGptLinks.HOME)));card.addView(head);gap(6);
        LinearLayout tabs=horizontal();weight(tabs,button("Projects",tab==0,()->select(0)));weight(tabs,button("Chats",tab==1,()->select(1)));weight(tabs,button("Alerts"+(unread>0?" "+unread:""),tab==2,()->select(2)));card.addView(tabs);gap(6);
        int total=0;
        if(tab==2){
            boolean access=LauncherNotifications.allowed(a),capture=p.getBoolean("capture",false);
            if(!capture||!access){
                row(!capture?"Notification history is off":"Notification access needed","Opt in to local ChatGPT-only alerts.",!capture?this::manage:requestAccess,null);
            }else{
                JSONArray history=ChatGptData.array(p,"history");total=history.length();page=Math.min(page,Math.max(0,(total-1)/3));
                if(total==0)row("No captured alerts yet",LauncherNotifications.ready()?"New ChatGPT alerts will appear here.":"Waiting for Android notification listener.",null,null);
                for(int i=page*3;i<Math.min(total,page*3+3);i++){JSONObject o=history.optJSONObject(i);if(o==null)continue;String id=o.optString("id"),title=o.optString("title",""),body=o.optString("body","");
                    row((o.optBoolean("read")?"":"● ")+(title.isEmpty()?"ChatGPT notification":title),date(o.optLong("at"))+(body.isEmpty()?"":" · "+body),()->{ChatGptData.mark(p,id);render();if(!LauncherNotifications.openChatGpt(id))launchApp();},null);
                }
            }
        }else{
            List<JSONObject> links=ChatGptData.links(p,tab==0);total=links.size();page=Math.min(page,Math.max(0,(total-1)/3));
            if(total==0)row(tab==0?"No projects saved":"No chats saved","Pin a link or import your browser sidebar.",this::manage,null);
            for(int i=page*3;i<Math.min(total,page*3+3);i++){JSONObject o=links.get(i);String url=o.optString("url");boolean pinned=ChatGptData.pinned(p,url);
                row((pinned?"★ ":"")+o.optString("title"),pinned?"Pinned · hold to manage":"Sidebar snapshot · hold to pin",()->open(url),()->new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle(o.optString("title")).setItems(new String[]{pinned?"Unpin":"Pin","Open"},(dialog,which)->{if(which==1)open(url);else{if(pinned)ChatGptData.unpin(p,url);else ChatGptData.pin(p,o);render();}}).show());
            }
            if(p.getLong("importedAt",0)>0)card.addView(text("Sidebar snapshot · "+date(p.getLong("importedAt",0)),10,MUTED,false));
        }
        LinearLayout footer=horizontal();int max=Math.max(0,(total-1)/3);if(max>0){weight(footer,button("‹",false,()->{if(page>0){page--;render();}}));TextView count=text((page+1)+"/"+(max+1),12,MUTED,false);count.setGravity(Gravity.CENTER);weight(footer,count);weight(footer,button("›",false,()->{if(page<max){page++;render();}}));}
        weight(footer,button("Manage",false,this::manage));card.addView(footer);
    }
    void manage(){
        String[] choices={"Pin project or chat link","Import sidebar snapshot","Manage pinned links","Clear imported snapshot",p.getBoolean("capture",false)?"Disable notification history":"Enable notification history",p.getBoolean("previews",false)?"Hide and erase notification previews":"Show notification previews","Mark all alerts read","Clear alert history","Android notification access"};
        new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("ChatGPT workspace").setItems(choices,(d,i)->{
            switch(i){
                case 0:pinDialog();break;
                case 1:importDialog();break;
                case 2:managePins();break;
                case 3:confirm("Clear imported links?",()->{p.edit().remove("snapshot").remove("importedAt").apply();page=0;render();});break;
                case 4:if(p.getBoolean("capture",false)){confirm("Disable capture and erase saved alerts?",()->{p.edit().putBoolean("capture",false).putBoolean("previews",false).remove("history").apply();render();});}else{
                    new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Enable ChatGPT alerts?").setMessage("Mikan stores up to 40 ChatGPT notification timestamps locally. Titles and text are off by default. No notification data is uploaded or included in layout backups. Android grants access to all app notifications; this history filters to ChatGPT only.").setNegativeButton("Cancel",null).setPositiveButton("Enable",(x,y)->{p.edit().putBoolean("capture",true).apply();if(!LauncherNotifications.allowed(a))requestAccess.run();else LauncherNotifications.captureChatGptActive();render();}).show();}break;
                case 5:if(p.getBoolean("previews",false)){ChatGptData.stripPreviews(p);render();}else if(!p.getBoolean("capture",false)){Toast.makeText(a,"Enable notification history first.",Toast.LENGTH_SHORT).show();}else new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Show private notification text?").setMessage("Future ChatGPT notification titles and snippets may be visible on the launcher home screen and stored on this phone. You can erase previews at any time.").setNegativeButton("Cancel",null).setPositiveButton("Show",(x,y)->{p.edit().putBoolean("previews",true).apply();render();}).show();break;
                case 6:ChatGptData.mark(p,null);render();break;
                case 7:confirm("Erase saved alert history?",()->{p.edit().remove("history").apply();page=0;render();});break;
                case 8:requestAccess.run();break;
            }
        }).show();
    }
    private void confirm(String title,Runnable run){new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle(title).setNegativeButton("Cancel",null).setPositiveButton("Confirm",(d,w)->run.run()).show();}
    private EditText field(String hint,int max){EditText e=new EditText(a);e.setHint(hint);e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)});return e;}
    private void pinDialog(){
        LinearLayout body=vertical();body.setPadding(dp(18),dp(6),dp(18),dp(6));EditText title=field("Name",180),url=field("https://chatgpt.com/…",512);title.setSingleLine(true);url.setSingleLine(true);url.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);body.addView(title);body.addView(url);
        AlertDialog d=new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Pin ChatGPT link").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Pin",null).create();
        d.setOnShowListener(x->d.getButton(-1).setOnClickListener(v->{JSONObject item=ChatGptData.link(title.getText().toString(),url.getText().toString());if(item==null){url.setError("Enter a name and an HTTPS ChatGPT project or conversation URL (not a public share).");return;}ChatGptData.pin(p,item);select(ChatGptLinks.project(item.optString("url"))?0:1);d.dismiss();}));d.show();
    }
    private void managePins(){
        JSONArray pins=ChatGptData.array(p,"pins");List<JSONObject> items=new ArrayList<>();List<String> labels=new ArrayList<>();for(int i=0;i<pins.length();i++){JSONObject o=pins.optJSONObject(i);if(o!=null){items.add(o);labels.add(o.optString("title"));}}
        if(items.isEmpty()){Toast.makeText(a,"No pinned links.",Toast.LENGTH_SHORT).show();return;}
        new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Remove a pinned link").setItems(labels.toArray(new String[0]),(d,i)->confirm("Unpin "+labels.get(i)+"?",()->{ChatGptData.unpin(p,items.get(i).optString("url"));page=0;render();})).setNegativeButton("Close",null).show();
    }
    private void importDialog(){
        LinearLayout body=vertical();body.setPadding(dp(18),dp(6),dp(18),dp(6));body.addView(text("Paste a JSON snapshot from the Mikan ChatGPT Sidebar extension. Imported links replace the previous snapshot; pins are preserved.",13,CREAM,false));
        EditText input=field("Paste snapshot JSON",100000);input.setMinLines(3);input.setMaxLines(6);body.addView(input);
        AlertDialog d=new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Import sidebar").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Import",null).create();
        d.setOnShowListener(x->d.getButton(-1).setOnClickListener(v->{try{int count=ChatGptData.importSnapshot(p,input.getText().toString());page=0;render();d.dismiss();Toast.makeText(a,count+" links imported.",Toast.LENGTH_SHORT).show();}catch(JSONException e){input.setError("Invalid or empty Mikan sidebar snapshot.");}}));d.show();
    }
}

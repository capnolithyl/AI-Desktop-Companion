package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.SystemClock;
import android.text.InputType;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;

/** Optional read-only cinema dashboard; playback stays in Jellyfin. */
final class CinemaPanel {
    private static final int CREAM=0xffffe9d5,MUTED=0xffc9acc6,PEACH=0xffffbf88,PURPLE=0xffd8acec;
    private static final String[] TABS={"Continue","Next up","New","Favorites","Surprise"};
    private final Activity activity;
    private final SharedPreferences prefs;
    private final CinemaClient client;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private LinearLayout card;
    private CinemaClient.Result result;
    private int tab,page;
    private String library,status="";
    private boolean busy,closed,failed,artwork;
    private long lastAttempt=-1;
    CinemaPanel(Activity a,SharedPreferences p){
        activity=a;prefs=p;client=new CinemaClient(p);
        tab=Math.max(0,Math.min(3,p.getInt("cinemaTab",0)));library=p.getString("cinemaLibrary","");if(!CinemaRules.id(library))library="";
    }
    boolean connected(){return !CinemaRules.base(prefs.getString("cinemaBase","")).isEmpty()&&prefs.contains("cinemaSessionEncrypted");}
    void detach(){card=null;artwork=false;}
    void close(){closed=true;card=null;worker.shutdownNow();}
    void tick(boolean relevant){
        if(closed||busy||!relevant||!connected())return;
        long now=SystemClock.elapsedRealtime();if(lastAttempt<0||now-lastAttempt>=5*60*1000L)refresh(false);
    }
    private boolean matching(){return result!=null&&result.tab==tab&&result.library.equals(library);}
    private boolean fresh(){return matching()&&!failed&&CinemaRules.fresh(result.at,System.currentTimeMillis());}
    private interface Job{CinemaClient.Result run() throws Exception;}
    private void execute(Job job,boolean clear){
        if(busy||closed)return;busy=true;failed=false;status="";lastAttempt=SystemClock.elapsedRealtime();if(clear)result=null;render();
        worker.execute(()->{
            CinemaClient.Result data=null;String error="";boolean expired=false;
            try{data=job.run();}catch(CinemaClient.Failure e){error=e.getMessage();expired=e.status==401;}catch(Exception e){error="Could not reach Jellyfin securely. Check the server URL and network.";}
            final CinemaClient.Result next=data;final String issue=error;final boolean auth=expired;
            activity.runOnUiThread(()->{
                if(closed)return;busy=false;failed=!issue.isEmpty();status=issue;
                if(auth||!connected()){result=null;library="";page=0;}
                else if(next!=null){result=next;page=CinemaRules.page(page,result.items.size());}
                else if(issue.startsWith("Library unavailable")){library="";page=0;prefs.edit().remove("cinemaLibrary").apply();}
                render();if(clear&&failed)Toast.makeText(activity,status,Toast.LENGTH_LONG).show();
            });
        });
    }
    private void refresh(boolean manual){
        if(!connected()){if(manual)connection();return;}
        int view=tab,p=page;String lib=library;execute(()->client.refresh(view,lib,p),false);
    }
    private void select(int next){
        if(busy)return;WidgetBody.reset(card);tab=next;page=0;if(next<4)prefs.edit().putInt("cinemaTab",next).apply();
        if(connected())refresh(false);else render();
    }
    private void setPage(int value){
        if(busy||!matching())return;page=CinemaRules.page(value,result.items.size());CinemaClient.Result old=result;int p=page;
        execute(()->client.withArt(old,p),false);
    }
    void connection(){
        if(busy)return;
        if(connected()){
            new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Jellyfin connection").setMessage("Connected to "+CinemaRules.base(prefs.getString("cinemaBase",""))+". Your user session is encrypted and your password is not stored. Disconnect clears the local session, metadata and posters.")
                .setNegativeButton("Close",null).setNeutralButton("Refresh",(d,w)->refresh(true)).setPositiveButton("Disconnect",(d,w)->{library="";page=0;execute(()->{client.disconnect();return null;},true);}).show();return;
        }
        LinearLayout body=vertical();body.setPadding(dp(20),dp(10),dp(20),dp(8));
        body.addView(text("Your personal cinema ♡",16,CREAM,true));
        body.addView(text("Use the HTTPS address that opens Jellyfin on this phone, and a regular Jellyfin user account. No admin API key needed.",13,MUTED,false));
        EditText address=new EditText(activity);address.setHint("https://your-jellyfin-server");address.setSingleLine(true);address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);address.setText(prefs.getString("cinemaBase",""));body.addView(address);
        EditText username=new EditText(activity);username.setHint("Jellyfin username");username.setSingleLine(true);username.setInputType(InputType.TYPE_CLASS_TEXT);username.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(128)});body.addView(username);
        EditText password=new EditText(activity);password.setHint("Jellyfin password (if set)");password.setSingleLine(true);password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);password.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(512)});body.addView(password);
        body.addView(text("Only connect to a server you trust. HTTP and invalid TLS certificates are not accepted. Viewing this widget exposes media titles and posters on Home.",12,MUTED,false));
        AlertDialog dialog=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Connect Mikan Cinema").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String base=CinemaRules.base(address.getText().toString()),name=username.getText().toString().trim(),secret=password.getText().toString();
            if(base.isEmpty()){address.setError("Use the HTTPS server base, without /web/index.html.");return;}if(name.isEmpty()){username.setError("Enter your Jellyfin username.");return;}
            password.setText("");dialog.dismiss();library="";page=0;int view=tab;execute(()->{client.connect(base,name,secret);return client.refresh(view,"",0);},true);
        }));
        if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    private void chooseLibrary(){
        if(busy)return;if(!connected()){connection();return;}if(result==null){refresh(true);return;}
        List<CinemaClient.Library> all=result.libraries;String[] names=new String[all.size()+1];names[0]="All video libraries";int selected=0;
        for(int i=0;i<all.size();i++){names[i+1]=all.get(i).name;if(all.get(i).id.equals(library))selected=i+1;}
        new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Choose a library").setSingleChoiceItems(names,selected,(d,i)->{
            library=i==0?"":all.get(i-1).id;page=0;prefs.edit().putString("cinemaLibrary",library).apply();d.dismiss();refresh(false);
        }).setNegativeButton("Cancel",null).show();
    }
    private String libraryName(){
        if(library.isEmpty())return "All libraries";
        if(result!=null)for(CinemaClient.Library l:result.libraries)if(l.id.equals(library))return l.name;
        return "Selected library";
    }
    private void open(String item,String server){
        String url=CinemaRules.details(CinemaRules.base(prefs.getString("cinemaBase","")),item,server);
        if(url.isEmpty()){connection();return;}
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    View view(){artwork=false;card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xff4b3349,0xff33242f,0xff251e29});bg.setCornerRadius(dp(22));bg.setStroke(dp(1),0xff956b8e);card.setBackground(MikanTheme.house(activity)?MikanTheme.houseSurface(activity,22):bg);render();return card;}
    View artworkView(){artwork=true;card=vertical();card.setPadding(dp(1),dp(1),dp(1),dp(1));render();return card;}
    private TextView cinemaInk(String label,int size,int color,boolean bold){
        TextView v=text(label,size,color,bold);
        if(artwork)v.setTypeface(Typeface.create("serif",bold?Typeface.BOLD:Typeface.NORMAL));
        return v;
    }
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout horizontal(){LinearLayout l=new LinearLayout(activity);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String label,int size,int color,boolean bold){TextView t=new TextView(activity);t.setText(label);t.setTextSize(size);t.setTextColor(color);t.setIncludeFontPadding(false);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private GradientDrawable surface(int color,int border,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView action(String label,String description,boolean active,Runnable run){
        TextView t=text(label,12,active?CREAM:PURPLE,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(44));t.setPadding(dp(4),dp(5),dp(4),dp(5));t.setSingleLine(true);t.setEllipsize(TextUtils.TruncateAt.END);t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffbf88),surface(active?0xff644455:0xff382a39,active?0xffcd9ccf:0xff604359,12),null));t.setContentDescription(description);t.setFocusable(true);t.setOnClickListener(v->run.run());return t;
    }
    private void weight(LinearLayout parent,View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(2),0,dp(2),0);parent.addView(v,p);}
    private void gap(int n){card.addView(new View(activity),new LinearLayout.LayoutParams(1,dp(n)));}
    private void render(){
        if(card==null)return;if(artwork){renderArtwork();return;}int scrollY=WidgetBody.position(card);card.removeAllViews();
        LinearLayout header=horizontal(),heading=vertical();TextView title=text("Mikan Cinema ♡",17,CREAM,true);title.setSingleLine(true);title.setEllipsize(TextUtils.TruncateAt.END);heading.addView(title);
        String state=busy?"Checking the library…":failed?status:!connected()?"Connect your Jellyfin server":fresh()?"Your little cinema · synced":"Last fetched · refresh";
        TextView sub=text(state,11,failed?0xffff9c86:MUTED,false);sub.setSingleLine(true);sub.setEllipsize(TextUtils.TruncateAt.END);sub.setContentDescription(state);heading.addView(sub);header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        TextView reload=action("↻","Refresh Jellyfin",false,()->refresh(true));reload.setEnabled(!busy);header.addView(reload,new LinearLayout.LayoutParams(dp(44),dp(44)));card.addView(header);gap(6);
        LinearLayout tabs=horizontal();for(int i=0;i<4;i++){final int index=i;TextView b=action(TABS[i],"Show "+TABS[i],tab==i,()->select(index));b.setTextSize(11);b.setEnabled(!busy);weight(tabs,b);}card.addView(tabs);gap(6);
        LinearLayout filter=horizontal();TextView lib=action("▾ "+libraryName(),"Filter video libraries",false,this::chooseLibrary);lib.setEnabled(!busy);weight(filter,lib);
        TextView shuffle=action("⤨ Surprise me","Find random unwatched media",tab==4,()->select(4));shuffle.setEnabled(!busy);weight(filter,shuffle);card.addView(filter);gap(6);
        boolean valid=matching();int count=valid?result.items.size():0;
        for(int i=0;i<3;i++){
            int index=page*3+i;CinemaClient.Item item=valid&&index<count?result.items.get(index):null;
            String placeholder=i!=0?"···":busy?"Loading your library…":failed?"Unavailable · tap refresh":!connected()?"Connect to get started":valid?"Nothing in this view yet ♡":"Refresh to load your media";
            card.addView(mediaRow(item,placeholder),new LinearLayout.LayoutParams(-1,-2));gap(4);
        }
        card.addView(new View(activity),new LinearLayout.LayoutParams(1,0,1));
        LinearLayout pagination=horizontal();int pages=Math.max(1,(count+2)/3);
        TextView prev=action("‹","Previous media",false,()->setPage(page-1));prev.setEnabled(!busy&&valid&&page>0);prev.setAlpha(prev.isEnabled()?1f:.35f);pagination.addView(prev,new LinearLayout.LayoutParams(dp(44),dp(44)));
        TextView countLabel=text(valid&&count>0?(page+1)+" / "+pages+" · "+count+" shown":TABS[tab],12,MUTED,true);countLabel.setSingleLine(true);countLabel.setEllipsize(TextUtils.TruncateAt.END);countLabel.setGravity(Gravity.CENTER);pagination.addView(countLabel,new LinearLayout.LayoutParams(0,-2,1));
        TextView next=action("›","Next media",false,()->setPage(page+1));next.setEnabled(!busy&&valid&&page+1<pages);next.setAlpha(next.isEnabled()?1f:.35f);pagination.addView(next,new LinearLayout.LayoutParams(dp(44),dp(44)));card.addView(pagination);gap(4);
        TextView link=action(connected()?"Open Jellyfin ↗":"Connect Jellyfin",connected()?"Open Jellyfin in browser":"Connect your Jellyfin server",true,()->{if(connected())open(null,result==null?"":result.server);else connection();});link.setEnabled(!busy);card.addView(link);
        WidgetBody.wrap(card,6,3,scrollY,true);
    }
    private TextView marqueeAction(String label,String description,boolean active,Runnable run){
        TextView b=cinemaInk(label,11,active?CREAM:PEACH,true);b.setGravity(Gravity.CENTER);b.setMinHeight(dp(32));b.setPadding(dp(2),dp(2),dp(2),dp(2));
        b.setSingleLine(true);b.setEllipsize(TextUtils.TruncateAt.END);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x44ffbf88),surface(active?0x997e421d:0x443d2218,active?0xffffb96d:0x886d4228,7),null));
        b.setContentDescription(description);b.setFocusable(true);b.setOnClickListener(v->run.run());b.setEnabled(!busy);return b;
    }
    private void marqueeWeight(LinearLayout parent,View v){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(1),0,dp(1),0);parent.addView(v,lp);
    }
    private void renderArtwork(){
        int scrollY=WidgetBody.position(card);card.removeAllViews();
        LinearLayout tabs=horizontal();
        for(int i=0;i<4;i++){
            final int index=i;TextView b=marqueeAction(TABS[i],"Show "+TABS[i],tab==i,()->select(index));
            b.setTextSize(10);b.setAutoSizeTextTypeUniformWithConfiguration(8,10,1,android.util.TypedValue.COMPLEX_UNIT_SP);marqueeWeight(tabs,b);
        }
        card.addView(tabs);gap(4);
        LinearLayout filter=horizontal();
        TextView lib=marqueeAction("▾ "+libraryName(),"Filter video libraries",false,this::chooseLibrary);marqueeWeight(filter,lib);
        TextView shuffle=marqueeAction("⤨ Surprise me","Find random unwatched media",tab==4,()->select(4));shuffle.setTextSize(10);marqueeWeight(filter,shuffle);
        String state=busy?"Checking the library…":failed?status:!connected()?"Connect your Jellyfin server":fresh()?"Refresh Jellyfin · synced":"Last fetched · refresh";
        TextView reload=marqueeAction(busy?"…":"↻",state,false,()->refresh(true));reload.setTextSize(17);reload.setTooltipText(state);
        if(failed)reload.setTextColor(0xffff9c86);filter.addView(reload,new LinearLayout.LayoutParams(dp(30),dp(32)));
        card.addView(filter);gap(4);
        boolean valid=matching();int count=valid?result.items.size():0;
        int pages=Math.max(1,(count+2)/3);
        if(busy||failed||!connected()||(valid&&!fresh())||!valid||count==0){
            String message=busy?"Checking the library…":failed?status:!connected()?"Connect Jellyfin to get started ♡":!valid?"Refresh to load your media":count==0?"Nothing in this view yet ♡":"Last fetched · refresh";
            TextView note=cinemaInk(message,11,failed?0xffff9c86:0xffe4b99a,false);note.setPadding(dp(3),dp(4),dp(3),dp(4));card.addView(note);
        }
        for(int i=0;i<3;i++){
            int index=page*3+i;
            if(valid&&index<count){card.addView(mediaRow(result.items.get(index),""),new LinearLayout.LayoutParams(-1,-2));gap(3);}
        }
        int footerCount=1;
        if(pages>1){
            LinearLayout pagination=horizontal();
            TextView prev=marqueeAction("‹","Previous media",false,()->setPage(page-1));prev.setEnabled(!busy&&valid&&page>0);prev.setAlpha(prev.isEnabled()?1f:.35f);pagination.addView(prev,new LinearLayout.LayoutParams(dp(32),dp(32)));
            TextView countLabel=cinemaInk((page+1)+" / "+pages,11,0xffe4b99a,true);countLabel.setGravity(Gravity.CENTER);pagination.addView(countLabel,new LinearLayout.LayoutParams(0,-2,1));
            TextView next=marqueeAction("›","Next media",false,()->setPage(page+1));next.setEnabled(!busy&&valid&&page+1<pages);next.setAlpha(next.isEnabled()?1f:.35f);pagination.addView(next,new LinearLayout.LayoutParams(dp(32),dp(32)));
            card.addView(pagination);gap(3);footerCount+=2;
        }
        TextView link=marqueeAction(connected()?"Open Jellyfin ↗":"Connect Jellyfin",connected()?"Open Jellyfin in browser":"Connect your Jellyfin server",true,()->{if(connected())open(null,result==null?"":result.server);else connection();});
        card.addView(link);
        WidgetBody.wrap(card,4,footerCount,scrollY,false);
        WidgetBody body=WidgetBody.bodyOf(card);if(body!=null)body.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
    }
    private View mediaRow(CinemaClient.Item item,String placeholder){
        // Fixed row height for all tabs, placeholders and long titles; scale for accessibility.
        int rowHeight=artwork?Math.max(dp(75),dp(72*activity.getResources().getConfiguration().fontScale)):Math.max(dp(100),dp(96*activity.getResources().getConfiguration().fontScale));
        LinearLayout row=horizontal();row.setPadding(dp(artwork?3:6),dp(4),dp(artwork?3:8),dp(4));row.setMinimumHeight(rowHeight);row.setBackground(artwork?surface(0x443b2018,0x557e4a2e,7):surface(0xff392b3c,0xff594259,13));
        FrameLayout poster=new FrameLayout(activity);poster.setBackground(surface(artwork?0xff513123:0xff514052,0,artwork?5:9));poster.setClipToOutline(true);
        android.graphics.Bitmap art=item==null||result==null?null:result.art.get(item.image);
        if(art!=null){ImageView img=new ImageView(activity);img.setScaleType(ImageView.ScaleType.CENTER_CROP);img.setImageBitmap(art);poster.addView(img,new FrameLayout.LayoutParams(-1,-1));}
        else{TextView mark=text("▷",25,artwork?PEACH:PURPLE,true);mark.setGravity(Gravity.CENTER);poster.addView(mark,new FrameLayout.LayoutParams(-1,-1));}
        row.addView(poster,new LinearLayout.LayoutParams(dp(artwork?44:58),rowHeight-dp(8)));
        LinearLayout copy=vertical();copy.setGravity(Gravity.CENTER_VERTICAL);copy.setPadding(dp(artwork?5:10),0,dp(artwork?2:5),0);
        TextView name=cinemaInk(item==null?placeholder:item.name,artwork?12:14,item==null?MUTED:CREAM,true);if(artwork)name.setMaxLines(2);else name.setLines(2);name.setGravity(Gravity.CENTER_VERTICAL);name.setEllipsize(TextUtils.TruncateAt.END);copy.addView(name);
        String description=item==null?" ":item.detail;
        if(item!=null&&tab==0&&item.left>=0)description=item.left+" min left · "+description;
        TextView detail=cinemaInk(description,artwork?9:11,artwork?0xffe4b99a:MUTED,false);if(artwork)detail.setMaxLines(2);else detail.setSingleLine(true);detail.setEllipsize(TextUtils.TruncateAt.END);copy.addView(detail);
        ProgressBar progress=new ProgressBar(activity,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(100);progress.setProgress(item==null?0:item.progress);progress.setProgressTintList(ColorStateList.valueOf(PEACH));progress.setProgressBackgroundTintList(ColorStateList.valueOf(artwork?0xff68402d:0xff655064));LinearLayout.LayoutParams pp=new LinearLayout.LayoutParams(-1,dp(5));pp.topMargin=dp(5);copy.addView(progress,pp);progress.setVisibility(item!=null&&tab==0?View.VISIBLE:artwork?View.GONE:View.INVISIBLE);
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        TextView arrow=text(item==null?" ":"↗",artwork?13:16,artwork?PEACH:PURPLE,true);row.addView(arrow,new LinearLayout.LayoutParams(dp(artwork?14:20),-2));
        if(item!=null){row.setContentDescription(item.name+", "+description+", open in Jellyfin");row.setFocusable(true);row.setOnClickListener(v->open(item.id,result==null?"":result.server));}
        return row;
    }
    List<MikanRemarks.Remark> hints(int hour){
        if(!prefs.getBoolean("mikanCinemaHints",false)||!connected()||!fresh()||result.items.isEmpty())return Collections.emptyList();
        CinemaClient.Item item=result.items.get(0);String name=item.name.length()>60?item.name.substring(0,57)+"…":item.name;
        String message;MikanExpression expression;
        if(tab==0){message=item.left>=0?name+" has "+item.left+" minutes left. Cozy watch break?":name+" is waiting for you ♡";expression=MikanExpression.SMUG;}
        else if(tab==1){message="The next episode of "+name+" is waiting! Imaginary popcorn ready ♡";expression=MikanExpression.EXCITED;}
        else if(tab==2){message="New in your cinema: "+name+"!";expression=MikanExpression.SURPRISED;}
        else if(tab==3){message=hour>=17?"Movie night? One of your favorites is "+name+" ♡":name+" is in your favorites. A little watch break?";expression=MikanExpression.DEFAULT;}
        else return Collections.emptyList();
        return Collections.singletonList(new MikanRemarks.Remark(message,MikanRemarks.Action.CINEMA,item.id,"Mikan Cinema",expression,"cinema:"+tab+":"+item.id));
    }
    boolean openRemark(MikanRemarks.Remark remark,int hour){
        for(MikanRemarks.Remark now:hints(hour))if(now.key().equals(remark.key())){open(now.packageName,result.server);return true;}return false;
    }
}

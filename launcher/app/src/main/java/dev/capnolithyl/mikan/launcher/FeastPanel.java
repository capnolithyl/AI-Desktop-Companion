package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.SystemClock;
import android.text.InputType;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;

/** Optional kitchen widget; existing website stays authoritative. All network work is serialized off the UI thread. */
final class FeastPanel {
    private static final int CREAM=0xffffe9d5,MUTED=0xffd6bba9,PEACH=0xffffbf88;
    private static final int[] ACCENT={0xffb8ce91,PEACH,0xffe8b56e,0xffa9ccec};
    private static final String[] LABEL={"Week","Groceries","Coffee","Isaac's Inn"};
    private final Activity activity;
    private final SharedPreferences prefs;
    private final FeastClient client;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private LinearLayout card,weekCard;
    private boolean illustrated,wide;
    private static final int INK=0xff542b15;
    private FeastClient.Snapshot snapshot;
    private LocalDate selected=FeastRules.monday(LocalDate.now());
    private int tab,page,age;
    private boolean busy,closed,failed,followCurrent=true;
    private long lastAttempt=-1;
    private String status="";
    private String coffeePick="";
    FeastPanel(Activity a,SharedPreferences p){activity=a;prefs=p;client=new FeastClient(p);tab=Math.max(0,Math.min(3,p.getInt("feastTab",0)));age=p.getInt("feastAge",0);if(!Arrays.asList(0,6,9,12,24).contains(age))age=0;}
    private boolean configured(){return !FeastRules.origin(prefs.getString("feastOrigin","")).isEmpty()&&prefs.contains("feastSessionEncrypted");}
    boolean connected(){return configured();}
    void detach(){card=null;weekCard=null;illustrated=false;wide=false;}
    void close(){closed=true;detach();worker.shutdownNow();}
    void tick(boolean relevant){
        if(closed||!relevant||!configured()||busy)return;
        LocalDate current=FeastRules.monday(LocalDate.now());
        if(followCurrent&&!selected.equals(current)){selected=current;page=0;refresh(true);return;}
        long now=SystemClock.elapsedRealtime();
        if(lastAttempt<0||now-lastAttempt>=5*60*1000L)refresh(false);
    }
    private interface Job {FeastClient.Snapshot run() throws Exception;}
    private void execute(Job job,boolean clear){
        if(busy||closed)return;busy=true;lastAttempt=SystemClock.elapsedRealtime();if(clear){snapshot=null;failed=false;}status="";render();
        worker.execute(()->{
            FeastClient.Snapshot data=null;String error="";boolean auth=false;
            try{data=job.run();}catch(FeastClient.Failure e){error=e.getMessage();auth=e.status==401;}catch(Exception e){error="Could not reach or read Heroes' Feast.";}
            final FeastClient.Snapshot result=data;final String issue=error;final boolean expired=auth;
            activity.runOnUiThread(()->{if(closed)return;busy=false;failed=!issue.isEmpty();status=issue;if(expired||!configured())snapshot=null;else if(result!=null)snapshot=result;render();if(clear&&!issue.isEmpty())Toast.makeText(activity,issue,Toast.LENGTH_LONG).show();});
        });
    }
    private void refresh(boolean manual){
        if(!configured()){if(manual)connection();return;}
        LocalDate week=selected;execute(()->client.refresh(week),false);
    }
    void connection(){
        if(busy)return;
        if(configured()){
            new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Heroes' Feast connection").setMessage("Connected to "+FeastRules.origin(prefs.getString("feastOrigin",""))+". The family PIN is not stored. Disconnect removes the launcher session and its in-memory kitchen data.")
                .setNegativeButton("Close",null).setNeutralButton("Refresh",(d,w)->refresh(true)).setPositiveButton("Disconnect",(d,w)->execute(()->{client.disconnect();return null;},true)).show();return;
        }
        LinearLayout body=vertical();body.setPadding(dp(20),dp(8),dp(20),dp(8));
        body.addView(text("Connect your family cookbook",16,CREAM,true));
        body.addView(text("Enter your own Heroes' Feast HTTPS website and family PIN. This is a separate launcher login; no AI or Beholder is involved.",13,MUTED,false));
        EditText address=new EditText(activity);address.setHint("https://your-heroes-feast-site");address.setSingleLine(true);address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);address.setText(prefs.getString("feastOrigin",""));body.addView(address);
        EditText pin=new EditText(activity);pin.setHint("Family PIN");pin.setSingleLine(true);pin.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);pin.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(128)});body.addView(pin);
        body.addView(text("Only connect to a site you control and trust. The widget can update checked grocery items on the shared list.",12,MUTED,false));
        AlertDialog dialog=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Connect Heroes' Feast ♡").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String origin=FeastRules.origin(address.getText().toString()),secret=pin.getText().toString();
            if(origin.isEmpty()){address.setError("Enter the full HTTPS site origin.");return;}if(secret.isEmpty()){pin.setError("Enter your family PIN.");return;}
            pin.setText("");dialog.dismiss();LocalDate week=selected;execute(()->{client.connect(origin,secret);return client.refresh(week);},true);
        }));
        if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    View view(){illustrated=false;wide=false;weekCard=null;card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));card.setBackground(MikanTheme.panel(activity,22));render();return card;}
    View artworkView(){return artworkView(false);}
    View artworkView(boolean fullWidth){
        illustrated=true;wide=fullWidth;if(wide&&tab==0){tab=2;page=0;}card=vertical();card.setPadding(dp(wide?3:1),dp(1),dp(wide?3:1),dp(1));render();return card;
    }
    View weekArtworkView(){
        weekCard=wide?new HouseRuledLayout(activity,644,65,46,46,46,46,46,46,46):vertical();renderWeekArtwork();return WidgetBody.containArtwork(weekCard);
    }
    private TextView ink(String value,int size,boolean bold){
        TextView v=new TextView(activity);v.setText(value);v.setTextSize(size);v.setTextColor(INK);v.setIncludeFontPadding(false);
        v.setTypeface(Typeface.create("serif",bold?Typeface.BOLD:Typeface.ITALIC));return v;
    }
    private void renderWeekArtwork(){
        if(weekCard==null)return;weekCard.removeAllViews();
        boolean current=selected.equals(FeastRules.monday(LocalDate.now()));
        DateTimeFormatter fmt=DateTimeFormatter.ofPattern("MMM d",Locale.getDefault());
        String weekTitle=current?"This Week ♡":selected.format(fmt)+" – "+selected.plusDays(6).format(fmt);
        boolean loaded=snapshot!=null&&snapshot.week.equals(selected);
        TextView title=ink(weekTitle+(wide&&loaded&&!fresh()?" · cached":""),wide?16:12,true);
        title.setGravity(Gravity.CENTER);title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);
        title.setPadding(0,0,0,dp(3));
        title.setFocusable(true);
        if(wide){
            LinearLayout navigation=horizontal();
            boolean canBrowse=configured()&&!busy;
            navigation.addView(weekArrow("‹","Previous week",-1,canBrowse),new LinearLayout.LayoutParams(dp(32),-1));
            title.setPadding(0,0,0,0);
            navigation.addView(title,new LinearLayout.LayoutParams(0,-1,1));
            navigation.addView(weekArrow("›","Next week",1,canBrowse),new LinearLayout.LayoutParams(dp(32),-1));
            weekCard.addView(navigation);
            title.setContentDescription(title.getText()+(current?". Open meal plan":". Return to current week"));
            title.setOnClickListener(v->{if(current){open("plan",null,false);}else if(!busy){followCurrent=true;selected=FeastRules.monday(LocalDate.now());refresh(true);}});
            title.setOnLongClickListener(v->{open("plan",null,false);return true;});
        }else{
            weekCard.addView(title);title.setContentDescription(title.getText()+". Open week controls");title.setOnClickListener(v->select(0));
        }
        if(!loaded){
            TextView hint=ink(busy?"Loading meals…":!configured()?"Connect your cookbook":failed?"Week unavailable":"Refresh to load week",10,false);
            hint.setGravity(Gravity.CENTER);weekCard.addView(hint);
            if(!busy){hint.setFocusable(true);hint.setOnClickListener(v->refresh(true));}return;
        }
        if(!wide&&!fresh()){TextView stale=ink("Last fetched plan",9,false);stale.setGravity(Gravity.CENTER);weekCard.addView(stale);}
        for(int i=0;i<7;i++){
            LocalDate day=selected.plusDays(i);boolean today=day.equals(LocalDate.now());
            String id=snapshot.meals.get(day);FeastClient.Recipe recipe=snapshot.recipes.get(id);
            String label=recipe!=null?recipe.name:id!=null?"Recipe unavailable":"Not planned";
            LinearLayout row=horizontal();row.setMinimumHeight(dp(wide?22:15));row.setPadding(dp(wide?7:1),dp(wide?0:1),dp(wide?7:1),dp(wide?0:1));
            if(today)row.setBackground(surface(0x30a66a28,0,4));
            TextView name=ink(day.format(DateTimeFormatter.ofPattern("EEE",Locale.getDefault())),wide?13:9,true);
            name.setSingleLine(true);name.setEllipsize(TextUtils.TruncateAt.END);row.addView(name,new LinearLayout.LayoutParams(dp(wide?55:25),-2));
            TextView meal=ink(label,wide?13:10,today);meal.setSingleLine(true);meal.setEllipsize(TextUtils.TruncateAt.END);
            row.addView(meal,new LinearLayout.LayoutParams(0,-2,1));
            row.setContentDescription(day+": "+label+(today?", today":""));row.setFocusable(true);
            row.setOnClickListener(v->open(recipe==null?"plan":"recipes",recipe==null?null:recipe.id,false));
            row.setOnLongClickListener(v->{new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle(day.toString()).setMessage(label).setPositiveButton("Open",(d,w)->open(recipe==null?"plan":"recipes",recipe==null?null:recipe.id,false)).setNegativeButton("Close",null).show();return true;});
            weekCard.addView(row);
        }
    }
    private TextView weekArrow(String glyph,String label,int direction,boolean enabled){
        TextView arrow=ink(glyph,19,true);arrow.setGravity(Gravity.CENTER);arrow.setContentDescription(label);
        arrow.setFocusable(true);arrow.setEnabled(enabled);arrow.setAlpha(enabled?1f:.35f);
        arrow.setOnClickListener(v->moveWeek(direction));return arrow;
    }
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout horizontal(){LinearLayout l=new LinearLayout(activity);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String value,int size,int color,boolean bold){TextView v=new TextView(activity);v.setText(value);v.setTextSize(illustrated&&!wide?Math.max(9,size-2):size);v.setTextColor(color);v.setIncludeFontPadding(false);if(illustrated&&bold)v.setTypeface(Typeface.create("serif",Typeface.BOLD));else if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;}
    private GradientDrawable surface(int color,int border,int radius){GradientDrawable d=new GradientDrawable();d.setColor(illustrated&&color==0xff38292c?0x33492b18:color);d.setCornerRadius(dp(illustrated?Math.min(radius,7):radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private void gap(LinearLayout box,int dp){box.addView(new View(activity),new LinearLayout.LayoutParams(1,this.dp(dp)));}
    private TextView action(String value,String description,int color,boolean active,Runnable run){
        TextView t=text(value,13,color,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(wide?36:illustrated?28:44));t.setPadding(dp(illustrated?3:5),dp(illustrated?2:5),dp(illustrated?3:5),dp(illustrated?2:5));t.setFocusable(true);t.setContentDescription(description);
        t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffbf88),surface(illustrated?(active?0xb8884c24:0x504e2b19):(active?0xff624535:0xff38292c),active?color:0x557e563d,12),null));t.setOnClickListener(v->run.run());return t;
    }
    private void weight(LinearLayout row,View view){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(illustrated?1:2),0,dp(illustrated?1:2),0);row.addView(view,p);}
    private void item(LinearLayout parent,View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(illustrated?2:4);parent.addView(v,p);}
    private boolean fresh(){return snapshot!=null&&!failed&&FeastRules.fresh(snapshot.received,System.currentTimeMillis());}
    private void select(int index){if(wide&&index==0)return;WidgetBody.reset(card);tab=index;page=0;prefs.edit().putInt("feastTab",tab).apply();render();}
    private void open(String section,String recipe,boolean create){
        String origin=FeastRules.origin(prefs.getString("feastOrigin",""));String url=FeastRules.link(origin,section,recipe,create);
        if(url.isEmpty()){connection();return;}
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    private void render(){
        renderWeekArtwork();if(card==null)return;int scrollY=WidgetBody.position(card);card.removeAllViews();int color=illustrated?PEACH:ACCENT[tab];
        if(!wide){
        LinearLayout header=horizontal();LinearLayout heading=vertical();TextView title=text("Heroes' Feast ♡",17,CREAM,true);if(illustrated){HouseType.sign(title);title.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));title.setTextSize(wide?22:14);title.setSingleLine(true);title.setEllipsize(TextUtils.TruncateAt.END);}if(wide){heading.setGravity(Gravity.CENTER);title.setGravity(Gravity.CENTER);}heading.addView(title);
        String subtitle=busy?"Fetching the kitchen…":failed?status:snapshot==null?"Your family kitchen":fresh()?"The family kitchen · synced":"Last fetched data · refresh";
        TextView sub=text(subtitle,11,failed?0xffff9c86:MUTED,false);sub.setMaxLines(tab==0?1:2);sub.setEllipsize(TextUtils.TruncateAt.END);sub.setContentDescription(subtitle);if(wide){sub.setGravity(Gravity.CENTER);sub.setTypeface(Typeface.create("serif",Typeface.ITALIC));}heading.addView(sub);if(wide)header.addView(new View(activity),new LinearLayout.LayoutParams(dp(34),1));header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        TextView reload=action("↻","Refresh kitchen",color,false,()->refresh(true));reload.setEnabled(!busy);header.addView(reload,new LinearLayout.LayoutParams(dp(wide?34:illustrated?28:44),dp(wide?34:illustrated?28:44)));card.addView(header);gap(card,illustrated?3:7);
        }
        LinearLayout tabs=horizontal();String[] icons={"▦","🛒","☕","♡"};
        String[] compact={"Week","List","Coffee","Inn"};
        for(int i=wide?1:0;i<4;i++){final int index=i;TextView v=action(wide?LABEL[i]:illustrated?compact[i]:icons[i]+"\n"+LABEL[i],"Show "+LABEL[i],tab==i?(illustrated?PEACH:ACCENT[i]):MUTED,tab==i,()->select(index));v.setTextSize(wide?12:illustrated?9:11);v.setMinHeight(dp(wide?36:illustrated?28:52));weight(tabs,v);}
        if(wide){
            String sync=busy?"Refreshing kitchen":failed?"Refresh kitchen: "+status:!configured()?"Connect Heroes' Feast":fresh()?"Refresh kitchen, synced":"Refresh kitchen, data not current";
            TextView reload=action(busy?"…":"↻",sync,failed?0xffff9c86:color,false,()->refresh(true));
            reload.setTextSize(18);reload.setEnabled(!busy);reload.setTooltipText(sync);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(36),dp(36));lp.leftMargin=dp(2);tabs.addView(reload,lp);
        }
        card.addView(tabs);gap(card,illustrated?3:8);
        if(tab==0){
            // Keep the exact same seven rows and controls in every week state, including loading/error.
            renderWeek();renderFooter(color);
        }else if(snapshot==null){
            TextView message=text(busy?"Getting things ready…":wide&&failed&&!status.isEmpty()?status:configured()?"Refresh to load your kitchen.":"Connect your cookbook to see the real meal plan and shopping list.",13,wide&&failed?0xffff9c86:MUTED,false);message.setPadding(dp(4),dp(8),dp(4),dp(8));card.addView(message);
            if(!busy)card.addView(action(configured()?"Refresh":"Connect Heroes' Feast","Connect or refresh Heroes' Feast",color,true,()->refresh(true)));
        }else{
            if(!fresh())card.addView(text("Showing last fetched information. Refresh before changing groceries.",11,0xffff9c86,false));
            if(tab==1)renderGroceries();else renderRecipes();
            renderFooter(color);
        }
        WidgetBody.wrap(card,wide?2:4,(tab==0||snapshot!=null)?2:0,scrollY,tab==0&&!illustrated);
    }
    private void renderFooter(int color){
        card.addView(new View(activity),new LinearLayout.LayoutParams(1,0,1));
        gap(card,illustrated?2:4);LinearLayout footer=horizontal();String section=FeastRules.TABS[tab];String createSection=tab==0?"recipes":section;
        boolean needsConnection=!configured();
        TextView add=action(needsConnection?"Connect":illustrated&&!wide?"+ Add":tab==0?"+ Recipe":tab==1?"+ Grocery":tab==2?"+ Coffee":"+ Little recipe",needsConnection?"Connect Heroes' Feast":"Open website to add item",color,true,()->{if(needsConnection)connection();else open(createSection,null,tab!=1);});
        if(tab==0){add.setSingleLine(true);add.setEllipsize(TextUtils.TruncateAt.END);}
        add.setEnabled(!needsConnection||!busy);weight(footer,add);
        TextView web=action(illustrated&&!wide?"Web ↗":"Open web ↗","Open Heroes' Feast "+LABEL[tab],color,false,()->open(section,null,false));
        if(tab==0){web.setSingleLine(true);web.setEllipsize(TextUtils.TruncateAt.END);}
        web.setEnabled(!needsConnection||!busy);weight(footer,web);card.addView(footer);
    }
    private void renderWeek(){
        int color=illustrated?PEACH:ACCENT[0];LinearLayout nav=horizontal();
        boolean canBrowse=configured()&&!busy;
        TextView prev=action("‹","Previous week",color,false,()->moveWeek(-1));prev.setEnabled(canBrowse);prev.setAlpha(canBrowse?1f:.4f);nav.addView(prev,new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));
        boolean current=selected.equals(FeastRules.monday(LocalDate.now()));
        DateTimeFormatter format=DateTimeFormatter.ofPattern("MMM d",Locale.getDefault());
        LinearLayout date=vertical();date.setGravity(Gravity.CENTER);date.setMinimumHeight(dp(illustrated?30:44));
        TextView week=text(selected.format(format)+" – "+selected.plusDays(6).format(format),13,CREAM,true);week.setSingleLine(true);week.setEllipsize(TextUtils.TruncateAt.END);week.setGravity(Gravity.CENTER);date.addView(week,new LinearLayout.LayoutParams(-1,-2));
        TextView caption=text(current?"Current week":"Tap for this week",11,color,false);caption.setSingleLine(true);caption.setEllipsize(TextUtils.TruncateAt.END);caption.setGravity(Gravity.CENTER);date.addView(caption,new LinearLayout.LayoutParams(-1,-2));
        if(canBrowse&&!current){date.setBackground(MikanTheme.ripple(activity,12));date.setFocusable(true);date.setContentDescription(week.getText()+", return to current week");date.setOnClickListener(v->{if(busy)return;followCurrent=true;selected=FeastRules.monday(LocalDate.now());refresh(true);});}
        nav.addView(date,new LinearLayout.LayoutParams(0,-2,1));
        TextView next=action("›","Next week",color,false,()->moveWeek(1));next.setEnabled(canBrowse);next.setAlpha(canBrowse?1f:.4f);nav.addView(next,new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));card.addView(nav);
        boolean loaded=snapshot!=null&&snapshot.week.equals(selected);
        String placeholder=busy?"Loading meals…":!configured()?"Connect to load meals":failed?"Week unavailable · retry":"Refresh to load week";
        for(int i=0;i<7;i++){
            LocalDate day=selected.plusDays(i);boolean today=day.equals(LocalDate.now());
            String id=loaded?snapshot.meals.get(day):null;FeastClient.Recipe recipe=loaded?snapshot.recipes.get(id):null;
            LinearLayout row=horizontal();row.setPadding(dp(8),dp(4),dp(8),dp(4));row.setMinimumHeight(dp(illustrated?26:36));row.setBackground(surface(today?0xff474938:0xff38292c,today?color:0,10));
            TextView name=text(day.format(DateTimeFormatter.ofPattern("EEE",Locale.getDefault()))+(today?" •":""),12,color,true);name.setSingleLine(true);name.setEllipsize(TextUtils.TruncateAt.END);row.addView(name,new LinearLayout.LayoutParams(dp(illustrated?31:48),-2));
            String label=loaded?(recipe!=null?recipe.name:id!=null?"Recipe unavailable":"Not planned"):(i==0?placeholder:"···");
            TextView meal=text(label,13,recipe!=null?CREAM:MUTED,false);
            // Reserve two text lines for every row, scaling with the user's font size.
            // A longer name, placeholder, or empty day cannot change the card height.
            if(wide){meal.setMaxLines(2);}else meal.setLines(2);meal.setGravity(Gravity.CENTER_VERTICAL);meal.setEllipsize(TextUtils.TruncateAt.END);row.addView(meal,new LinearLayout.LayoutParams(0,-2,1));
            row.setContentDescription(day+": "+(loaded?label:placeholder));
            if(loaded){row.setFocusable(true);row.setOnClickListener(v->open(recipe==null?"plan":"recipes",recipe==null?null:recipe.id,false));}
            item(card,row);
        }
    }
    private void moveWeek(int by){if(busy||!configured())return;selected=selected.plusWeeks(by);followCurrent=selected.equals(FeastRules.monday(LocalDate.now()));refresh(true);}
    private void renderGroceries(){
        int color=illustrated?PEACH:ACCENT[1],total=snapshot.groceries.size(),remaining=snapshot.remaining();card.addView(text(total==0?"Shopping list is empty ♡":remaining+" left · "+(total-remaining)+" collected",13,color,true));
        ProgressBar progress=new ProgressBar(activity,null,android.R.attr.progressBarStyleHorizontal);progress.setMax(Math.max(1,total));progress.setProgress(total-remaining);progress.setProgressTintList(ColorStateList.valueOf(color));progress.setProgressBackgroundTintList(ColorStateList.valueOf(0xff5a4038));card.addView(progress,new LinearLayout.LayoutParams(-1,dp(7)));gap(card,5);
        int per=12;page=FeastRules.clampPage(page,total,per);String category="";
        for(int i=page*per;i<Math.min(total,(page+1)*per);i++){
            FeastClient.Grocery g=snapshot.groceries.get(i);
            if(!g.category.equals(category)){category=g.category;TextView label=text(category.isEmpty()?"Uncategorized":category,11,MUTED,true);label.setPadding(dp(4),dp(3),0,0);card.addView(label);}
            LinearLayout row=horizontal();row.setBackground(surface(0xff38292c,0,10));CheckBox check=new CheckBox(activity);check.setButtonTintList(ColorStateList.valueOf(color));check.setChecked(g.checked);check.setEnabled(!busy&&fresh());check.setContentDescription((g.checked?"Uncheck ":"Check off ")+g.name);row.addView(check,new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));
            TextView label=text(g.name+(g.quantity>1?" ×"+g.quantity:""),13,g.checked?MUTED:CREAM,false);if(g.checked)label.setPaintFlags(label.getPaintFlags()|Paint.STRIKE_THRU_TEXT_FLAG);label.setMaxLines(2);label.setEllipsize(TextUtils.TruncateAt.END);row.addView(label,new LinearLayout.LayoutParams(0,-2,1));item(card,row);
            check.setOnCheckedChangeListener((button,value)->{if(!busy&&fresh()&&value!=g.checked){LocalDate week=selected;execute(()->client.check(g.id,value,week),false);}});
        }
        pagination(total,per,color);
    }
    private void renderRecipes(){
        int color=illustrated?PEACH:ACCENT[tab];boolean baby=tab==3;List<FeastClient.Recipe> recipes=snapshot.collection(baby?"baby":"coffee",baby?age:0);
        card.addView(text(baby?"Little meals for little adventurers":"From the coffee bar ☕",14,color,true));
        if(baby){
            LinearLayout ages=horizontal();int[] values={0,6,9,12,24};for(int n:values){TextView filter=action(n==0?"All":n+"m+","Filter by "+(n==0?"all ages":n+" months"),color,age==n,()->{age=n;page=0;prefs.edit().putInt("feastAge",age).apply();render();});filter.setTextSize(11);weight(ages,filter);}card.addView(ages);
            card.addView(text("Recipe age tags are suggestions, not safety guarantees.",10,MUTED,false));
        }else if(!recipes.isEmpty()){
            FeastClient.Recipe suggested=null;for(FeastClient.Recipe r:recipes)if(r.id.equals(coffeePick))suggested=r;
            if(suggested==null)suggested=recipes.get((int)Math.floorMod(LocalDate.now().toEpochDay(),(long)recipes.size()));
            final FeastClient.Recipe choice=suggested;LinearLayout special=horizontal();special.setBackground(surface(wide?0x805f361c:0xff59402e,color,14));special.setPadding(dp(10),dp(6),dp(6),dp(6));LinearLayout words=vertical();words.addView(text("Coffee of the moment",11,color,true));TextView name=text(choice.name,15,CREAM,true);name.setMaxLines(2);words.addView(name);special.addView(words,new LinearLayout.LayoutParams(0,-2,1));words.setOnClickListener(v->open("coffee",choice.id,false));special.addView(action("⤨","Choose another coffee",color,false,()->{List<FeastClient.Recipe> others=new ArrayList<>(recipes);others.remove(choice);if(!others.isEmpty())coffeePick=others.get(new Random().nextInt(others.size())).id;render();}),new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));item(card,special);
        }
        int per=12;page=FeastRules.clampPage(page,recipes.size(),per);
        if(recipes.isEmpty())card.addView(text("No saved recipes in this view yet ♡",13,MUTED,false));
        for(int i=page*per;i<Math.min(recipes.size(),(page+1)*per);i++){
            FeastClient.Recipe r=recipes.get(i);LinearLayout row=horizontal();row.setBackground(surface(0xff38292c,0,10));row.setPadding(dp(9),dp(6),dp(6),dp(6));row.setMinimumHeight(dp(wide?34:illustrated?30:44));LinearLayout words=vertical();TextView name=text(r.name,13,CREAM,true);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);words.addView(name);if(baby)words.addView(text(FeastRules.ageLabel(r.age),11,color,false));row.addView(words,new LinearLayout.LayoutParams(0,-2,1));row.addView(text("↗",13,color,true));row.setFocusable(true);row.setContentDescription("Open "+r.name);row.setOnClickListener(v->open(baby?"baby":"coffee",r.id,false));item(card,row);
        }
        pagination(recipes.size(),per,color);
    }
    private void pagination(int total,int per,int color){
        int pages=Math.max(1,(total+per-1)/per);if(pages<=1)return;LinearLayout row=horizontal();
        TextView prev=action("‹","Previous items",color,false,()->{WidgetBody.reset(card);page--;render();});prev.setEnabled(page>0);prev.setAlpha(page>0?1f:.35f);row.addView(prev,new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));
        TextView middle=text((page+1)+" / "+pages,12,MUTED,true);middle.setGravity(Gravity.CENTER);row.addView(middle,new LinearLayout.LayoutParams(0,-2,1));
        TextView next=action("›","Next items",color,false,()->{WidgetBody.reset(card);page++;render();});next.setEnabled(page+1<pages);next.setAlpha(page+1<pages?1f:.35f);row.addView(next,new LinearLayout.LayoutParams(dp(illustrated?30:44),dp(illustrated?30:44)));card.addView(row);
    }
    List<MikanRemarks.Remark> hints(int hour){
        List<MikanRemarks.Remark> hints=new ArrayList<>();
        if(!prefs.getBoolean("mikanFeastHints",false)||!configured()||!fresh()||!snapshot.today.equals(LocalDate.now()))return hints;
        if(!snapshot.tonight.isEmpty())hints.add(remark("dinner:"+snapshot.today+":"+snapshot.tonight,FeastRules.shortName(snapshot.tonight)+" tonight! I'm officially excited for dinner ♡","plan",MikanExpression.EXCITED));
        int left=snapshot.remaining();
        if(left>0)hints.add(remark("groceries:"+left,left==1?"One little thing left on the grocery list!":left+" things left on the grocery list. Shopping adventure?","groceries",MikanExpression.DEFAULT));
        else if(!snapshot.groceries.isEmpty())hints.add(remark("groceries:done","Shopping list conquered! Tiny victory dance ♡","groceries",MikanExpression.EXCITED));
        List<FeastClient.Recipe> coffees=snapshot.collection("coffee",0);
        if(!coffees.isEmpty()&&hour>=6&&hour<16){FeastClient.Recipe r=coffees.get((int)Math.floorMod(LocalDate.now().toEpochDay(),(long)coffees.size()));hints.add(remark("coffee:"+r.id,"Coffee break? How about "+FeastRules.shortName(r.name)+"?","coffee",MikanExpression.SMUG));}
        if(!snapshot.collection("baby",0).isEmpty()&&hour>=8&&hour<19)hints.add(remark("baby:"+snapshot.today,"What's cooking for our little adventurer? Isaac's Inn is open ♡","baby",MikanExpression.DEFAULT));
        return hints;
    }
    private MikanRemarks.Remark remark(String key,String message,String section,MikanExpression expression){return new MikanRemarks.Remark(message,MikanRemarks.Action.FEAST,section,"Heroes' Feast",expression,"feast:"+key);}
    boolean openRemark(MikanRemarks.Remark value,int hour){for(MikanRemarks.Remark current:hints(hour))if(current.key().equals(value.key())){open(current.packageName,null,false);return true;}return false;}
}

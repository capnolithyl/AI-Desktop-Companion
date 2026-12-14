package dev.capnolithyl.mikan.launcher;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.SystemClock;
import android.text.InputType;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;

/** Private infrastructure dashboard. Only samples while relevant, no background service. */
final class BeholderPanel {
    private static final int CREAM=0xffffe9d5,MUTED=0xffe1bda9,PEACH=0xffffbf88,GREEN=0xffb8ce91,BLUE=0xffa9ccec,RED=0xffff9c86;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final BeholderClient client;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private LinearLayout card;
    private JSONObject data;
    private boolean busy,closed,failed;
    private long received,lastAttempt=-1;
    private String status="";
    private int tab;
    private boolean activeExpanded=true,stoppedExpanded=false,artwork=false;
    private static final String[] LINK_LABELS={"DSM","Portainer","DumbMonitor"};
    BeholderPanel(Activity a,SharedPreferences p){activity=a;prefs=p;client=new BeholderClient(p);tab=Math.max(0,Math.min(2,p.getInt("beholderTab",0)));}
    boolean connected(){return client.connected();}
    void detach(){card=null;artwork=false;}
    void close(){closed=true;card=null;worker.shutdownNow();}
    boolean fresh(){return data!=null&&!failed&&SystemClock.elapsedRealtime()-received<=120000;}
    void tick(boolean relevant){if(!closed&&!busy&&relevant&&connected()&&(lastAttempt<0||SystemClock.elapsedRealtime()-lastAttempt>=60000))refresh(false);}
    private interface Job{JSONObject run()throws Exception;}
    private void execute(Job job,boolean clear){
        if(busy||closed)return;busy=true;status="";lastAttempt=SystemClock.elapsedRealtime();if(clear)data=null;render();
        worker.execute(()->{
            JSONObject next=null;String issue="";
            try{next=job.run();}catch(BeholderClient.Failure e){issue=e.getMessage();}catch(Exception e){issue="Cannot reach Beholder securely.";}
            final JSONObject value=next;final String error=issue;
            activity.runOnUiThread(()->{if(closed)return;busy=false;failed=!error.isEmpty();status=error;if(!connected())data=null;else if(value!=null){data=value;received=SystemClock.elapsedRealtime();}render();if(clear&&failed)Toast.makeText(activity,status,Toast.LENGTH_LONG).show();});
        });
    }
    private void refresh(boolean manual){if(!connected()){if(manual)connection();return;}execute(client::refresh,false);}
    void connection(){
        if(busy)return;
        if(connected()){
            new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Beholder connection").setMessage("Connected to "+client.base()+". Only an encrypted stats-only credential is stored.")
                .setNegativeButton("Close",null).setNeutralButton("Refresh",(d,w)->refresh(true)).setPositiveButton("Disconnect",(d,w)->{client.disconnect();data=null;failed=false;status="";render();}).show();return;
        }
        LinearLayout body=vertical();body.setPadding(dp(20),dp(8),dp(20),dp(8));
        body.addView(text("Your little server guardian ♡",16,CREAM,true));
        body.addView(text("Use your existing private HTTPS Mikan NAS address and access key. The key is used locally to derive a stats-only credential; the original key is not stored or transmitted.",13,MUTED,false));
        EditText address=new EditText(activity);address.setHint("https://beholder.your-tailnet.ts.net");address.setSingleLine(true);address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);body.addView(address);
        EditText secret=new EditText(activity);secret.setHint("Mikan NAS access key");secret.setSingleLine(true);secret.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);secret.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(512)});body.addView(secret);
        AlertDialog dialog=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Connect Beholder").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Connect",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String base=CinemaRules.base(address.getText().toString()),key=secret.getText().toString().trim();
            if(base.isEmpty()){address.setError("Enter the HTTPS server base URL.");return;}if(key.length()<32){secret.setError("Enter your NAS access key.");return;}
            secret.setText("");dialog.dismiss();execute(()->client.connect(base,key),true);
        }));
        dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout horizontal(){LinearLayout l=new LinearLayout(activity);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String s,int size,int color,boolean bold){TextView t=new TextView(activity);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setIncludeFontPadding(false);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private GradientDrawable surface(int color,int border,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private TextView button(String s,String desc,boolean selected,Runnable run){TextView t=text(s,13,selected?CREAM:PEACH,true);t.setGravity(Gravity.CENTER);t.setMinHeight(dp(44));t.setSingleLine(true);t.setEllipsize(TextUtils.TruncateAt.END);t.setPadding(dp(6),dp(4),dp(6),dp(4));t.setBackground(artwork?surface(selected?0xff81502a:0x703b2014,0xaaab7740,12):surface(selected?0xff654636:0xff382a29,0x887e563d,12));if(artwork)HouseType.display(t);t.setContentDescription(desc);t.setFocusable(true);t.setOnClickListener(v->run.run());return t;}
    private void weight(LinearLayout row,View v){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.setMargins(dp(2),0,dp(2),0);row.addView(v,p);}
    private void gap(int n){card.addView(new View(activity),new LinearLayout.LayoutParams(1,dp(n)));}
    View view(){artwork=false;card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));card.setBackground(MikanTheme.panel(activity,22));render();return card;}
    View artworkView(){artwork=true;card=vertical();card.setPadding(dp(1),0,dp(1),0);render();return card;}
    private void mark(TextView view,int kind,int color,int size){
        MikanMark icon=new MikanMark(kind,color);icon.setBounds(0,0,dp(size),dp(size));
        view.setCompoundDrawables(icon,null,null,null);view.setCompoundDrawablePadding(dp(5));
    }
    private JSONObject object(JSONObject obj,String key){return obj==null?null:obj.optJSONObject(key);}
    private double number(JSONObject obj,String key){return obj==null||obj.isNull(key)?Double.NaN:obj.optDouble(key,Double.NaN);}
    private boolean valid(double n){return Double.isFinite(n)&&n>=0;}
    private String size(double n){if(!valid(n))return "—";double gib=n/1073741824d;return gib>=1024?String.format(Locale.US,"%.2f TiB",gib/1024):String.format(Locale.US,"%.1f GiB",gib);}
    private String uptime(JSONObject sample){double n=number(sample,"uptimeSeconds");if(!valid(n))return "—";long mins=(long)n/60;return mins/1440+"d "+mins/60%24+"h "+mins%60+"m";}
    private LinearLayout metricCard(String label,double used,double total,boolean bytes,int icon){
        LinearLayout section=vertical();section.setPadding(dp(7),dp(6),dp(7),dp(6));section.setBackground(artwork?surface(0x663c2416,0x77965e35,8):surface(0xff382b2b,0,12));
        boolean known=valid(used)&&valid(total)&&total>0&&used<=total;
        double percent=known?100*used/total:0;
        LinearLayout header=horizontal();TextView name=text(label,artwork?12:13,CREAM,true);if(artwork){HouseType.display(name);if(icon>=0)mark(name,icon,PEACH,16);}header.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        TextView value=text(known?String.format(Locale.US,"%.0f%%",percent):"—",13,known&&percent>=90?RED:PEACH,true);header.addView(value);section.addView(header);
        TextView detail=text(known?(bytes?size(used)+" / "+size(total):"Kernel CPU utilization"):"Metric unavailable",artwork?10:11,MUTED,false);detail.setSingleLine(true);detail.setEllipsize(TextUtils.TruncateAt.END);section.addView(detail);
        ProgressBar bar=new ProgressBar(activity,null,android.R.attr.progressBarStyleHorizontal);bar.setMax(100);bar.setProgress((int)Math.round(percent));bar.setProgressTintList(ColorStateList.valueOf(percent>=90?RED:PEACH));bar.setProgressBackgroundTintList(ColorStateList.valueOf(0xff584039));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(7));p.topMargin=dp(5);section.addView(bar,p);return section;
    }
    private void metric(String label,double used,double total,boolean bytes){
        card.addView(metricCard(label,used,total,bytes,artwork?MikanMark.DISK:-1));gap(5);
    }
    private void pairMetrics(LinearLayout first,LinearLayout second){
        LinearLayout row=horizontal();row.setGravity(Gravity.TOP);weight(row,first);weight(row,second);card.addView(row);gap(5);
    }
    private void healthSummary(JSONObject host){
        if(host==null)return;
        JSONArray raid=host.optJSONArray("raid");int degraded=0;
        if(raid!=null)for(int i=0;i<raid.length();i++){JSONObject a=raid.optJSONObject(i);if(a!=null&&"degraded".equals(a.optString("state")))degraded++;}
        JSONObject smart=object(host,"smart");JSONArray disks=smartFresh(smart)?smart.optJSONArray("disks"):null;int warned=0,failedDisks=0;
        if(disks!=null)for(int i=0;i<disks.length();i++){JSONObject d=disks.optJSONObject(i);if(d!=null){if(d.optBoolean("warning"))warned++;if("failed".equals(d.optString("status")))failedDisks++;}}
        if(degraded>0||warned>0||failedDisks>0)service("Storage attention",degraded+" degraded RAID · "+warned+" sector warning"+(warned==1?"":"s")+(failedDisks>0?" · "+failedDisks+" SMART failed":""),RED);
    }
    private void service(String label,String detail,int color){
        LinearLayout row=horizontal();row.setPadding(dp(8),dp(5),dp(8),dp(5));row.setMinimumHeight(dp(artwork?34:44));row.setBackground(artwork?surface(0x553c2416,0x55965e35,8):surface(0xff382b2b,0,12));
        LinearLayout words=vertical();TextView heading=text(label,artwork?13:14,CREAM,true);if(artwork)HouseType.display(heading);words.addView(heading);TextView value=text(detail,artwork?11:12,color,false);value.setMaxLines(2);value.setEllipsize(TextUtils.TruncateAt.END);words.addView(value);row.addView(words,new LinearLayout.LayoutParams(0,-2,1));card.addView(row);gap(5);
    }
    private boolean hostFresh(JSONObject host){
        if(host==null||host.optBoolean("stale",true)||!fresh())return false;
        double at=number(host,"sampledAt"),api=number(data,"sampledAt");
        return valid(at)&&valid(api)&&at<=api+30000&&Math.max(0,api-at)+Math.max(0,SystemClock.elapsedRealtime()-received)<=150000;
    }
    private void rows(JSONObject host,String key,String unavailable,boolean disk){
        JSONArray rows=host==null?null:host.optJSONArray(key);
        if(rows==null||rows.length()==0){service(unavailable,rows==null?"Unavailable":"None reported",MUTED);return;}
        for(int i=0;i<Math.min(32,rows.length());i++){
            JSONObject item=rows.optJSONObject(i);if(item==null)continue;
            String name=item.optString("name","Unknown");
            if(disk){
                String description=item.optString("description","").trim();
                if(item.isNull("description")||description.isEmpty()||description.equals(name)){
                    metric(name,number(item,"used"),number(item,"total"),true);
                }else{
                    LinearLayout section=metricCard(description,number(item,"used"),number(item,"total"),true,artwork?MikanMark.DISK:-1);
                    TextView path=text(name,artwork?10:11,MUTED,false);
                    path.setSingleLine(true);path.setEllipsize(TextUtils.TruncateAt.END);
                    section.addView(path,1);card.addView(section);gap(5);
                }
                continue;
            }
            String state=item.optString("state","unknown"),health=item.optString("health","unknown");
            int color=state.equals("degraded")||state.equals("dead")||health.equals("unhealthy")?RED:
                state.equals("healthy")||state.equals("running")&&health.equals("healthy")?GREEN:
                state.equals("unknown")?MUTED:PEACH;
            String detail=state+(key.equals("containers")?" · "+(health.equals("unknown")?"health not reported":health):"");
            service(name,detail,color);
        }
    }
    private boolean smartFresh(JSONObject smart){
        double at=number(smart,"sampledAt"),api=number(data,"sampledAt");
        return smart!=null&&!smart.optBoolean("stale",true)&&valid(at)&&valid(api)&&at<=api+30000&&Math.max(0,api-at)+Math.max(0,SystemClock.elapsedRealtime()-received)<=420000;
    }
    private String count(JSONObject item,String key){double n=number(item,key);return valid(n)?Long.toString((long)n):"—";}
    private String rate(double bytes){
        if(!valid(bytes))return "—";
        if(bytes>=1048576)return String.format(Locale.US,"%.1f MiB/s",bytes/1048576);
        if(bytes>=1024)return String.format(Locale.US,"%.1f KiB/s",bytes/1024);
        return String.format(Locale.US,"%.0f B/s",bytes);
    }
    private void networkRows(JSONObject host){
        JSONArray list=host==null?null:host.optJSONArray("network");
        if(list==null||list.length()==0){service("Network","Physical interface readings unavailable",MUTED);return;}
        for(int i=0;i<Math.min(16,list.length());i++){
            JSONObject row=list.optJSONObject(i);if(row==null)continue;
            service(row.optString("name","Network"),"↓ "+rate(number(row,"rxBytesPerSecond"))+"   ↑ "+rate(number(row,"txBytesPerSecond")),BLUE);
        }
    }
    private void diskRows(JSONObject host){
        JSONObject smart=object(host,"smart");JSONArray disks=smart==null?null:smart.optJSONArray("disks");
        if(!smartFresh(smart)||disks==null||disks.length()==0){service("SMART / disk temperatures",smart==null?"Unavailable":!smartFresh(smart)?"Reading stale":"No disks reported",MUTED);return;}
        for(int i=0;i<Math.min(4,disks.length());i++){
            JSONObject disk=disks.optJSONObject(i);if(disk==null)continue;
            String state=disk.optString("status","unknown");boolean warning=disk.optBoolean("warning");
            String temp=count(disk,"temperatureC");
            String label=state.equals("failed")?"SMART failed":warning?"Sector warning · SMART "+state:state.equals("passed")?"SMART passed":state.equals("standby")?"Sleeping":"SMART unknown";
            service(disk.optString("name","Disk")+" · "+(temp.equals("—")?temp:temp+"°C"),label+" · "+count(disk,"powerOnHours")+" h",state.equals("failed")?RED:warning?PEACH:state.equals("passed")?GREEN:MUTED);
            service("Sector diagnostics","Pending "+count(disk,"pending")+" · Reallocated "+count(disk,"reallocated")+" · Uncorrectable "+count(disk,"uncorrectable")+" · CRC "+count(disk,"crcErrors"),warning?PEACH:MUTED);
        }
    }
    private boolean active(JSONObject row){String s=row.optString("state");return s.equals("running")||s.equals("restarting")||s.equals("paused");}
    private void containerGroup(List<JSONObject> items,boolean running){
        boolean expanded=running?activeExpanded:stoppedExpanded;
        TextView toggle=button((expanded?"▾ ":"▸ ")+(running?"Active":"Other / stopped")+" ("+items.size()+")","Toggle "+(running?"active":"other and stopped")+" containers",false,()->{
            if(running)activeExpanded=!activeExpanded;else stoppedExpanded=!stoppedExpanded;
            render();
        });
        card.addView(toggle);gap(5);
        if(!expanded)return;
        for(JSONObject row:items){
            String state=row.optString("state","unknown"),health=row.optString("health","unknown");
            int color=health.equals("unhealthy")||state.equals("dead")?RED:state.equals("running")&&health.equals("healthy")?GREEN:state.equals("restarting")?PEACH:MUTED;
            service(row.optString("name","Container"),state+(health.equals("unknown")?" · health not reported":" · "+health),color);
        }
    }
    private void containerGroups(JSONObject host){
        JSONArray list=host==null?null:host.optJSONArray("containers");
        if(list==null){service("Docker containers","Unavailable",MUTED);return;}
        List<JSONObject> active=new ArrayList<>(),other=new ArrayList<>();
        for(int i=0;i<Math.min(32,list.length());i++){JSONObject row=list.optJSONObject(i);if(row!=null)(active(row)?active:other).add(row);}
        containerGroup(active,true);containerGroup(other,false);
    }
    private String link(int i){return prefs.getString("beholderShortcut"+i,"");}
    private String checkedLink(String value){
        String raw=value.trim();if(raw.isEmpty())return "";
        try{
            java.net.URI uri=new java.net.URI(raw);
            String scheme=uri.getScheme();
            if(uri.getHost()==null||scheme==null||!scheme.equalsIgnoreCase("https")&&!scheme.equalsIgnoreCase("http")||uri.getRawUserInfo()!=null||uri.getRawQuery()!=null||uri.getRawFragment()!=null)return null;
            return uri.toString();
        }catch(Exception e){return null;}
    }
    void shortcutSettings(){
        LinearLayout body=vertical();body.setPadding(dp(20),dp(8),dp(20),dp(8));
        body.addView(text("Enter your private service URLs. Blank hides a shortcut. No passwords or tokens.",13,MUTED,false));
        EditText[] fields=new EditText[LINK_LABELS.length];
        for(int i=0;i<fields.length;i++){
            body.addView(text(LINK_LABELS[i],14,CREAM,true));
            EditText field=new EditText(activity);field.setSingleLine(true);field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);field.setText(link(i));field.setHint("https://…");body.addView(field);fields[i]=field;
        }
        AlertDialog dialog=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Beholder shortcuts").setView(body).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String[] urls=new String[fields.length];
            for(int i=0;i<fields.length;i++){urls[i]=checkedLink(fields[i].getText().toString());if(urls[i]==null){fields[i].setError("Enter HTTP(S) URL without credentials, query or fragment");return;}}
            SharedPreferences.Editor edit=prefs.edit();for(int i=0;i<urls.length;i++)edit.putString("beholderShortcut"+i,urls[i]);edit.apply();dialog.dismiss();render();
        }));dialog.show();
    }
    private void shortcuts(){
        LinearLayout row=horizontal();boolean any=false;
        for(int i=0;i<LINK_LABELS.length;i++){String url=checkedLink(link(i));if(url==null||url.isEmpty())continue;any=true;weight(row,button(LINK_LABELS[i]+" ↗","Open "+LINK_LABELS[i],false,()->openUrl(url)));}
        if(any){card.addView(row);gap(5);}
        card.addView(button("Configure shortcuts","Configure Beholder service links",false,this::shortcutSettings));gap(5);
    }
    private void openUrl(String url){
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    private void render(){
        if(card==null)return;int scrollY=WidgetBody.position(card);card.removeAllViews();LinearLayout header=horizontal(),title=vertical();TextView heading=text("Beholder ♡",artwork?20:17,CREAM,true);if(artwork)HouseType.display(heading);title.addView(heading);
        String state=busy?"Checking the server…":failed?status:!connected()?"Connect your NAS":fresh()?"Connected · metrics refreshed":"Last reading · refresh";
        TextView sub=text(state,11,failed?RED:fresh()?GREEN:MUTED,false);sub.setSingleLine(true);sub.setEllipsize(TextUtils.TruncateAt.END);sub.setContentDescription(state);title.addView(sub);header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        TextView reload=button("↻","Refresh Beholder",false,()->refresh(true));reload.setEnabled(!busy);header.addView(reload,new LinearLayout.LayoutParams(dp(44),dp(44)));card.addView(header);gap(6);
        LinearLayout tabs=horizontal();weight(tabs,button("Overview","Show server metrics",tab==0,()->select(0)));weight(tabs,button("Services","Show service state",tab==1,()->select(1)));weight(tabs,button("Storage","Show volumes and RAID",tab==2,()->select(2)));card.addView(tabs);gap(7);
        JSONObject host=object(data,"host"),services=object(data,"services"),hs=object(services,"hindsight");
        boolean hostLive=hostFresh(host);
        JSONObject currentHost=hostLive?host:null,sample=hostLive?host:data;
        JSONObject mem=object(sample,"memory"),disk=object(data,"storage"),swap=object(currentHost,"swap");
        service("Host collector",hostLive?"Live host snapshot":host==null?"Not connected · limited kernel metrics":"Snapshot stale · host values hidden",hostLive?GREEN:MUTED);
        if(tab==0&&artwork){
            healthSummary(currentHost);
            String ram=(hostLive?"RAM":"Kernel RAM")+(mem!=null&&mem.optBoolean("estimated")?" (est.)":"");
            pairMetrics(metricCard(hostLive?"CPU":"Kernel CPU",number(sample,"cpuPercent"),100,false,MikanMark.CPU),
                metricCard(ram,number(mem,"used"),number(mem,"total"),true,MikanMark.RAM));
            if(hostLive&&number(swap,"total")==0){
                service("Swap","Not configured",MUTED);metric("Mikan data",number(disk,"used"),number(disk,"total"),true);
            }else pairMetrics(metricCard("Swap",number(swap,"used"),number(swap,"total"),true,MikanMark.SWAP),
                metricCard("Mikan data",number(disk,"used"),number(disk,"total"),true,MikanMark.DISK));
            service(hostLive?"Host uptime":"Kernel uptime",uptime(sample),BLUE);
            networkRows(currentHost);
        }else if(tab==0){
            metric(hostLive?"Host CPU":"Kernel CPU",number(sample,"cpuPercent"),100,false);metric((hostLive?"Host memory":"Kernel memory")+(mem!=null&&mem.optBoolean("estimated")?" (est.)":""),number(mem,"used"),number(mem,"total"),true);
            if(hostLive){if(number(swap,"total")==0)service("Swap","Not configured",MUTED);else metric("Swap",number(swap,"used"),number(swap,"total"),true);}
            metric("Mikan data filesystem",number(disk,"used"),number(disk,"total"),true);
            service(hostLive?"Host uptime":"Kernel uptime",uptime(sample),BLUE);
            networkRows(currentHost);
        }else if(tab==2){
            rows(currentHost,"volumes","Mounted volumes",true);
            rows(currentHost,"raid","Linux RAID arrays",false);
            diskRows(currentHost);
        }else{
            String m=services==null?"":services.optString("mikan","");
            service("Mikan Brain",m.equals("ready")?"Ready":m.equals("busy")?"Working":m.equals("maintenance")?"Updating":"Unknown",m.equals("ready")?GREEN:PEACH);
            boolean known=hs!=null&&!hs.isNull("lastProbe");
            String health=known?(hs.optBoolean("lastProbe")?"Last probe passed":"Last probe failed"):"Not probed / unknown";
            service("Hindsight",health,known?(hs.optBoolean("lastProbe")?GREEN:RED):MUTED);
            service("Memory queue",hs==null||hs.isNull("queued")?"Unknown":hs.optLong("queued")+" queued"+(hs.optBoolean("busy")?" · working":""),BLUE);
            shortcuts();
            containerGroups(currentHost);
        }
        card.addView(new View(activity),new LinearLayout.LayoutParams(1,0,1));
        LinearLayout footer=horizontal();weight(footer,button(connected()?"Open Mikan ↗":"Connect Beholder","Open or connect Beholder",true,()->{if(connected())open();else connection();}));weight(footer,button("Connection","Manage Beholder connection",false,this::connection));card.addView(footer);
        WidgetBody.wrap(card,4,1,scrollY,false);
        if(artwork){WidgetBody body=WidgetBody.bodyOf(card);if(body!=null)body.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);}
    }
    private void select(int next){WidgetBody.reset(card);tab=next;prefs.edit().putInt("beholderTab",tab).apply();render();}
    private void open(){String base=client.base();if(base.isEmpty())return;try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(base+"/")).addCategory(Intent.CATEGORY_BROWSABLE));}catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}}
    List<MikanRemarks.Remark> hints(){
        if(!prefs.getBoolean("mikanBeholderHints",false)||!connected()||!fresh())return Collections.emptyList();
        JSONObject mem=object(data,"memory"),disk=object(data,"storage");
        double mu=number(mem,"used"),mt=number(mem,"total"),du=number(disk,"used"),dt=number(disk,"total");
        String msg="",key="";MikanExpression expression=MikanExpression.DEFAULT;
        if(valid(du)&&valid(dt)&&dt>0&&du/dt>=.9){msg="Beholder's data volume is getting full. Maybe check on him?";key="storage";expression=MikanExpression.CONCERNED;}
        else if(valid(mu)&&valid(mt)&&mt>0&&mu/mt>=.9){msg="Beholder's memory is pretty busy right now.";key="memory";expression=MikanExpression.CONCERNED;}
        else if(valid(mu)&&valid(mt)&&mt>0&&valid(du)&&valid(dt)&&dt>0&&valid(number(data,"cpuPercent"))){msg="Beholder is answering and his basic resource usage looks okay ♡";key="ready";}
        if(msg.isEmpty())return Collections.emptyList();
        return Collections.singletonList(new MikanRemarks.Remark(msg,MikanRemarks.Action.BEHOLDER,"","Beholder",expression,"beholder:"+key));
    }
    boolean openRemark(MikanRemarks.Remark remark){for(MikanRemarks.Remark current:hints())if(current.key().equals(remark.key())){open();return true;}return false;}
}

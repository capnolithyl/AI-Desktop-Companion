package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.text.InputType;
import android.text.TextUtils;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.mail.Address;
import javax.mail.FetchProfile;
import javax.mail.Flags;
import javax.mail.Folder;
import javax.mail.Message;
import javax.mail.Session;
import javax.mail.Store;
import javax.mail.internet.InternetAddress;
import javax.mail.search.FlagTerm;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** Foreground-only editorial archive. Credentials never leave their fixed service origin. */
final class RunagaldrPanel {
    private static final String SITE="https://runagaldr.com", WEBMAIL="https://mail.hostinger.com/", MAILBOX="contact@runagaldr.com";
    private static final String SECRET="runagaldrMailboxSecret", KEY="mikan-runagaldr-imap-v1";
    private static final int INK=0xff513217, GOLD=0xffffdeb0, MUTED=0xffe2ba93;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private LinearLayout inboxRoot,analyticsRoot;
    private boolean compactInbox,compactAnalytics,closed,busy;
    private boolean unreadOnly=true;
    private long lastAttempt=-120000;
    private int generation;
    private Mail mail;
    private JSONObject stats;
    private String mailStatus="Connect mailbox",statsStatus="Sign in to analytics";
    RunagaldrPanel(Activity a,SharedPreferences p){activity=a;prefs=p;}
    void detach(){inboxRoot=null;analyticsRoot=null;}
    void close(){closed=true;generation++;detach();worker.shutdownNow();}
    private int dp(float value){return Math.round(value*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout column(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout row(){LinearLayout l=new LinearLayout(activity);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String value,int size,int color,boolean strong){
        TextView t=new TextView(activity);t.setText(value);t.setTextSize(size);t.setTextColor(color);
        t.setTypeface(Typeface.create("serif",strong?Typeface.BOLD:Typeface.NORMAL));t.setIncludeFontPadding(false);return t;
    }
    private GradientDrawable box(int fill,int border){GradientDrawable d=new GradientDrawable();d.setColor(fill);d.setCornerRadius(dp(7));d.setStroke(dp(1),border);return d;}
    private TextView button(String value,int size,boolean selected,Runnable action){
        TextView t=text(value,size,GOLD,true);t.setGravity(Gravity.CENTER);t.setPadding(dp(3),dp(4),dp(3),dp(4));
        t.setBackground(box(selected?0xff85502d:0x883b241a,0xffb77c43));t.setFocusable(true);t.setOnClickListener(v->action.run());return t;
    }
    private void open(String url){
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(Exception e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    View view(){
        LinearLayout all=column();all.setBackground(box(0xff39251d,0xffa56b39));all.setPadding(dp(8),dp(8),dp(8),dp(8));
        all.addView(inbox(false),new LinearLayout.LayoutParams(-1,dp(252)));
        all.addView(readership(false),new LinearLayout.LayoutParams(-1,dp(116)));
        all.addView(shortcuts(false),new LinearLayout.LayoutParams(-1,dp(140)));
        return all;
    }
    View inbox(boolean compact){compactInbox=compact;inboxRoot=column();drawInbox();return inboxRoot;}
    View readership(boolean compact){compactAnalytics=compact;analyticsRoot=column();drawAnalytics();return analyticsRoot;}
    View shortcuts(boolean compact){
        LinearLayout result=column();int size=compact?11:15;
        TextView title=text("Editor’s desk",compact?15:18,GOLD,true);title.setGravity(Gravity.CENTER);result.addView(title,new LinearLayout.LayoutParams(-1,-2));
        String[] names={"⌂  Homepage","Dashboard","New review notes","New article draft"};
        String[] urls={SITE+"/",SITE+"/dashboard/",SITE+"/add-review-notes/",SITE+"/dashboard/news/?new=1"};
        for(int i=0;i<4;i+=2){
            LinearLayout r=row();LinearLayout.LayoutParams rp=new LinearLayout.LayoutParams(-1,0,1);rp.topMargin=dp(4);result.addView(r,rp);
            for(int k=i;k<i+2;k++){final String url=urls[k];TextView b=button(names[k],size,false,()->open(url));b.setMaxLines(2);
                LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-1,1);if(k>i)p.leftMargin=dp(4);r.addView(b,p);}
        }
        return result;
    }
    private void drawInbox(){
        if(inboxRoot==null)return;
        LinearLayout root=inboxRoot;root.removeAllViews();
        int titleSize=compactInbox?14:18,bodySize=compactInbox?11:14;
        LinearLayout head=row();TextView title=text("Correspondence",titleSize,GOLD,true);title.setSingleLine();title.setEllipsize(TextUtils.TruncateAt.END);head.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        TextView refresh=button("↻",14,false,()->refresh(true));refresh.setContentDescription("Refresh Runagaldr");head.addView(refresh,new LinearLayout.LayoutParams(dp(26),dp(25)));root.addView(head);
        LinearLayout tabs=row();TextView a=button("New"+(mail==null?"":" ("+mail.unread+")"),bodySize,unreadOnly,()->{unreadOnly=true;drawInbox();});
        TextView b=button("Recent",bodySize,!unreadOnly,()->{unreadOnly=false;drawInbox();});tabs.addView(a,new LinearLayout.LayoutParams(0,-2,1));LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(0,-2,1);bp.leftMargin=dp(3);tabs.addView(b,bp);root.addView(tabs);
        ScrollView scroll=new ScrollView(activity);scroll.setFillViewport(false);LinearLayout messages=column();scroll.addView(messages);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        List<MailItem> items=mail==null?Collections.emptyList():unreadOnly?mail.news:mail.recent;
        if(!mailStatus.isEmpty()){TextView status=text(mailStatus,bodySize,MUTED,false);status.setPadding(0,dp(3),0,dp(2));messages.addView(status);}
        if(items.isEmpty()&&mail!=null)messages.addView(text(unreadOnly?"No unread mail":"No recent mail",bodySize,MUTED,false));
        for(MailItem item:items){
            LinearLayout entry=column();entry.setPadding(dp(2),dp(4),dp(2),dp(3));
            TextView sender=text((item.unread?"• ":"")+item.from,bodySize,GOLD,true);sender.setSingleLine();sender.setEllipsize(TextUtils.TruncateAt.END);entry.addView(sender);
            TextView subject=text(item.subject,bodySize,MUTED,false);subject.setSingleLine();subject.setEllipsize(TextUtils.TruncateAt.END);entry.addView(subject);
            entry.setFocusable(true);entry.setOnClickListener(v->new AlertDialog.Builder(activity).setTitle(item.subject).setMessage(item.from+"\n"+item.date+"\n\nRead the full message in webmail.").setNegativeButton("Close",null).setPositiveButton("Webmail",(d,i)->open(WEBMAIL)).show());
            messages.addView(entry);View line=new View(activity);line.setBackgroundColor(0x55b78a5a);messages.addView(line,new LinearLayout.LayoutParams(-1,dp(1)));
        }
        TextView web=button("Open webmail ↗",bodySize,false,()->open(WEBMAIL));root.addView(web);
    }
    private void drawAnalytics(){
        if(analyticsRoot==null)return;
        LinearLayout root=analyticsRoot;root.removeAllViews();int size=compactAnalytics?11:14;
        TextView title=text("Readership · 7 days",compactAnalytics?13:17,INK,true);title.setGravity(Gravity.CENTER);root.addView(title);
        if(stats==null){
            TextView status=text(statsStatus,size,INK,false);status.setGravity(Gravity.CENTER);root.addView(status,new LinearLayout.LayoutParams(-1,0,1));
            status.setOnClickListener(v->analyticsLogin());status.setFocusable(true);
            TextView action=text("Sign in / open ↗",size,INK,true);action.setGravity(Gravity.CENTER);action.setOnClickListener(v->analyticsLogin());root.addView(action);return;
        }
        int available=stats.optInt("availableDays",0);
        String visits=stats.isNull("visits")?"—":String.format(Locale.getDefault(),"%,d",stats.optLong("visits"));
        String views=stats.isNull("pageViews")?"—":String.format(Locale.getDefault(),"%,d",stats.optLong("pageViews"));
        LinearLayout metrics=row();for(String label:new String[]{visits+" visits",views+" views"}){TextView t=text(label,size,INK,true);t.setGravity(Gravity.CENTER);metrics.addView(t,new LinearLayout.LayoutParams(0,-2,1));}root.addView(metrics);
        JSONArray days=stats.optJSONArray("days");View chart=new View(activity){
            final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas c){
                if(days==null||days.length()==0)return;
                float w=getWidth()/(float)days.length();long max=1;
                for(int i=0;i<days.length();i++){JSONObject d=days.optJSONObject(i);if(d!=null&&!d.isNull("pageViews"))max=Math.max(max,d.optLong("pageViews"));}
                for(int i=0;i<days.length();i++){JSONObject d=days.optJSONObject(i);if(d==null||d.isNull("pageViews"))continue;long n=d.optLong("pageViews");paint.setColor(0xff855b2f);float height=Math.max(dp(1),getHeight()*(float)n/max);c.drawRect(i*w+w*.2f,getHeight()-height,(i+1)*w-w*.2f,getHeight(),paint);}
            }
        };chart.setContentDescription("Daily page views for available days");root.addView(chart,new LinearLayout.LayoutParams(-1,0,1));
        String footer=statsStatus.isEmpty()?(available==7?"Open analytics ↗":available+"/7 days available ↗"):statsStatus;
        TextView link=text(footer,compactAnalytics?10:12,INK,false);link.setGravity(Gravity.CENTER);link.setSingleLine();link.setEllipsize(TextUtils.TruncateAt.END);link.setOnClickListener(v->open(SITE+"/dashboard/analytics/"));root.addView(link);
    }
    void tick(){refresh(false);}
    private void refresh(boolean force){
        if(closed||busy||(!force&&SystemClock.elapsedRealtime()-lastAttempt<120000))return;
        if(inboxRoot==null&&analyticsRoot==null&&!force)return;
        lastAttempt=SystemClock.elapsedRealtime();busy=true;final int ticket=generation;
        final String secret=prefs.getString(SECRET,"");final String cookies=CookieManager.getInstance().getCookie(SITE);
        worker.execute(()->{
            Mail nextMail=null;JSONObject nextStats=null;String m=secret.isEmpty()?"Connect mailbox":"",s="";
            if(!secret.isEmpty())try{nextMail=loadMail(decrypt(secret));}catch(Exception e){m="Mail unavailable · check connection";}
            try{if(cookies==null||cookies.isEmpty())s="Sign in to analytics";else nextStats=loadStats(cookies);}catch(SecurityException e){s="Sign in to analytics";}catch(Exception e){s="Analytics unavailable";}
            final Mail fm=nextMail;final JSONObject fs=nextStats;final String ms=m,ss=s;
            activity.runOnUiThread(()->{
                busy=false;if(closed)return;if(ticket!=generation){refresh(true);return;}
                if(fm!=null)mail=fm;else if(secret.isEmpty())mail=null;
                if(fs!=null)stats=fs;else if(ss.startsWith("Sign in"))stats=null;
                mailStatus=ms;statsStatus=ss;drawInbox();drawAnalytics();
            });
        });
    }
    void mailSettings(){
        EditText password=new EditText(activity);password.setSingleLine(true);password.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);password.setHint("Mailbox password");
        LinearLayout content=column();content.setPadding(dp(16),dp(8),dp(16),dp(8));content.addView(text(MAILBOX,15,GOLD,true));content.addView(password);
        new AlertDialog.Builder(activity).setTitle("Runagaldr mailbox").setMessage("Connect directly to Hostinger over verified TLS. Only message headers are fetched; messages remain unread. Password stays encrypted on this device.").setView(content).setNegativeButton("Cancel",null).setNeutralButton("Disconnect",(d,i)->{generation++;prefs.edit().remove(SECRET).apply();mail=null;mailStatus="Connect mailbox";drawInbox();}).setPositiveButton("Connect",(d,i)->{
            String value=password.getText().toString();password.setText("");if(value.isEmpty())return;
            try{prefs.edit().putString(SECRET,encrypt(value)).apply();generation++;mail=null;mailStatus="Connecting…";drawInbox();refresh(true);}catch(Exception e){Toast.makeText(activity,"Could not save encrypted mailbox credentials.",Toast.LENGTH_LONG).show();}
        }).show();
    }
    void analyticsLogin(){
        WebView browser=new WebView(activity);browser.getSettings().setAllowFileAccess(false);browser.getSettings().setAllowContentAccess(false);
        browser.getSettings().setJavaScriptEnabled(false);CookieManager.getInstance().setAcceptThirdPartyCookies(browser,false);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){Uri u=request.getUrl();return !"https".equals(u.getScheme())||!"runagaldr.com".equalsIgnoreCase(u.getHost());}
        });
        browser.loadUrl(SITE+"/dashboard/analytics/");
        AlertDialog dialog=new AlertDialog.Builder(activity).setTitle("Runagaldr sign in").setView(browser).setPositiveButton("Done",null).setNegativeButton("Cancel",null).create();
        dialog.setOnDismissListener(d->{browser.stopLoading();browser.destroy();CookieManager.getInstance().flush();generation++;stats=null;statsStatus="Checking session…";drawAnalytics();refresh(true);});
        dialog.show();
    }
    private SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(ks.containsAlias(KEY))return (SecretKey)ks.getKey(KEY,null);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return gen.generateKey();
    }
    private String encrypt(String password)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(password.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
    }
    private String decrypt(String secret)throws Exception{
        String[] pieces=secret.split(":",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(pieces[0],Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(pieces[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }
    private static final class MailItem {
        final String from,subject,date;final boolean unread;
        MailItem(String f,String s,String d,boolean u){from=f;subject=s;date=d;unread=u;}
    }
    private static final class Mail {
        final int unread;final List<MailItem> news,recent;
        Mail(int n,List<MailItem> u,List<MailItem> r){unread=n;news=u;recent=r;}
    }
    private static Mail loadMail(String password)throws Exception{
        Properties p=new Properties();p.put("mail.imaps.ssl.enable","true");p.put("mail.imaps.ssl.checkserveridentity","true");
        p.put("mail.imaps.connectiontimeout","10000");p.put("mail.imaps.timeout","12000");p.put("mail.imaps.writetimeout","12000");p.put("mail.imaps.peek","true");
        Session session=Session.getInstance(p);Store store=session.getStore("imaps");Folder folder=null;
        try{
            store.connect("imap.hostinger.com",993,MAILBOX,password);folder=store.getFolder("INBOX");folder.open(Folder.READ_ONLY);
            int count=folder.getMessageCount();Message[] recent=count==0?new Message[0]:folder.getMessages(Math.max(1,count-39),count);
            Message[] unread=folder.search(new FlagTerm(new Flags(Flags.Flag.SEEN),false));int unreadCount=unread.length;
            if(unread.length>40)unread=Arrays.copyOfRange(unread,unread.length-40,unread.length);
            return new Mail(unreadCount,headers(folder,unread),headers(folder,recent));
        }finally{try{if(folder!=null&&folder.isOpen())folder.close(false);}finally{if(store.isConnected())store.close();}}
    }
    private static List<MailItem> headers(Folder folder,Message[] messages)throws Exception{
        List<MailItem> out=new ArrayList<>();if(messages.length==0)return out;
        FetchProfile fetch=new FetchProfile();fetch.add(FetchProfile.Item.ENVELOPE);fetch.add(FetchProfile.Item.FLAGS);folder.fetch(messages,fetch);
        for(int i=messages.length-1;i>=0;i--){Message msg=messages[i];Address[] from=msg.getFrom();String sender="Unknown sender";
            if(from!=null&&from.length>0){Address first=from[0];sender=first instanceof InternetAddress?((InternetAddress)first).toUnicodeString():first.toString();}
            String subject=msg.getSubject();Date date=msg.getReceivedDate();if(date==null)date=msg.getSentDate();
            out.add(new MailItem(sender,subject==null?"(No subject)":subject,date==null?"":DateFormat.getDateTimeInstance().format(date),!msg.isSet(Flags.Flag.SEEN)));
        }return out;
    }
    private static JSONObject loadStats(String cookie)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(SITE+"/api/launcher-readership.php").openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setRequestProperty("Cookie",cookie);c.setRequestProperty("Accept","application/json");
        try{int status=c.getResponseCode();if(status==401||status==403)throw new SecurityException();if(status!=200)throw new java.io.IOException("HTTP status");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[2048];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>32768)throw new java.io.IOException("Response too large");out.write(buffer,0,n);}JSONObject result=new JSONObject(out.toString("UTF-8"));if(!result.has("availableDays")||result.optJSONArray("days")==null)throw new java.io.IOException("Invalid analytics response");return result;}
        }finally{c.disconnect();}
    }
}

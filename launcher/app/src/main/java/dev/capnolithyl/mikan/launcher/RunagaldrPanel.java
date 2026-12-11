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
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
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
import javax.mail.Multipart;
import javax.mail.Part;
import javax.mail.UIDFolder;
import javax.mail.internet.MimeMessage;
import com.sun.mail.imap.IMAPMessage;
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
    private static final int MAX_MESSAGE_BYTES=512*1024, MAX_PREVIEW_CHARS=60000;
    private static final int INK=0xff513217, GOLD=0xffffdeb0, MUTED=0xffe2ba93;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService previewWorker=Executors.newSingleThreadExecutor();
    private android.app.Dialog previewDialog;
    private boolean previewBusy;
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
    void close(){closed=true;generation++;detach();if(previewDialog!=null)previewDialog.dismiss();worker.shutdownNow();previewWorker.shutdownNow();}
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
            entry.setFocusable(true);entry.setOnClickListener(v->showMessage(item));
            messages.addView(entry);View line=new View(activity);line.setBackgroundColor(0x55b78a5a);messages.addView(line,new LinearLayout.LayoutParams(-1,dp(1)));
        }
        TextView web=button("Open webmail ↗",bodySize,false,()->open(WEBMAIL));root.addView(web);
    }
    private void drawAnalytics(){
        if(analyticsRoot==null)return;
        LinearLayout root=analyticsRoot;root.removeAllViews();int size=compactAnalytics?11:14;
        TextView title=text("Readership · 7 days",compactAnalytics?11:16,INK,true);title.setSingleLine();title.setEllipsize(TextUtils.TruncateAt.END);title.setGravity(Gravity.CENTER);root.addView(title);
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
                if(days==null||days.length()==0||getWidth()<=dp(8)||getHeight()<=dp(8))return;
                float pad=dp(4), width=getWidth()-2*pad,height=getHeight()-2*pad;
                long max=1;
                for(int i=0;i<days.length();i++){JSONObject d=days.optJSONObject(i);if(d!=null&&!d.isNull("pageViews"))max=Math.max(max,d.optLong("pageViews"));}
                paint.setColor(0x40855b2f);paint.setStrokeWidth(dp(1));c.drawLine(pad,pad+height,pad+width,pad+height,paint);
                paint.setColor(0xff805025);paint.setStrokeWidth(dp(2));paint.setStrokeCap(Paint.Cap.ROUND);
                boolean previous=false;float lastX=0,lastY=0;
                for(int i=0;i<days.length();i++){
                    JSONObject d=days.optJSONObject(i);
                    if(d==null||d.isNull("pageViews")){previous=false;continue;}
                    float x=pad+(days.length()==1?width/2:width*i/(days.length()-1));
                    float y=pad+height*(1f-Math.max(0,d.optLong("pageViews"))/(float)max);
                    if(previous)c.drawLine(lastX,lastY,x,y,paint);
                    c.drawCircle(x,y,dp(2),paint);previous=true;lastX=x;lastY=y;
                }
            }
        };chart.setContentDescription("Seven-day page views line graph; missing dates have gaps");root.addView(chart,new LinearLayout.LayoutParams(-1,0,1));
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
        new AlertDialog.Builder(activity).setTitle("Runagaldr mailbox").setMessage("Connect directly to Hostinger over verified TLS. Message headers are refreshed automatically; opening a message fetches a read-only text preview. Messages remain unread. Password stays encrypted on this device.").setView(content).setNegativeButton("Cancel",null).setNeutralButton("Disconnect",(d,i)->{generation++;prefs.edit().remove(SECRET).apply();mail=null;mailStatus="Connect mailbox";drawInbox();}).setPositiveButton("Connect",(d,i)->{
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
        final String from,subject,date;final boolean unread;final long uid,uidValidity;
        MailItem(String f,String s,String d,boolean u,long id,long validity){from=f;subject=s;date=d;unread=u;uid=id;uidValidity=validity;}
    }
    private static final class Mail {
        final int unread;final List<MailItem> news,recent;
        Mail(int n,List<MailItem> u,List<MailItem> r){unread=n;news=u;recent=r;}
    }
    private static Mail loadMail(String password)throws Exception{
        Session session=mailSession();Store store=session.getStore("imaps");Folder folder=null;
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
        UIDFolder uids=(UIDFolder)folder;long validity=uids.getUIDValidity();
        FetchProfile fetch=new FetchProfile();fetch.add(FetchProfile.Item.ENVELOPE);fetch.add(FetchProfile.Item.FLAGS);fetch.add(UIDFolder.FetchProfileItem.UID);folder.fetch(messages,fetch);
        for(int i=messages.length-1;i>=0;i--){Message msg=messages[i];Address[] from=msg.getFrom();String sender="Unknown sender";
            if(from!=null&&from.length>0){Address first=from[0];sender=first instanceof InternetAddress?((InternetAddress)first).toUnicodeString():first.toString();}
            String subject=msg.getSubject();Date date=msg.getReceivedDate();if(date==null)date=msg.getSentDate();
            out.add(new MailItem(sender,subject==null?"(No subject)":subject,date==null?"":DateFormat.getDateTimeInstance().format(date),!msg.isSet(Flags.Flag.SEEN),uids.getUID(msg),validity));
        }return out;
    }
    private static Session mailSession(){
        Properties p=new Properties();p.put("mail.imaps.ssl.enable","true");p.put("mail.imaps.ssl.checkserveridentity","true");
        p.put("mail.imaps.connectiontimeout","10000");p.put("mail.imaps.timeout","12000");p.put("mail.imaps.writetimeout","12000");p.put("mail.imaps.peek","true");
        return Session.getInstance(p);
    }
    private void showMessage(MailItem item){
        if(closed||previewDialog!=null)return;
        if(previewBusy){Toast.makeText(activity,"Previous preview is still closing.",Toast.LENGTH_SHORT).show();return;}
        String secret=prefs.getString(SECRET,"");
        if(secret.isEmpty()){mailSettings();return;}
        if(item.uid<=0||item.uidValidity<=0){Toast.makeText(activity,"Refresh the inbox first.",Toast.LENGTH_SHORT).show();return;}
        final int ticket=generation;
        android.app.Dialog dialog=new android.app.Dialog(activity);
        dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
        LinearLayout paper=column();
        android.graphics.Bitmap texture=android.graphics.BitmapFactory.decodeResource(activity.getResources(),R.drawable.runagaldr_mail_parchment);
        if(texture!=null)paper.setBackground(new ParchmentDrawable(texture,dp(46)));
        else paper.setBackground(box(0xfff1d29a,0xff9d6a35));
        paper.setPadding(dp(30),dp(30),dp(30),dp(24));
        LinearLayout body=column();
        TextView title=text(item.subject,19,0xff422813,true);title.setTextIsSelectable(true);title.setPadding(0,0,0,dp(12));body.addView(title);
        TextView sender=text(item.from,14,INK,true);sender.setTextIsSelectable(true);body.addView(sender);
        TextView date=text(item.date,12,0xff79502d,false);date.setPadding(0,dp(4),0,dp(10));body.addView(date);
        View rule=new View(activity);rule.setBackgroundColor(0x55855b2f);body.addView(rule,new LinearLayout.LayoutParams(-1,dp(1)));
        TextView copy=text("Loading message…",15,0xff422813,false);copy.setTypeface(Typeface.DEFAULT);copy.setPadding(0,dp(12),0,dp(12));copy.setLineSpacing(dp(3),1f);copy.setTextIsSelectable(true);copy.setHighlightColor(0x66b88239);body.addView(copy);
        ScrollView scroll=new ScrollView(activity);scroll.setFillViewport(false);scroll.addView(body);
        paper.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        View footerRule=new View(activity);footerRule.setBackgroundColor(0x55855b2f);paper.addView(footerRule,new LinearLayout.LayoutParams(-1,dp(1)));
        LinearLayout footer=row();
        footer.addView(paperAction("Webmail ↗",()->{dialog.dismiss();open(WEBMAIL);}),new LinearLayout.LayoutParams(0,dp(48),1));
        footer.addView(paperAction("Close",dialog::dismiss),new LinearLayout.LayoutParams(0,dp(48),1));
        paper.addView(footer,new LinearLayout.LayoutParams(-1,-2));
        dialog.setContentView(paper);
        dialog.setCanceledOnTouchOutside(true);
        previewDialog=dialog;dialog.setOnDismissListener(d->{if(previewDialog==dialog)previewDialog=null;copy.setText("");});
        dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT));
            window.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);window.setDimAmount(.62f);
            View decor=activity.getWindow().getDecorView();
            int width=decor.getWidth()>0?decor.getWidth():activity.getResources().getDisplayMetrics().widthPixels;
            int height=decor.getHeight()>0?decor.getHeight():activity.getResources().getDisplayMetrics().heightPixels;
            window.setLayout(Math.min(dp(520),Math.max(1,width-dp(12))),Math.min(dp(760),Math.max(1,(int)(height*.80f))));
        }
        previewBusy=true;
        previewWorker.execute(()->{
            String result;
            try{result=loadMessage(decrypt(secret),item);}catch(PreviewException e){result=e.getMessage();}catch(Exception e){result="Could not load this message. Refresh the inbox or open webmail.";}
            final String message=result;
            activity.runOnUiThread(()->{
                previewBusy=false;if(closed||previewDialog!=dialog||!dialog.isShowing())return;
                if(ticket!=generation){copy.setText("Connection changed. Close and reopen this message.");return;}
                copy.setText(message);
            });
        });
    }
    private android.widget.Button paperAction(String label,Runnable action){
        android.widget.Button button=new android.widget.Button(activity);
        button.setText(label);button.setTextColor(INK);button.setTextSize(14);button.setAllCaps(false);button.setTypeface(Typeface.create("serif",Typeface.BOLD));button.setMinWidth(0);button.setPadding(dp(2),0,dp(2),0);
        button.setBackground(new android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(0x3379502d),null,new android.graphics.drawable.ColorDrawable(android.graphics.Color.WHITE)));
        button.setOnClickListener(v->action.run());return button;
    }
    /** Nine-slice paper texture: keeps decorative corners proportionate at different sizes. */
    private static final class ParchmentDrawable extends android.graphics.drawable.Drawable{
        private final android.graphics.Bitmap bitmap;
        private final int edge;
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        ParchmentDrawable(android.graphics.Bitmap bitmap,int edge){this.bitmap=bitmap;this.edge=edge;}
        @Override public void draw(Canvas canvas){
            android.graphics.Rect bounds=getBounds();
            if(bounds.isEmpty())return;
            int w=bitmap.getWidth(),h=bitmap.getHeight(),sx=Math.max(1,w/4),sy=Math.max(1,h/5);
            int dx=Math.min(edge,bounds.width()/3),dy=Math.min(edge,bounds.height()/3);
            int[] xs={0,sx,w-sx,w},ys={0,sy,h-sy,h};
            int[] xd={bounds.left,bounds.left+dx,bounds.right-dx,bounds.right},yd={bounds.top,bounds.top+dy,bounds.bottom-dy,bounds.bottom};
            for(int y=0;y<3;y++)for(int x=0;x<3;x++){
                canvas.drawBitmap(bitmap,new android.graphics.Rect(xs[x],ys[y],xs[x+1],ys[y+1]),new android.graphics.Rect(xd[x],yd[y],xd[x+1],yd[y+1]),paint);
            }
        }
        @Override public void setAlpha(int alpha){paint.setAlpha(alpha);invalidateSelf();}
        @Override public void setColorFilter(android.graphics.ColorFilter filter){paint.setColorFilter(filter);invalidateSelf();}
        @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
    }
    private static final class PreviewException extends IOException{
        PreviewException(String message){super(message);}
    }
    private static String loadMessage(String password,MailItem item)throws Exception{
        Session session=mailSession();Store store=session.getStore("imaps");Folder folder=null;
        try{
            store.connect("imap.hostinger.com",993,MAILBOX,password);folder=store.getFolder("INBOX");folder.open(Folder.READ_ONLY);
            UIDFolder uids=(UIDFolder)folder;
            if(uids.getUIDValidity()!=item.uidValidity)throw new PreviewException("Mailbox changed. Refresh the inbox and try again.");
            Message message=uids.getMessageByUID(item.uid);
            if(!(message instanceof IMAPMessage)||message.isExpunged())throw new PreviewException("This message is no longer in the inbox. Refresh the list.");
            int size=message.getSize();
            if(size>MAX_MESSAGE_BYTES)throw new PreviewException("This message is too large for a local preview (512 KB limit). Open webmail to read it.");
            IMAPMessage remote=(IMAPMessage)message;remote.setPeek(true);
            byte[] raw;
            try(InputStream in=remote.getMimeStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[8192];int n;
                while((n=in.read(buffer))!=-1){if(out.size()+n>MAX_MESSAGE_BYTES)throw new PreviewException("This message is too large for a local preview (512 KB limit). Open webmail to read it.");out.write(buffer,0,n);}
                raw=out.toByteArray();
            }
            // Parse locally from the bounded MIME source. Never use WebView, remote images,
            // clickable HTML, or attachment viewers for untrusted email.
            MimeMessage local=new MimeMessage(session,new ByteArrayInputStream(raw));
            String body=bodyText(local,0,new int[]{0});
            if(body==null||body.trim().isEmpty())return "No readable message text. Open webmail for attachments or other content.";
            body=body.trim();
            return body.length()>MAX_PREVIEW_CHARS?body.substring(0,MAX_PREVIEW_CHARS)+"\n\n[Preview truncated. Open webmail for the rest.]":body;
        }finally{try{if(folder!=null&&folder.isOpen())folder.close(false);}finally{if(store.isConnected())store.close();}}
    }
    private static String bodyText(Part part,int depth,int[] count)throws Exception{
        if(depth>10||++count[0]>100)return null;
        if(Part.ATTACHMENT.equalsIgnoreCase(part.getDisposition())||part.getFileName()!=null)return null;
        if(part.isMimeType("text/plain")||part.isMimeType("text/html")){
            Object content=part.getContent();
            if(!(content instanceof String))return null;
            String value=(String)content;
            if(part.isMimeType("text/html")){
                // Html.fromHtml uses no network without an ImageGetter. Remove active and
                // decorative elements and discard all spans, including URL and image spans.
                value=value.replaceAll("(?is)<(script|style|head)\\b[^>]*>.*?</\\1\\s*>","").replaceAll("(?is)<img\\b[^>]*>","");
                value=android.text.Html.fromHtml(value,android.text.Html.FROM_HTML_MODE_LEGACY).toString();
            }
            return value;
        }
        if(part.isMimeType("multipart/*")){
            Object content=part.getContent();if(!(content instanceof Multipart))return null;
            Multipart multi=(Multipart)content;
            if(part.isMimeType("multipart/alternative")){
                // Prefer actual plain-text alternatives; otherwise use the readable HTML text.
                for(int i=0;i<multi.getCount()&&count[0]<100;i++){Part child=multi.getBodyPart(i);if(child.isMimeType("text/plain")){String v=bodyText(child,depth+1,count);if(v!=null&&!v.trim().isEmpty())return v;}}
            }
            for(int i=0;i<multi.getCount()&&count[0]<100;i++){String v=bodyText(multi.getBodyPart(i),depth+1,count);if(v!=null&&!v.trim().isEmpty())return v;}
        }
        return null;
    }
    private static JSONObject loadStats(String cookie)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(SITE+"/api/launcher-readership.php").openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setRequestProperty("Cookie",cookie);c.setRequestProperty("Accept","application/json");
        try{int status=c.getResponseCode();if(status==401||status==403)throw new SecurityException();if(status!=200)throw new java.io.IOException("HTTP status");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[2048];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>32768)throw new java.io.IOException("Response too large");out.write(buffer,0,n);}JSONObject result=new JSONObject(out.toString("UTF-8"));if(!result.has("availableDays")||result.optJSONArray("days")==null)throw new java.io.IOException("Invalid analytics response");return result;}
        }finally{c.disconnect();}
    }
}

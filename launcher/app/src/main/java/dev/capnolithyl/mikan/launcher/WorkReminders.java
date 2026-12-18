package dev.capnolithyl.mikan.launcher;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.content.res.ColorStateList;
import android.text.TextUtils;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;

/** Local one-shot alarms, independent daily acknowledgement and a small opt-in dashboard. */
final class WorkReminders {
    private static final String CHANNEL="mikan_work_reminders",PACKAGE="com.paylocity.paylocitymobile";
    private static final String FIRE="dev.capnolithyl.mikan.work.FIRE",DONE="dev.capnolithyl.mikan.work.DONE",SKIP="dev.capnolithyl.mikan.work.SKIP";
    private static final int FLAGS=PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE;
    private static final int ID=7300;
    private static final String[] LABEL={"Clock in","Clock out"};
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("mikan_work_reminders",Context.MODE_PRIVATE);}
    private static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
    private static int minute(SharedPreferences p,int k){return p.getInt("minute"+k,k==0?540:1020);}
    private static boolean day(SharedPreferences p,LocalDate d){return (p.getInt("days",31)&(1<<(d.getDayOfWeek().getValue()-1)))!=0;}
    private static String status(SharedPreferences p,int k,LocalDate d){return d.toString().equals(p.getString("date"+k,""))?p.getString("status"+k,"pending"):"pending";}
    private static boolean pending(SharedPreferences p,int k,LocalDate d){return "pending".equals(status(p,k,d));}
    private static long due(LocalDate d,int minute){return d.atTime(minute/60,minute%60).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();}
    private static int attempts(SharedPreferences p,int k,LocalDate d){return d.toString().equals(p.getString("attemptDate"+k,""))?p.getInt("attempt"+k,0):0;}
    private static NotificationManager notifications(Context c){return c.getSystemService(NotificationManager.class);}
    private static boolean allowed(Context c){return (Build.VERSION.SDK_INT<33||c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)&&notifications(c).areNotificationsEnabled();}
    private static boolean exact(Context c){return Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();}
    private static void channel(Context c){
        NotificationChannel ch=new NotificationChannel(CHANNEL,"Mikan work reminders",NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Local clock-in and clock-out reminders");ch.enableVibration(true);notifications(c).createNotificationChannel(ch);
    }
    private static PendingIntent broadcast(Context c,String action,int k,LocalDate d,int code){
        Intent i=new Intent(c,WorkReminderReceiver.class).setAction(action).putExtra("kind",k).putExtra("date",d.toString());
        return PendingIntent.getBroadcast(c,code,i,FLAGS);
    }
    private static void cancel(Context c,int k){
        PendingIntent pi=PendingIntent.getBroadcast(c,ID+k,new Intent(c,WorkReminderReceiver.class).setAction(FIRE),PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
        if(pi!=null)c.getSystemService(AlarmManager.class).cancel(pi);
    }
    static void schedule(Context c){for(int k=0;k<2;k++)schedule(c,k);}
    private static void schedule(Context c,int k){
        cancel(c,k); SharedPreferences p=prefs(c);LocalDate today=LocalDate.now();
        if(!enabled(c)||!allowed(c)){notifications(c).cancel(ID+k);return;}
        channel(c);
        NotificationChannel ch=notifications(c).getNotificationChannel(CHANNEL);
        if(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return;
        long now=System.currentTimeMillis();
        for(int offset=0;offset<=7;offset++){
            LocalDate d=today.plusDays(offset);
            if(!day(p,d)||!pending(p,k,d))continue;
            long when=due(d,minute(p,k));
            if(offset==0&&attempts(p,k,d)>0)when=Math.max(when,p.getLong("next"+k,when));
            if(when>=due(d.plusDays(1),0))continue;
            when=Math.max(now+1000,when);
            if(when>=due(d.plusDays(1),0))continue;
            PendingIntent pi=broadcast(c,FIRE,k,d,ID+k);
            AlarmManager am=c.getSystemService(AlarmManager.class);
            try{if(exact(c))am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,pi);else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,pi);}
            catch(SecurityException e){am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,pi);}
            return;
        }
    }
    static void receive(Context c,Intent i){
        String action=i.getAction();
        if(!FIRE.equals(action)&&!DONE.equals(action)&&!SKIP.equals(action)){
            if(Intent.ACTION_TIME_CHANGED.equals(action)||Intent.ACTION_TIMEZONE_CHANGED.equals(action)){
                prefs(c).edit().remove("next0").remove("next1").apply();
            }
            schedule(c);return;
        }
        int k=i.getIntExtra("kind",-1);if(k<0||k>1)return;
        LocalDate today=LocalDate.now();
        if(!today.toString().equals(i.getStringExtra("date"))){schedule(c,k);return;}
        if(DONE.equals(action)||SKIP.equals(action)){mark(c,k,DONE.equals(action)?"done":"skipped");return;}
        SharedPreferences p=prefs(c);
        if(!enabled(c)||!allowed(c)||!day(p,today)||!pending(p,k,today)||System.currentTimeMillis()<due(today,minute(p,k))){schedule(c,k);return;}
        int attempt=attempts(p,k,today);
        long next=p.getLong("next"+k,0);
        if(attempt>0&&System.currentTimeMillis()+500<next){schedule(c,k);return;}
        boolean festive=c.getSharedPreferences("launcher",Context.MODE_PRIVATE).getBoolean("mikanHolidayHints",true);
        String line=WorkReminderLines.choose(today,k,attempt,p.getString("last"+k,""),festive);
        long repeat=Math.max(5,p.getInt("repeat",5))*60000L;
        p.edit().putString("attemptDate"+k,today.toString()).putInt("attempt"+k,attempt+1).putLong("next"+k,System.currentTimeMillis()+repeat).putString("last"+k,line).commit();
        notify(c,k,today,attempt,line,festive);
        schedule(c,k);
    }
    private static Intent paylocity(Context c){return c.getPackageManager().getLaunchIntentForPackage(PACKAGE);}
    private static void openPaylocity(Activity a){
        Intent i=paylocity(a);
        if(i==null){Toast.makeText(a,"Paylocity app is not installed.",Toast.LENGTH_LONG).show();return;}
        try{a.startActivity(i);}catch(ActivityNotFoundException|SecurityException e){Toast.makeText(a,"Could not open Paylocity.",Toast.LENGTH_LONG).show();}
    }
    private static Drawable portrait(Context c,MikanExpression e,boolean festive){
        MikanHoliday h=festive?MikanHoliday.on(LocalDate.now()):null;
        return new ExpressionArt(c).get(e,h==null?null:h.asset);
    }
    private static void notify(Context c,int k,LocalDate d,int attempt,String line,boolean festive){
        channel(c);
        Notification.Builder b=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.mikan_icon)
            .setContentTitle("Mikan · "+LABEL[k]).setContentText(line).setStyle(new Notification.BigTextStyle().bigText(line))
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(false).setOnlyAlertOnce(false).setTimeoutAfter(Math.max(1000,due(d.plusDays(1),0)-System.currentTimeMillis()));
        Drawable art=portrait(c,WorkReminderLines.expression(attempt),festive&&attempt==0);
        if(art instanceof BitmapDrawable){Bitmap src=((BitmapDrawable)art).getBitmap();b.setLargeIcon(Bitmap.createScaledBitmap(src,128,128,true));}
        Intent app=paylocity(c);
        if(app!=null){
            PendingIntent open=PendingIntent.getActivity(c,ID+10+k,app,FLAGS);
            b.setContentIntent(open).addAction(new Notification.Action.Builder(null,"Open Paylocity",open).build());
        }
        b.addAction(new Notification.Action.Builder(null,"I did it",broadcast(c,DONE,k,d,ID+20+k)).build());
        b.addAction(new Notification.Action.Builder(null,"Skip today",broadcast(c,SKIP,k,d,ID+30+k)).build());
        try{notifications(c).notify(ID+k,b.build());}catch(SecurityException ignored){}
    }
    private static void mark(Context c,int k,String state){
        SharedPreferences p=prefs(c);
        SharedPreferences.Editor edit=p.edit().putString("date"+k,LocalDate.now().toString()).putString("status"+k,state)
            .remove("attemptDate"+k).remove("attempt"+k).remove("next"+k);
        if("done".equals(state)||"skipped".equals(state)){
            edit.putString("feedback",WorkReminderLines.pick("done".equals(state)?WorkReminderLines.DONE:WorkReminderLines.SKIPPED,p.getString("feedback","")))
                .putString("feedbackDate",LocalDate.now().toString());
        }else edit.remove("feedbackDate");
        edit.commit();
        notifications(c).cancel(ID+k);schedule(c,k);
    }
    private static int dp(Context c,int n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    private static TextView text(Context c,String s,int size){TextView t=new TextView(c);t.setText(s);t.setTextSize(size);t.setTextColor(0xffffe9d5);return t;}
    private static LinearLayout col(Context c){LinearLayout l=new LinearLayout(c);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private static GradientDrawable shape(Context c,int color,int stroke,int radius){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(c,radius));if(stroke!=0)d.setStroke(dp(c,1),stroke);return d;
    }
    private static TextView button(Context c,String s,Runnable run){
        TextView b=text(c,s,13);b.setTextColor(0xffffbf88);b.setGravity(Gravity.CENTER);b.setPadding(dp(c,7),dp(c,8),dp(c,7),dp(c,8));
        b.setMinHeight(dp(c,40));b.setBackground(shape(c,0xff513b31,0x778b6047,10));b.setForeground(MikanTheme.ripple(c,10));b.setFocusable(true);b.setOnClickListener(v->run.run());return b;
    }
    static Dashboard widget(Activity a){return new Dashboard(a);}
    static Dashboard artworkWidget(Activity a){return new Dashboard(a,true);}
    /** No separate daily dialog; the existing foreground launcher tick refreshes only changed state. */
    static final class Dashboard extends LinearLayout {
        private final Activity activity;
        private final ExpressionArt artwork;
        private final boolean illustrated;
        private String signature="";
        private final LinearLayout body;
        private final java.util.ArrayList<TextView> buttons=new java.util.ArrayList<>(),names=new java.util.ArrayList<>(),states=new java.util.ArrayList<>();
        private ImageView portraitView;
        private TextView titleView,hintView,gearView;
        private LinearLayout header,footer;
        private final java.util.ArrayList<LinearLayout> shifts=new java.util.ArrayList<>();
        private int tier=-1,portraitSize=-1;
        Dashboard(Activity a){this(a,false);}
        Dashboard(Activity a,boolean illustrated){
            super(a);activity=a;this.illustrated=illustrated;artwork=new ExpressionArt(a);setOrientation(VERTICAL);setBackground(illustrated?null:MikanTheme.panel(a,18));setClipToOutline(!illustrated);
            body=illustrated?new HouseRuledLayout(a,518,137,87,99,67):col(a);
            // Internal scroll is only a fallback when the allocated rectangle is
            // too small for accessible controls. fillViewport distributes extra height.
            addView(illustrated?WidgetBody.containArtwork(body):WidgetBody.contain(body),new LinearLayout.LayoutParams(-1,-1));refresh();
        }
        @Override protected void onMeasure(int w,int h){
            float density=getResources().getDisplayMetrics().density;
            int width=View.MeasureSpec.getMode(w)==View.MeasureSpec.UNSPECIFIED?400:Math.round(View.MeasureSpec.getSize(w)/density);
            int height=View.MeasureSpec.getMode(h)==View.MeasureSpec.EXACTLY?Math.round(View.MeasureSpec.getSize(h)/density):230;
            int next=WidgetSizing.workTier(width,height,getResources().getConfiguration().fontScale);
            int pic=WidgetSizing.workPortrait(width,height,next);
            if(next!=tier||pic!=portraitSize){tier=next;portraitSize=pic;fit();}
            super.onMeasure(w,h);
        }
        private void fit(){
            int t=Math.max(0,tier);
            int pad=t==0?7:t==1?10:14;
            body.setPadding(dp(activity,pad),dp(activity,t==0?5:pad),dp(activity,pad),dp(activity,t==0?5:pad));
            if(portraitView==null)return;
            if(illustrated){fitIllustrated();return;}
            int pic=dp(activity,portraitSize<0?44:portraitSize);
            LinearLayout.LayoutParams p=(LinearLayout.LayoutParams)portraitView.getLayoutParams();p.width=pic;p.height=pic;portraitView.setLayoutParams(p);
            titleView.setTextSize(t==0?14:t==1?16:t==2?19:21);
            hintView.setTextSize(t==0?12:t==1?13:t==2?15:17);
            hintView.setMaxLines(t<2?2:t==2?3:5);
            for(TextView v:names)v.setTextSize(t==0?12:t==1?14:t==2?16:18);
            for(TextView v:states)v.setTextSize(t==0?11:t==1?12:t==2?14:15);
            int bh=t==0?34:t==1?40:t==2?46:52;
            for(TextView v:buttons){v.setTextSize(t==0?12:t==1?13:t==2?15:16);v.setMinHeight(dp(activity,bh));v.setPadding(dp(activity,5),dp(activity,t==0?5:8),dp(activity,5),dp(activity,t==0?5:8));}
            gearView.setTextSize(t<2?16:20);
            for(LinearLayout row:shifts){
                row.setPadding(0,dp(activity,t<2?1:4),0,dp(activity,t<2?1:4));
                for(int i=1;i<row.getChildCount();i++){
                    View v=row.getChildAt(i);LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)v.getLayoutParams();
                    boolean skip="Skip".contentEquals(((TextView)v).getText());
                    lp.width=dp(activity,skip?(t<2?58:68):(t<2?76:90));v.setLayoutParams(lp);
                }
            }
            header.setPadding(0,0,0,dp(activity,t==0?1:6));
            footer.setPadding(0,dp(activity,t==0?1:6),0,0);
        }
        private void fitIllustrated(){
            body.setPadding(dp(activity,2),0,dp(activity,2),0);
            titleView.setTextSize(15);titleView.setIncludeFontPadding(false);
            LinearLayout.LayoutParams portrait=(LinearLayout.LayoutParams)portraitView.getLayoutParams();
            portrait.width=dp(activity,53);portrait.height=dp(activity,53);portrait.rightMargin=dp(activity,8);portraitView.setLayoutParams(portrait);
            LinearLayout.LayoutParams gear=(LinearLayout.LayoutParams)gearView.getLayoutParams();gear.width=dp(activity,36);gearView.setLayoutParams(gear);
            hintView.setTextSize(11);hintView.setMaxLines(2);hintView.setIncludeFontPadding(false);
            for(TextView v:names){v.setTextSize(12);v.setMaxLines(2);v.setIncludeFontPadding(false);}
            for(TextView v:states){v.setTextSize(10);v.setIncludeFontPadding(false);}
            for(TextView v:buttons){v.setTextSize(11);v.setMinHeight(dp(activity,29));v.setPadding(dp(activity,4),dp(activity,3),dp(activity,4),dp(activity,3));}
            gearView.setTextSize(18);
            for(LinearLayout row:shifts){
                row.setPadding(0,dp(activity,2),0,dp(activity,2));
                for(int i=1;i<row.getChildCount();i++){
                    TextView v=(TextView)row.getChildAt(i);
                    LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)v.getLayoutParams();
                    lp.width=dp(activity,"Skip".contentEquals(v.getText())?42:58);v.setLayoutParams(lp);
                }
            }
            header.setGravity(Gravity.CENTER_VERTICAL);header.setPadding(0,0,0,0);footer.setPadding(0,0,0,0);
        }
        private void row(LinearLayout parent,View child,int width,boolean weight){
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(width,LayoutParams.WRAP_CONTENT,weight?1:0);lp.setMargins(dp(activity,2),dp(activity,1),dp(activity,2),dp(activity,1));parent.addView(child,lp);
        }
        private GradientDrawable boardButton(boolean primary){
            GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                primary?new int[]{0xffa46131,0xff87471e,0xff713919}:new int[]{0xe06b4227,0xe04a2a19,0xe054301d});
            d.setCornerRadius(dp(activity,9));d.setStroke(dp(activity,1),primary?0xbce5a05a:0x70d79958);
            return d;
        }
        private TextView compact(String s,Runnable run){
            TextView b=button(activity,s,run);b.setTextSize(12);b.setMinHeight(dp(activity,36));b.setPadding(dp(activity,5),dp(activity,6),dp(activity,5),dp(activity,6));b.setMaxLines(1);b.setEllipsize(TextUtils.TruncateAt.END);if(illustrated){HouseType.detail(b);b.setTextColor(HouseType.IVORY);b.setBackground(boardButton(false));b.setTextColor(0xffffd39b);}buttons.add(b);return b;
        }
        void refresh(){
            SharedPreferences p=prefs(activity);LocalDate date=LocalDate.now();boolean on=enabled(activity),workday=day(p,date);
            String in=status(p,0,date),out=status(p,1,date);
            int a0=attempts(p,0,date),a1=attempts(p,1,date);
            boolean festive=activity.getSharedPreferences("launcher",0).getBoolean("mikanHolidayHints",true);
            String feedback=date.toString().equals(p.getString("feedbackDate",""))?p.getString("feedback",""):"";
            int urgent=-1;if(workday&&on){if("pending".equals(out)&&System.currentTimeMillis()>=due(date,minute(p,1)))urgent=1;else if("pending".equals(in)&&System.currentTimeMillis()>=due(date,minute(p,0)))urgent=0;}
            String last=urgent>=0&&attempts(p,urgent,date)>0?p.getString("last"+urgent,""):"";
            String next=date+"|"+on+"|"+workday+"|"+in+"|"+out+"|"+minute(p,0)+"|"+minute(p,1)+"|"+a0+"|"+a1+"|"+urgent+"|"+last+"|"+feedback+"|"+festive+"|"+allowed(activity)+"|"+exact(activity);
            if(next.equals(signature))return;signature=next;body.removeAllViews();buttons.clear();names.clear();states.clear();shifts.clear();
            boolean complete=!"pending".equals(in)&&!"pending".equals(out);
            String message;MikanExpression exp;
            if(!on){message="Reminders are off. Tap the gear to enable.";exp=MikanExpression.SLEEPY;}
            else if(!workday||("skipped".equals(in)&&"skipped".equals(out))){message=feedback.isEmpty()?"No work reminders today. Time to nap!":feedback;exp=MikanExpression.SLEEPY;}
            else if(complete){message=feedback.isEmpty()?"All done for today! ♡":feedback;exp=MikanExpression.EXCITED;}
            else if(urgent>=0){message=last.isEmpty()?"Time to "+LABEL[urgent].toLowerCase(java.util.Locale.ROOT)+"!":last;exp=WorkReminderLines.expression(Math.max(0,attempts(p,urgent,date)-1));}
            else if(!allowed(activity)){message="Allow notifications so I can remind you.";exp=MikanExpression.CONCERNED;}
            else {message=feedback.isEmpty()?"I'll remind you when it's time. ♡":feedback;exp=MikanExpression.DEFAULT;}
            LinearLayout head=new LinearLayout(activity);header=head;head.setGravity(Gravity.CENTER_VERTICAL);
            ImageView pic=new ImageView(activity);portraitView=pic;pic.setScaleType(ImageView.ScaleType.CENTER_CROP);
            MikanHoliday holiday=festive?MikanHoliday.on(date):null;pic.setImageDrawable(artwork.get(exp,holiday!=null&&urgent<0?holiday.asset:null));
            pic.setBackground(shape(activity,illustrated?0xff684020:0xff49342b,0,illustrated?5:8));pic.setClipToOutline(true);head.addView(pic,new LinearLayout.LayoutParams(dp(activity,39),dp(activity,39)));if(illustrated){pic.setContentDescription("Mikan's work reminder expression");if(pic.getDrawable()==null)pic.setVisibility(View.GONE);}
            LinearLayout copy=col(activity);copy.setPadding(dp(activity,illustrated?0:7),0,dp(activity,3),0);
            TextView title=text(activity,"Work reminders",14);titleView=title;title.setTypeface(null,android.graphics.Typeface.BOLD);title.setMaxLines(1);copy.addView(title);
            TextView hint=text(activity,message,12);hintView=hint;hint.setTextColor(0xffe1bda9);hint.setMaxLines(2);hint.setEllipsize(TextUtils.TruncateAt.END);if(illustrated){HouseType.sign(title);title.setTypeface(android.graphics.Typeface.create("serif",android.graphics.Typeface.BOLD));HouseType.detail(hint);hint.setTextColor(HouseType.HONEY);}copy.addView(hint);
            head.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
            TextView gear=compact("⚙",()->manage(activity));gearView=gear;gear.setContentDescription("Configure work reminders");head.addView(gear,new LinearLayout.LayoutParams(dp(activity,42),-2));body.addView(head);
            for(int k=0;k<2;k++){
                final int kind=k;String state=status(p,k,date);
                LinearLayout line=new LinearLayout(activity);shifts.add(line);line.setGravity(Gravity.CENTER_VERTICAL);
                LinearLayout labels=col(activity);TextView name=text(activity,LABEL[k]+" · "+formatted(minute(p,k)),12);names.add(name);name.setMaxLines(1);name.setEllipsize(TextUtils.TruncateAt.END);if(illustrated){HouseType.sign(name);name.setTypeface(android.graphics.Typeface.create("serif",android.graphics.Typeface.NORMAL));}labels.addView(name);
                TextView info=text(activity,"done".equals(state)?"Confirmed ✓":"skipped".equals(state)?"Skipped":!on?"Off":!workday?"Day off":System.currentTimeMillis()>=due(date,minute(p,k))?"Reminder due":"Scheduled",11);
                states.add(info);if(illustrated)HouseType.detail(info);info.setTextColor("done".equals(state)?0xffb6c99a:0xffe1bda9);labels.addView(info);row(line,labels,0,true);
                if("pending".equals(state)){
                    TextView done=compact("I did it",()->{mark(activity,kind,"done");refresh();});done.setContentDescription("Confirm "+LABEL[k].toLowerCase(java.util.Locale.ROOT));row(line,done,dp(activity,76),false);
                    TextView skip=compact("Skip",()->{mark(activity,kind,"skipped");refresh();});skip.setContentDescription("Skip "+LABEL[k].toLowerCase(java.util.Locale.ROOT)+" today");row(line,skip,dp(activity,58),false);
                }else{TextView undo=compact("Undo",()->{mark(activity,kind,"pending");refresh();});undo.setContentDescription("Undo "+LABEL[k].toLowerCase(java.util.Locale.ROOT));row(line,undo,dp(activity,76),false);}
                body.addView(line,new LinearLayout.LayoutParams(-1,-2,1));
            }
            LinearLayout footer=new LinearLayout(activity);this.footer=footer;footer.setGravity(Gravity.CENTER_VERTICAL);
            TextView open=compact("Open Paylocity",()->openPaylocity(activity));open.setBackground(illustrated?boardButton(true):shape(activity,0xff8b563b,0xffad754f,10));open.setTextColor(0xffffe9d5);row(footer,open,0,true);
            TextView skip=compact(complete?"All done":"Skip today",()->{
                for(int k=0;k<2;k++)if(pending(p,k,LocalDate.now()))mark(activity,k,"skipped");
                refresh();
            });skip.setEnabled(!complete);skip.setAlpha(complete?.55f:1f);skip.setContentDescription("Skip all remaining work reminders today");row(footer,skip,0,true);body.addView(footer);fit();
        }
    }
    private static String formatted(int minute){return LocalTime.of(minute/60,minute%60).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT));}
    static void manage(Activity a){
        SharedPreferences p=prefs(a);LocalDate today=LocalDate.now();
        ScrollView scroll=new ScrollView(a);LinearLayout content=col(a);content.setPadding(dp(a,16),dp(a,8),dp(a,16),dp(a,8));scroll.addView(content);
        AlertDialog dialog=new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Work reminder settings").setView(scroll).setPositiveButton("Close",null).create();
        Runnable redraw=()->{dialog.dismiss();manage(a);};
        Switch toggle=new Switch(a);toggle.setText("Enable work reminders");toggle.setTextColor(0xffffe9d5);toggle.setThumbTintList(ColorStateList.valueOf(0xffffbf88));toggle.setTrackTintList(ColorStateList.valueOf(0xff79513d));toggle.setChecked(enabled(a));content.addView(toggle);
        toggle.setOnCheckedChangeListener((v,on)->{p.edit().putBoolean("enabled",on).commit();schedule(a);redraw.run();});
        if(!allowed(a))content.addView(button(a,"Allow notifications",()->{
            if(Build.VERSION.SDK_INT>=33&&a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)a.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},7310);
            else a.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,a.getPackageName()));
            dialog.dismiss();
        }));
        if(!exact(a)&&Build.VERSION.SDK_INT>=31)content.addView(button(a,"Allow precise reminder times",()->{
            try{a.startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+a.getPackageName())));}catch(ActivityNotFoundException ignored){}
            dialog.dismiss();
        }));
        content.addView(text(a,"Android may delay reminders in battery-saving mode. Confirmation is manual, not payroll verification.",12));
        for(int k=0;k<2;k++){
            final int kind=k;
            content.addView(text(a,LABEL[k]+" · "+formatted(minute(p,k)),15));
            content.addView(button(a,"Change "+LABEL[k].toLowerCase(java.util.Locale.ROOT)+" time",()->{
                int m=minute(p,kind);new TimePickerDialog(a,(v,h,min)->{
                    p.edit().putInt("minute"+kind,h*60+min).remove("attemptDate"+kind).remove("next"+kind).commit();notifications(a).cancel(ID+kind);schedule(a,kind);redraw.run();
                },m/60,m%60,android.text.format.DateFormat.is24HourFormat(a)).show();
            }));
        }
        content.addView(button(a,"Workdays",()->{
            String[] labels={"Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"};boolean[] checked=new boolean[7];int mask=p.getInt("days",31);
            for(int n=0;n<7;n++)checked[n]=(mask&(1<<n))!=0;
            new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Workdays").setMultiChoiceItems(labels,checked,(d,i,on)->checked[i]=on).setNegativeButton("Cancel",null).setPositiveButton("Save",(d,i)->{
                int next=0;for(int n=0;n<7;n++)if(checked[n])next|=1<<n;p.edit().putInt("days",next).commit();if(!day(p,LocalDate.now())){notifications(a).cancel(ID);notifications(a).cancel(ID+1);}schedule(a);redraw.run();
            }).show();
        }));
        content.addView(button(a,"Repeat every "+p.getInt("repeat",5)+" min",()->{
            int[] choices={5,10,15,30};String[] labels={"5 minutes","10 minutes","15 minutes","30 minutes"};
            new AlertDialog.Builder(a,R.style.MikanTaskDialog).setTitle("Repeat until confirmed or skipped").setItems(labels,(d,i)->{
                SharedPreferences.Editor e=p.edit().putInt("repeat",choices[i]);long next=System.currentTimeMillis()+choices[i]*60000L;
                for(int k=0;k<2;k++)if(attempts(p,k,LocalDate.now())>0)e.putLong("next"+k,next);
                e.commit();schedule(a);redraw.run();
            }).show();
        }));
        content.addView(text(a,"Holidays change Mikan's message, never your schedule. Use the home widget to confirm or skip anytime.",12));
        dialog.show();
    }
}

package dev.capnolithyl.mikan.launcher;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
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
        prefs(c).edit().putString("date"+k,LocalDate.now().toString()).putString("status"+k,state)
            .remove("attemptDate"+k).remove("attempt"+k).remove("next"+k).commit();
        notifications(c).cancel(ID+k);schedule(c,k);
    }
    private static int dp(Context c,int n){return Math.round(n*c.getResources().getDisplayMetrics().density);}
    private static TextView text(Context c,String s,int size){TextView t=new TextView(c);t.setText(s);t.setTextSize(size);t.setTextColor(0xffffe9d5);return t;}
    private static LinearLayout col(Context c){LinearLayout l=new LinearLayout(c);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private static Button button(Context c,String s,Runnable run){Button b=new Button(c);b.setText(s);b.setTextColor(0xffffbf88);b.setAllCaps(false);b.setOnClickListener(v->run.run());return b;}
    static View widget(Activity a){
        LinearLayout box=new LinearLayout(a);box.setGravity(Gravity.CENTER_VERTICAL);box.setPadding(dp(a,8),dp(a,4),dp(a,8),dp(a,4));
        ImageView art=new ImageView(a);art.setScaleType(ImageView.ScaleType.CENTER_CROP);art.setImageDrawable(portrait(a,MikanExpression.DEFAULT,a.getSharedPreferences("launcher",0).getBoolean("mikanHolidayHints",true)));
        box.addView(art,new LinearLayout.LayoutParams(dp(a,52),dp(a,52)));
        LinearLayout copy=col(a);copy.setPadding(dp(a,10),0,0,0);TextView title=text(a,"Work reminders",16);title.setMaxLines(1);copy.addView(title);
        TextView hint=text(a,"Confirm, skip today or edit times",12);hint.setMaxLines(2);copy.addView(hint);
        box.addView(copy,new LinearLayout.LayoutParams(0,-2,1));box.setBackground(MikanTheme.panel(a,18));box.setContentDescription("Work reminders. Manage today's clock-in and clock-out.");box.setOnClickListener(v->manage(a));box.setFocusable(true);return box;
    }
    private static String formatted(int minute){return LocalTime.of(minute/60,minute%60).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT));}
    static void manage(Activity a){
        SharedPreferences p=prefs(a);LocalDate today=LocalDate.now();
        ScrollView scroll=new ScrollView(a);LinearLayout content=col(a);content.setPadding(dp(a,16),dp(a,8),dp(a,16),dp(a,8));scroll.addView(content);
        AlertDialog dialog=new AlertDialog.Builder(a).setTitle("Mikan · Work reminders").setView(scroll).setPositiveButton("Close",null).create();
        Runnable redraw=()->{dialog.dismiss();manage(a);};
        ImageView art=new ImageView(a);art.setScaleType(ImageView.ScaleType.CENTER_CROP);
        art.setImageDrawable(portrait(a,MikanExpression.DEFAULT,a.getSharedPreferences("launcher",0).getBoolean("mikanHolidayHints",true)));
        LinearLayout.LayoutParams ap=new LinearLayout.LayoutParams(dp(a,88),dp(a,88));ap.gravity=Gravity.CENTER_HORIZONTAL;content.addView(art,ap);
        TextView greeting=text(a,p.getString("feedback","I'll remind you to clock in and out. ♡"),15);greeting.setGravity(Gravity.CENTER);content.addView(greeting);
        Switch toggle=new Switch(a);toggle.setText("Enable work reminders");toggle.setChecked(enabled(a));content.addView(toggle);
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
            final int kind=k;String status=status(p,k,today);
            content.addView(text(a,LABEL[k]+" · "+formatted(minute(p,k))+" · "+("done".equals(status)?"Confirmed":"skipped".equals(status)?"Skipped":day(p,today)?"Pending":"Not scheduled today"),15));
            content.addView(button(a,"Change "+LABEL[k].toLowerCase(java.util.Locale.ROOT)+" time",()->{
                int m=minute(p,kind);new TimePickerDialog(a,(v,h,min)->{
                    p.edit().putInt("minute"+kind,h*60+min).remove("attemptDate"+kind).remove("next"+kind).commit();notifications(a).cancel(ID+kind);schedule(a,kind);redraw.run();
                },m/60,m%60,android.text.format.DateFormat.is24HourFormat(a)).show();
            }));
            LinearLayout actions=new LinearLayout(a);
            if("pending".equals(status)){
                actions.addView(button(a,"I did it",()->{mark(a,kind,"done");p.edit().putString("feedback",WorkReminderLines.pick(WorkReminderLines.DONE,p.getString("feedback",""))).apply();redraw.run();}),new LinearLayout.LayoutParams(0,-2,1));
                actions.addView(button(a,"Skip today",()->{mark(a,kind,"skipped");p.edit().putString("feedback",WorkReminderLines.pick(WorkReminderLines.SKIPPED,p.getString("feedback",""))).apply();redraw.run();}),new LinearLayout.LayoutParams(0,-2,1));
            }else actions.addView(button(a,"Undo for today",()->{mark(a,kind,"pending");redraw.run();}));
            content.addView(actions);
        }
        content.addView(button(a,"Open Paylocity",()->openPaylocity(a)));
        content.addView(button(a,"Skip all work reminders today",()->{mark(a,0,"skipped");mark(a,1,"skipped");p.edit().putString("feedback",WorkReminderLines.pick(WorkReminderLines.SKIPPED,p.getString("feedback",""))).apply();redraw.run();}));
        content.addView(button(a,"Workdays",()->{
            String[] labels={"Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"};boolean[] checked=new boolean[7];int mask=p.getInt("days",31);
            for(int n=0;n<7;n++)checked[n]=(mask&(1<<n))!=0;
            new AlertDialog.Builder(a).setTitle("Workdays").setMultiChoiceItems(labels,checked,(d,i,on)->checked[i]=on).setNegativeButton("Cancel",null).setPositiveButton("Save",(d,i)->{
                int next=0;for(int n=0;n<7;n++)if(checked[n])next|=1<<n;p.edit().putInt("days",next).commit();if(!day(p,LocalDate.now())){notifications(a).cancel(ID);notifications(a).cancel(ID+1);}schedule(a);redraw.run();
            }).show();
        }));
        content.addView(button(a,"Repeat every "+p.getInt("repeat",5)+" min",()->{
            int[] choices={5,10,15,30};String[] labels={"5 minutes","10 minutes","15 minutes","30 minutes"};
            new AlertDialog.Builder(a).setTitle("Repeat until confirmed or skipped").setItems(labels,(d,i)->{
                SharedPreferences.Editor e=p.edit().putInt("repeat",choices[i]);long next=System.currentTimeMillis()+choices[i]*60000L;
                for(int k=0;k<2;k++)if(attempts(p,k,LocalDate.now())>0)e.putLong("next"+k,next);
                e.commit();schedule(a);redraw.run();
            }).show();
        }));
        content.addView(text(a,"Holidays change Mikan's message, never your schedule. Skip or confirm any time before the reminder.",12));
        dialog.show();
    }
}

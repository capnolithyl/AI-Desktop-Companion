package dev.capnolithyl.mikan.launcher;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentUris;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.CalendarContract;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Foreground-only dashboard data. Calendar never leaves the device. */
final class DashboardCards {
    static final int CALENDAR_REQUEST=81;
    private static final int AGENDA_DAYS=30,AGENDA_LIMIT=40;
    private static final int PEACH=0xffffbf88,CREAM=0xffffe9d5,MUTED=0xffe1bda9;
    private static final long WEATHER_TTL=30*60*1000L, RETRY_DELAY=5*60*1000L;
    private final Activity activity;
    private final SharedPreferences prefs;
    private final Runnable settingsRefresh,openWeather;
    private final ExecutorService io=Executors.newFixedThreadPool(2);
    private final Handler handler=new Handler(Looper.getMainLooper());
    private boolean resumed,closed,weatherBusy,calendarBusy,cityBusy,weatherFailed;
    private long lastAttempt=-RETRY_DELAY,lastCalendar=-60000;
    private int locationRevision=0;
    private boolean forcePending,calendarRefreshPending,calendarDiagnosticsBusy;
    private long nextTimedEvent,agendaSampleAt;
    private boolean briefingVisible;
    private AgendaResult briefingAgenda;
    private LinearLayout weatherRoot;
    private boolean artworkWeather;
    private AgendaPanel agendaRoot;
    private TextView weatherTemp,weatherCondition,weatherRange,weatherNote;
    private WeatherGlyph weatherGlyph;
    private final Runnable tick=new Runnable(){
        @Override public void run(){if(!resumed||closed)return;refreshWeather(false);refreshCalendar(false);handler.postDelayed(this,60000);}
    };

    DashboardCards(Activity activity,SharedPreferences prefs,Runnable settingsRefresh,Runnable openWeather){this.activity=activity;this.prefs=prefs;this.settingsRefresh=settingsRefresh;this.openWeather=openWeather;}
    void resume(){resumed=true;lastCalendar=-60000;if(calendarBusy)calendarRefreshPending=true;handler.removeCallbacks(tick);handler.postDelayed(tick,120);}
    void pause(){resumed=false;handler.removeCallbacks(tick);}
    void close(){closed=true;pause();detach();io.shutdownNow();}
    void detach(){briefingVisible=false;weatherRoot=null;agendaRoot=null;weatherTemp=null;weatherCondition=null;weatherRange=null;weatherNote=null;weatherGlyph=null;}
    void showBriefing(){
        briefingVisible=true;
        if(briefingAgenda==null||!briefingAgenda.day.equals(java.time.LocalDate.now())||!briefingAgenda.zone.equals(java.time.ZoneId.systemDefault())){
            lastCalendar=-60000;if(calendarBusy)calendarRefreshPending=true;
        }
        if(resumed){refreshWeather(false);refreshCalendar(false);}
    }
    void openBriefingWeather(){if(coordinates().isEmpty())chooseCity();else openWeather.run();}
    void openBriefingCalendar(){if(calendarAllowed())openCalendar();else requestCalendar();}
    String briefingWeather(){
        if(coordinates().isEmpty())return "Choose a weather location";
        try{
            JSONObject data=new JSONObject(prefs.getString("weatherJson",""));
            double temp=data.getDouble("temperature"),high=data.getDouble("high"),low=data.getDouble("low");
            if(!Double.isFinite(temp)||!Double.isFinite(high)||!Double.isFinite(low))return "Weather unavailable";
            long age=System.currentTimeMillis()-prefs.getLong("weatherAt",0);
            String current=degrees(temp)+" · "+condition(data.getInt("code"));
            if(age<0||age>=WEATHER_TTL||weatherFailed)return "Cached · "+current;
            return current+" · H "+degrees(high)+" / L "+degrees(low);
        }catch(Exception ignored){return weatherBusy?"Updating weather…":"Weather unavailable";}
    }
    String briefingCalendar(){
        if(!calendarAllowed())return "Tap to enable calendar";
        AgendaResult result=briefingAgenda;
        if(result==null||!result.day.equals(java.time.LocalDate.now())||!result.zone.equals(java.time.ZoneId.systemDefault())||SystemClock.elapsedRealtime()-agendaSampleAt>120000)return "Updating today's events…";
        if(result.error!=null)return "Calendar unavailable";
        if(result.todayCount==0&&result.calendars==0)return "No local calendars";
        if(result.todayCount==0&&result.visibleCalendars==0)return "No visible calendars";
        if(result.todayCount==0)return "No remaining events today ♡";
        String count=result.todayCount+(result.todayCount==1?" event":" events")+" remaining today";
        if(result.nextToday>System.currentTimeMillis())count+=" · next "+android.text.format.DateFormat.getTimeFormat(activity).format(new Date(result.nextToday));
        return count;
    }
    String entranceCalendar(){
        if(!calendarAllowed())return "Tap to enable calendar";
        AgendaResult result=briefingAgenda;
        if(result==null||!result.day.equals(java.time.LocalDate.now())||!result.zone.equals(java.time.ZoneId.systemDefault())||SystemClock.elapsedRealtime()-agendaSampleAt>120000)return "Updating calendar…";
        if(result.error!=null)return "Calendar unavailable";
        if(result.calendars==0)return "No local calendars";
        if(result.visibleCalendars==0)return "No visible calendars";
        long now=System.currentTimeMillis();
        java.time.LocalDate today=java.time.LocalDate.now();
        long utcToday=today.atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli();
        Event next=null;long nextStart=Long.MAX_VALUE;
        for(Event event:result.events){
            if(event.allDay?event.end<=utcToday:event.end<now)continue;
            long begin=event.allDay?java.time.Instant.ofEpochMilli(event.begin).atZone(java.time.ZoneOffset.UTC).toLocalDate().atStartOfDay(result.zone).toInstant().toEpochMilli():event.begin;
            if(begin<nextStart){next=event;nextStart=begin;}
        }
        if(next==null)return "No events in the next "+AGENDA_DAYS+" days";
        String title=prefs.getBoolean("agendaTitles",true)?next.title:"Calendar event";
        String when=eventDate(next)+(next.allDay?" · All day":" · "+android.text.format.DateFormat.getTimeFormat(activity).format(new Date(next.begin)));
        return title+"\n"+when;
    }
    String briefingCalendarSignal(){
        AgendaResult result=briefingAgenda;
        if(!calendarAllowed()||result==null||result.error!=null||!result.day.equals(java.time.LocalDate.now())||!result.zone.equals(java.time.ZoneId.systemDefault())||SystemClock.elapsedRealtime()-agendaSampleAt>120000||result.visibleCalendars==0)return "unknown";
        return result.todayCount>0?"remaining":"none";
    }
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private TextView label(String value,int size,int color,boolean bold){
        TextView v=new TextView(activity);v.setText(value);v.setTextSize(size);v.setTextColor(color);v.setIncludeFontPadding(false);
        v.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));return v;
    }
    private LinearLayout vertical(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout horizontal(){LinearLayout l=new LinearLayout(activity);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private void gap(LinearLayout l,int n){l.addView(new View(activity),new LinearLayout.LayoutParams(1,dp(n)));}
    private LinearLayout panel(){
        LinearLayout l=vertical();l.setPadding(dp(11),dp(10),dp(11),dp(10));
        l.setBackground(MikanTheme.panel(activity,23));l.setElevation(dp(2));return l;
    }
    private void toast(String s){if(!closed&&!activity.isFinishing())Toast.makeText(activity,s,Toast.LENGTH_SHORT).show();}
    private boolean canDialog(){return !closed&&resumed&&!activity.isFinishing()&&!activity.isDestroyed();}

    String city(){return prefs.getString("weatherCity","Not set");}
    private String coordinates(){return prefs.getString("weatherCoords","");}
    void toggleUnits(){prefs.edit().putBoolean("weatherF",!prefs.getBoolean("weatherF",true)).apply();renderWeather();}
    View weatherView(){return weatherView(false);}
    View weatherView(boolean embedded){
        artworkWeather=false;
        weatherRoot=embedded?vertical():panel();if(embedded)weatherRoot.setPadding(dp(10),0,0,0);weatherRoot.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout row=horizontal();weatherRoot.addView(row);
        weatherGlyph=new WeatherGlyph(activity);row.addView(weatherGlyph,new LinearLayout.LayoutParams(dp(40),dp(43)));
        LinearLayout copy=vertical();copy.setPadding(dp(6),0,0,0);row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        weatherTemp=label("Weather",22,CREAM,true);weatherTemp.setMaxLines(1);weatherTemp.setEllipsize(TextUtils.TruncateAt.END);copy.addView(weatherTemp);
        gap(copy,3);weatherCondition=label("",11,MUTED,false);weatherCondition.setMaxLines(2);copy.addView(weatherCondition);
        gap(weatherRoot,5);weatherRange=label("",11,CREAM,false);weatherRoot.addView(weatherRange);
        gap(weatherRoot,4);weatherNote=label("",10,MUTED,false);weatherNote.setMaxLines(2);weatherNote.setEllipsize(TextUtils.TruncateAt.END);weatherRoot.addView(weatherNote);
        weatherRoot.setOnClickListener(v->{if(coordinates().isEmpty())chooseCity();else openWeather.run();});
        weatherRoot.setOnLongClickListener(v->{if(coordinates().isEmpty())chooseCity();else weatherOptions();return true;});
        weatherRoot.setFocusable(true);
        renderWeather();if(resumed)refreshWeather(false);return weatherRoot;
    }
    View artworkWeatherView(){
        artworkWeather=true;weatherRoot=vertical();weatherRoot.setGravity(Gravity.CENTER);weatherRoot.setPadding(0,0,0,0);
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);weatherRoot.addView(row);
        weatherGlyph=new WeatherGlyph(activity);row.addView(weatherGlyph,new LinearLayout.LayoutParams(dp(23),dp(25)));
        weatherTemp=label("Weather",19,HouseType.IVORY,false);HouseType.display(weatherTemp);weatherTemp.setSingleLine(true);row.addView(weatherTemp);
        weatherCondition=label("",10,HouseType.IVORY,false);HouseType.detail(weatherCondition);weatherCondition.setGravity(Gravity.CENTER);weatherCondition.setSingleLine(true);weatherRoot.addView(weatherCondition);
        weatherRange=label("",9,HouseType.HONEY,false);HouseType.detail(weatherRange);weatherRange.setGravity(Gravity.CENTER);weatherRange.setSingleLine(true);weatherRoot.addView(weatherRange);
        weatherNote=label("",8,HouseType.HONEY,false);HouseType.detail(weatherNote);weatherNote.setGravity(Gravity.CENTER);weatherNote.setSingleLine(true);weatherNote.setEllipsize(TextUtils.TruncateAt.END);weatherRoot.addView(weatherNote);
        weatherRoot.setOnClickListener(v->{if(coordinates().isEmpty())chooseCity();else openWeather.run();});
        weatherRoot.setOnLongClickListener(v->{if(coordinates().isEmpty())chooseCity();else weatherOptions();return true;});
        weatherRoot.setFocusable(true);renderWeather();if(resumed)refreshWeather(false);return weatherRoot;
    }
    private void weatherOptions(){
        new AlertDialog.Builder(activity).setTitle("Weather · "+city()).setItems(new String[]{"Refresh now","Change city","Switch to "+(prefs.getBoolean("weatherF",true)?"Celsius":"Fahrenheit"),"Clear weather location"},(d,i)->{
            if(i==0)manualWeatherRefresh();else if(i==1)chooseCity();else if(i==2)toggleUnits();else{
                locationRevision++;forcePending=false;weatherFailed=false;lastAttempt=-RETRY_DELAY;
                prefs.edit().remove("weatherCity").remove("weatherCoords").remove("weatherJson").remove("weatherAt").apply();renderWeather();
            }
        }).show();
    }
    void chooseCity(){
        EditText input=new EditText(activity);input.setSingleLine(true);input.setHint("City, state or postal code");input.setText(coordinates().isEmpty()?"":city());
        new AlertDialog.Builder(activity).setTitle("Weather location").setMessage("Search Open-Meteo by city. No GPS or precise location permission. Your search is sent to Open-Meteo.").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Search",(d,w)->{
            String name=input.getText().toString().trim();if(name.length()<2){toast("Enter at least two characters.");return;}searchCity(name);
        }).show();
    }
    private void searchCity(String query){
        if(cityBusy||closed)return;cityBusy=true;toast("Looking up cities…");
        io.execute(()->{
            List<String> names=new ArrayList<>(),coords=new ArrayList<>();
            boolean success=false;
            try{
                JSONObject result=json("https://geocoding-api.open-meteo.com/v1/search?name="+Uri.encode(query)+"&count=8&language=en&format=json");
                JSONArray array=result.optJSONArray("results");
                if(array!=null)for(int i=0;i<array.length();i++){
                    JSONObject item=array.getJSONObject(i);double lat=item.getDouble("latitude"),lon=item.getDouble("longitude");
                    if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)continue;
                    String name=item.optString("name");if(name.isEmpty())continue;
                    String region=item.optString("admin1"),country=item.optString("country");
                    String display=name+(!region.isEmpty()&&!region.equals(name)?", "+region:"")+(!country.isEmpty()?", "+country:"");
                    names.add(display);coords.add(Double.toString(lat)+","+Double.toString(lon));
                }
                success=true;
            }catch(Exception ignored){}
            final boolean ok=success;
            handler.post(()->{
                cityBusy=false;if(!canDialog())return;
                if(!ok){toast("City lookup unavailable. Try again online.");return;}
                if(names.isEmpty()){toast("No matching cities. Try another spelling.");return;}
                new AlertDialog.Builder(activity).setTitle("Choose your city").setItems(names.toArray(new String[0]),(d,i)->{
                    locationRevision++;lastAttempt=-RETRY_DELAY;weatherFailed=false;
                    prefs.edit().putString("weatherCity",names.get(i)).putString("weatherCoords",coords.get(i)).remove("weatherJson").remove("weatherAt").apply();
                    renderWeather();refreshWeather(true);if(weatherRoot==null)settingsRefresh.run();
                }).setNegativeButton("Cancel",null).show();
            });
        });
    }
    void manualWeatherRefresh(){
        if(coordinates().isEmpty()){chooseCity();return;}
        toast("Refreshing weather…");refreshWeather(true);
    }
    private void refreshWeather(boolean force){
        if(closed||!resumed||coordinates().isEmpty()||(!force&&weatherRoot==null&&!briefingVisible))return;
        if(weatherBusy){if(force)forcePending=true;return;}
        long age=System.currentTimeMillis()-prefs.getLong("weatherAt",0);
        if(!force&&age>=0&&age<WEATHER_TTL&&!prefs.getString("weatherJson","").isEmpty())return;
        long now=SystemClock.elapsedRealtime();
        if(!force&&now-lastAttempt<RETRY_DELAY)return;
        lastAttempt=now;weatherBusy=true;
        String coords=coordinates();int revision=locationRevision;renderWeather();
        io.execute(()->{
            String data=null;
            try{
                String[] parts=coords.split(",");
                JSONObject response=json("https://api.open-meteo.com/v1/forecast?latitude="+Uri.encode(parts[0])+"&longitude="+Uri.encode(parts[1])+"&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1");
                JSONObject current=response.getJSONObject("current"),daily=response.getJSONObject("daily");
                double temperature=current.getDouble("temperature_2m"),high=daily.getJSONArray("temperature_2m_max").getDouble(0),low=daily.getJSONArray("temperature_2m_min").getDouble(0);
                if(!Double.isFinite(temperature)||!Double.isFinite(high)||!Double.isFinite(low))throw new IOException("Invalid weather");
                JSONObject snapshot=new JSONObject();snapshot.put("temperature",temperature);snapshot.put("high",high);snapshot.put("low",low);snapshot.put("code",current.getInt("weather_code"));snapshot.put("day",current.optInt("is_day",1)==1);
                data=snapshot.toString();
            }catch(Exception ignored){}
            final String result=data;
            handler.post(()->{
                weatherBusy=false;if(closed)return;
                if(revision==locationRevision&&coords.equals(coordinates())){
                    weatherFailed=result==null;
                    if(result!=null)prefs.edit().putString("weatherJson",result).putLong("weatherAt",System.currentTimeMillis()).apply();
                    if(force)toast(result==null?"Weather unavailable; cached data kept.":"Weather updated.");
                }
                renderWeather();
                if(forcePending){forcePending=false;refreshWeather(true);}
            });
        });
    }
    private String degrees(double c){boolean f=prefs.getBoolean("weatherF",true);return Math.round(f?c*9/5+32:c)+"°"+(f?"F":"C");}
    private void renderWeather(){
        if(weatherRoot==null)return;
        weatherGlyph.setWeather(2,false);
        weatherRange.setText("");weatherRange.setVisibility(View.GONE);
        if(coordinates().isEmpty()){
            weatherTemp.setText("Weather");weatherTemp.setTextSize(artworkWeather?13:17);weatherCondition.setText("Tap to choose a city");weatherNote.setText("Open-Meteo");return;
        }
        try{
            JSONObject data=new JSONObject(prefs.getString("weatherJson",""));
            int code=data.getInt("code");boolean day=data.optBoolean("day",true);
            weatherGlyph.setWeather(code,day);
            weatherTemp.setTextSize(artworkWeather?19:22);weatherTemp.setText(degrees(data.getDouble("temperature")));
            weatherCondition.setText(condition(code));
            weatherRange.setVisibility(View.VISIBLE);weatherRange.setText("H: "+degrees(data.getDouble("high"))+"  L: "+degrees(data.getDouble("low")));
            long age=System.currentTimeMillis()-prefs.getLong("weatherAt",0);
            String prefix=weatherBusy?"Updating · ":weatherFailed||age<0||age>=WEATHER_TTL?"Cached · ":"";
            weatherNote.setText(prefix+city().split(",")[0]+" · Open-Meteo");
        }catch(Exception e){
            weatherTemp.setTextSize(artworkWeather?13:17);weatherTemp.setText("Weather");weatherCondition.setText(weatherBusy?"Refreshing…":weatherFailed?"Unavailable · tap to retry":"Tap to refresh");weatherNote.setText(city().split(",")[0]+" · Open-Meteo");
        }
    }
    static String condition(int code){
        if(code==0)return "Clear";if(code==1)return "Mostly clear";if(code==2)return "Partly cloudy";if(code==3)return "Overcast";
        if(code==45||code==48)return "Fog";if(code>=51&&code<=57)return "Drizzle";if(code>=61&&code<=67)return "Rain";
        if(code>=71&&code<=77)return "Snow";if(code>=80&&code<=82)return "Showers";if(code==85||code==86)return "Snow showers";if(code>=95&&code<=99)return "Thunderstorm";return "Conditions unavailable";
    }
    private static JSONObject json(String url)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(7000);c.setReadTimeout(7000);c.setInstanceFollowRedirects(false);c.setRequestProperty("User-Agent","MikanLauncher/0.7");
        try{
            if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1){if(out.size()+n>512*1024)throw new IOException("Response too large");out.write(buffer,0,n);}
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }

    String upcomingHint(){
        if(!calendarAllowed()||agendaSampleAt==0)return null;
        long age=SystemClock.elapsedRealtime()-agendaSampleAt,delta=nextTimedEvent-System.currentTimeMillis();
        if(age<0||age>120000||delta<=0||delta>2*60*60*1000L)return null;
        long minutes=(delta+59999)/60000;
        return minutes<=5?"You have a calendar event starting soon ♡":"Heads up! An event starts in about "+minutes+" min.";
    }
    private boolean calendarAllowed(){return activity.checkSelfPermission(Manifest.permission.READ_CALENDAR)==PackageManager.PERMISSION_GRANTED;}
    void requestCalendar(){
        if(calendarAllowed()){new AlertDialog.Builder(activity).setTitle("Calendar access enabled").setMessage("Events are read from calendars visible on this phone, and never sent to Mikan or stored by the launcher. Revoke permission in Android app settings.").setPositiveButton("OK",null).show();return;}
        new AlertDialog.Builder(activity).setTitle("Upcoming events").setMessage("Allow read-only access to your Android calendars to display upcoming events on your home screen. No calendar data leaves the phone.").setNegativeButton("Cancel",null).setPositiveButton("Allow",(d,w)->activity.requestPermissions(new String[]{Manifest.permission.READ_CALENDAR},CALENDAR_REQUEST)).show();
    }
    void calendarPermissionChanged(){lastCalendar=-60000;refreshCalendar(true);}
    void manualCalendarRefresh(){if(!calendarAllowed()){requestCalendar();return;}toast("Refreshing calendar…");refreshCalendar(true);}
    void calendarDiagnostics(){
        if(!calendarAllowed()){requestCalendar();return;}
        if(calendarDiagnosticsBusy)return;calendarDiagnosticsBusy=true;toast("Checking Android calendar…");
        io.execute(()->{
            AgendaResult result=readAgenda(true);
            handler.post(()->{calendarDiagnosticsBusy=false;if(!canDialog())return;
                new AlertDialog.Builder(activity).setTitle("Calendar diagnostics").setMessage(result.report()).setPositiveButton("OK",null).setNeutralButton("Copy",(dialog,which)->{
                    android.content.ClipboardManager clipboard=(android.content.ClipboardManager)activity.getSystemService(android.content.Context.CLIPBOARD_SERVICE);
                    if(clipboard!=null)clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Calendar diagnostics",result.report()));
                }).show();
            });
        });
    }
    View agendaView(){return agendaView(false);}
    View agendaView(boolean fixedGrid){return agendaView(fixedGrid,false);}
    View artworkAgendaView(){return agendaView(true,true);}
    private View agendaView(boolean fixedGrid,boolean artwork){
        agendaRoot=new AgendaPanel(fixedGrid,artwork);agendaRoot.setMinimumHeight(dp(128));agendaRoot.setFocusable(true);agendaRoot.setOnClickListener(v->{if(calendarAllowed())openCalendar();else requestCalendar();});
        agendaRoot.setOnLongClickListener(v->{if(!calendarAllowed())requestCalendar();else new AlertDialog.Builder(activity).setTitle("Upcoming events").setItems(new String[]{"Refresh events","Calendar diagnostics","Open calendar"},(dialog,which)->{if(which==0)manualCalendarRefresh();else if(which==1)calendarDiagnostics();else openCalendar();}).show();return true;});
        renderAgenda(null,calendarAllowed()?"Loading events…":"Tap to enable calendar");
        if(resumed)refreshCalendar(true);return agendaRoot;
    }
    void openCalendar(){
        try{Uri uri=ContentUris.withAppendedId(CalendarContract.CONTENT_URI.buildUpon().appendPath("time").build(),System.currentTimeMillis());activity.startActivity(new Intent(Intent.ACTION_VIEW,uri));}
        catch(Exception e){toast("No calendar app available.");}
    }
    private static final class Event {
        final String title;final long begin,end;final boolean allDay;
        Event(String title,long begin,long end,boolean allDay){this.title=title;this.begin=begin;this.end=end;this.allDay=allDay;}
    }
    private static final class AgendaResult {
        final List<Event> events=new ArrayList<>();
        int visibleRows,canceled,outside,eligible,unsetStatus;
        int calendars=-1,visibleCalendars=-1;
        String error;
        java.time.LocalDate day;
        java.time.ZoneId zone;
        int todayCount;
        long nextToday;
        String report(){
            return "Calendar permission: granted at query start\n"+
                "Local calendars: "+(calendars<0?"unavailable":calendars)+"\n"+
                "Visible calendars: "+(visibleCalendars<0?"unavailable":visibleCalendars)+"\n"+
                "Visible occurrence rows (buffered range): "+visibleRows+"\n"+
                "Rows with unset status: "+unsetStatus+"\n"+
                "Canceled rows: "+canceled+"\n"+
                "Outside agenda window: "+outside+"\n"+
                "Eligible upcoming events: "+eligible+"\n"+
                "Agenda window: "+AGENDA_DAYS+" days; up to "+AGENDA_LIMIT+" cached occurrences in memory; visible count depends on widget size\n"+
                (error==null?"Query completed.":"Query failed: "+error)+"\n\n"+
                "Only counts are included. No calendar names, accounts or event titles. Android may not expose calendars that are unsynced or in another profile.";
        }
    }
    private AgendaResult readAgenda(boolean diagnostics){return readAgenda(diagnostics,false);}
    private AgendaResult readAgenda(boolean diagnostics,boolean forBriefing){
        AgendaResult result=new AgendaResult();
        long start=System.currentTimeMillis();
        result.zone=java.time.ZoneId.systemDefault();result.day=java.time.Instant.ofEpochMilli(start).atZone(result.zone).toLocalDate();
        long end=java.time.Instant.ofEpochMilli(start).atZone(result.zone).plusDays(AGENDA_DAYS).toInstant().toEpochMilli();
        BriefingRules.Day day=new BriefingRules.Day(result.day,result.zone);
        try{
            String[] columns={CalendarContract.Instances.TITLE,CalendarContract.Instances.BEGIN,CalendarContract.Instances.END,CalendarContract.Instances.ALL_DAY,CalendarContract.Instances.STATUS};
            java.util.Calendar local=java.util.Calendar.getInstance(),utc=java.util.Calendar.getInstance(TimeZone.getTimeZone("UTC"));
            utc.clear();utc.set(local.get(java.util.Calendar.YEAR),local.get(java.util.Calendar.MONTH),local.get(java.util.Calendar.DAY_OF_MONTH));long utcToday=utc.getTimeInMillis(),utcEnd=utcToday+(AGENDA_DAYS+1L)*86400000L;
            // Android's documented helper selects visible calendars. Do NOT use
            // status != CANCELED in SQL: NULL is neither true nor false there.
            try(Cursor c=CalendarContract.Instances.query(activity.getContentResolver(),columns,start-86400000L,end+86400000L)){
                if(c==null)throw new IOException("No calendar provider");
                while(c.moveToNext()){
                    result.visibleRows++;
                    if(c.isNull(4))result.unsetStatus++;
                    else if(c.getInt(4)==CalendarContract.Events.STATUS_CANCELED){result.canceled++;continue;}
                    long begin=c.getLong(1),finish=c.getLong(2);boolean allDay=c.getInt(3)!=0;
                    if(forBriefing&&day.remaining(begin,finish,allDay,start)){
                        result.todayCount++;
                        if(!allDay&&begin>start&&(result.nextToday==0||begin<result.nextToday))result.nextToday=begin;
                    }
                    if(allDay?(finish<=utcToday||begin>=utcEnd):(finish<start||begin>end)){result.outside++;continue;}
                    result.eligible++;
                    if(result.events.size()<AGENDA_LIMIT){
                        String title=c.getString(0);
                        result.events.add(new Event(title==null||title.isEmpty()?"Calendar event":title,begin,finish,allDay));
                    }
                    if(!diagnostics&&!forBriefing&&result.events.size()==AGENDA_LIMIT)break;
                }
            }
        }catch(Exception ex){result.error=ex.getClass().getSimpleName();result.events.clear();}
        // No account names or identifiers are read here. Counts distinguish an
        // empty provider from an empty date range without exposing hidden events.
        if(diagnostics||result.events.isEmpty()||forBriefing&&result.todayCount==0){
            try(Cursor c=activity.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI,new String[]{CalendarContract.Calendars.VISIBLE},null,null,null)){
                if(c!=null){result.calendars=0;result.visibleCalendars=0;while(c.moveToNext()){result.calendars++;if(c.getInt(0)==1)result.visibleCalendars++;}}
            }catch(Exception ignored){}
        }
        return result;
    }
    private void refreshCalendar(boolean force){
        if(closed||(agendaRoot==null&&!briefingVisible)||!resumed)return;
        if(!calendarAllowed()){nextTimedEvent=0;agendaSampleAt=0;briefingAgenda=null;renderAgenda(null,"Tap to enable calendar");return;}
        if(calendarBusy){if(force)calendarRefreshPending=true;return;}
        long now=SystemClock.elapsedRealtime();if(!force&&now-lastCalendar<60000)return;
        lastCalendar=now;calendarBusy=true;calendarRefreshPending=false;
        final boolean includeBriefing=briefingVisible;
        io.execute(()->{
            AgendaResult result=readAgenda(false,includeBriefing);
            handler.post(()->{
                calendarBusy=false;
                if(closed||!resumed||(agendaRoot==null&&!briefingVisible)){lastCalendar=-60000;return;}
                if(!calendarAllowed()){briefingAgenda=null;nextTimedEvent=0;agendaSampleAt=0;renderAgenda(null,"Tap to enable calendar");return;}
                String message=result.error!=null?"Calendar unavailable":result.events.isEmpty()&&result.calendars==0?"No local calendars found":result.events.isEmpty()&&result.visibleCalendars==0?"No visible calendars":null;
                nextTimedEvent=0;agendaSampleAt=SystemClock.elapsedRealtime();
                if(includeBriefing&&briefingVisible)briefingAgenda=result;
                if(result.error==null)for(Event event:result.events){if(!event.allDay&&event.begin>System.currentTimeMillis()){nextTimedEvent=event.begin;break;}}
                renderAgenda(result.events,message);
                if(calendarRefreshPending)refreshCalendar(true);
            });
        });
    }
    private String eventDate(Event e){
        SimpleDateFormat df=new SimpleDateFormat("EEE, MMM d",Locale.getDefault());if(e.allDay)df.setTimeZone(TimeZone.getTimeZone("UTC"));
        return df.format(new Date(e.begin));
    }
    private void renderAgenda(List<Event> events,String message){
        if(agendaRoot!=null)agendaRoot.render(events,message);
    }
    /** Grid mode fits complete event rows to the allocated rectangle. Natural
     * section mode keeps the compact two-event card. No content-driven resizing. */
    private final class AgendaPanel extends LinearLayout {
        private final boolean fixedGrid,artwork;
        private final int ink=0xff542b15;
        private final LinearLayout header;
        private final List<LinearLayout> rows=new ArrayList<>();
        private final List<TextView> dates=new ArrayList<>(),titles=new ArrayList<>(),times=new ArrayList<>();
        private final TextView heading;
        private LinearLayout empty;
        private int lastSize=-1;
        AgendaPanel(boolean fixedGrid,boolean artwork){
            super(activity);this.fixedGrid=fixedGrid;this.artwork=artwork;setOrientation(VERTICAL);setPadding(dp(artwork?1:11),dp(artwork?0:10),dp(artwork?1:11),dp(artwork?0:10));
            if(!artwork){setBackground(MikanTheme.panel(activity,23));setElevation(dp(2));setClipToOutline(true);}
            header=vertical();
            LinearLayout head=horizontal();android.widget.ImageView glyph=new android.widget.ImageView(activity);
            glyph.setImageDrawable(new MikanMark(MikanMark.CALENDAR,artwork?ink:PEACH));head.addView(glyph,new LinearLayout.LayoutParams(dp(artwork?15:19),dp(artwork?15:19)));if(artwork)head.setGravity(Gravity.CENTER);
            heading=label(artwork?"Upcoming ♡":"Upcoming",14,artwork?ink:CREAM,true);heading.setPadding(dp(6),0,0,0);if(artwork){heading.setTypeface(Typeface.create("serif",Typeface.BOLD_ITALIC));heading.setIncludeFontPadding(false);}head.addView(heading);header.addView(head);
            if(artwork){header.setGravity(Gravity.BOTTOM);heading.setGravity(Gravity.BOTTOM);}else{gap(header,8);View rule=new View(activity);rule.setBackgroundColor(0x447f5740);header.addView(rule,new LinearLayout.LayoutParams(-1,dp(1)));gap(header,7);}addView(header);
        }
        void render(List<Event> events,String message){
            if(getChildCount()>1)removeViews(1,getChildCount()-1);
            rows.clear();dates.clear();titles.clear();times.clear();empty=null;lastSize=-1;
            if(message!=null||events==null||events.isEmpty()){
                empty=vertical();TextView note=label(message!=null?message:"No events in the next "+AGENDA_DAYS+" days ♡",12,artwork?ink:MUTED,false);if(artwork)note.setTypeface(Typeface.create("serif",Typeface.ITALIC));empty.addView(note);
                android.widget.ImageView cat=new android.widget.ImageView(activity);cat.setImageDrawable(new MikanMark(MikanMark.CAT,PEACH));cat.setAlpha(.55f);
                LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(dp(36),dp(36));cp.gravity=Gravity.RIGHT;if(!artwork)empty.addView(cat,cp);addView(empty);return;
            }
            java.text.DateFormat time=android.text.format.DateFormat.getTimeFormat(activity);
            for(Event e:events){
                LinearLayout row=vertical();
                String timing=e.allDay?"All day":time.format(new Date(e.begin))+" – "+time.format(new Date(e.end));
                TextView date=label(eventDate(e)+(artwork?" · "+timing:""),10,artwork?ink:PEACH,true);if(!artwork){row.addView(date);gap(row,2);}
                TextView title=label((artwork?"":"•  ")+(prefs.getBoolean("agendaTitles",true)?e.title:"Calendar event"),12,artwork?ink:CREAM,true);title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);row.addView(title);
                TextView when=label(timing,10,artwork?0xff77502e:MUTED,false);
                if(artwork){
                    date.setTypeface(Typeface.create("serif",Typeface.ITALIC));title.setTypeface(Typeface.create("serif",Typeface.BOLD));
                    for(TextView v:new TextView[]{date,title}){v.setIncludeFontPadding(false);v.setSingleLine(true);v.setEllipsize(TextUtils.TruncateAt.END);v.setGravity(Gravity.BOTTOM);v.setPadding(0,0,0,0);}
                    row.addView(date);
                    row.setContentDescription(title.getText()+". "+date.getText());
                }else{row.addView(when);gap(row,7);}
                dates.add(date);titles.add(title);times.add(when);rows.add(row);addView(row,new LinearLayout.LayoutParams(-1,-2));
                if(!fixedGrid&&rows.size()==2)break;
            }
            requestLayout();
        }
        // Workshop reference artwork: nine measured horizontal rules (832 x 1849).
        // Header uses the first; four entries use two rules each. Text baselines
        // sit just above the rules; the final date/time line stays left of the castle.
        private final int[] workshopRules={949,993,1036,1077,1119,1161,1204,1247,1289};
        private int workshopOffset(int line,int height){
            return Math.round((workshopRules[line]-907)*height/383f);
        }
        private void ruledHeight(View view,int height){
            LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)view.getLayoutParams();
            lp.height=Math.max(1,height);
        }
        private void fitRuledText(TextView view,int width,int height,float preferred,float minimum){
            android.util.DisplayMetrics metrics=getResources().getDisplayMetrics();
            float size=android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,preferred,metrics);
            float floor=android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,minimum,metrics);
            Paint paint=new Paint(view.getPaint());paint.setTextSize(size);
            float length=paint.measureText(view.getText().toString());
            if(length>width&&length>0)size=Math.max(floor,size*width/length);
            paint.setTextSize(size);Paint.FontMetrics fm=paint.getFontMetrics();
            if(fm.descent-fm.ascent>height&&height>0)size*=height/(fm.descent-fm.ascent);
            if(Math.abs(view.getTextSize()-size)>.1f)view.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,size);
            ruledHeight(view,height);
        }
        private void measureWorkshop(int widthSpec,int heightSpec){
            int width=View.MeasureSpec.getSize(widthSpec),height=View.MeasureSpec.getSize(heightSpec);
            int inner=Math.max(1,width-getPaddingLeft()-getPaddingRight());
            int first=workshopOffset(0,height);ruledHeight(header,first);
            int count=Math.min(4,rows.size());
            for(int i=0;i<rows.size();i++){
                LinearLayout row=rows.get(i);int visibility=i<count?View.VISIBLE:View.GONE;
                if(row.getVisibility()!=visibility)row.setVisibility(visibility);
                if(i>=count)continue;
                int start=workshopOffset(i*2,height),middle=workshopOffset(i*2+1,height),end=workshopOffset(i*2+2,height);
                ruledHeight(row,end-start);
                TextView date=dates.get(i),title=titles.get(i);
                int reserve=i==3?Math.round(inner*.22f):0;
                LinearLayout.LayoutParams dateParams=(LinearLayout.LayoutParams)date.getLayoutParams();dateParams.rightMargin=reserve;
                fitRuledText(title,inner,middle-start,11,9);
                fitRuledText(date,Math.max(1,inner-reserve),end-middle,9,8);
            }
            super.onMeasure(widthSpec,heightSpec);
        }
        @Override protected void onMeasure(int widthSpec,int heightSpec){
            if(artwork&&View.MeasureSpec.getMode(heightSpec)==View.MeasureSpec.EXACTLY){measureWorkshop(widthSpec,heightSpec);return;}
            boolean fixed=fixedGrid&&View.MeasureSpec.getMode(heightSpec)==View.MeasureSpec.EXACTLY;
            int width=View.MeasureSpec.getSize(widthSpec),height=View.MeasureSpec.getSize(heightSpec);
            boolean expanded=fixed&&width>=dp(280)&&height>=dp(235);
            int size=expanded?1:0;
            if(size!=lastSize){
                lastSize=size;heading.setTextSize(artwork?14:expanded?17:14);
                for(TextView v:dates)v.setTextSize(artwork?9:expanded?12:10);
                for(TextView v:titles)v.setTextSize(artwork?11:expanded?14:12);
                for(TextView v:times)v.setTextSize(artwork?9:expanded?12:10);
            }
            if(!rows.isEmpty()){
                int count=Math.min(2,rows.size());
                if(fixed){
                    int contentWidth=Math.max(1,width-getPaddingLeft()-getPaddingRight());
                    int w=View.MeasureSpec.makeMeasureSpec(contentWidth,View.MeasureSpec.EXACTLY),h=View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED);
                    header.measure(w,h);
                    int[] sizes=new int[rows.size()];
                    int available=height-getPaddingTop()-getPaddingBottom()-header.getMeasuredHeight();
                    for(int i=0;i<rows.size();i++) {LinearLayout row=rows.get(i);row.measure(w,h);sizes[i]=row.getMeasuredHeight();}
                    count=WidgetSizing.agendaRows(available,sizes,rows.size());
                }
                for(int i=0;i<rows.size();i++){
                    View row=rows.get(i);int visible=i<count?View.VISIBLE:View.GONE;if(row.getVisibility()!=visible)row.setVisibility(visible);
                }
            }
            super.onMeasure(widthSpec,heightSpec);
        }
    }
    private static final class WeatherGlyph extends View {
        final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);int code=2;boolean day=false;
        WeatherGlyph(Activity a){super(a);setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);}
        void setWeather(int code,boolean day){this.code=code;this.day=day;invalidate();}
        @Override protected void onDraw(Canvas c){
            super.onDraw(c);float side=Math.min(getWidth(),getHeight());c.save();c.translate((getWidth()-side)/2,(getHeight()-side)/2);c.scale(side/48f,side/48f);paint.setStyle(Paint.Style.FILL);
            if(code<=2){
                paint.setColor(0xffffba71);c.drawCircle(19,17,12,paint);
                if(!day){paint.setColor(0xff4c342e);c.drawCircle(24,13,11,paint);}
                else{paint.setStrokeWidth(2);paint.setStrokeCap(Paint.Cap.ROUND);for(int i=0;i<8;i++){double a=i*Math.PI/4;c.drawLine(19+(float)Math.cos(a)*15,17+(float)Math.sin(a)*15,19+(float)Math.cos(a)*18,17+(float)Math.sin(a)*18,paint);}}
            }
            if(code!=0){paint.setColor(0xffffe9d5);c.drawCircle(17,30,9,paint);c.drawCircle(29,25,11,paint);c.drawCircle(38,32,8,paint);c.drawRoundRect(9,29,46,40,5,5,paint);}
            if(code>=51&&code<=99){paint.setColor(0xffe9a46d);paint.setStrokeWidth(2);paint.setStrokeCap(Paint.Cap.ROUND);for(int x=15;x<=37;x+=11)c.drawLine(x,42,x-2,46,paint);}
            c.restore();
        }
    }
}

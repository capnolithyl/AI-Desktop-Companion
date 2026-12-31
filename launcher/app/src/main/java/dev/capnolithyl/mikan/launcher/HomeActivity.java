package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.ClipData;
import android.graphics.drawable.AdaptiveIconDrawable;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import java.text.DateFormat;
import java.util.*;

public class HomeActivity extends Activity {
    private static final String POCKET_PACKAGE="dev.capnolithyl.mikan.pocket";
    private static final int CREAM=0xffffe9d5, PEACH=0xffffbf88, MUTED=0xffe1bda9, PANEL=0xe6312325, BORDER=0xff805439;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final ArrayList<App> apps=new ArrayList<>();
    private final android.util.LruCache<String,Drawable.ConstantState> monoCache=new android.util.LruCache<>(96);
    private final android.util.LruCache<String,Drawable.ConstantState> originalIcons=new android.util.LruCache<>(96);
    private final android.util.LruCache<String,Drawable.ConstantState> assetCache=new android.util.LruCache<>(4);
    private final Map<String,App> appIndex=new HashMap<>();
    private final java.util.concurrent.ExecutorService catalogWorker=java.util.concurrent.Executors.newSingleThreadExecutor();
    private final LauncherPerf perf=new LauncherPerf();
    private boolean foreground,closed,catalogDirty,catalogBusy,catalogRenderPending,receiverRegistered;
    private boolean lastMediaPermission,lastCalendarPermission;
    private long entryStart,entryGeneration;
    private String entryKind;
    private final Runnable catalogRefresh=()->refreshCatalog();
    private final Runnable delayedExtras=()->{if(foreground&&!closed)refreshExtras();};
    private final android.content.BroadcastReceiver packagesChanged=new android.content.BroadcastReceiver(){
        @Override public void onReceive(android.content.Context context,Intent intent){invalidateCatalog();}
    };
    private final ArrayList<String> favorites=new ArrayList<>();
    private SharedPreferences prefs;
    private FrameLayout root;
    private LinearLayout page;
    private ListView results;
    private DrawerAdapter drawerAdapter;
    private int drawerOpenCount;
    private DrawerIndexView drawerIndex;
    private TextView drawerSortButton,drawerCategoryButton;
    private String drawerCategory="";
    private int[] drawerSections=new int[27];
    private TextView clock, date, greeting, systemStats;
    private HouseClockPlaque artworkClock;
    private DeviceStats.Snapshot statsSnapshot;
    private TextView deviceBattery,deviceMemory;
    private ProgressBar deviceCharge;
    private boolean statsBusy;
    private long lastStats=-30000;
    private final Runnable statsRefresh=()->refreshSystemStats();
    private EditText search;
    private QuickSearchDialog<App> quickSearch;
    private boolean drawer=false;
    private boolean settings=false;
    private SettingsHub.Section settingsSection=SettingsHub.Section.HUB;
    private final java.util.ArrayDeque<SettingsHub.Section> settingsHistory=new java.util.ArrayDeque<>();
    private SettingsHub settingsUi;
    private LauncherUpdater updater;
    private PortraitStore portraits,characterArt,wallpaperArt,lockArt;
    private ExpressionArt expressionArt;
    private String pendingIconKey;
    private boolean fileBusy;
    private MikanCard mikanCard;
    private WorkReminders.Dashboard workDashboard;
    private final MikanRemarks remarks=new MikanRemarks();
    private DashboardCards dashboard;
    private TaskPanel tasks;
    private WorkshopTasksPanel workshopTasks;
    private FeastPanel feast;
    private CinemaPanel cinema;
    private BeholderPanel beholder;
    private ChatGptPanel chatGpt;
    private RunagaldrPanel runagaldr;
    private BriefingPanel briefing;
    private QuickContacts contacts;
    private NativeWidgets nativeWidgets;
    private TextView ampm;
    private boolean compactClock;
    private String checkedWebUrl="";
    private MikanHealth webStatus;
    private long webCheckedAt=-1,webStartedAt=-1,batteryReadAt=-1;
    private String webStartedUrl="";
    private MikanPersonality.Line batteryRemark;
    private boolean checkingWeb;
    private HomeFolders folders;
    private int homePage=0;
    private boolean entrance=true,entranceVisible,entranceResetPending,screenReceiverRegistered;
    private boolean entranceSwipe,entranceSwipeBlocked;
    private ScrollView entranceScroll;
    private TextView entranceWeather,entranceAgenda,entranceNotifications;
    private final android.content.BroadcastReceiver screenEvents=new android.content.BroadcastReceiver(){
        @Override public void onReceive(android.content.Context context,Intent intent){
            if(Intent.ACTION_SCREEN_OFF.equals(intent.getAction()))entranceResetPending=true;
            if(Intent.ACTION_USER_PRESENT.equals(intent.getAction())&&foreground&&entranceResetPending)resetToEntrance();
        }
    };
    private boolean houseSceneActive,artworkHomeActive;
    private Drawable houseArtwork;
    boolean houseSceneActive(){return houseSceneActive;}
    private HouseScenes houseScenes(){return new HouseScenes(this,prefs);}
    private boolean editingHome,editingMixed;
    private int mixedScrollY;
    private ScrollView mixedScroll;
    private MixedHomeGrid mixedGrid;
    private static final String[] WIDGET_NAMES={"Clock","Mikan","Music","Weather","Upcoming events","Device information","Tasks & reminders","Mikan daily briefing","Quick contacts","Heroes' Feast","Mikan Cinema","Beholder stats","ChatGPT","Work reminders","Runagaldr"};
    private HomeSlots homeSlots;
    private int selectedSlot=-1;
    private static final String[] WIDGET_PAGES={"clockPage","mikanPage","musicPage","weatherPage","agendaPage","devicePage","tasksPage","briefingPage","contactsPage","feastPage","cinemaPage","beholderPage","chatGptPage","workPage","runagaldrPage"};
    private MusicPanel music;
    private final DriveRules drive=new DriveRules();
    private DriveConnection driveConnection;
    private boolean driveVisible;
    private final Map<TextView,String> badgeViews=new HashMap<>();
    private final Runnable refreshExtras=new Runnable(){public void run(){refreshExtras();handler.postDelayed(this,2500);}};
    private float touchX,touchY;
    private boolean seekGesture,pageDragging,pageGestureBlocked;
    private int pageDragAxis;
    private boolean pageStartInViewport,pageStartCanScrollUp,pageStartCanScrollDown,pageStartWidgetScroll;
    private ScrollView homeScroll;
    private FrameLayout homeViewport,motionViewport;
    private View motionContent;
    private final HomePageMotion pageMotion=new HomePageMotion();
    private final Runnable progressTick=new Runnable(){public void run(){if(music!=null)music.updatePosition();handler.postDelayed(this,1000);}};
    private final Runnable tick=new Runnable(){ public void run(){ updateClock(); refreshSystemStats(); handler.postDelayed(this,15000); } };
    private static final class App {
        final ComponentName component; final String label,searchLabel,searchPackage; final ResolveInfo info; final String folderKey; final long installedAt;
        App(ComponentName component,String label,ResolveInfo info,long installedAt){this.installedAt=installedAt;this.component=component;this.label=label;this.info=info;this.folderKey=null;this.searchLabel=QuickAppRank.normalize(label);this.searchPackage=QuickAppRank.normalize(component.getPackageName());}
        App(String key,String label){this.installedAt=0;this.component=null;this.label=label;this.info=null;this.folderKey=key;this.searchLabel=QuickAppRank.normalize(label);this.searchPackage="";}
        String key(){return folderKey==null?component.flattenToString():folderKey;}
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        beginEntry("cold/activity create");
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        getWindow().getDecorView().setSystemUiVisibility(0);
        prefs=getSharedPreferences("launcher",MODE_PRIVATE);
        tasks=new TaskPanel(this,prefs);
        workshopTasks=new WorkshopTasksPanel(this,prefs,tasks::manage);
        feast=new FeastPanel(this,prefs);
        cinema=new CinemaPanel(this,prefs);
        beholder=new BeholderPanel(this,prefs);
        chatGpt=new ChatGptPanel(this,this::notificationAccess);
        runagaldr=new RunagaldrPanel(this,prefs);
        nativeWidgets=new NativeWidgets(this,prefs,state!=null,this::refreshScreen);
        updater=new LauncherUpdater(this);
        portraits=new PortraitStore(this);expressionArt=new ExpressionArt(this);
        characterArt=new PortraitStore(this,"mikan-character-art.webp",new String[]{"portraits/character.webp"});
        wallpaperArt=new PortraitStore(this,"custom-wallpaper.webp",new String[]{},2048);
        lockArt=new PortraitStore(this,"lock-wallpaper.webp",new String[]{},2048);
        if(state!=null){pendingIconKey=state.getString("pendingIconKey");String saved=state.getString("settingsSection");if(saved!=null)try{settingsSection=SettingsHub.Section.valueOf(saved);settings=true;}catch(IllegalArgumentException ignored){}}
        folders=new HomeFolders(prefs);
        dashboard=new DashboardCards(this,prefs,()->{if(settings)showSettings();},()->openWidgetApp("weather"));
        briefing=new BriefingPanel(this,prefs,dashboard,tasks,this::notificationAccess);
        tasks.setOnChanged(briefing::refresh);
        contacts=new QuickContacts(this,prefs);
        settingsUi=new SettingsHub(this);
        registerPackageChanges();
        android.content.IntentFilter screenFilter=new android.content.IntentFilter(Intent.ACTION_SCREEN_OFF);
        screenFilter.addAction(Intent.ACTION_USER_PRESENT);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(screenEvents,screenFilter,android.content.Context.RECEIVER_NOT_EXPORTED);else registerReceiver(screenEvents,screenFilter);
        screenReceiverRegistered=true;
        long scan=android.os.SystemClock.elapsedRealtime();applyCatalog(scanApps());perf.record("initial app catalog",scan);
        restoreFavorites();
        lastMediaPermission=LauncherNotifications.allowed(this);
        lastCalendarPermission=checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==android.content.pm.PackageManager.PERMISSION_GRANTED;
        if(settings)showSettings();else showHome();
    }
    @Override protected void onSaveInstanceState(Bundle out){super.onSaveInstanceState(out);out.putString("pendingIconKey",pendingIconKey);if(settings)out.putString("settingsSection",settingsSection.name());}
    @Override protected void onStart(){super.onStart();nativeWidgets.start();}
    @Override protected void onStop(){nativeWidgets.stop();super.onStop();}
    @Override protected void onResume(){
        super.onResume();foreground=true;batteryReadAt=-1;WorkReminders.schedule(this);if(workDashboard!=null)workDashboard.refresh();
        startDriveObservation();
        if(entryKind==null)beginEntry("warm resume");
        boolean media=LauncherNotifications.allowed(this),calendar=checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==android.content.pm.PackageManager.PERMISSION_GRANTED;
        if(entranceResetPending){resetToEntrance();}
        if(catalogRenderPending){catalogRenderPending=false;refreshScreen();}
        else if(settings&&(media!=lastMediaPermission||calendar!=lastCalendarPermission))showSettings();
        else if(drawer&&search!=null&&drawerSort()>=2)renderResults(search.getText().toString());
        lastMediaPermission=media;lastCalendarPermission=calendar;
        if(media&&(prefs.getBoolean("entranceNotifications",true)||prefs.getBoolean("badges",false)||MikanRemarks.notificationHintsEnabled(prefs)||LauncherNotifications.briefingEnabled(prefs)||ChatGptData.enabled(this)))handler.postDelayed(()->{if(foreground&&!closed)LauncherNotifications.refreshIfConnected();},120);
        updateClock();observeEntry();
        handler.removeCallbacks(tick);handler.postDelayed(tick,15000);
        handler.removeCallbacks(refreshExtras);handler.postDelayed(refreshExtras,2500);
        handler.removeCallbacks(progressTick);handler.postDelayed(progressTick,1000);
        queueExtras();dashboard.resume();queueSystemStats();
        if(catalogDirty)scheduleCatalog();
    }
    @Override protected void onPause(){
        foreground=false;stopDriveObservation();resetPageGesture();pageMotion.finish();closeQuickSearch();dashboard.pause();handler.removeCallbacks(statsRefresh);handler.removeCallbacks(tick);handler.removeCallbacks(refreshExtras);handler.removeCallbacks(progressTick);handler.removeCallbacks(delayedExtras);handler.removeCallbacks(catalogRefresh);
        entryKind=null;entryGeneration++;super.onPause();
    }
    @Override protected void onDestroy(){
        closed=true;foreground=false;stopDriveObservation();resetPageGesture();pageMotion.finish();closeQuickSearch();handler.removeCallbacksAndMessages(null);catalogWorker.shutdownNow();
        if(receiverRegistered)unregisterReceiver(packagesChanged);
        if(screenReceiverRegistered)unregisterReceiver(screenEvents);
        if(workshopTasks!=null)workshopTasks.close();
        if(briefing!=null)briefing.close();if(runagaldr!=null)runagaldr.close();if(chatGpt!=null)chatGpt.detach();if(beholder!=null)beholder.close();if(cinema!=null)cinema.close();if(feast!=null)feast.close();if(dashboard!=null)dashboard.close();if(contacts!=null)contacts.close();if(nativeWidgets!=null)nativeWidgets.detach();super.onDestroy();
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);setIntent(intent);
        beginEntry("Home intent");
        if(!entranceVisible||drawer||settings||editingHome||editingMixed||entranceResetPending||drive.wants(prefs.getBoolean("driveAuto",false)))resetToEntrance();
        else {closeQuickSearch();updateClock();}
        if(foreground){observeEntry();queueExtras();queueSystemStats();}
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        // UI_HIDDEN is a normal app switch, not a low-memory signal.
        if(level==android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW||level==android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL||level>=android.content.ComponentCallbacks2.TRIM_MEMORY_MODERATE){
            monoCache.evictAll();originalIcons.evictAll();assetCache.evictAll();PortraitStore.clearCache();if(expressionArt!=null)expressionArt.clear();
        }
    }
    private void beginEntry(String kind){entryGeneration++;entryKind=kind;entryStart=android.os.SystemClock.elapsedRealtime();}
    private void observeEntry(){
        if(root==null||entryKind==null)return;
        final View target=root;final long started=entryStart,generation=entryGeneration;final String kind=entryKind;
        entryKind=null;
        final android.view.ViewTreeObserver observer=target.getViewTreeObserver();
        if(!observer.isAlive())return;
        observer.addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                android.view.ViewTreeObserver current=target.getViewTreeObserver();if(current.isAlive())current.removeOnPreDrawListener(this);
                if(foreground&&!closed&&root==target&&generation==entryGeneration)perf.record(kind+" to pre-draw",started);
                return true;
            }
        });
        target.invalidate();
    }
    private void queueExtras(){
        if(!foreground||closed)return;
        handler.removeCallbacks(delayedExtras);handler.postDelayed(delayedExtras,100);
    }
    private void registerPackageChanges(){
        android.content.IntentFilter filter=new android.content.IntentFilter();
        filter.addAction(Intent.ACTION_PACKAGE_ADDED);filter.addAction(Intent.ACTION_PACKAGE_REMOVED);filter.addAction(Intent.ACTION_PACKAGE_CHANGED);filter.addAction(Intent.ACTION_PACKAGE_REPLACED);filter.addDataScheme("package");
        if(Build.VERSION.SDK_INT>=33)registerReceiver(packagesChanged,filter,android.content.Context.RECEIVER_NOT_EXPORTED);else registerReceiver(packagesChanged,filter);
        receiverRegistered=true;
    }
    private void invalidateCatalog(){catalogDirty=true;if(foreground)scheduleCatalog();}
    private void scheduleCatalog(){handler.removeCallbacks(catalogRefresh);handler.postDelayed(catalogRefresh,300);}
    private void refreshCatalog(){
        if(closed||!foreground||!catalogDirty||catalogBusy)return;
        catalogDirty=false;catalogBusy=true;long started=android.os.SystemClock.elapsedRealtime();
        catalogWorker.execute(()->{
            ArrayList<App> next=null;try{next=scanApps();}catch(RuntimeException ignored){}
            final ArrayList<App> result=next;
            handler.post(()->{
                catalogBusy=false;if(closed)return;
                perf.record("package catalog refresh",started);
                if(result!=null){applyCatalog(result);if(foreground)refreshScreen();else catalogRenderPending=true;}
                else {catalogDirty=true;return;}
                if(catalogDirty&&foreground)scheduleCatalog();
            });
        });
    }
    @Override public void onBackPressed(){if(driveVisible){exitDrive();return;}if(editingMixed){finishMixedEdit();return;}if(editingHome){finishHomeEdit();return;}if(quickSearch!=null){closeQuickSearch();return;}if(settings){backFromSettings();}else if(drawer){hideKeyboard();showHome();}else if(!entranceVisible){if(homePage!=0){homePage=0;showHome();}else resetToEntrance();}}
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable shape(int color,int radius,boolean border){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border)d.setStroke(dp(1),BORDER);return d;
    }
    private GradientDrawable panelShape(int radius){
        return MikanTheme.panel(this,radius);
    }
    private LinearLayout vertical(){LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.VERTICAL);return v;}
    private LinearLayout horizontal(){LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.HORIZONTAL);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    private TextView text(String value,int size,int color,boolean bold){
        TextView v=new TextView(this);v.setText(value);v.setTextSize(size);v.setTextColor(color);v.setTypeface(Typeface.create(bold?"sans-serif-medium":"sans-serif",Typeface.NORMAL));return v;
    }
    private void gap(LinearLayout parent,int size){View v=new View(this);parent.addView(v,new LinearLayout.LayoutParams(1,dp(size)));}
    private Drawable asset(String name){
        Drawable.ConstantState cached=assetCache.get(name);if(cached!=null)return cached.newDrawable(getResources());
        try(java.io.InputStream in=getAssets().open(name)){Drawable result=Drawable.createFromStream(in,name);if(result!=null&&result.getConstantState()!=null)assetCache.put(name,result.getConstantState());return result;}catch(Exception e){return null;}
    }
    private Drawable homeWallpaper(){String name=prefs.getString("wallpaper","reading-nook.webp");Drawable d="custom".equals(name)?wallpaperArt.get():asset(name);return d!=null?d:asset("reading-nook.webp");}
    private void createPage(){createPage(false);}
    private void createPage(boolean compactHome){createPage(compactHome,false);}
    private void createPage(boolean compactHome,boolean sceneAllowed){createPage(compactHome,sceneAllowed,false);}
    private void createPage(boolean compactHome,boolean sceneAllowed,boolean black){
        entranceVisible=black;entranceScroll=null;entranceWeather=null;entranceAgenda=null;entranceNotifications=null;entranceSwipe=false;entranceSwipeBlocked=false;
        Drawable scene=sceneAllowed&&prefs.getBoolean("houseMode",false)?houseScenes().art(homePage):null;
        houseSceneActive=scene!=null;houseArtwork=scene;artworkHomeActive=false;
        final int top=compactHome?5:10,bottom=compactHome?4:10;
        driveVisible=false;resetPageGesture();pageMotion.finish();homeScroll=null;homeViewport=null;motionViewport=null;motionContent=null;
        nativeWidgets.detach();tasks.detach();workshopTasks.detach();briefing.detach();contacts.detach();feast.detach();cinema.detach();beholder.detach();chatGpt.detach();runagaldr.detach();
        closeQuickSearch();mixedScroll=null;mixedGrid=null;results=null;drawerAdapter=null;drawerIndex=null;drawerSortButton=null;drawerCategoryButton=null;systemStats=null;deviceBattery=null;deviceMemory=null;deviceCharge=null;handler.removeCallbacks(statsRefresh);
        badgeViews.clear();music=null;mikanCard=null;workDashboard=null;clock=null;artworkClock=null;date=null;greeting=null;ampm=null;dashboard.detach();
        root=new FrameLayout(this);root.setBackgroundColor(black?Color.BLACK:0xff191417);
        ImageView bg=new ImageView(this);bg.setScaleType(ImageView.ScaleType.CENTER_CROP);if(!black)bg.setImageDrawable(houseSceneActive?scene:homeWallpaper());
        root.addView(bg,new FrameLayout.LayoutParams(-1,-1));
        View shade=new View(this);shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,houseSceneActive?new int[]{0x70191417,0x15221a1a,0x80191417}:new int[]{0xb0191417,0x80221a1a,0xe0191417}));
        if(black)shade.setBackgroundColor(Color.TRANSPARENT);root.addView(shade,new FrameLayout.LayoutParams(-1,-1));
        page=vertical();page.setPadding(dp(16),dp(top),dp(16),dp(bottom));
        root.addView(page,new FrameLayout.LayoutParams(-1,-1));
        root.setOnApplyWindowInsetsListener((v,insets)->{
            if(Build.VERSION.SDK_INT>=30){
                android.graphics.Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                android.graphics.Insets ime=insets.getInsets(WindowInsets.Type.ime());
                page.setPadding(dp(16)+b.left,dp(top)+b.top,dp(16)+b.right,dp(bottom)+Math.max(b.bottom,ime.bottom));
            }else{page.setPadding(dp(16)+insets.getSystemWindowInsetLeft(),dp(top)+insets.getSystemWindowInsetTop(),dp(16)+insets.getSystemWindowInsetRight(),dp(bottom)+insets.getSystemWindowInsetBottom());}
            return insets;
        });
        setContentView(root);root.requestApplyInsets();
    }
    private ArrayList<App> scanApps(){
        ArrayList<App> found=new ArrayList<>();
        Intent intent=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        android.content.pm.PackageManager pm=getPackageManager();
        Map<String,Long> installTimes=new HashMap<>();
        for(ResolveInfo info:pm.queryIntentActivities(intent,0)){
            if(info.activityInfo==null||info.activityInfo.packageName.equals(getPackageName()))continue;
            ComponentName component=new ComponentName(info.activityInfo.packageName,info.activityInfo.name);
            CharSequence label=info.loadLabel(pm);
            long installedAt=installTimes.computeIfAbsent(component.getPackageName(),pkg->{
                try{return Math.max(0L,pm.getPackageInfo(pkg,0).firstInstallTime);}
                catch(android.content.pm.PackageManager.NameNotFoundException|RuntimeException e){return 0L;}
            });
            found.add(new App(component,label==null?component.getPackageName():label.toString(),info,installedAt));
        }
        found.sort(Comparator.comparing((App a)->a.label,String.CASE_INSENSITIVE_ORDER).thenComparing(App::key));return found;
    }
    private void applyCatalog(ArrayList<App> next){
        apps.clear();apps.addAll(next);appIndex.clear();
        for(App app:apps)appIndex.put(app.key(),app);
        monoCache.evictAll();originalIcons.evictAll();
    }
    private Drawable originalIcon(App app){
        Drawable.ConstantState cached=originalIcons.get(app.key());if(cached!=null)return cached.newDrawable(getResources());
        Drawable icon=null;try{if(app.info!=null)icon=app.info.loadIcon(getPackageManager());}catch(RuntimeException ignored){}
        if(icon==null)icon=getPackageManager().getDefaultActivityIcon();
        if(icon.getConstantState()!=null)originalIcons.put(app.key(),icon.getConstantState());return icon;
    }
    private App find(String key){App app=appIndex.get(key);if(app!=null)return app;if(folders!=null&&folders.exists(key))return new App(key,folders.name(key));return null;}
    private void restoreFavorites(){
        favorites.clear();
        if(prefs.contains("favorites")){
            for(String key:prefs.getString("favorites","").split("\\n"))if(!key.isEmpty()&&!favorites.contains(key))favorites.add(key);
        }else{
            String[] defaults={"com.google.android.dialer","com.google.android.apps.messaging","com.android.chrome","com.google.android.GoogleCamera","dev.capnolithyl.mikan.pocket","com.google.android.gm","com.google.android.apps.photos","com.google.android.apps.maps","com.google.android.youtube","com.android.settings"};
            for(String pkg:defaults)for(App a:apps)if(a.component.getPackageName().equals(pkg)){favorites.add(a.key());break;}
            saveFavorites();
        }
    }
    private void saveFavorites(){
        SharedPreferences.Editor changes=prefs.edit().putString("favorites",String.join("\n",favorites));
        if(prefs.contains("homeSlotsV1")){ensureHomeSlots();changes.putString("homeSlotsV1",homeSlots.encode());}
        changes.apply();
    }
    private void resetSlotOrder(){
        if(!prefs.contains("homeSlotsV1"))return;
        homeSlots=new HomeSlots();ensureHomeSlots();persistSlots();
    }
    private void toggle(App app){
        if(favorites.contains(app.key())){favorites.remove(app.key());Toast.makeText(this,"Unpinned "+app.label,Toast.LENGTH_SHORT).show();}
        else{favorites.add(app.key());Toast.makeText(this,"Pinned "+app.label,Toast.LENGTH_SHORT).show();}
        saveFavorites();
        if(drawer)renderResults(search.getText().toString());else showHome();
    }
    private void launch(App app){
        if(app.folderKey!=null){openFolder(app.folderKey);return;}
        try{hideKeyboard();Intent intent=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setComponent(app.component).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);startActivity(intent);rememberLaunch(app.key());}
        catch(Exception e){Toast.makeText(this,"Unable to open "+app.label,Toast.LENGTH_SHORT).show();invalidateCatalog();}
    }
    private TextView action(String label,Runnable run){
        TextView b=text(label,14,PEACH,true);b.setGravity(Gravity.CENTER);b.setPadding(dp(12),dp(10),dp(12),dp(10));b.setBackground(shape(PANEL,20,true));b.setMinHeight(dp(48));b.setOnClickListener(v->run.run());return b;
    }
    private void resetToEntrance(){
        entranceResetPending=false;entrance=true;homePage=0;editingHome=false;editingMixed=false;selectedSlot=-1;mixedScrollY=0;
        closeQuickSearch();hideKeyboard();showHome();
    }
    private void enterRooms(){entrance=false;homePage=0;showHome();}
    private List<String> entranceKeys(){
        ArrayList<String> keys=new ArrayList<>();
        String saved=prefs.getString("entranceAppsV1",null);
        Collection<String> candidates=saved==null?favorites:Arrays.asList(saved.split("\\n"));
        for(String key:candidates){if(appIndex.containsKey(key)&&!keys.contains(key))keys.add(key);if(keys.size()==6)break;}
        if(saved==null)prefs.edit().putString("entranceAppsV1",String.join("\n",keys)).apply();
        return keys;
    }
    private void chooseEntranceApp(String existing){
        List<String> current=entranceKeys();
        ArrayList<App> choices=new ArrayList<>();
        for(App app:apps)if(!current.contains(app.key())||app.key().equals(existing))choices.add(app);
        showAppPicker(existing==null?"Add quick app":"Replace quick app",choices,app->{
            List<String> keys=entranceKeys();if(!appIndex.containsKey(app.key())||keys.contains(app.key()))return;
            if(existing==null){if(keys.size()>=6)return;keys.add(app.key());}
            else{int i=keys.indexOf(existing);if(i<0)return;keys.set(i,app.key());}
            prefs.edit().putString("entranceAppsV1",String.join("\n",keys)).apply();refreshScreen();
        },existing==null?null:()->{
            List<String> keys=entranceKeys();keys.remove(existing);
            prefs.edit().putString("entranceAppsV1",String.join("\n",keys)).apply();refreshScreen();
        });
    }
    private TextView entranceLine(String value,int size,int color,boolean bold,Runnable action){
        TextView view=text(value,size,color,bold);view.setGravity(Gravity.CENTER);
        if(action!=null){view.setPadding(dp(8),dp(8),dp(8),dp(8));view.setMinHeight(dp(44));view.setFocusable(true);view.setOnClickListener(v->action.run());}
        return view;
    }
    private void showEntrance(){
        drawer=false;settings=false;search=null;results=null;createPage(false,false,true);
        root.setBackground(EntranceTheme.background());
        LinearLayout top=horizontal();top.setGravity(Gravity.END);
        ImageView gear=markButton(MikanMark.GEAR,"Launcher settings",this::openSettings);
        gear.setImageDrawable(new MikanMark(MikanMark.GEAR,EntranceTheme.AMBER));gear.setBackground(EntranceTheme.button(this,16));
        top.addView(gear,new LinearLayout.LayoutParams(dp(48),dp(48)));page.addView(top);
        entranceScroll=new ScrollView(this);entranceScroll.setFillViewport(true);entranceScroll.setVerticalScrollBarEnabled(false);
        page.addView(entranceScroll,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout body=vertical();body.setGravity(Gravity.CENTER_HORIZONTAL);entranceScroll.addView(body,new ScrollView.LayoutParams(-1,-2));
        body.addView(new View(this),new LinearLayout.LayoutParams(1,0,1));
        clock=entranceLine("",58,EntranceTheme.CREAM,false,()->openWidgetApp("clock"));clock.setTypeface(Typeface.create("sans-serif-light",Typeface.NORMAL));clock.setMaxLines(1);
        clock.setShadowLayer(dp(6),0,0,0x37c4a1e8);
        compactClock=false;body.addView(clock,new LinearLayout.LayoutParams(-1,-2));
        date=entranceLine("",15,EntranceTheme.LAVENDER,false,null);body.addView(date,new LinearLayout.LayoutParams(-1,-2));gap(body,16);
        LinearLayout info=vertical();info.setGravity(Gravity.CENTER_HORIZONTAL);info.setBackground(EntranceTheme.card(this));info.setPadding(dp(10),dp(8),dp(10),dp(10));
        LinearLayout.LayoutParams infoParams=new LinearLayout.LayoutParams(-1,-2);infoParams.setMargins(dp(6),0,dp(6),0);body.addView(info,infoParams);
        entranceWeather=entranceLine("",15,EntranceTheme.CREAM,false,dashboard::openBriefingWeather);info.addView(entranceWeather,new LinearLayout.LayoutParams(-1,-2));
        View divider=new View(this);divider.setBackgroundColor(EntranceTheme.DIVIDER);LinearLayout.LayoutParams dividerParams=new LinearLayout.LayoutParams(-1,dp(1));dividerParams.setMargins(dp(18),dp(5),dp(18),dp(9));info.addView(divider,dividerParams);
        info.addView(entranceLine("Next calendar event",13,EntranceTheme.AMBER,true,null),new LinearLayout.LayoutParams(-1,-2));
        entranceAgenda=entranceLine("",15,EntranceTheme.CREAM,false,dashboard::openBriefingCalendar);entranceAgenda.setMaxLines(3);entranceAgenda.setEllipsize(android.text.TextUtils.TruncateAt.END);info.addView(entranceAgenda,new LinearLayout.LayoutParams(-1,-2));
        if(prefs.getBoolean("entranceNotifications",true)){entranceNotifications=entranceLine("",13,EntranceTheme.LAVENDER,false,null);info.addView(entranceNotifications,new LinearLayout.LayoutParams(-1,-2));}
        body.addView(new View(this),new LinearLayout.LayoutParams(1,0,1));
        List<String> keys=entranceKeys();int cells=Math.min(6,keys.size()+1);
        for(int start=0;start<cells;start+=3){
            LinearLayout row=horizontal();row.setGravity(Gravity.TOP);body.addView(row,new LinearLayout.LayoutParams(-1,-2));
            for(int col=0;col<3;col++){
                int i=start+col;LinearLayout cell=vertical();cell.setGravity(Gravity.CENTER);
                row.addView(cell,new LinearLayout.LayoutParams(0,-2,1));
                if(i>=cells)continue;
                if(i==keys.size()){TextView add=entranceLine("+",27,EntranceTheme.AMBER,false,()->chooseEntranceApp(null));add.setBackground(EntranceTheme.button(this,15));add.setContentDescription("Add quick app");cell.addView(add,new LinearLayout.LayoutParams(dp(48),dp(48)));cell.addView(entranceLine("Add",11,EntranceTheme.LAVENDER,false,null));continue;}
                App app=appIndex.get(keys.get(i));if(app==null)continue;
                ImageView icon=new ImageView(this);icon.setImageDrawable(themedIcon(app));icon.setScaleType(ImageView.ScaleType.FIT_CENTER);icon.setPadding(dp(5),dp(5),dp(5),dp(5));icon.setBackground(EntranceTheme.tile(this));cell.addView(icon,new LinearLayout.LayoutParams(dp(48),dp(48)));
                TextView name=entranceLine(app.label,11,EntranceTheme.CREAM,false,null);name.setMaxLines(2);name.setEllipsize(android.text.TextUtils.TruncateAt.END);cell.addView(name,new LinearLayout.LayoutParams(-1,-2));
                cell.setPadding(dp(4),dp(6),dp(4),dp(6));cell.setContentDescription(app.label);cell.setFocusable(true);cell.setOnClickListener(v->launch(app));cell.setOnLongClickListener(v->{chooseEntranceApp(app.key());return true;});
            }
        }
        gap(body,8);
        LinearLayout footer=horizontal();
        TextView searchAction=action("Search",this::openAppSearch);searchAction.setTextColor(EntranceTheme.AMBER);searchAction.setBackground(EntranceTheme.button(this,16));
        LinearLayout.LayoutParams firstAction=new LinearLayout.LayoutParams(0,-2,1);firstAction.rightMargin=dp(5);footer.addView(searchAction,firstAction);
        TextView appsAction=action("All apps",this::showDrawer);appsAction.setTextColor(EntranceTheme.AMBER);appsAction.setBackground(EntranceTheme.button(this,16));LinearLayout.LayoutParams secondAction=new LinearLayout.LayoutParams(0,-2,1);secondAction.leftMargin=dp(5);footer.addView(appsAction,secondAction);page.addView(footer);
        dashboard.showBriefing();LauncherNotifications.refreshIfConnected();updateClock();updateEntranceInfo();queueExtras();
    }
    private void updateEntranceInfo(){
        if(!entranceVisible)return;
        String weather=dashboard.briefingWeather();if(!weather.contentEquals(entranceWeather.getText()))entranceWeather.setText(weather);
        String agenda=dashboard.entranceCalendar();if(!agenda.contentEquals(entranceAgenda.getText()))entranceAgenda.setText(agenda);
        if(entranceNotifications!=null){
            boolean ready=LauncherNotifications.allowed(this)&&LauncherNotifications.ready();
            int count=ready?LauncherNotifications.snapshot().size():0;
            entranceNotifications.setVisibility(ready&&count>0?View.VISIBLE:View.GONE);
            entranceNotifications.setText(count==1?"1 app with notifications":count+" apps with notifications");
        }
    }
    private void showHome(){
        if(editingHome){showHomeEditor();return;}
        if(!editingMixed&&drive.wants(prefs.getBoolean("driveAuto",false))){showDrive();return;}
        if(entrance&&!editingMixed){showEntrance();return;}
        boolean mixed=prefs.getBoolean("mixedHome",false);
        boolean compactSpacing=prefs.getBoolean("compactHomeSpacing",true);
        long buildStarted=android.os.SystemClock.elapsedRealtime();
        drawer=false;settings=false;search=null;results=null;homePage=Math.max(0,Math.min(homePage,pageCount()-1));createPage(compactSpacing,!editingMixed);
        boolean scenic=sceneCompositionHere();if(scenic)mixed=false;
        boolean artworkBriefing=!editingMixed&&briefingArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkKitchen=!editingMixed&&kitchenArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkWorkshop=!editingMixed&&workshopArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkCinema=!editingMixed&&cinemaArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkOracle=!editingMixed&&oracleArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkRunagaldr=!editingMixed&&runagaldrArtworkBlocker(homePage,houseArtwork)==null;
        boolean artworkBeholder=!editingMixed&&beholderArtworkBlocker(homePage,houseArtwork)==null;
        artworkHomeActive=(!editingMixed&&homePage==0&&artworkHomeBlocker(houseArtwork)==null)||artworkBriefing||artworkKitchen||artworkWorkshop||artworkCinema||artworkOracle||artworkRunagaldr||artworkBeholder;
        LinearLayout header=horizontal();
        TextView brand=text("Mikan OS",15,CREAM,true);
        ImageView mark=new ImageView(this);mark.setImageDrawable(new MikanMark(MikanMark.CAT,PEACH));LinearLayout.LayoutParams markParams=new LinearLayout.LayoutParams(dp(23),dp(23));markParams.rightMargin=dp(7);header.addView(mark,markParams);
        brand.setSingleLine(true);brand.setEllipsize(android.text.TextUtils.TruncateAt.END);
        header.addView(brand,new LinearLayout.LayoutParams(0,-2,1));brand.setOnLongClickListener(v->{openHomeEditor();return true;});
        if(prefs.getBoolean("showSystemStats",true)){
            systemStats=text("",10,MUTED,false);systemStats.setGravity(Gravity.END|Gravity.CENTER_VERTICAL);systemStats.setIncludeFontPadding(false);systemStats.setMaxLines(2);
            systemStats.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
            systemStats.setPadding(dp(4),0,dp(4),0);systemStats.setFocusable(true);
            systemStats.setOnClickListener(v->showSystemStatsDetails());
            header.addView(systemStats,new LinearLayout.LayoutParams(0,-2,1));
            renderSystemStats();queueSystemStats();
        }
        if(editingMixed){
            TextView options=text("⋯",20,PEACH,true);options.setGravity(Gravity.CENTER);options.setContentDescription("Layout tools");
            options.setBackground(MikanTheme.ripple(this,18));options.setOnClickListener(v->{
                PopupMenu menu=new PopupMenu(this,options);menu.getMenu().add("Close vertical gaps").setOnMenuItemClickListener(item->{if(mixedGrid!=null)mixedGrid.compact();return true;});
                menu.getMenu().add("Manage pages & apps").setOnMenuItemClickListener(item->{openPageManager();return true;});
                menu.getMenu().add("Editing help").setOnMenuItemClickListener(item->{new AlertDialog.Builder(this).setTitle("Arrange Home").setMessage("Swipe normally to scroll. Drag the top-left handle or hold a tile to move it. Tap the bottom-right resize handle to choose exact dimensions, including Full page. Drag near the viewport edge to scroll while moving.").setPositiveButton("Close",null).show();return true;});menu.show();
            });header.addView(options,new LinearLayout.LayoutParams(dp(36),dp(44)));
            TextView done=text("Done",13,PEACH,true);done.setGravity(Gravity.CENTER);done.setBackground(MikanTheme.ripple(this,18));done.setOnClickListener(v->finishMixedEdit());header.addView(done,new LinearLayout.LayoutParams(dp(44),dp(44)));
        }else header.addView(markButton(MikanMark.GEAR,"Launcher settings",this::openSettings),new LinearLayout.LayoutParams(dp(44),dp(44)));
        if(artworkHomeActive){
            String companionLabel=pocketAvailable()?"Open Pocket Mikan":"Open Mikan Web";
            mark.setOnClickListener(v->openMikan());mark.setFocusable(true);mark.setContentDescription(companionLabel);
            brand.setOnClickListener(v->openMikan());brand.setFocusable(true);brand.setContentDescription(companionLabel+". Hold for Home editor.");
            if(artworkBeholder)renderArtworkBeholder(header);else if(artworkRunagaldr)renderArtworkRunagaldr(header);else if(artworkOracle)renderArtworkOracle(header);else if(artworkCinema)renderArtworkCinema(header);else if(artworkWorkshop)renderArtworkWorkshop(header);else if(artworkKitchen)renderArtworkKitchen(header);else if(artworkBriefing)renderArtworkBriefing(header);else renderArtworkHome(header);
            updateClock();perf.record("artwork room build",buildStarted);queueExtras();return;
        }
        page.addView(header);
        ScrollView scroll=mixed?new MixedHomeGrid.Viewport(this):new ScrollView(this);scroll.setFillViewport(false);scroll.setVerticalScrollBarEnabled(true);scroll.setScrollbarFadingEnabled(true);
        homeViewport=new FrameLayout(this);homeViewport.setClipChildren(true);homeViewport.setClipToPadding(true);
        homeScroll=scroll;homeViewport.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        page.addView(homeViewport,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout body=vertical();scroll.addView(body,new ScrollView.LayoutParams(-1,-2));
        body.setOnLongClickListener(v->{openHomeEditor();return true;});scroll.setOnLongClickListener(v->{openHomeEditor();return true;});
        if(!mixed)gap(body,compactSpacing?2:6);
        if(scenic){renderSceneHome(body);}
        else if(mixed){mixedScroll=scroll;renderMixedHome(body);if(editingMixed){final int restoreY=mixedScrollY;scroll.post(()->scroll.scrollTo(0,restoreY));}}
        else {
        LinearLayout topWidgets=vertical(),characterBlock=vertical(),appBlock=vertical(),bottomWidgets=vertical();
        boolean combined=combinedHere();
        boolean showClock=!combined&&widgetHere("clockPage",1),showWeather=!combined&&widgetHere("weatherPage",1);
        compactClock=showClock&&showWeather&&canPair()&&prefs.getBoolean("pairTop",true);
        LinearLayout clockBlock=vertical();
        if(showClock){
        LinearLayout timeRow=horizontal();clock=text("",compactClock?40:48,CREAM,false);clock.setTypeface(Typeface.create("sans-serif-light",Typeface.NORMAL));clock.setIncludeFontPadding(false);timeRow.addView(clock);
        ImageView paw=new ImageView(this);paw.setImageDrawable(new MikanMark(MikanMark.PAW,PEACH));LinearLayout.LayoutParams pawParams=new LinearLayout.LayoutParams(dp(23),dp(23));pawParams.leftMargin=dp(8);timeRow.addView(paw,pawParams);clockBlock.addView(timeRow);
        if(compactClock){ampm=text("",11,PEACH,false);ampm.setIncludeFontPadding(false);clockBlock.addView(ampm);}
        gap(clockBlock,3);date=text("",15,MUTED,false);date.setIncludeFontPadding(false);clockBlock.addView(date);widgetLink(clockBlock,"Open clock app",()->openWidgetApp("clock"));}
        if(showClock||showWeather){addWidgetRow(topWidgets,showClock?clockBlock:null,showWeather?dashboard.weatherView():null,compactClock);gap(topWidgets,compactSpacing?7:12);}
        if(combined){characterBlock.addView(cozyDashboard(),new LinearLayout.LayoutParams(-1,dp(300)));gap(characterBlock,compactSpacing?7:12);}
        else if(widgetHere("mikanPage",1)){
            mikanCard=createMikanCard();
            characterBlock.addView(mikanCard.view());gap(characterBlock,compactSpacing?7:12);
        }
        if(prefs.getBoolean("showFavoritesLabel",false)){appBlock.addView(text("YOUR FAVORITES",12,MUTED,true));gap(appBlock,4);}
        ArrayList<App> pinned=new ArrayList<>();for(String key:favorites){App a=find(key);if(a!=null)pinned.add(a);}
        int dockCount=prefs.getInt("dockCount",5);
        int columns=prefs.getInt("columns",4), perPage=columns*prefs.getInt("homeRows",2);
        int start=Math.min(pinned.size(),dockCount+homePage*perPage),end=Math.min(pinned.size(),start+perPage);
        if(prefs.contains("homeSlotsV1")){ensureHomeSlots();addPositionedApps(appBlock,columns,perPage);}else if(start==end){TextView empty=text("Pin apps from the drawer or create a folder in settings.",14,MUTED,false);empty.setOnLongClickListener(v->{openHomeEditor();return true;});appBlock.addView(empty);}else addGrid(appBlock,pinned.subList(start,end),columns);
        gap(appBlock,compactSpacing?5:10);
        boolean showMusic=widgetHere("musicPage",1),showAgenda=widgetHere("agendaPage",1);
        boolean pair=showMusic&&showAgenda&&canPair()&&prefs.getBoolean("pairBottom",true);
        if(showMusic){music=new MusicPanel(this,pair);widgetLink(music.view(),"Open music app",()->openWidgetApp("music"));}
        if(showMusic||showAgenda){addWidgetRow(bottomWidgets,showMusic?music.view():null,showAgenda?dashboard.agendaView():null,pair);gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("devicePage",0)){bottomWidgets.addView(deviceWidget());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("tasksPage",0)){bottomWidgets.addView(tasksWidget());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("briefingPage",0)){bottomWidgets.addView(briefing.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("contactsPage",0)){bottomWidgets.addView(contacts.view(false));gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("feastPage",0)){bottomWidgets.addView(feast.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("cinemaPage",0)){bottomWidgets.addView(cinema.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("beholderPage",0)){bottomWidgets.addView(beholder.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("chatGptPage",0)){bottomWidgets.addView(chatGpt.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("runagaldrPage",0)){bottomWidgets.addView(runagaldr.view());gap(bottomWidgets,compactSpacing?5:10);}
        if(widgetHere("workPage",0)){workDashboard=WorkReminders.widget(this);bottomWidgets.addView(workDashboard);gap(bottomWidgets,compactSpacing?5:10);}
        int order=prefs.getInt("sectionOrder",0);
        LinearLayout[] sections=order==1?new LinearLayout[]{topWidgets,characterBlock,bottomWidgets,appBlock}:order==2?new LinearLayout[]{appBlock,topWidgets,characterBlock,bottomWidgets}:new LinearLayout[]{topWidgets,characterBlock,appBlock,bottomWidgets};
        for(LinearLayout section:sections)if(section.getChildCount()>0)body.addView(section);
        }
        if(!mixed)for(NativeWidgets.Entry entry:nativeWidgets.onPage(homePage+1))appendNativeWidget(body,entry,false);
        int dockCount=prefs.getInt("dockCount",5);ArrayList<App> pinned=new ArrayList<>();for(String key:favorites){App app=find(key);if(app!=null)pinned.add(app);}
        LinearLayout dock=horizontal();dock.setOnLongClickListener(v->{openHomeEditor();return true;});dock.setPadding(0,dp(compactSpacing?1:3),0,dp(compactSpacing?1:3));if(!houseSceneActive&&!prefs.getBoolean("floatingDock",true)){dock.setBackground(panelShape(24));dock.setElevation(dp(2));}
        for(int i=0;i<dockCount;i++){
            App item=prefs.contains("homeSlotsV1")?(i<favorites.size()?find(favorites.get(i)):null):(i<pinned.size()?pinned.get(i):null);
            final int dockSlot=i;
            if(item!=null){View cell=tile(item,false);if(editingMixed){cell.setOnClickListener(v->chooseDockSlot(dockSlot));cell.setOnLongClickListener(v->{chooseDockSlot(dockSlot);return true;});cell.setOnDragListener(null);}dock.addView(cell,new LinearLayout.LayoutParams(0,-2,1));}
            else{View blank=new View(this);if(editingMixed)blank.setOnClickListener(v->chooseDockSlot(dockSlot));blank.setOnLongClickListener(v->{openHomeEditor();return true;});dock.addView(blank,new LinearLayout.LayoutParams(0,dp(56),1));}
        }
        LinearLayout footer=houseSceneActive?vertical():page;
        if(houseSceneActive){footer.setBackground(MikanTheme.houseWood(this,20));footer.setPadding(dp(4),dp(3),dp(4),dp(3));page.addView(footer,new LinearLayout.LayoutParams(-1,-2));}
        LinearLayout nav=horizontal();nav.setGravity(Gravity.CENTER);int count=pageCount();
        if(spatialPages()){footer.addView(spatialNavigation());gap(footer,compactSpacing?1:4);}
        else if(count>1){
        LinearLayout dots=horizontal();dots.setGravity(Gravity.CENTER);
        if(count>8){
            TextView counter=text((homePage+1)+" / "+count,13,MUTED,true);counter.setGravity(Gravity.CENTER);counter.setPadding(dp(12),0,dp(12),0);
            counter.setContentDescription("Page "+(homePage+1)+" of "+count+". Choose page");counter.setOnClickListener(v->{String[] labels=new String[count];for(int i=0;i<count;i++)labels[i]=pageLabel(i);new AlertDialog.Builder(this).setTitle("Go to page").setSingleChoiceItems(labels,homePage,(dialog,i)->{dialog.dismiss();goToPage(i);}).setNegativeButton("Cancel",null).show();});
            dots.addView(counter,new LinearLayout.LayoutParams(-2,-1));
        }else for(int i=0;i<count;i++){
            final int target=i;boolean selected=i==homePage;
            FrameLayout hit=new FrameLayout(this);View dot=new View(this);dot.setBackground(shape(selected?PEACH:0xff967a69,10,false));
            int diameter=dp(selected?9:6);hit.addView(dot,new FrameLayout.LayoutParams(diameter,diameter,Gravity.CENTER));
            dots.addView(hit,new LinearLayout.LayoutParams(dp(30),-1));hit.setSelected(selected);hit.setFocusable(true);
            hit.setContentDescription(pageLabel(i)+", "+(i+1)+" of "+count+(selected?", current page":""));
            hit.setOnClickListener(v->goToPage(target));
        }
        nav.addView(dots,new LinearLayout.LayoutParams(-2,dp(36)));
        footer.addView(nav);gap(footer,compactSpacing?1:4);}
        footer.addView(dock);gap(footer,compactSpacing?3:7);
        if(editingMixed)footer.addView(action("Manage pages & apps",this::openPageManager),new LinearLayout.LayoutParams(-1,dp(50)));else footer.addView(searchBar(),new LinearLayout.LayoutParams(-1,dp(50)));
        configureClassicMotion();
        updateClock();perf.record("home view build",buildStarted);queueExtras();
    }
    /** Keep classic-only navigation unchanged. In a mixed House session use a
     * full-window face for legacy rooms too, avoiding stretched snapshots when
     * travelling between an illustrated room and a not-yet-illustrated page. */
    private void configureClassicMotion(){
        if(!editingMixed&&prefs.getBoolean("houseMode",false)){
            FrameLayout stage=new FrameLayout(this);stage.setClipChildren(true);
            while(root.getChildCount()>0){View child=root.getChildAt(0);android.view.ViewGroup.LayoutParams lp=child.getLayoutParams();root.removeViewAt(0);stage.addView(child,lp);}
            root.addView(stage,new FrameLayout.LayoutParams(-1,-1));motionViewport=root;motionContent=stage;
        }else{motionViewport=homeViewport;motionContent=homeScroll;}
    }
    /** First independent scene composition. Classic remains the source of page
     * membership, not coordinates. Unsupported combinations keep their old renderer. */
    private boolean sceneCompositionHere(){
        if(!houseSceneActive||editingMixed||!prefs.getBoolean("houseComposition",true))return false;
        android.content.res.Configuration config=getResources().getConfiguration();
        if(config.screenWidthDp<350||config.fontScale>1.25f||config.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE)return false;
        if(!widgetHere("mikanPage",1)||!nativeWidgets.onPage(homePage+1).isEmpty())return false;
        for(String key:WIDGET_PAGES)if(!Arrays.asList("clockPage","weatherPage","mikanPage","musicPage").contains(key)&&widgetPage(key)==homePage+1)return false;
        return true;
    }
    private List<App> sceneApps(){return sceneApps(homePage);}
    private List<App> sceneApps(int pageIndex){
        List<App> result=new ArrayList<>();
        int cap=slotCapacity();
        if(prefs.contains("homeSlotsV1")||prefs.getBoolean("mixedHome",false)){
            ensureHomeSlots();
            for(int i=0;i<cap;i++){String key=homeSlots.at(pageIndex*cap+i);App app=key==null?null:find(key);if(app!=null)result.add(app);}
        }else{
            List<App> pinned=new ArrayList<>();for(String key:favorites){App app=find(key);if(app!=null)pinned.add(app);}
            int start=Math.min(pinned.size(),prefs.getInt("dockCount",5)+pageIndex*cap);
            result.addAll(pinned.subList(start,Math.min(pinned.size(),start+cap)));
        }
        return result;
    }
    /** One eligibility check shared by rendering and Settings. Never silently
     * reject the approved room because of a second, stricter font/ratio check. */
    private String artworkHomeBlocker(Drawable art){
        if(!prefs.getBoolean("houseMode",false))return "Enable Immersive rooms.";
        if(!prefs.getBoolean("houseComposition",true))return "Enable Scenic composition.";
        if(!prefs.getBoolean("houseArtworkHome",false))return "Enable Artwork-aligned Home.";
        if(art==null||art.getIntrinsicWidth()<=0||art.getIntrinsicHeight()<=0)return "Import readable room artwork on page 1 (Home).";
        if(art.getIntrinsicWidth()>=art.getIntrinsicHeight())return "Use the portrait Home illustration.";
        android.content.res.Configuration config=getResources().getConfiguration();
        if(config.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE)return "Portrait orientation required.";
        if(config.screenWidthDp<320)return "Screen width is "+config.screenWidthDp+" dp; at least 320 dp required.";
        if(widgetPage("mikanPage")!=1)return "Assign Mikan to Home (page 1).";
        if(!nativeWidgets.onPage(1).isEmpty())return "Move Android widgets off Home; they need the previous renderer.";
        for(String key:WIDGET_PAGES)if(!Arrays.asList("clockPage","weatherPage","mikanPage","musicPage").contains(key)&&widgetPage(key)==1)return "Move "+key.replace("Page","")+" off Home; it needs the previous renderer.";
        int count=sceneApps(0).size();
        if(count>8)return "Home has "+count+" shortcuts; the illustration has eight shelf positions.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String artworkHomeStatus(){
        Drawable art=houseScenes().art(0);String blocker=artworkHomeBlocker(art);
        android.content.res.Configuration c=getResources().getConfiguration();
        String size=art==null?"No image":art.getIntrinsicWidth()+" × "+art.getIntrinsicHeight()+(HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight())?" · 9:20 full-height profile":" · original profile");
        String detail=size+" · "+sceneApps(0).size()+"/8 shortcuts · "+c.screenWidthDp+" dp · font "+Math.round(c.fontScale*100)+"%";
        return (blocker==null?"Ready: artwork renderer on Home.":"Previous renderer: "+blocker)+"\n"+detail;
    }
    private String briefingArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkBriefing",false))return "Enable Artwork-aligned Briefing.";
        if(index<=0||widgetPage("briefingPage")!=index+1||widgetPage("workPage")!=index+1)return "Assign Work reminders and Daily briefing to the same non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Briefing room artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Briefing.";
        for(String key:WIDGET_PAGES)if(!"workPage".equals(key)&&!"briefingPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Briefing.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Briefing; this room has no shelf.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String briefingArtworkStatus(){
        int index=widgetPage("briefingPage")-1;
        String blocker=briefingArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Briefing: "+blocker;
    }
    private ArtworkHomeLayout installArtworkScene(LinearLayout header,boolean briefingRoom){return installArtworkScene(header,briefingRoom,false);}
    private ArtworkHomeLayout installArtworkScene(LinearLayout header,boolean briefingRoom,boolean wideKitchen){
        ArtworkHomeLayout scene=new ArtworkHomeLayout(this,houseArtwork,header,briefingRoom,wideKitchen);
        root.removeAllViews();root.addView(scene,new FrameLayout.LayoutParams(-1,-1));homeViewport=root;
        motionViewport=scene.motionViewport();motionContent=scene.motionContent();
        root.setOnApplyWindowInsetsListener((v,insets)->{
            if(Build.VERSION.SDK_INT>=30){
                android.graphics.Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                scene.safeInsets(b.left,b.top,b.right,b.bottom);
            }else scene.safeInsets(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        root.requestApplyInsets();return scene;
    }
    private String kitchenArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkKitchen",false))return "Enable Artwork-aligned Kitchen.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("feastPage")!=index+1)return "Assign Heroes' Feast to a non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Kitchen artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Kitchen.";
        for(String key:WIDGET_PAGES)if(!"feastPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Kitchen.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Kitchen.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String kitchenArtworkStatus(){
        int index=widgetPage("feastPage")-1;
        String blocker=kitchenArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Kitchen: "+blocker;
    }
    private String workshopArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkWorkshop",false))return "Enable Artwork-aligned Workshop.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("tasksPage")!=index+1||widgetPage("agendaPage")!=index+1)return "Assign Tasks and Upcoming to the same non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Workshop artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Workshop.";
        for(String key:WIDGET_PAGES)if(!"tasksPage".equals(key)&&!"agendaPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Workshop.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Workshop.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String workshopArtworkStatus(){
        int index=widgetPage("tasksPage")-1;
        String blocker=workshopArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Workshop: "+blocker;
    }
    private String runagaldrArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkRunagaldr",true))return "Enable Artwork-aligned Runagaldr.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("runagaldrPage")!=index+1)return "Assign Runagaldr to a non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Runagaldr artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Runagaldr.";
        for(String key:WIDGET_PAGES)if(!"runagaldrPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Runagaldr.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Runagaldr.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String runagaldrArtworkStatus(){
        int index=widgetPage("runagaldrPage")-1;
        String blocker=runagaldrArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Runagaldr: "+blocker;
    }
    private String beholderArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkBeholder",true))return "Enable Artwork-aligned Beholder.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("beholderPage")!=index+1)return "Assign Beholder to a non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Beholder server room artwork.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Beholder.";
        for(String key:WIDGET_PAGES)if(!"beholderPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Beholder.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Beholder.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String beholderArtworkStatus(){
        int index=widgetPage("beholderPage")-1;
        String blocker=beholderArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Beholder: "+blocker;
    }
    private void renderArtworkBeholder(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        // Blank approved 832 x 1849 Beholder art: inset from frame and paw crest.
        // Preserve the sleeping character and physical NAS below the board.
        scene.anchor(beholder.artworkView(),48,211,784,984);
        renderArtworkFooter(scene,true);
    }
    private void addBeholderRoom(){
        if(widgetPage("beholderPage")>0){Toast.makeText(this,"Beholder already has a page.",Toast.LENGTH_SHORT).show();return;}
        int count=pageCount();
        if(count>=HomePageMap.CAPACITY){Toast.makeText(this,"Page limit reached.",Toast.LENGTH_SHORT).show();return;}
        HomePageMap.Names names=pageNames();names.set(count,"Beholder");
        prefs.edit().putInt("minPages",count+1).putInt("beholderPage",count+1).putString("homePageNamesV1",names.encode()).apply();
        showSettings();
    }
    private void addRunagaldrRoom(){
        if(widgetPage("runagaldrPage")>0){Toast.makeText(this,"Runagaldr already has a page.",Toast.LENGTH_SHORT).show();return;}
        int count=pageCount();
        if(count>=HomePageMap.CAPACITY){Toast.makeText(this,"Page limit reached.",Toast.LENGTH_SHORT).show();return;}
        HomePageMap.Names names=pageNames();names.set(count,"Runagaldr");
        prefs.edit().putInt("minPages",count+1).putInt("runagaldrPage",count+1).putBoolean("houseArtworkRunagaldr",true).putString("homePageNamesV1",names.encode()).apply();
        showSettings();
    }
    private void renderArtworkRunagaldr(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        // Approved blank 9:20 Runagaldr illustration, normalized to 832 x 1849.
        scene.anchor(runagaldr.inbox(true),65,459,420,833);
        scene.anchor(runagaldr.readership(true),505,317,775,473);
        scene.anchor(runagaldr.shortcuts(true),480,548,790,757);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());scene.anchor(character,150,880,415,1150);
        renderArtworkFooter(scene,true);
    }
    private String oracleArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkOracle",false))return "Enable Artwork-aligned Oracle.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("chatGptPage")!=index+1)return "Assign ChatGPT to a non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Oracle artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Oracle.";
        for(String key:WIDGET_PAGES)if(!"chatGptPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Oracle.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Oracle.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String oracleArtworkStatus(){
        int index=widgetPage("chatGptPage")-1;
        String blocker=oracleArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Oracle: "+blocker;
    }
    private void renderArtworkOracle(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        // Blank Oracle reference, 832 x 1849: keep clear of celestial crest,
        // gilded frame and Mikan's overlapping ear at the lower left.
        scene.anchor(chatGpt.artworkView(),91,255,741,932);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());scene.anchor(character,18,1000,350,1430);
        renderArtworkFooter(scene,true);
    }
    private String cinemaArtworkBlocker(int index,Drawable art){
        if(!prefs.getBoolean("houseMode",false)||!prefs.getBoolean("houseComposition",true))return "Enable Immersive rooms and Scenic composition.";
        if(!prefs.getBoolean("houseArtworkCinema",false))return "Enable Artwork-aligned Cinema.";
        if(!prefs.getBoolean("houseSharedFooter",false))return "Enable Shared illustrated dock.";
        if(index<=0||widgetPage("cinemaPage")!=index+1)return "Assign Mikan Cinema to a non-Home page.";
        if(art==null||!HouseArtworkProfile.isTall(art.getIntrinsicWidth(),art.getIntrinsicHeight()))return "Import the blank 9:20 Cinema artwork on that page.";
        android.content.res.Configuration c=getResources().getConfiguration();
        if(c.orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE||c.screenWidthDp<320)return "Portrait screen at least 320 dp required.";
        if(!nativeWidgets.onPage(index+1).isEmpty())return "Move Android widgets off Cinema.";
        for(String key:WIDGET_PAGES)if(!"cinemaPage".equals(key)&&widgetPage(key)==index+1)return "Move "+key.replace("Page","")+" off Cinema.";
        if(!sceneApps(index).isEmpty())return "Move app shortcuts off Cinema.";
        int dock=prefs.getInt("dockCount",5);if(dock<3||dock>5)return "Choose three to five dock shortcuts.";
        return null;
    }
    private String cinemaArtworkStatus(){
        int index=widgetPage("cinemaPage")-1;
        String blocker=cinemaArtworkBlocker(index,index<1?null:houseScenes().art(index));
        return blocker==null?"Ready: artwork renderer on "+pageLabel(index)+".":"Cinema: "+blocker;
    }
    private void renderArtworkCinema(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        // Keep the first controls below the system/launcher header and the
        // bottom action clear of the marquee's gilded corner decorations.
        scene.anchor(cinema.artworkView(),40,236,458,935);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());scene.anchor(character,520,770,817,1395);
        renderArtworkFooter(scene,true);
    }
    private void renderArtworkWorkshop(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        scene.anchor(workshopTasks.view(true),38,254,438,748);
        scene.anchor(dashboard.artworkAgendaView(),57,907,412,1290);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());scene.anchor(character,508,225,810,1400);
        renderArtworkFooter(scene,true);
    }
    private void renderArtworkKitchen(LinearLayout header){
        // Kitchen and Briefing both use direct normalized 832×1849 scene coordinates.
        boolean wide=prefs.getBoolean("houseKitchenWide",false);
        ArtworkHomeLayout scene=installArtworkScene(header,true,wide);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());
        if(wide){
            scene.anchor(character,190,170,495,356);
            scene.anchor(feast.artworkView(true),65,416,767,1028);
            scene.anchor(feast.weekArtworkView(),94,1122,738,1525);
        }else{
            scene.anchor(character,90,410,425,980);
            scene.anchor(feast.artworkView(false),449,350,795,733);
            scene.anchor(feast.weekArtworkView(),498,839,751,1066);
        }
        renderArtworkFooter(scene,true);
    }
    private void renderArtworkBriefing(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,true);
        workDashboard=WorkReminders.artworkWidget(this);
        scene.anchor(workDashboard,270,266,788,661);
        scene.anchor(briefing.artworkView(),151,775,710,1252);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Open Pocket Mikan or Mikan Web");
        character.setOnClickListener(v->openMikan());scene.anchor(character,8,305,254,745);
        renderArtworkFooter(scene,true);
    }
    /** Overlay either approved blank Home artwork, with no generated panel backgrounds. */
    private void renderArtworkHome(LinearLayout header){
        ArtworkHomeLayout scene=installArtworkScene(header,false);
        boolean combined=combinedHere();
        if(combined||widgetHere("clockPage",1)){
            artworkClock=new HouseClockPlaque(this);
            widgetLink(artworkClock,"Open clock app",()->openWidgetApp("clock"));
            scene.anchor(artworkClock,100,153,370,293);
        }
        if(combined||widgetHere("weatherPage",1))scene.anchor(dashboard.artworkWeatherView(),608,184,807,330);
        List<App> shortcuts=sceneApps();
        for(int i=0;i<shortcuts.size();i++){
            int x=430+(i%4)*102,y=i<4?395:510;
            scene.anchor(tile(shortcuts.get(i),true,true,true),x,y,x+102,y+100);
        }
        if(widgetHere("musicPage",1)){
            music=new MusicPanel(this,true,false,true);widgetLink(music.view(),"Open music app",()->openWidgetApp("music"));scene.anchor(music.view(),463,655,822,800);
        }
        // Mikan lives in the artwork; show her real, actionable remark only on demand.
        mikanCard=createMikanCard();mikanCard.artworkBubble(this::openMikan,pocketAvailable());
        View bubble=mikanCard.view();bubble.setVisibility(View.GONE);
        View character=new View(this);character.setFocusable(true);character.setContentDescription("Mikan. Tap for a message, hold to open Mikan.");
        character.setOnClickListener(v->{
            boolean show=bubble.getVisibility()!=View.VISIBLE;
            bubble.setVisibility(show?View.VISIBLE:View.GONE);
            if(show)refreshMikanRemark(MikanRemarks.notificationHintsEnabled(prefs)&&LauncherNotifications.allowed(this));
        });character.setOnLongClickListener(v->{openMikan();return true;});
        scene.anchor(character,8,350,415,1005);
        // Temporary speech overlay near her face, above shelf controls only while open.
        scene.anchorWrap(bubble,390,495,835,685);
        renderArtworkFooter(scene,false);
    }
    private void renderArtworkFooter(ArtworkHomeLayout scene,boolean briefingRoom){
        TextView nav=text(pageNames().navigationLabel(homePage,pageCount()),13,HouseType.HONEY,false);HouseType.display(nav);nav.setLetterSpacing(.035f);nav.setGravity(Gravity.CENTER);nav.setSingleLine(true);
        nav.setContentDescription("Choose home page. "+pageLabel(homePage));nav.setFocusable(true);
        nav.setOnClickListener(v->{if(spatialPages())openSpatialMap(false);else{int count=pageCount();String[] names=new String[count];for(int i=0;i<count;i++)names[i]=pageLabel(i);new AlertDialog.Builder(this).setTitle("Go to page").setSingleChoiceItems(names,homePage,(d,i)->{d.dismiss();goToPage(i);}).setNegativeButton("Cancel",null).show();}});
        nav.setOnLongClickListener(v->{if(spatialPages())openSpatialMap(true);else openHomeEditor();return true;});
        boolean shared=prefs.getBoolean("houseSharedFooter",false);
        if(!shared){if(briefingRoom)scene.anchor(nav,263,1444,566,1495);else scene.anchor(nav,272,1190,592,1272);}
        int dockCount=prefs.getInt("dockCount",5);List<App> pinned=new ArrayList<>();for(String key:favorites){App app=find(key);if(app!=null)pinned.add(app);}
        int[] centers=briefingRoom?new int[]{161,294,422,546,674}:new int[]{169,305,437,568,701};
        View[] dockTiles=new View[dockCount];
        for(int i=0;i<dockCount;i++){
            App app=prefs.contains("homeSlotsV1")?(i<favorites.size()?find(favorites.get(i)):null):(i<pinned.size()?pinned.get(i):null);
            if(app==null)continue;int cx=centers[i];
            View shortcut=tile(app,false,true,true);
            if(shared)dockTiles[i]=shortcut;else scene.anchor(shortcut,cx-(briefingRoom?45:52),briefingRoom?1507:1271,cx+(briefingRoom?45:52),briefingRoom?1599:1378);
        }
        View search=searchBar();search.setBackground(null);
        if(shared)scene.sharedFooter(new HouseFooter(this,nav,dockTiles,search));
        else if(briefingRoom)scene.anchor(search,52,1611,782,1693);else scene.anchor(search,58,1381,806,1472);
        scene.setOnLongClickListener(v->{openHomeEditor();return true;});
    }
    private void renderSceneHome(LinearLayout body){
        HouseComposition composition=new HouseComposition(this);
        boolean combined=combinedHere();
        if(combined||widgetHere("clockPage",1)){
            LinearLayout time=vertical();time.setGravity(Gravity.CENTER_VERTICAL);time.setPadding(dp(9),dp(7),dp(7),dp(7));time.setBackground(MikanTheme.houseWood(this,14));
            compactClock=true;clock=text("",34,CREAM,false);clock.setTypeface(Typeface.create("serif",Typeface.NORMAL));clock.setIncludeFontPadding(false);clock.setSingleLine(true);time.addView(clock);
            ampm=text("",10,PEACH,true);time.addView(ampm);date=text("",12,CREAM,false);date.setSingleLine(true);time.addView(date);
            widgetLink(time,"Open clock app",()->openWidgetApp("clock"));composition.clock(time);
        }
        if(combined||widgetHere("weatherPage",1))composition.weather(dashboard.weatherView());
        mikanCard=createMikanCard();mikanCard.sceneBubble(this::openMikan);
        composition.remark(mikanCard.view());
        for(App app:sceneApps())composition.shortcut(tile(app,true,true));
        if(widgetHere("musicPage",1)){
            music=new MusicPanel(this,true);widgetLink(music.view(),"Open music app",()->openWidgetApp("music"));composition.music(music.view());
        }
        composition.setOnLongClickListener(v->{openHomeEditor();return true;});
        body.addView(composition,new LinearLayout.LayoutParams(-1,-2));
    }
    private void startDriveObservation(){
        if(!foreground||closed||!prefs.getBoolean("driveAuto",false)||driveConnection!=null)return;
        driveConnection=new DriveConnection(this,connected->{
            if(!foreground||closed)return;
            drive.connection(connected);
            // Do not interrupt settings, editing, search, dialogs, or another app.
            if(hasWindowFocus()&&!drawer&&!settings&&!editingHome&&!editingMixed&&quickSearch==null&&driveVisible!=drive.wants(prefs.getBoolean("driveAuto",false)))showHome();
        });
        driveConnection.start();
    }
    @Override public void onWindowFocusChanged(boolean hasFocus){
        super.onWindowFocusChanged(hasFocus);
        if(hasFocus&&foreground&&!closed&&!drawer&&!settings&&!editingHome&&!editingMixed&&quickSearch==null&&driveVisible!=drive.wants(prefs.getBoolean("driveAuto",false)))showHome();
    }
    private void stopDriveObservation(){
        if(driveConnection!=null){driveConnection.stop();driveConnection=null;}
    }
    private void exitDrive(){drive.exit();showHome();}
    private void showDrive(){
        drawer=false;settings=false;search=null;results=null;
        createPage();driveVisible=true;
        LinearLayout head=horizontal();
        ImageView mark=new ImageView(this);mark.setImageDrawable(new MikanMark(MikanMark.CAT,PEACH));
        head.addView(mark,new LinearLayout.LayoutParams(dp(28),dp(28)));
        TextView name=text("  Mikan Drive",20,CREAM,true);head.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        head.addView(action("Exit",this::exitDrive));page.addView(head);gap(page,12);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setVerticalScrollBarEnabled(false);
        page.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        boolean wide=getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE;
        // Natural-height cards in a fill-viewport scroll view. Never redistribute
        // vertical space between wrap-content children using nested weights.
        LinearLayout cards=wide?horizontal():vertical();cards.setGravity(Gravity.CENTER);
        scroll.addView(cards,new ScrollView.LayoutParams(-1,-2));
        LinearLayout maps=wide?vertical():horizontal();maps.setGravity(Gravity.CENTER);
        maps.setPadding(dp(18),dp(20),dp(18),dp(20));maps.setMinimumHeight(dp(wide?180:124));maps.setBackground(panelShape(24));
        ImageView icon=new ImageView(this);App target=driveMaps();
        if(target!=null)icon.setImageDrawable(themedIcon(target));else icon.setImageDrawable(new MikanMark(MikanMark.GLOBE,PEACH));
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        maps.addView(icon,new LinearLayout.LayoutParams(dp(64),dp(64)));
        LinearLayout labels=vertical();labels.setGravity(wide?Gravity.CENTER:Gravity.CENTER_VERTICAL);
        if(wide){gap(maps,10);maps.addView(labels,new LinearLayout.LayoutParams(-1,-2));}
        else{labels.setPadding(dp(16),0,0,0);maps.addView(labels,new LinearLayout.LayoutParams(0,-2,1));}
        TextView nav=text("Navigation",22,CREAM,true);nav.setGravity(wide?Gravity.CENTER:Gravity.START);labels.addView(nav);
        TextView hint=text(target==null?"Open navigation app":"Open Google Maps",15,PEACH,false);hint.setGravity(wide?Gravity.CENTER:Gravity.START);labels.addView(hint);
        widgetLink(maps,"Open navigation",this::openDriveMaps);
        music=new MusicPanel(this,false,true);
        widgetLink(music.view(),"Open music app",()->{App app=widgetTarget("music");if(app!=null)launch(app);else Toast.makeText(this,"Choose a music shortcut in launcher settings.",Toast.LENGTH_SHORT).show();});
        if(wide){
            cards.addView(maps,new LinearLayout.LayoutParams(0,-2,1));LinearLayout.LayoutParams mp=new LinearLayout.LayoutParams(0,-2,1.45f);mp.leftMargin=dp(12);cards.addView(music.view(),mp);
        }else{
            cards.addView(maps,new LinearLayout.LayoutParams(-1,-2));gap(cards,12);
            cards.addView(music.view(),new LinearLayout.LayoutParams(-1,-2));
        }
        gap(page,8);TextView note=text("Drive safely ♡",13,MUTED,false);note.setGravity(Gravity.CENTER);page.addView(note);
        music.refresh();queueExtras();
    }
    private App driveMaps(){
        for(App app:apps)if(app.component!=null&&"com.google.android.apps.maps".equals(app.component.getPackageName()))return app;
        return null;
    }
    private void openDriveMaps(){
        App app=driveMaps();if(app!=null){launch(app);return;}
        try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("geo:0,0")));}catch(RuntimeException ex){Toast.makeText(this,"No navigation app available.",Toast.LENGTH_SHORT).show();}
    }
    private void widgetLink(View view,String label,Runnable action){
        view.setOnClickListener(v->action.run());view.setFocusable(true);
        view.setAccessibilityDelegate(new View.AccessibilityDelegate(){
            @Override public void onInitializeAccessibilityNodeInfo(View host,android.view.accessibility.AccessibilityNodeInfo info){
                super.onInitializeAccessibilityNodeInfo(host,info);
                info.addAction(new android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK,label));
            }
        });
    }
    private String widgetName(String kind){return "music".equals(kind)?"Music":"weather".equals(kind)?"Weather":"Clock";}
    private String[] widgetPackages(String kind){
        if("music".equals(kind))return new String[]{"com.spotify.music"};
        if("weather".equals(kind))return new String[]{"com.google.android.apps.weather","com.sec.android.daemonapp","com.samsung.android.weather"};
        return new String[]{"com.google.android.deskclock","com.android.deskclock","com.sec.android.app.clockpackage"};
    }
    private App widgetTarget(String kind){
        String key=prefs.getString("widgetApp:"+kind,"");
        if(!key.isEmpty()){App selected=appIndex.get(key);if(selected!=null)return selected;return null;}
        for(String pkg:widgetPackages(kind))for(App app:apps)if(app.component.getPackageName().equals(pkg))return app;
        if(!"music".equals(kind))for(App app:apps)if(app.label.equalsIgnoreCase(widgetName(kind)))return app;
        return null;
    }
    private String widgetTargetLabel(String kind){
        App target=widgetTarget(kind);return target!=null?target.label:("music".equals(kind)?"Spotify (choose if unavailable)":"Choose installed app");
    }
    private void openWidgetApp(String kind){
        App app=widgetTarget(kind);
        if(app!=null){launch(app);return;}
        chooseWidgetApp(kind,true);
    }
    private void chooseWidgetApp(String kind,boolean openAfter){
        ArrayList<App> choices=new ArrayList<>(apps);
        if(choices.isEmpty()){Toast.makeText(this,"No launchable apps available.",Toast.LENGTH_SHORT).show();return;}
        String[] labels=new String[choices.size()+1];
        labels[0]="Automatic ("+("music".equals(kind)?"Spotify":widgetName(kind))+")";
        for(int i=0;i<choices.size();i++)labels[i+1]=choices.get(i).label+" · "+choices.get(i).component.getPackageName();
        new AlertDialog.Builder(this).setTitle(widgetName(kind)+" shortcut").setItems(labels,(dialog,index)->{
            if(index==0){prefs.edit().remove("widgetApp:"+kind).apply();if(openAfter){App target=widgetTarget(kind);if(target!=null)launch(target);else Toast.makeText(this,"Default app unavailable. Choose an installed app.",Toast.LENGTH_SHORT).show();}}
            else {App target=choices.get(index-1);prefs.edit().putString("widgetApp:"+kind,target.key()).apply();if(openAfter)launch(target);}
            if(settings)showSettings();
        }).setNegativeButton("Cancel",null).show();
    }
    private ImageView markButton(int kind,String description,Runnable run){
        ImageView v=new ImageView(this);v.setImageDrawable(new MikanMark(kind,PEACH));v.setScaleType(ImageView.ScaleType.FIT_CENTER);v.setPadding(dp(11),dp(11),dp(11),dp(11));v.setContentDescription(description);v.setFocusable(true);v.setBackground(MikanTheme.ripple(this,18));v.setOnClickListener(w->run.run());return v;
    }
    private View searchBar(){
        LinearLayout bar=horizontal();bar.setBackground(houseSceneActive?MikanTheme.houseInset(this,20):MikanTheme.panel(this,26));bar.setPadding(dp(4),0,dp(4),0);
        bar.addView(markButton(MikanMark.SEARCH,"Search apps or Google",this::openAppSearch),new LinearLayout.LayoutParams(dp(42),-1));
        TextView hint=text("Search apps or Google…",artworkHomeActive?12:13,artworkHomeActive?HouseType.HONEY:MUTED,false);if(artworkHomeActive)HouseType.detail(hint);hint.setGravity(Gravity.CENTER_VERTICAL);hint.setSingleLine(true);hint.setEllipsize(android.text.TextUtils.TruncateAt.END);hint.setOnClickListener(v->openAppSearch());bar.addView(hint,new LinearLayout.LayoutParams(0,-1,1));
        bar.addView(markButton(MikanMark.GLOBE,"Search Google",()->openQuickSearch(QuickSearchDialog.Filter.GOOGLE)),new LinearLayout.LayoutParams(dp(42),-1));
        bar.addView(markButton(MikanMark.MIC,"Voice web search",this::voiceSearch),new LinearLayout.LayoutParams(dp(42),-1));
        return bar;
    }
    private void openAppSearch(){openQuickSearch(QuickSearchDialog.Filter.ALL);}
    private void openQuickSearch(QuickSearchDialog.Filter filter){
        if(!foreground||closed||drawer||settings||editingHome||editingMixed||quickSearch!=null)return;
        final long started=android.os.SystemClock.elapsedRealtime();
        final QuickSearchDialog<App> overlay=new QuickSearchDialog<>(this,new QuickSearchDialog.Source<App>(){
            @Override public List<App> matches(String query){return quickMatches(query);}
            @Override public String label(App app){return app.label;}
            @Override public Drawable icon(App app){return themedIcon(app);}
            @Override public void launch(App app){
                App current=appIndex.get(app.key());
                if(current==null){Toast.makeText(HomeActivity.this,"App is no longer available.",Toast.LENGTH_SHORT).show();return;}
                closeQuickSearch();HomeActivity.this.launch(current);
            }
            @Override public void searchGoogle(String query){if(openGoogleSearch(query))closeQuickSearch();}
            @Override public void timing(String name,long start){perf.record(name,start);}
        },filter);
        quickSearch=overlay;
        overlay.setOnDismissListener(dialog->{
            if(quickSearch==overlay)quickSearch=null;
            // A package refresh may have arrived while the dialog was open.
            // Refresh Home after dismissal without touching its page or query.
            if(catalogRenderPending&&foreground&&!closed)handler.post(()->{
                if(catalogRenderPending&&foreground&&!closed&&quickSearch==null){catalogRenderPending=false;refreshScreen();}
            });
        });
        overlay.open(started);
    }
    private void closeQuickSearch(){
        QuickSearchDialog<App> overlay=quickSearch;
        quickSearch=null;
        if(overlay!=null)overlay.close();
    }
    private List<App> quickMatches(String query){
        String normalized=QuickAppRank.normalize(query);
        if(normalized.isEmpty()){
            LinkedHashSet<App> choices=new LinkedHashSet<>();
            for(String key:prefs.getString("quickRecentApps","").split("\\n")){
                App app=appIndex.get(key);if(app!=null)choices.add(app);
            }
            for(String key:favorites){App app=appIndex.get(key);if(app!=null)choices.add(app);}
            ArrayList<App> list=new ArrayList<>(choices);return list.subList(0,Math.min(QuickSearchDialog.LIMIT,list.size()));
        }
        ArrayList<App> matches=new ArrayList<>();
        Map<App,Integer> scores=new HashMap<>();
        for(App app:apps){
            int score=QuickAppRank.scoreNormalized(normalized,app.searchLabel,app.searchPackage);
            if(score>=0){matches.add(app);scores.put(app,score);}
        }
        matches.sort(Comparator.comparingInt((App app)->scores.get(app)).thenComparing(app->app.label,String.CASE_INSENSITIVE_ORDER).thenComparing(App::key));
        return matches.subList(0,Math.min(QuickSearchDialog.LIMIT,matches.size()));
    }
    private void rememberLaunch(String key){
        if(!appIndex.containsKey(key))return;
        LinkedHashSet<String> recent=new LinkedHashSet<>();recent.add(key);
        for(String old:prefs.getString("quickRecentApps","").split("\\n")){if(recent.size()>=12)break;if(appIndex.containsKey(old))recent.add(old);}
        LinkedHashMap<String,Integer> counts=DrawerData.counts(prefs.getString("drawerLaunchCountsV1",""));
        counts.keySet().retainAll(appIndex.keySet());
        if(counts.size()<1000||counts.containsKey(key))counts.put(key,Math.min(1000000,counts.getOrDefault(key,0)+1));
        prefs.edit().putString("quickRecentApps",String.join("\n",recent)).putString("drawerLaunchCountsV1",DrawerData.encode(counts)).apply();
    }
    private void rememberPackageLaunch(String pkg){
        for(App app:apps)if(app.component.getPackageName().equals(pkg)){rememberLaunch(app.key());return;}
    }
    private boolean openGoogleSearch(String query){
        String q=query.trim();if(q.isEmpty())return false;
        android.net.Uri uri=new android.net.Uri.Builder().scheme("https").authority("www.google.com").path("/search").appendQueryParameter("q",q).build();
        try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));return true;}
        catch(RuntimeException e){Toast.makeText(this,"No browser available.",Toast.LENGTH_SHORT).show();return false;}
    }
    private void webSearchDialog(String initial){
        EditText input=new EditText(this);input.setSingleLine(true);input.setHint("Search the web");input.setText(initial);
        new AlertDialog.Builder(this).setTitle("Web search").setMessage("Opens Google in your browser. Your query leaves the phone only when you choose Search.").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Search",(d,w)->{openGoogleSearch(input.getText().toString());}).show();
    }
    private void voiceSearch(){
        new AlertDialog.Builder(this).setTitle("Voice search").setMessage("Use your Android speech recognition provider. It may process audio online. Review the recognized query before opening the web search.").setNegativeButton("Cancel",null).setPositiveButton("Speak",(d,w)->{
            Intent i=new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);i.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS,1);
            try{startActivityForResult(i,75);}catch(Exception e){Toast.makeText(this,"Speech recognition unavailable.",Toast.LENGTH_SHORT).show();}
        }).show();
    }
    private void queueSystemStats(){
        if(!foreground||closed||(systemStats==null&&deviceBattery==null))return;
        handler.removeCallbacks(statsRefresh);handler.postDelayed(statsRefresh,180);
    }
    private void refreshSystemStats(){
        if(!foreground||closed||(systemStats==null&&deviceBattery==null)||statsBusy)return;
        long now=android.os.SystemClock.elapsedRealtime();
        if(now-lastStats<30000)return;
        statsBusy=true;lastStats=now;
        catalogWorker.execute(()->{
            DeviceStats.Snapshot result=DeviceStats.read(getApplicationContext());
            handler.post(()->{
                statsBusy=false;if(closed)return;statsSnapshot=result;
                if(foreground)renderSystemStats();
            });
        });
    }
    private void renderSystemStats(){
        if(systemStats!=null){
            String value=statsSnapshot==null?"RAM · —\nStorage · —":statsSnapshot.compact();
            if(!value.contentEquals(systemStats.getText()))systemStats.setText(value);
            systemStats.setContentDescription((statsSnapshot==null?"Device statistics loading":statsSnapshot.details())+". Tap for details.");
        }
        if(deviceBattery!=null){
            deviceBattery.setText(statsSnapshot==null?"Battery · —":statsSnapshot.batteryLabel());
            deviceMemory.setText(statsSnapshot==null?"RAM · —\nStorage · —":statsSnapshot.compact());
            boolean known=statsSnapshot!=null&&statsSnapshot.batteryPercent>=0;
            deviceCharge.setVisibility(known?View.VISIBLE:View.GONE);
            if(known)deviceCharge.setProgress(statsSnapshot.batteryPercent);
        }
    }
    private View deviceWidget(){
        LinearLayout card=vertical();card.setGravity(Gravity.CENTER_VERTICAL);card.setPadding(dp(14),dp(12),dp(14),dp(12));card.setBackground(panelShape(20));
        card.setFocusable(true);card.setOnClickListener(v->showSystemStatsDetails());
        card.addView(text("Device information",14,CREAM,true));gap(card,7);
        deviceBattery=text("Battery · —",18,PEACH,true);card.addView(deviceBattery);
        deviceCharge=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        deviceCharge.setMax(100);deviceCharge.setProgressTintList(android.content.res.ColorStateList.valueOf(PEACH));
        deviceCharge.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff68473b));
        deviceCharge.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        card.addView(deviceCharge,new LinearLayout.LayoutParams(-1,dp(8)));gap(card,8);
        deviceMemory=text("RAM · —\nStorage · —",12,MUTED,false);card.addView(deviceMemory);
        renderSystemStats();queueSystemStats();return card;
    }
    private void showSystemStatsDetails(){
        queueSystemStats();
        new AlertDialog.Builder(this).setTitle("Device statistics")
            .setMessage(statsSnapshot==null?"Collecting device statistics. Check again in a moment.":statsSnapshot.details())
            .setPositiveButton("Close",null).show();
    }
    private void updateClock(){
        if(drawer||settings)return;
        if(!entranceVisible){tasks.refreshDate();briefing.refresh();}
        Date now=new Date();if(artworkClock!=null)artworkClock.update(now);if(clock!=null){boolean use24=android.text.format.DateFormat.is24HourFormat(this);clock.setText(compactClock?new java.text.SimpleDateFormat(use24?"HH:mm":"h:mm",Locale.getDefault()).format(now):android.text.format.DateFormat.getTimeFormat(this).format(now));if(ampm!=null){ampm.setText(use24?"":new java.text.SimpleDateFormat("a",Locale.getDefault()).format(now));ampm.setVisibility(use24?View.GONE:View.VISIBLE);}}
        if(date!=null)date.setText(new java.text.SimpleDateFormat("EEE, MMM d",Locale.getDefault()).format(now));
        int hour=Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        if(mikanCard!=null)mikanCard.updateGreeting(hour);
    }
    private View tile(App app,boolean label){return tile(app,label,false);}
    private View tile(App app,boolean label,boolean scenic){return tile(app,label,scenic,false);}
    private View tile(App app,boolean label,boolean scenic,boolean artwork){
        LinearLayout cell=vertical();cell.setGravity(Gravity.CENTER);cell.setPadding(dp(2),dp(scenic?1:3),dp(2),dp(scenic?1:3));
        ImageView icon=new ImageView(this);icon.setImageDrawable(themedIcon(app));icon.setScaleType(ImageView.ScaleType.FIT_CENTER);int inset=dp(prefs.getBoolean("themed",true)?5:7);icon.setPadding(inset,inset,inset,inset);icon.setBackground(artwork?null:MikanTheme.tile(this));icon.setClipToOutline(!artwork);if(artwork)icon.setPadding(0,0,0,0);
        FrameLayout iconFrame=new FrameLayout(this);iconFrame.addView(icon,new FrameLayout.LayoutParams(-1,-1));
        TextView dot=text(artwork?"":"•",18,PEACH,true);dot.setGravity(Gravity.CENTER);dot.setBackground(artwork?new HouseNotificationLight():shape(0xff50332b,20,false));dot.setVisibility(View.GONE);dot.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);FrameLayout.LayoutParams bp=new FrameLayout.LayoutParams(dp(artwork?11:16),dp(artwork?11:16),Gravity.TOP|Gravity.RIGHT);if(artwork){bp.topMargin=-dp(2);bp.rightMargin=-dp(2);iconFrame.setClipChildren(false);iconFrame.setClipToPadding(false);cell.setClipChildren(false);cell.setClipToPadding(false);}iconFrame.addView(dot,bp);badgeViews.put(dot,app.key());
        int size=prefs.getInt("iconSize",50);int maxSize=(getResources().getConfiguration().screenWidthDp-48)/Math.max(prefs.getInt("columns",4),prefs.getInt("dockCount",5));size=artwork?(label?27:33):scenic?40:Math.max(32,Math.min(size,maxSize));cell.addView(iconFrame,new LinearLayout.LayoutParams(dp(size),dp(size)));
        if(label){TextView name=text(app.label,artwork?8:scenic?10:11,artwork?HouseType.IVORY:CREAM,false);if(artwork)HouseType.detail(name);name.setGravity(Gravity.TOP|Gravity.CENTER_HORIZONTAL);name.setIncludeFontPadding(false);name.setMaxLines(scenic?1:2);name.setMinLines(scenic?1:2);if(scenic)name.setShadowLayer(dp(2),0,dp(1),0xff1b100e);name.setEllipsize(android.text.TextUtils.TruncateAt.END);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(artwork?1:3);cell.addView(name,p); }
        cell.setContentDescription(app.label);cell.setOnClickListener(v->launch(app));cell.setOnLongClickListener(v->{if(!drawer&&!settings&&favorites.contains(app.key()))showHomeShortcutMenu(v,app,label);else appOptions(app);return true;});
        if(!drawer&&!prefs.contains("homeSlotsV1"))cell.setOnDragListener((v,event)->{if(event.getAction()==android.view.DragEvent.ACTION_DRAG_STARTED)return event.getLocalState() instanceof String;
            if(event.getAction()==android.view.DragEvent.ACTION_DRAG_ENTERED)v.setAlpha(.55f);
            if(event.getAction()==android.view.DragEvent.ACTION_DRAG_EXITED||event.getAction()==android.view.DragEvent.ACTION_DRAG_ENDED)v.setAlpha(1f);
            if(event.getAction()==android.view.DragEvent.ACTION_DROP){String from=(String)event.getLocalState();int target=favorites.indexOf(app.key()),old=favorites.indexOf(from);if(target>=0&&old>=0&&target!=old){App source=find(from);if(app.folderKey!=null&&source!=null&&source.folderKey==null){handler.post(()->dropOnFolder(source,app.folderKey));}else{favorites.remove(old);favorites.add(target,from);saveFavorites();handler.post(this::showHome);}}return true;}return true;});
        return cell;
    }
    private void showHomeShortcutMenu(View anchor,App app,boolean home){
        PopupMenu menu=new PopupMenu(new android.view.ContextThemeWrapper(this,R.style.MikanAppMenu),anchor);
        menu.getMenu().add(0,1,0,home?"Remove from Home":"Remove from dock");
        menu.getMenu().add(0,2,1,"Move / edit layout");
        menu.getMenu().add(0,3,2,app.folderKey==null?"App options":"Folder options");
        if(app.folderKey==null){menu.getMenu().add(0,4,3,"App info");if(canRequestUninstall(app))menu.getMenu().add(0,5,4,"Uninstall");}
        menu.setOnMenuItemClickListener(item->{
            switch(item.getItemId()){
                case 1:removeHomeShortcut(app.key());return true;
                case 2:openHomeEditor();return true;
                case 3:appOptions(app);return true;
                case 4:openAppInfo(app);return true;
                case 5:requestAppUninstall(app);return true;
                default:return false;
            }
        });menu.show();
    }
    private void removeHomeShortcut(String key){
        if(key==null||!favorites.contains(key))return;
        App app=find(key);String name=app!=null?app.label:"Shortcut";
        if(editingHome){ensureHomeSlots();persistSlots();}
        if(editingMixed&&mixedScroll!=null)mixedScrollY=mixedScroll.getScrollY();
        selectedSlot=-1;favorites.remove(key);saveFavorites();
        if(prefs.contains("mixedGridV1")){
            MixedLayout layout=mixedLayout();layout.forget(key);prefs.edit().putString("mixedGridV1",layout.encode()).apply();
        }
        Toast.makeText(this,name+" removed from Home",Toast.LENGTH_SHORT).show();
        refreshScreen();
    }
    private TextView removeShortcutButton(String label,Runnable remove){
        TextView button=text("−",22,CREAM,true);button.setGravity(Gravity.CENTER);
        button.setBackground(shape(0xff704339,20,true));button.setContentDescription("Remove "+label+" from Home");
        button.setFocusable(true);button.setOnClickListener(v->remove.run());return button;
    }
    private void addGrid(LinearLayout parent,List<App> items,int columns){
        for(int i=0;i<items.size();i+=columns){LinearLayout row=horizontal();row.setGravity(Gravity.TOP);
            for(int j=0;j<columns;j++){View v=i+j<items.size()?tile(items.get(i+j),true):new View(this);row.addView(v,new LinearLayout.LayoutParams(0,-2,1));}parent.addView(row);}
    }
    // Drawer cells are recycled within visible ListView rows. Unlike home tiles, they never enter
    // badgeViews: that map is reserved for the small non-recycled Home grid.
    private final class DrawerCell extends LinearLayout {
        final ImageView icon;
        final TextView dot,name;
        App bound;
        DrawerCell(){
            super(HomeActivity.this);setOrientation(VERTICAL);setGravity(Gravity.CENTER);setPadding(dp(2),dp(3),dp(2),dp(3));
            icon=new ImageView(HomeActivity.this);icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
            int inset=dp(prefs.getBoolean("themed",true)?5:7);icon.setPadding(inset,inset,inset,inset);icon.setBackground(MikanTheme.tile(HomeActivity.this));icon.setClipToOutline(true);
            FrameLayout frame=new FrameLayout(HomeActivity.this);frame.addView(icon,new FrameLayout.LayoutParams(-1,-1));
            dot=text("•",18,PEACH,true);dot.setGravity(Gravity.CENTER);dot.setBackground(shape(0xff50332b,20,false));dot.setVisibility(View.GONE);
            frame.addView(dot,new FrameLayout.LayoutParams(dp(16),dp(16),Gravity.TOP|Gravity.RIGHT));
            int size=prefs.getInt("iconSize",50),maxSize=(getResources().getConfiguration().screenWidthDp-68)/drawerColumns();
            size=Math.max(32,Math.min(size,maxSize));addView(frame,new LinearLayout.LayoutParams(dp(size),dp(size)));
            name=text("",11,CREAM,false);name.setGravity(Gravity.TOP|Gravity.CENTER_HORIZONTAL);name.setIncludeFontPadding(false);name.setMaxLines(2);name.setMinLines(2);name.setEllipsize(android.text.TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=dp(3);addView(name,lp);
            setDescendantFocusability(FOCUS_BLOCK_DESCENDANTS);setFocusable(true);setBackground(MikanTheme.ripple(HomeActivity.this,14));
        }
        void bind(App app,boolean badges){
            bound=app;int size=Math.max(32,Math.min(prefs.getInt("iconSize",50),(getResources().getConfiguration().screenWidthDp-68)/drawerColumns()));View frame=getChildAt(0);android.view.ViewGroup.LayoutParams layout=frame.getLayoutParams();if(layout.width!=dp(size)||layout.height!=dp(size)){layout.width=dp(size);layout.height=dp(size);frame.setLayoutParams(layout);}
            icon.setImageDrawable(themedIcon(app));name.setText(app.label);setContentDescription(app.label);updateBadge(badges);
            setOnClickListener(v->{if(drawer&&bound!=null){App current=appIndex.get(bound.key());if(current!=null)launch(current);}});
            setOnLongClickListener(v->{if(drawer&&bound!=null){App current=appIndex.get(bound.key());if(current!=null){drawerAppOptions(current);return true;}}return false;});
        }
        void updateBadge(boolean enabled){
            int visibility=enabled&&bound!=null&&LauncherNotifications.has(bound.component.getPackageName())?View.VISIBLE:View.GONE;
            if(dot.getVisibility()!=visibility)dot.setVisibility(visibility);
        }
    }
    private final class DrawerRow extends LinearLayout {
        DrawerRow(){super(HomeActivity.this);setOrientation(HORIZONTAL);setGravity(Gravity.TOP);setLayoutParams(new AbsListView.LayoutParams(-1,-2));setDescendantFocusability(FOCUS_AFTER_DESCENDANTS);}
        void bind(DrawerRows.Row row,List<App> items,boolean badges){
            int columns=drawerColumns();
            while(getChildCount()>columns)removeViewAt(getChildCount()-1);
            while(getChildCount()<columns)addView(new DrawerCell(),new LinearLayout.LayoutParams(0,-2,1));
            for(int i=0;i<columns;i++){
                DrawerCell cell=(DrawerCell)getChildAt(i);
                if(i<row.count){cell.setVisibility(View.VISIBLE);cell.bind(items.get(row.start+i),badges);}
                else{cell.bound=null;cell.setVisibility(View.INVISIBLE);cell.setContentDescription(null);}
            }
        }
        void updateBadges(boolean enabled){for(int i=0;i<getChildCount();i++)((DrawerCell)getChildAt(i)).updateBadge(enabled);}
    }
    private final class DrawerAdapter extends BaseAdapter {
        final ArrayList<App> items=new ArrayList<>();
        DrawerRows layout=DrawerRows.build(new int[0],4,false);
        String query;
        boolean badges;
        void submit(String raw){
            String next=raw.trim().toLowerCase(Locale.ROOT);query=next;items.clear();
            String normalized=QuickAppRank.normalize(raw);Set<String> hidden=hiddenDrawerApps();Map<String,String> categories=drawerCategories();
            for(App app:apps)if(!hidden.contains(app.key())&&(drawerCategory.isEmpty()||drawerCategory.equals(categories.get(app.key())))&&(normalized.isEmpty()||QuickAppRank.scoreNormalized(normalized,app.searchLabel,app.searchPackage)>=0))items.add(app);
            Comparator<App> alphabet=Comparator.comparingInt((App app)->DrawerData.bucket(app.searchLabel)).thenComparing(app->app.searchLabel).thenComparing(App::key);
            int sort=drawerSort();
            if(sort==1)items.sort(alphabet.reversed());
            else if(sort==2){
                HashMap<String,Integer> order=new HashMap<>();int index=0;for(String key:prefs.getString("quickRecentApps","").split("\n"))order.put(key,index++);
                items.sort(Comparator.comparingInt((App app)->order.getOrDefault(app.key(),Integer.MAX_VALUE)).thenComparing(alphabet));
            }else if(sort==3){
                Map<String,Integer> counts=DrawerData.counts(prefs.getString("drawerLaunchCountsV1",""));
                items.sort(Comparator.comparingInt((App app)->counts.getOrDefault(app.key(),0)).reversed().thenComparing(alphabet));
            }else if(sort==4){
                items.sort(DrawerData.newestFirst((App app)->app.installedAt,alphabet));
            }else items.sort(alphabet);
            int[] buckets=new int[items.size()];for(int i=0;i<items.size();i++)buckets[i]=DrawerData.bucket(items.get(i).searchLabel);
            layout=DrawerRows.build(buckets,drawerColumns(),sort<2&&normalized.isEmpty());drawerSections=layout.sections;
            notifyDataSetChanged();
        }
        @Override public int getCount(){return layout.rows.size();}
        @Override public DrawerRows.Row getItem(int position){return layout.rows.get(position);}
        @Override public long getItemId(int position){return position;}
        @Override public int getViewTypeCount(){return 2;}
        @Override public int getItemViewType(int position){return getItem(position).header()?0:1;}
        @Override public boolean areAllItemsEnabled(){return false;}
        @Override public boolean isEnabled(int position){return !getItem(position).header();}
        @Override public View getView(int position,View recycled,android.view.ViewGroup parent){
            long started=android.os.SystemClock.elapsedRealtime();DrawerRows.Row row=getItem(position);
            if(row.header()){
                TextView heading=recycled instanceof TextView?(TextView)recycled:text("",17,PEACH,true);
                heading.setText(DrawerData.letter(row.bucket));heading.setPadding(dp(5),dp(13),dp(4),dp(4));heading.setGravity(Gravity.CENTER_VERTICAL);
                if(Build.VERSION.SDK_INT>=28)heading.setAccessibilityHeading(true);
                heading.setLayoutParams(new AbsListView.LayoutParams(-1,-2));return heading;
            }
            DrawerRow cells=recycled instanceof DrawerRow?(DrawerRow)recycled:new DrawerRow();
            cells.bind(row,items,badges);perf.record("drawer row bind",started);return cells;
        }
    }
    private int drawerColumns(){return Math.max(3,Math.min(5,prefs.getInt("drawerColumns",prefs.getInt("columns",4))));}
    private int drawerSort(){return Math.max(0,Math.min(4,prefs.getInt("drawerSort",0)));}
    private String drawerSortName(){return new String[]{"A–Z","Z–A","Recent","Frequent","Installed"}[drawerSort()];}
    private LinkedHashSet<String> hiddenDrawerApps(){try{return DrawerData.keys(prefs.getString("drawerHiddenV1",""));}catch(RuntimeException e){return new LinkedHashSet<>();}}
    private LinkedHashMap<String,String> drawerCategories(){try{return DrawerData.categories(prefs.getString("drawerCategoriesV1",""));}catch(RuntimeException e){return new LinkedHashMap<>();}}
    private void reloadDrawer(){
        if(!drawer||results==null||search==null)return;
        if(drawerSortButton!=null)drawerSortButton.setText(drawerSortName());
        if(drawerCategoryButton!=null)drawerCategoryButton.setText(drawerCategory.isEmpty()?"All apps":drawerCategory);
        renderResults(search.getText().toString());results.setSelection(0);
    }
    private void updateDrawerIndex(){
        if(drawerIndex==null||results==null||drawerAdapter==null)return;
        boolean visible=drawerSort()<2&&prefs.getBoolean("drawerIndex",true)&&drawerAdapter.query.isEmpty()&&drawerAdapter.getCount()>0;
        drawerIndex.sections(drawerSections);
        drawerIndex.setVisibility(visible?View.VISIBLE:View.GONE);if(!visible)drawerIndex.reset();
        FrameLayout.LayoutParams lp=(FrameLayout.LayoutParams)results.getLayoutParams();int margin=visible?dp(28):0;
        if(lp.rightMargin!=margin){lp.rightMargin=margin;results.setLayoutParams(lp);}
    }
    private int jumpDrawerLetter(int requested){
        if(!drawer||results==null)return -1;int actual=DrawerData.nearest(requested,drawerSections);
        if(actual>=0)results.setSelectionFromTop(drawerSections[actual],0);
        return actual;
    }
    private void chooseDrawerLetter(){
        ArrayList<Integer> letters=new ArrayList<>();ArrayList<String> labels=new ArrayList<>();
        for(int i=0;i<27;i++)if(drawerSections[i]>=0){letters.add(i);labels.add(DrawerData.letter(i));}
        if(!labels.isEmpty())new AlertDialog.Builder(this).setTitle("Jump to letter").setItems(labels.toArray(new String[0]),(d,i)->{jumpDrawerLetter(letters.get(i));}).setNegativeButton("Cancel",null).show();
    }
    private void chooseDrawerSort(){
        new AlertDialog.Builder(this,R.style.MikanTaskDialog).setTitle("Sort apps").setSingleChoiceItems(new String[]{"Alphabetical A–Z","Alphabetical Z–A","Recently launched in Mikan","Frequently launched in Mikan","Recently installed"},drawerSort(),(d,i)->{prefs.edit().putInt("drawerSort",i).apply();d.dismiss();reloadDrawer();}).setNegativeButton("Cancel",null).show();
    }
    private void chooseDrawerCategory(){
        TreeSet<String> names=new TreeSet<>();names.addAll(drawerCategories().values());
        ArrayList<String> choices=new ArrayList<>();choices.add("All apps");choices.addAll(names);
        new AlertDialog.Builder(this).setTitle("Filter by category").setItems(choices.toArray(new String[0]),(d,i)->{drawerCategory=i==0?"":choices.get(i);reloadDrawer();}).setNegativeButton("Cancel",null).show();
    }
    private void drawerOptions(){
        new AlertDialog.Builder(this).setTitle("App drawer").setItems(new String[]{"Grid density","Alphabet index: "+(prefs.getBoolean("drawerIndex",true)?"On":"Off"),"Manage hidden apps","Manage categories","Clear local launch history"},(d,i)->{
            if(i==0)new AlertDialog.Builder(this).setTitle("Drawer columns").setSingleChoiceItems(new String[]{"3","4","5"},drawerColumns()-3,(dd,c)->{prefs.edit().putInt("drawerColumns",c+3).apply();dd.dismiss();if(results!=null){reloadDrawer();}}).setNegativeButton("Cancel",null).show();
            else if(i==1){prefs.edit().putBoolean("drawerIndex",!prefs.getBoolean("drawerIndex",true)).apply();reloadDrawer();}
            else if(i==2)manageDrawerHidden();
            else if(i==3)manageDrawerCategories();
            else new AlertDialog.Builder(this).setTitle("Clear launch history?").setMessage("Reset Mikan's recent and frequent app suggestions. No system usage history is accessed.").setNegativeButton("Cancel",null).setPositiveButton("Clear",(dd,j)->{prefs.edit().remove("quickRecentApps").remove("drawerLaunchCountsV1").apply();reloadDrawer();}).show();
        }).setNegativeButton("Cancel",null).show();
    }
    private boolean canRequestUninstall(App app){
        if(app==null||app.component==null||app.component.getPackageName().equals(getPackageName()))return false;
        try{
            android.content.pm.ApplicationInfo info=getPackageManager().getApplicationInfo(app.component.getPackageName(),0);
            return (info.flags & android.content.pm.ApplicationInfo.FLAG_SYSTEM)==0;
        }catch(android.content.pm.PackageManager.NameNotFoundException|RuntimeException e){return false;}
    }
    private void openAppInfo(App app){
        if(app==null||app.component==null)return;
        hideKeyboard();
        try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.fromParts("package",app.component.getPackageName(),null)));}
        catch(RuntimeException e){Toast.makeText(this,"Android app info is unavailable.",Toast.LENGTH_SHORT).show();}
    }
    private void requestAppUninstall(App app){
        if(!canRequestUninstall(app)){openAppInfo(app);return;}
        hideKeyboard();
        // Android owns confirmation and policy checks. Never remove launcher slots optimistically.
        try{startActivity(new Intent(Intent.ACTION_DELETE,android.net.Uri.fromParts("package",app.component.getPackageName(),null)));}
        catch(RuntimeException e){
            Toast.makeText(this,"Use Android App info to uninstall this app.",Toast.LENGTH_LONG).show();
            openAppInfo(app);
        }
    }
    private void drawerAppOptions(App app){
        if(app.folderKey!=null){folderOptions(app.folderKey);return;}
        ArrayList<String> options=new ArrayList<>(Arrays.asList("App options","App info","Assign category","Hide from drawer"));
        if(canRequestUninstall(app))options.add("Uninstall");
        new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle(app.label).setItems(options.toArray(new String[0]),(d,i)->{
            switch(options.get(i)){
                case "App options":appOptions(app);break;
                case "App info":openAppInfo(app);break;
                case "Assign category":assignDrawerCategory(app);break;
                case "Uninstall":requestAppUninstall(app);break;
                case "Hide from drawer":
                    new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle("Hide "+app.label+"?").setMessage("Hidden from the app drawer and drawer search. Home shortcuts and quick search stay available.").setNegativeButton("Cancel",null).setPositiveButton("Hide",(dd,k)->{
                        LinkedHashSet<String> hidden=hiddenDrawerApps();if(hidden.size()>=1000&&!hidden.contains(app.key()))return;hidden.add(app.key());prefs.edit().putString("drawerHiddenV1",String.join("\n",hidden)).apply();reloadDrawer();
                    }).show();break;
            }
        }).setNegativeButton("Cancel",null).show();
    }
    private void manageDrawerHidden(){
        ArrayList<App> list=new ArrayList<>(apps);LinkedHashSet<String> hidden=hiddenDrawerApps();
        String[] labels=new String[list.size()];boolean[] checked=new boolean[list.size()];
        for(int i=0;i<list.size();i++){labels[i]=list.get(i).label;checked[i]=hidden.contains(list.get(i).key());}
        new AlertDialog.Builder(this).setTitle("Hidden apps").setMultiChoiceItems(labels,checked,(d,i,on)->checked[i]=on).setNegativeButton("Cancel",null).setNeutralButton("Unhide all",(d,i)->{prefs.edit().remove("drawerHiddenV1").apply();reloadDrawer();}).setPositiveButton("Save",(d,j)->{
            for(int i=0;i<list.size();i++){String key=list.get(i).key();if(checked[i])hidden.add(key);else hidden.remove(key);}
            if(hidden.size()>1000){Toast.makeText(this,"Too many hidden apps.",Toast.LENGTH_SHORT).show();return;}
            prefs.edit().putString("drawerHiddenV1",String.join("\n",hidden)).apply();reloadDrawer();
        }).show();
    }
    private void manageDrawerCategories(){
        ArrayList<App> list=new ArrayList<>(apps);Map<String,String> categories=drawerCategories();String[] labels=new String[list.size()];
        for(int i=0;i<list.size();i++){App app=list.get(i);String category=categories.get(app.key());labels[i]=app.label+(category==null?"":" · "+category);}
        new AlertDialog.Builder(this).setTitle("Assign app categories").setItems(labels,(d,i)->assignDrawerCategory(list.get(i))).setNegativeButton("Close",null).show();
    }
    private void assignDrawerCategory(App app){
        LinkedHashMap<String,String> categories=drawerCategories();TreeSet<String> names=new TreeSet<>(categories.values());
        ArrayList<String> options=new ArrayList<>();options.add("No category");options.add("New category…");options.addAll(names);
        new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle(app.label+" · category").setItems(options.toArray(new String[0]),(d,i)->{
            if(i==1){EditText input=new EditText(this);input.setSingleLine(true);input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(40)});input.setHint("e.g. Games");
                new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle("New category").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Save",(dd,j)->{
                    String name=input.getText().toString().trim();if(!DrawerData.validCategory(name)){Toast.makeText(this,"Enter a valid category name.",Toast.LENGTH_SHORT).show();return;}
                    setDrawerCategory(app,name);
                }).show();
            }else setDrawerCategory(app,i==0?"":options.get(i));
        }).setNegativeButton("Cancel",null).show();
    }
    private void setDrawerCategory(App app,String name){
        Map<String,String> categories=drawerCategories();if(name.isEmpty())categories.remove(app.key());
        else{if(categories.size()>=1000&&!categories.containsKey(app.key()))return;categories.put(app.key(),name);}
        prefs.edit().putString("drawerCategoriesV1",DrawerData.encode(categories)).apply();
        if(!drawerCategory.isEmpty()&&!categories.containsValue(drawerCategory))drawerCategory="";
        reloadDrawer();
    }
    private void showDrawer(){
        long started=android.os.SystemClock.elapsedRealtime();boolean first=drawerOpenCount++==0;
        drawer=true;settings=false;drawerCategory="";createPage();
        LinearLayout bar=horizontal();bar.addView(action("‹ Home",()->{hideKeyboard();showHome();}));TextView title=text("  All apps",22,CREAM,true);bar.addView(title,new LinearLayout.LayoutParams(0,-2,1));page.addView(bar);gap(page,12);
        search=new EditText(this);search.setSingleLine(true);search.setTextColor(CREAM);search.setHintTextColor(MUTED);search.setTextSize(16);search.setHint("Search installed apps");search.setPadding(dp(18),dp(10),dp(18),dp(10));search.setBackground(shape(PANEL,20,true));page.addView(search,new LinearLayout.LayoutParams(-1,dp(52)));
        gap(page,8);
        LinearLayout tools=horizontal();drawerSortButton=action(drawerSortName(),this::chooseDrawerSort);tools.addView(drawerSortButton,new LinearLayout.LayoutParams(0,-2,1));
        drawerCategoryButton=action("All apps",this::chooseDrawerCategory);drawerCategoryButton.setSingleLine(true);drawerCategoryButton.setEllipsize(android.text.TextUtils.TruncateAt.END);tools.addView(drawerCategoryButton,new LinearLayout.LayoutParams(0,-2,1));
        TextView more=action("⋯",this::drawerOptions);more.setContentDescription("Drawer settings");tools.addView(more,new LinearLayout.LayoutParams(dp(48),-2));page.addView(tools);gap(page,8);
        // One virtualized ListView row per heading or row of apps; no eager section views.
        FrameLayout viewport=new FrameLayout(this);page.addView(viewport,new LinearLayout.LayoutParams(-1,0,1));
        results=new ListView(this);results.setDivider(null);results.setDividerHeight(0);results.setItemsCanFocus(true);
        results.setClipToPadding(false);results.setVerticalScrollBarEnabled(true);
        results.setSelector(new android.graphics.drawable.ColorDrawable(0x00000000));
        viewport.addView(results,new FrameLayout.LayoutParams(-1,-1));
        drawerIndex=new DrawerIndexView(this,this::jumpDrawerLetter,this::chooseDrawerLetter);FrameLayout.LayoutParams ip=new FrameLayout.LayoutParams(dp(110),-1,Gravity.RIGHT);viewport.addView(drawerIndex,ip);
        TextView empty=text("No matching apps.",16,MUTED,false);empty.setVisibility(View.GONE);viewport.addView(empty,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));results.setEmptyView(empty);
        drawerAdapter=new DrawerAdapter();results.setAdapter(drawerAdapter);
        final ListView grid=results;final EditText field=search;
        field.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int start,int count,int after){}public void onTextChanged(CharSequence s,int start,int before,int count){if(drawer&&search==field)renderResults(s.toString());}public void afterTextChanged(Editable s){}});
        page.setFocusableInTouchMode(true);page.requestFocus();renderResults("");
        perf.record("drawer setup",started);
        observeDrawerDraw(grid,started,first?"drawer first open to pre-draw":"drawer repeat open to pre-draw");
    }
    private void observeDrawerDraw(ListView grid,long started,String metric){
        android.view.ViewTreeObserver observer=grid.getViewTreeObserver();if(!observer.isAlive())return;
        observer.addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                android.view.ViewTreeObserver current=grid.getViewTreeObserver();if(current.isAlive())current.removeOnPreDrawListener(this);
                if(foreground&&!closed&&drawer&&results==grid&&grid.isAttachedToWindow())perf.record(metric,started);
                return true;
            }
        });
    }
    private void renderResults(String query){
        if(!drawer||results==null||drawerAdapter==null)return;
        long started=android.os.SystemClock.elapsedRealtime();
        String next=query.trim().toLowerCase(Locale.ROOT);
        boolean changed=drawerAdapter.query!=null&&!next.equals(drawerAdapter.query);
        drawerAdapter.badges=prefs.getBoolean("badges",false)&&LauncherNotifications.allowed(this);
        drawerAdapter.submit(query);
        if(changed)results.setSelection(0);
        updateDrawerIndex();
        perf.record("drawer filter/submit",started);
        queueExtras();
    }
    private void hideKeyboard(){if(search!=null){((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(search.getWindowToken(),0);search.clearFocus();}}

    private void openSettings(){settingsHistory.clear();settingsUi.resetScroll();settingsSection=SettingsHub.Section.HUB;showSettings();}
    private void backFromSettings(){
        hideKeyboard();
        if(settingsSection!=SettingsHub.Section.HUB){settingsSection=settingsHistory.isEmpty()?settingsSection.parent():settingsHistory.pop();showSettings();}else{settingsHistory.clear();showHome();}
    }
    private void navigateSettings(SettingsHub.Section section){if(settingsSection!=section){settingsHistory.push(settingsSection);settingsSection=section;}showSettings();}
    private void settingsMenu(LinearLayout body,SettingsHub.Section section){settingsUi.menu(body,section,()->navigateSettings(section));}
    private void widgetMenu(LinearLayout body,SettingsHub.Section section,String key){int p=widgetPage(key);settingsUi.row(body,section.title,(p==0?"Hidden":pageLabel(p-1))+" · "+section.description,()->navigateSettings(section));}
    private void showSettings(){
        editingMixed=false;editingHome=false;
        if(!settings){settingsHistory.clear();settingsSection=SettingsHub.Section.HUB;}
        drawer=false;settings=true;search=null;results=null;createPage();
        ((ImageView)root.getChildAt(0)).setImageResource(R.drawable.settings_background);
        root.getChildAt(1).setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x301c100b,0x381c100b,0x501c100b}));
        LinearLayout body=settingsUi.render(page,settingsSection,settingsHistory.isEmpty()?settingsSection.parent():settingsHistory.peek(),this::backFromSettings,this::navigateSettings);
        switch(settingsSection){
            case HUB: break;
            case APPEARANCE:
                settingsUi.heading(body,"APP ICONS");
                settingsUi.choice(body,"Icon style",new String[]{"Amber","Original"},prefs.getBoolean("themed",true)?0:1,i->{prefs.edit().putBoolean("themed",i==0).apply();showSettings();});
                break;
            case ROOMS:
                settingsUi.heading(body,"DISPLAY STYLE");
                settingsUi.toggle(body,"Immersive rooms","Use illustrated rooms where artwork is available",prefs.getBoolean("houseMode",false),on->{prefs.edit().putBoolean("houseMode",on).apply();showSettings();});
                settingsUi.toggle(body,"Shared illustrated dock","Use a common dock and search bar with footer-free room art",prefs.getBoolean("houseSharedFooter",false),on->{prefs.edit().putBoolean("houseSharedFooter",on).apply();showSettings();});
                settingsUi.heading(body,"YOUR ROOMS");
                for(int room=0;room<Math.max(1,pageCount());room++){
                    final int index=room;
                    settingsUi.room(body,pageLabel(index),houseScenes().has(index)?"Artwork saved · tap to manage":"Classic layout · tap to add artwork",settingsRoomThumbnail(index),()->housePageOptions(index));
                }
                settingsUi.heading(body,"ROOM MANAGEMENT");
                settingsUi.row(body,"Arrange rooms","Rename, add and move pages",()->openSpatialMap(true));
                if(widgetPage("beholderPage")==0)settingsUi.row(body,"Add Beholder room","Append a dedicated server monitoring page",this::addBeholderRoom);
                settingsUi.row(body,"Edit home screen","Manage apps, pages and widget positions",this::openHomeEditor);
                settingsMenu(body,SettingsHub.Section.WALLPAPERS);
                settingsMenu(body,SettingsHub.Section.ROOM_ADVANCED);
                break;
            case ROOM_ADVANCED:
                settingsUi.note(body,"These compatibility switches preserve your existing artwork layouts. Change only if a room is not displaying correctly.");
                settingsUi.toggle(body,"Scenic composition","Independent Home layout; turn off for existing widget positions",prefs.getBoolean("houseComposition",true),on->{prefs.edit().putBoolean("houseComposition",on).apply();showSettings();});
                settingsUi.toggle(body,"Artwork-aligned Home","Use the approved blank wooden-clock/shelves artwork on Home; no floating frames",prefs.getBoolean("houseArtworkHome",false),on->{prefs.edit().putBoolean("houseArtworkHome",on).apply();showSettings();});
                settingsUi.note(body,artworkHomeStatus());
                settingsUi.toggle(body,"Artwork-aligned Briefing","Use the blank clipboard and parchment journal room",prefs.getBoolean("houseArtworkBriefing",false),on->{prefs.edit().putBoolean("houseArtworkBriefing",on).apply();showSettings();});
                settingsUi.note(body,briefingArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Kitchen","Use the blank menu board and weekly parchment room",prefs.getBoolean("houseArtworkKitchen",false),on->{prefs.edit().putBoolean("houseArtworkKitchen",on).apply();showSettings();});
                settingsUi.note(body,kitchenArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Workshop","Use the wooden project board and parchment calendar room",prefs.getBoolean("houseArtworkWorkshop",false),on->{prefs.edit().putBoolean("houseArtworkWorkshop",on).apply();showSettings();});
                settingsUi.note(body,workshopArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Cinema","Use the wooden cinema marquee and cozy theater room",prefs.getBoolean("houseArtworkCinema",false),on->{prefs.edit().putBoolean("houseArtworkCinema",on).apply();showSettings();});
                settingsUi.note(body,cinemaArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Oracle","Use the enchanted ChatGPT board and parchment correspondence cards",prefs.getBoolean("houseArtworkOracle",false),on->{prefs.edit().putBoolean("houseArtworkOracle",on).apply();showSettings();});
                settingsUi.note(body,oracleArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Runagaldr","Use the Nordic editorial archive",prefs.getBoolean("houseArtworkRunagaldr",true),on->{prefs.edit().putBoolean("houseArtworkRunagaldr",on).apply();showSettings();});
                settingsUi.note(body,runagaldrArtworkStatus());
                settingsUi.toggle(body,"Artwork-aligned Beholder","Use the golden server monitoring board",prefs.getBoolean("houseArtworkBeholder",true),on->{prefs.edit().putBoolean("houseArtworkBeholder",on).apply();showSettings();});
                settingsUi.note(body,beholderArtworkStatus());
                settingsUi.toggle(body,"Full-width kitchen artwork","Use the new stacked menu board and full-width weekly clipboard; leave off for the original side-by-side art",prefs.getBoolean("houseKitchenWide",false),on->{prefs.edit().putBoolean("houseKitchenWide",on).apply();showSettings();});
                settingsUi.note(body,"Use footer-free Home and Briefing art with the shared illustrated dock. Missing or incompatible artwork keeps the Classic layout.");
                break;
            case WALLPAPERS:
                settingsUi.wallpapers(body,prefs.getString("wallpaper","reading-nook.webp"),asset("reading-nook.webp"),asset("study-nook.webp"),name->{prefs.edit().putString("wallpaper",name).apply();showSettings();});
                settingsUi.row(body,"Import custom wallpaper","From an image on your phone",()->pickImage(76));
                if(wallpaperArt.get()!=null){settingsUi.artPreview(body,wallpaperArt.get(),"Custom wallpaper");settingsUi.row(body,"Use custom wallpaper",prefs.getString("wallpaper","").equals("custom")?"Selected":"Tap to apply",()->{prefs.edit().putString("wallpaper","custom").apply();showSettings();});}
                break;
            case LOCK_DREAM:
                settingsMenu(body,SettingsHub.Section.LOCK);
                settingsMenu(body,SettingsHub.Section.DREAM);
                break;
            case INTEGRATIONS:
                settingsUi.heading(body,"COMPANION & SERVICES");
                settingsMenu(body,SettingsHub.Section.MIKAN_CONNECTION);
                settingsMenu(body,SettingsHub.Section.W_FEAST);
                settingsMenu(body,SettingsHub.Section.W_CINEMA);
                settingsMenu(body,SettingsHub.Section.W_BEHOLDER);
                settingsMenu(body,SettingsHub.Section.W_CHATGPT);
                settingsMenu(body,SettingsHub.Section.W_RUNAGALDR);
                break;
            case DREAM:
                settingsUi.row(body,"Customize Mikan Dream","Artwork, clock, display and preview",()->startActivity(new Intent(this,DreamSettingsActivity.class)));
                settingsUi.row(body,"Android screen saver settings","Select Mikan Dream and choose when to show",()->DreamSettingsActivity.openSystemSettings(this));
                settingsUi.note(body,"Android starts the dream while charging and idle. It does not replace secure unlock or the always-on display.");
                break;
            case LOCK:
                settingsUi.note(body,"Customize the real Android lockscreen wallpaper. Android retains the clock, notifications and secure unlock.");
                settingsUi.row(body,"Choose lockscreen image","Preview locally before applying",()->pickImage(77));
                if(lockArt.get()!=null){settingsUi.artPreview(body,lockArt.get(),"Lockscreen image");setting(body,"Adjust and apply lockscreen image",()->applyLockWallpaper(lockArt.get()));}
                setting(body,"Use current home wallpaper",()->applyLockWallpaper(homeWallpaper()));
                setting(body,"Open Android wallpaper settings",()->{try{startActivity(new Intent(Intent.ACTION_SET_WALLPAPER));}catch(Exception ex){Toast.makeText(this,"Use Android Settings > Wallpaper & style.",Toast.LENGTH_LONG).show();}});
                break;
            case HOME:
                settingsUi.toggle(body,"Entrance notifications","Show a count of apps with active notifications when access is granted",prefs.getBoolean("entranceNotifications",true),on->{prefs.edit().putBoolean("entranceNotifications",on).apply();LauncherNotifications.refreshIfConnected();showSettings();});
                settingsMenu(body,SettingsHub.Section.HOME_PAGES);
                settingsMenu(body,SettingsHub.Section.HOME_GRID);
                settingsMenu(body,SettingsHub.Section.HOME_SHORTCUTS);
                settingsMenu(body,SettingsHub.Section.DRIVE);
                break;
            case HOME_PAGES:
                setting(body,"Edit home screen",this::openHomeEditor);
                settingsUi.toggle(body,"2D home pages","Swipe in four directions; scrollable pages use vertical swipes at their edges",prefs.getBoolean("spatialHome",false),on->{prefs.edit().putBoolean("spatialHome",on).apply();showSettings();});
                settingsUi.row(body,"Arrange page map","Add, rename and move pages on a 5 × 5 map",()->openSpatialMap(true));
                settingsUi.toggle(body,"Wraparound pages","Keep swiping past an edge to reach the opposite side of the map",prefs.getBoolean("wrapHomePages",true),on->{prefs.edit().putBoolean("wrapHomePages",on).apply();showSettings();});
                settingsUi.choice(body,"Page transitions",new String[]{"3D cube","Flat slide"},prefs.getBoolean("cubeHomeMotion",true)?0:1,i->{prefs.edit().putBoolean("cubeHomeMotion",i==0).apply();showSettings();});
                setting(body,"Minimum home pages: "+prefs.getInt("minPages",1),()->{int[] values=new int[HomePageMap.CAPACITY];for(int i=0;i<values.length;i++)values[i]=i+1;chooseNumber("minPages","Minimum home pages",values);});
                if(prefs.contains("homeSlotsV1"))setting(body,"Reset app positions",()->new AlertDialog.Builder(this).setTitle("Reset app positions?").setMessage("Return to automatically packed apps. Favorites, folders, dock and widgets remain.").setNegativeButton("Cancel",null).setPositiveButton("Reset",(d,i)->{prefs.edit().remove("homeSlotsV1").apply();homeSlots=null;showSettings();}).show());
                break;
            case HOME_GRID:
                settingsUi.toggle(body,"Mixed app & widget grid","Optional live grid; turn off to return to sections",prefs.getBoolean("mixedHome",false),on->{if(on)enableMixedLayout();else prefs.edit().putBoolean("mixedHome",false).apply();showSettings();});
                if(prefs.getBoolean("mixedHome",false))setting(body,"Reset mixed grid positions",()->new AlertDialog.Builder(this).setTitle("Reset mixed grid?").setMessage("Repack widgets and apps. Existing favorites and page assignments remain.").setNegativeButton("Cancel",null).setPositiveButton("Reset",(d,i)->{prefs.edit().remove("mixedGridV1").remove("nativeMixedGridV1").apply();showSettings();}).show());
                settingsUi.toggle(body,"Compact home spacing","Tighter gaps and outer padding without shrinking icons or widgets",prefs.getBoolean("compactHomeSpacing",true),on->{prefs.edit().putBoolean("compactHomeSpacing",on).apply();showSettings();});
                settingsUi.toggle(body,"Header system stats","Small RAM and storage indicators",prefs.getBoolean("showSystemStats",true),on->{prefs.edit().putBoolean("showSystemStats",on).apply();showSettings();});
                settingsUi.choice(body,"App grid",new String[]{"4 columns","5 columns"},prefs.getInt("columns",4)-4,i->{prefs.edit().putInt("columns",i+4).apply();showSettings();});
                settingsUi.choice(body,"Rows per home page",new String[]{"1","2","3","4"},prefs.getInt("homeRows",2)-1,i->{prefs.edit().putInt("homeRows",i+1).apply();showSettings();});
                settingsUi.choice(body,"Icon size",new String[]{"Small","Default","Large"},prefs.getInt("iconSize",50)==42?0:prefs.getInt("iconSize",50)==58?2:1,i->{prefs.edit().putInt("iconSize",new int[]{42,50,58}[i]).apply();showSettings();});
                settingsUi.choice(body,"Dock size",new String[]{"3 apps","4 apps","5 apps"},prefs.getInt("dockCount",5)-3,i->{prefs.edit().putInt("dockCount",i+3).apply();showSettings();});
                settingsUi.toggle(body,"Floating dock","Individual icons without a shared background",prefs.getBoolean("floatingDock",true),on->{prefs.edit().putBoolean("floatingDock",on).apply();showSettings();});
                settingsUi.toggle(body,"Favorites heading","Show the label above your pinned apps",prefs.getBoolean("showFavoritesLabel",false),on->{prefs.edit().putBoolean("showFavoritesLabel",on).apply();showSettings();});
                break;
            case HOME_SHORTCUTS:
                settingsUi.heading(body,"SHORTCUTS & FOLDERS");
                setting(body,"Manage favorites",this::manageFavorites);
                setting(body,"Customize app icons",this::chooseIconApp);
                setting(body,"Create app folder",this::createFolder);
                setting(body,"Manage folders",this::manageFolders);
                break;
            case DRIVE:
                settingsUi.toggle(body,"Activate with Android Auto","Show simplified phone Home while Android Auto is projecting; normal layout returns on disconnect",prefs.getBoolean("driveAuto",false),on->{
                    prefs.edit().putBoolean("driveAuto",on).apply();
                    if(on){drive.enable();startDriveObservation();}else{drive.disable();stopDriveObservation();}
                    showSettings();
                });
                settingsUi.row(body,"Preview Drive mode","Try the two-card layout while parked; Exit returns to Home",()->{drive.preview();showDrive();});
                break;
            case WIDGETS:
                settingsUi.heading(body,"EVERYDAY");
                widgetMenu(body,SettingsHub.Section.W_CLOCK,"clockPage");
                widgetMenu(body,SettingsHub.Section.W_MIKAN,"mikanPage");
                widgetMenu(body,SettingsHub.Section.W_MUSIC,"musicPage");
                widgetMenu(body,SettingsHub.Section.W_WEATHER,"weatherPage");
                widgetMenu(body,SettingsHub.Section.W_AGENDA,"agendaPage");
                widgetMenu(body,SettingsHub.Section.W_DEVICE,"devicePage");
                settingsUi.heading(body,"PRODUCTIVITY");
                widgetMenu(body,SettingsHub.Section.W_TASKS,"tasksPage");
                widgetMenu(body,SettingsHub.Section.W_BRIEFING,"briefingPage");
                widgetMenu(body,SettingsHub.Section.W_CONTACTS,"contactsPage");
                widgetMenu(body,SettingsHub.Section.W_WORK,"workPage");
                widgetMenu(body,SettingsHub.Section.W_CHATGPT,"chatGptPage");
                widgetMenu(body,SettingsHub.Section.W_RUNAGALDR,"runagaldrPage");
                settingsUi.heading(body,"HOME & SERVICES");
                widgetMenu(body,SettingsHub.Section.W_FEAST,"feastPage");
                widgetMenu(body,SettingsHub.Section.W_CINEMA,"cinemaPage");
                widgetMenu(body,SettingsHub.Section.W_BEHOLDER,"beholderPage");
                settingsUi.heading(body,"LAYOUT & ANDROID");
                settingsMenu(body,SettingsHub.Section.W_ANDROID);
                settingsMenu(body,SettingsHub.Section.W_LAYOUT);
                break;
            case W_CLOCK:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Clock","clockPage",1);
                settingsUi.heading(body,"APP SHORTCUT");
                settingsUi.row(body,widgetName("clock")+" opens",widgetTargetLabel("clock"),()->chooseWidgetApp("clock",false));
                break;
            case W_MIKAN:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Mikan","mikanPage",1);
                settingsUi.toggle(body,"Cozy dashboard","Combine clock, weather and Mikan on her page in one seamless card. Separate clock and weather placements on other pages remain.",prefs.getBoolean("cozyDashboard",false),on->{prefs.edit().putBoolean("cozyDashboard",on).apply();showSettings();});
                settingsUi.note(body,"In mixed grid mode, the combined card needs at least four rows. You can move or resize it in Home edit mode.");
                settingsUi.heading(body,"CHARACTER");
                settingsUi.row(body,"Character settings","Artwork, messages and companion connection",()->navigateSettings(SettingsHub.Section.MIKAN));
                break;
            case W_MUSIC:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Music","musicPage",1);
                settingsUi.heading(body,"APP SHORTCUT");
                settingsUi.row(body,widgetName("music")+" opens",widgetTargetLabel("music"),()->chooseWidgetApp("music",false));
                settingsUi.note(body,"Music controls still control playback.");
                settingsUi.toggle(body,"Album art backdrop","Soft blurred album colors behind the player",prefs.getBoolean("musicArtBackdrop",true),on->{prefs.edit().putBoolean("musicArtBackdrop",on).apply();showSettings();});
                break;
            case W_WEATHER:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Weather","weatherPage",1);
                settingsUi.heading(body,"FORECAST");
                setting(body,"Weather city: "+dashboard.city(),dashboard::chooseCity);
                settingsUi.choice(body,"Temperature units",new String[]{"°F","°C"},prefs.getBoolean("weatherF",true)?0:1,i->{if((i==0)!=prefs.getBoolean("weatherF",true))dashboard.toggleUnits();showSettings();});
                setting(body,"Refresh weather",dashboard::manualWeatherRefresh);
                settingsUi.note(body,"Open-Meteo forecast. No GPS permission; city lookup uses the internet.");
                settingsUi.heading(body,"APP SHORTCUT");
                settingsUi.row(body,widgetName("weather")+" opens",widgetTargetLabel("weather"),()->chooseWidgetApp("weather",false));
                break;
            case W_AGENDA:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Upcoming events","agendaPage",1);
                settingsUi.heading(body,"CALENDAR");
                settingsUi.row(body,"Calendar access",checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==android.content.pm.PackageManager.PERMISSION_GRANTED?"Allowed":"Not granted",dashboard::requestCalendar);
                settingsUi.toggle(body,"Show calendar titles","Hide event names for more privacy",prefs.getBoolean("agendaTitles",true),on->{prefs.edit().putBoolean("agendaTitles",on).apply();showSettings();});
                setting(body,"Calendar diagnostics",dashboard::calendarDiagnostics);
                settingsUi.note(body,"Long-press Upcoming to refresh events or check local calendar availability.");
                break;
            case W_DEVICE:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Device information","devicePage",0);
                break;
            case W_TASKS:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Tasks & reminders","tasksPage",0);
                settingsUi.heading(body,"TASKS");
                settingsUi.toggle(body,"Paginate tasks widget","Use previous/next task pages instead of a continuous list",tasks.paginated(),on->{tasks.setPaginated(on);showSettings();});
                settingsUi.row(body,"Idea Dump connection",workshopTasks.connected()?"Connected · syncs in Workshop":"Connect Beholder for Workshop tasks",()->workshopTasks.connection(this::showSettings));
                settingsUi.row(body,"Manage local tasks","Add, edit or complete tasks",tasks::manage);
                break;
            case W_BRIEFING:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Mikan daily briefing","briefingPage",0);
                settingsUi.heading(body,"CONTENT");
                settingsUi.row(body,"Cloud Mikan remark",briefing.connected()?"Connected · tap to manage":"Optional · free cloud, only workload categories",()->briefing.connection(this::showSettings));
                settingsUi.toggle(body,"Briefing notifications","Show number of apps with active notifications, not message contents",prefs.getBoolean("briefingNotify",true),on->{prefs.edit().putBoolean("briefingNotify",on).apply();LauncherNotifications.refreshIfConnected();if(on&&!LauncherNotifications.allowed(this))notificationAccess();showSettings();});
                break;
            case W_CONTACTS:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Quick contacts","contactsPage",0);
                settingsUi.heading(body,"CONTACTS");
                settingsUi.row(body,"Manage quick contacts","Choose favorite people and numbers",contacts::manage);
                break;
            case W_WORK:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Work reminders","workPage",0);
                settingsUi.heading(body,"REMINDERS");
                settingsUi.row(body,"Configure work reminders","Clock-in, clock-out, days off and notification permissions",()->WorkReminders.manage(this));
                break;
            case W_RUNAGALDR:
                settingsUi.heading(body,"PLACEMENT");
                if(widgetPage("runagaldrPage")==0)settingsUi.row(body,"Add Runagaldr room","Append a dedicated page without moving other rooms",this::addRunagaldrRoom);
                widgetSetting(body,"Runagaldr","runagaldrPage",0);
                settingsUi.note(body,runagaldrArtworkStatus());
                settingsUi.row(body,"Room artwork","Import the approved blank 9:20 Runagaldr image",this::chooseHousePage);
                settingsUi.heading(body,"CONNECTIONS");
                settingsUi.row(body,"Runagaldr mailbox","Read-only Hostinger IMAP",runagaldr::mailSettings);
                settingsUi.row(body,"Readership","Sign in to Runagaldr analytics",runagaldr::analyticsLogin);
                settingsUi.note(body,"Mail headers refresh while visible; tap a message for a read-only text preview. No read flags, remote images or attachment loading.");
                break;
            case W_CHATGPT:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"ChatGPT","chatGptPage",0);
                settingsUi.heading(body,"WORKSPACE");
                settingsUi.row(body,"Manage ChatGPT workspace","Pins, sidebar import, optional local alerts",chatGpt::manage);
                break;
            case W_FEAST:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Heroes' Feast","feastPage",0);
                settingsUi.heading(body,"CONNECTION");
                settingsUi.row(body,"Connect Heroes' Feast",feast.connected()?"Connected · manage session":"Connect your family cookbook",feast::connection);
                settingsUi.toggle(body,"Mikan kitchen remarks","Optional dinner, groceries and coffee hints from the connected cookbook",prefs.getBoolean("mikanFeastHints",false),on->{prefs.edit().putBoolean("mikanFeastHints",on).apply();showSettings();});
                break;
            case W_CINEMA:
                settingsUi.heading(body,"PLACEMENT");
                widgetSetting(body,"Mikan Cinema","cinemaPage",0);
                settingsUi.heading(body,"CONNECTION");
                settingsUi.row(body,"Connect Jellyfin",cinema.connected()?"Connected · manage session":"Connect your Jellyfin user account",cinema::connection);
                settingsUi.toggle(body,"Mikan cinema remarks","Optional movie and episode hints using your selected Jellyfin view",prefs.getBoolean("mikanCinemaHints",false),on->{prefs.edit().putBoolean("mikanCinemaHints",on).apply();showSettings();});
                break;
            case W_BEHOLDER:
                settingsUi.heading(body,"PLACEMENT");
                if(widgetPage("beholderPage")==0)settingsUi.row(body,"Add Beholder room","Append a dedicated page without moving other rooms",this::addBeholderRoom);
                widgetSetting(body,"Beholder stats","beholderPage",0);
                settingsUi.heading(body,"CONNECTION");
                settingsUi.row(body,"Connect Beholder",beholder.connected()?"Connected · scoped stats credential":"Connect the private Mikan NAS",beholder::connection);
                settingsUi.row(body,"Service shortcuts","Configure DSM, Portainer and DumbMonitor links",beholder::shortcutSettings);
                settingsUi.toggle(body,"Mikan server remarks","Optional comments about Beholder resource usage",prefs.getBoolean("mikanBeholderHints",false),on->{prefs.edit().putBoolean("mikanBeholderHints",on).apply();showSettings();});
                break;
            case W_ANDROID:
                settingsUi.row(body,"Add Android widget","Choose an installed app's widget",()->chooseNativeWidgetPage());
                for(NativeWidgets.Entry entry:nativeWidgets.entries())settingsUi.row(body,nativeWidgets.label(entry),pageLabel(entry.page-1)+" · "+entry.height+" dp",()->nativeWidgetOptions(entry));
                settingsUi.note(body,"In mixed layout, move and resize Android widgets in Home edit mode. In section layout, widgets appear below the home grid. Manage page and removal here.");
                break;
            case W_LAYOUT:
                settingsUi.choice(body,"Widget layout",new String[]{"Side by side","Stacked"},prefs.getBoolean("pairWidgets",true)?0:1,i->{prefs.edit().putBoolean("pairWidgets",i==0).apply();showSettings();});
                settingsUi.toggle(body,"Pair clock and weather","When both are on the same page",prefs.getBoolean("pairTop",true),on->{prefs.edit().putBoolean("pairTop",on).apply();showSettings();});
                settingsUi.toggle(body,"Pair music and calendar","When both are on the same page",prefs.getBoolean("pairBottom",true),on->{prefs.edit().putBoolean("pairBottom",on).apply();showSettings();});
                setting(body,"Section order: "+new String[]{"Default","Widgets first","Apps first"}[Math.max(0,Math.min(2,prefs.getInt("sectionOrder",0)))],()->new AlertDialog.Builder(this).setTitle("Home section order").setItems(new String[]{"Default","Widgets first","Apps first"},(d,i)->{prefs.edit().putInt("sectionOrder",i).apply();showSettings();}).show());
                settingsUi.note(body,"Cards stack automatically when screen width or text size requires it.");
                break;
            case WEATHER:
                settingsUi.heading(body,"FORECAST");
                setting(body,"Weather city: "+dashboard.city(),dashboard::chooseCity);
                settingsUi.choice(body,"Temperature units",new String[]{"°F","°C"},prefs.getBoolean("weatherF",true)?0:1,i->{if((i==0)!=prefs.getBoolean("weatherF",true))dashboard.toggleUnits();showSettings();});
                setting(body,"Refresh weather",dashboard::manualWeatherRefresh);
                settingsUi.note(body,"Open-Meteo forecast. No GPS permission; city lookup uses the internet.");
                settingsUi.heading(body,"CALENDAR");
                settingsUi.row(body,"Calendar access",checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==android.content.pm.PackageManager.PERMISSION_GRANTED?"Allowed":"Not granted",dashboard::requestCalendar);
                settingsUi.toggle(body,"Show calendar titles","Hide event names for more privacy",prefs.getBoolean("agendaTitles",true),on->{prefs.edit().putBoolean("agendaTitles",on).apply();showSettings();});
                setting(body,"Calendar diagnostics",dashboard::calendarDiagnostics);
                settingsUi.note(body,"Long-press Upcoming to refresh events or check local calendar availability.");
                break;
            case MIKAN:
                settingsMenu(body,SettingsHub.Section.MIKAN_ART);
                settingsMenu(body,SettingsHub.Section.MIKAN_REMARKS);
                settingsMenu(body,SettingsHub.Section.MIKAN_CONNECTION);
                settingsUi.row(body,"Work reminders","Clock-in and clock-out notifications",()->navigateSettings(SettingsHub.Section.W_WORK));
                break;
            case MIKAN_ART:
                settingsUi.heading(body,"CHARACTER ART");
                boolean dynamicExpressions=prefs.getBoolean("mikanExpressions",true);
                Drawable cutout=characterArt.get();
                MikanPersonality.Line holidayPreview=prefs.getBoolean("mikanRemarks",true)&&prefs.getBoolean("mikanHolidayHints",true)?MikanPersonality.holiday(java.time.LocalDate.now()):null;
                Drawable preview=dynamicExpressions?expressionArt.get(MikanExpression.DEFAULT,holidayPreview==null?null:holidayPreview.portraitAsset):null;
                settingsUi.artPreview(body,preview!=null?preview:cutout!=null?cutout:portraits.get(),preview!=null?"Dynamic expressions active":cutout!=null?"Character artwork saved":"Portrait saved");
                settingsUi.toggle(body,"Dynamic expressions","Match Mikan's portrait to her remarks; turn off to use your saved artwork",dynamicExpressions,on->{prefs.edit().putBoolean("mikanExpressions",on).apply();showSettings();});
                setting(body,"Choose portrait",this::pickPortrait);
                setting(body,"Choose character artwork",()->pickImage(74));
                setting(body,"Remove character artwork",()->new AlertDialog.Builder(this).setTitle("Return to portrait?").setNegativeButton("Cancel",null).setPositiveButton("Remove",(d,w)->{characterArt.reset();showSettings();}).show());
                setting(body,"Reset portrait",()->new AlertDialog.Builder(this).setTitle("Reset portrait?").setNegativeButton("Cancel",null).setPositiveButton("Reset",(d,w)->{portraits.reset();showSettings();}).show());
                settingsUi.note(body,"Use a transparent PNG for character artwork. Imported images are preserved; turn off dynamic expressions to display them.");
                break;
            case MIKAN_REMARKS:
                settingsUi.heading(body,"LITTLE REMARKS");
                settingsUi.toggle(body,"Dynamic messages","Contextual remarks and playful greetings",prefs.getBoolean("mikanRemarks",true),on->{prefs.edit().putBoolean("mikanRemarks",on).apply();LauncherNotifications.refreshIfConnected();showSettings();});
                settingsUi.toggle(body,"Notification hints","Mention active messaging, email and ChatGPT notifications, never their contents",prefs.getBoolean("mikanNotifyHints",true),on->{prefs.edit().putBoolean("mikanNotifyHints",on).apply();LauncherNotifications.refreshIfConnected();if(on&&!LauncherNotifications.allowed(this))notificationAccess();showSettings();});
                settingsUi.toggle(body,"Weather remarks","Use the existing fresh weather snapshot",prefs.getBoolean("mikanWeatherHints",true),on->{prefs.edit().putBoolean("mikanWeatherHints",on).apply();showSettings();});
                settingsUi.toggle(body,"Calendar reminders","Mention an upcoming event without revealing its title",prefs.getBoolean("mikanCalendarHints",true),on->{prefs.edit().putBoolean("mikanCalendarHints",on).apply();showSettings();});
                settingsUi.toggle(body,"Battery reactions","React to low battery, charging and full charge",prefs.getBoolean("mikanBatteryHints",true),on->{prefs.edit().putBoolean("mikanBatteryHints",on).apply();batteryReadAt=-1;showSettings();});
                settingsUi.toggle(body,"Holiday greetings & outfits","Local US, German and Christian dates; festive art with dynamic expressions",prefs.getBoolean("mikanHolidayHints",true),on->{prefs.edit().putBoolean("mikanHolidayHints",on).apply();showSettings();});
                settingsUi.toggle(body,"Delivery app hints","Mention notifications from supported tracking apps; requires notification hints",prefs.getBoolean("mikanDeliveryHints",true),on->{prefs.edit().putBoolean("mikanDeliveryHints",on).apply();showSettings();});
                settingsUi.toggle(body,"NAS health remarks","Check Beholder’s health every 5 minutes while Mikan is visible; no login required",prefs.getBoolean("mikanWebHints",false),on->{prefs.edit().putBoolean("mikanWebHints",on).apply();webStartedAt=-1;showSettings();});
                settingsUi.row(body,"Notification access",LauncherNotifications.allowed(this)?"Allowed":"Not granted",this::notificationAccess);
                settingsUi.note(body,"Remarks rotate while Home is visible. Tap the artwork for Pocket Mikan, the bubble for its indicated app, or an idle bubble for another remark. No AI or notification contents. Network requests only if optional web reachability checks are enabled.");
                break;
            case MIKAN_CONNECTION:
                settingsUi.heading(body,"COMPANION CONNECTION");
                settingsUi.row(body,"Open Pocket Mikan",pocketAvailable()?"App installed":"App unavailable",this::openMikan);
                settingsUi.note(body,"The home card prefers Pocket Mikan. The saved web address is only a fallback; Pocket Mikan manages its own connection.");
                setting(body,"Open Mikan Web in browser",this::openMikanWeb);
                settingsUi.row(body,"Mikan Web address",prefs.getString("mikanWebUrl","").isEmpty()?"Not configured":"Configured",()->editMikanUrl(false));
                setting(body,"Check NAS health now",this::checkMikanWeb);
                if(webStatus!=null)settingsUi.note(body,"Last health check: "+webStatus.label+" · provider status unknown");
                break;
            case ACCESS:
                settingsUi.heading(body,"NOTIFICATIONS & MEDIA");
                settingsUi.toggle(body,"Notification dots","Show active app and folder notifications",prefs.getBoolean("badges",false),on->{prefs.edit().putBoolean("badges",on).apply();LauncherNotifications.refreshIfConnected();if(on&&!LauncherNotifications.allowed(this))notificationAccess();showSettings();});
                settingsUi.row(body,"Notification / music access",LauncherNotifications.allowed(this)?"Allowed":"Not granted",this::notificationAccess);
                settingsUi.note(body,"Notification access is optional. Music controls, dots and optional Mikan notification hints use local Android data.");
                settingsUi.heading(body,"ANDROID PERMISSIONS");
                settingsUi.row(body,"Calendar access",checkSelfPermission(android.Manifest.permission.READ_CALENDAR)==android.content.pm.PackageManager.PERMISSION_GRANTED?"Allowed":"Not granted",dashboard::requestCalendar);
                setting(body,"Android app settings",()->{try{startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getPackageName())));}catch(Exception ex){Toast.makeText(this,"Open Android app settings manually.",Toast.LENGTH_SHORT).show();}});
                break;
            case SYSTEM:
                settingsUi.heading(body,"LAUNCHER");
                setting(body,"Default home app",this::chooseHome);
                setting(body,"Check for launcher updates",()->updater.check());
                setting(body,"Performance diagnostics",this::showPerformance);
                settingsUi.note(body,"Updates are optional. Your home screen works offline.");
                settingsUi.heading(body,"BACKUP & RESTORE");
                setting(body,"Export layout and settings",()->backupPicker(true));
                setting(body,"Restore layout and settings",()->backupPicker(false));
                settingsUi.note(body,"Local JSON backup includes layout, folders and appearance choices, not imported artwork, web address, weather location or Android permissions.");
                break;
        }
    }
    private int settingsRoomThumbnail(int index){
        if(index==0)return R.drawable.settings_room_home;
        int page=index+1;
        if(widgetPage("briefingPage")==page&&widgetPage("workPage")==page)return R.drawable.settings_room_briefing;
        if(widgetPage("feastPage")==page)return R.drawable.settings_room_kitchen;
        if(widgetPage("tasksPage")==page&&widgetPage("agendaPage")==page)return R.drawable.settings_room_workshop;
        if(widgetPage("cinemaPage")==page)return R.drawable.settings_room_cinema;
        if(widgetPage("chatGptPage")==page)return R.drawable.settings_room_oracle;
        if(widgetPage("runagaldrPage")==page)return R.drawable.settings_room_runagaldr;
        if(widgetPage("beholderPage")==page)return R.drawable.settings_icon_connection;
        return 0;
    }
    private void setting(LinearLayout body,String label,Runnable callback){
        int split=label.indexOf(": ");
        settingsUi.row(body,split<0?label:label.substring(0,split),split<0?"":label.substring(split+2),callback);
    }
    private void chooseNumber(String key,String title,int[] values){String[] labels=new String[values.length];for(int i=0;i<values.length;i++)labels[i]=Integer.toString(values[i]);new AlertDialog.Builder(this).setTitle(title).setItems(labels,(d,i)->{prefs.edit().putInt(key,values[i]).apply();showSettings();}).show();}
    private void manageFavorites(){
        ArrayList<App> items=new ArrayList<>();for(String key:favorites){App a=find(key);if(a!=null)items.add(a);}
        if(items.isEmpty()){Toast.makeText(this,"Pin apps from the drawer first.",Toast.LENGTH_SHORT).show();return;}
        String[] names=new String[items.size()];for(int i=0;i<items.size();i++)names[i]=(i<prefs.getInt("dockCount",5)?"Dock · ":"Home · ")+items.get(i).label;
        new AlertDialog.Builder(this).setTitle("Manage favorites").setItems(names,(d,i)->appOptions(items.get(i))).show();
    }
    private void appOptions(App app){
        if(app.folderKey!=null){folderOptions(app.folderKey);return;}
        boolean pinned=favorites.contains(app.key());
        if(!pinned){
            ArrayList<String> options=new ArrayList<>(Arrays.asList("Pin to favorites","Add to folder","Customize icon","App info"));
            if(canRequestUninstall(app))options.add("Uninstall");
            new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle(app.label).setItems(options.toArray(new String[0]),(d,i)->{if(i==0)toggle(app);else if(i==1)addToFolder(app);else if(i==2)iconOptions(app);else if(i==3)openAppInfo(app);else requestAppUninstall(app);}).setNegativeButton("Cancel",null).show();return;
        }
        ArrayList<String> options=new ArrayList<>(Arrays.asList("Unpin","Move to front of dock","Move earlier","Move later","Move to end of home","Move to next page","Move to previous page","Add to folder","Customize icon","App info"));
        if(canRequestUninstall(app))options.add("Uninstall");
        new AlertDialog.Builder(this,R.style.MikanAppDialog).setTitle(app.label).setItems(options.toArray(new String[0]),(d,i)->{
            if(i==9){openAppInfo(app);return;}
            if(i==10){requestAppUninstall(app);return;}
            if(i==8){iconOptions(app);return;}
            if(i==7){addToFolder(app);return;}
            if(i==0){favorites.remove(app.key());saveFavorites();}
            else{int old=favorites.indexOf(app.key());int target=i==1?0:i==2?Math.max(0,old-1):i==3?Math.min(favorites.size()-1,old+1):i==5?Math.min(favorites.size()-1,old+prefs.getInt("columns",4)*prefs.getInt("homeRows",2)):i==6?Math.max(prefs.getInt("dockCount",5),old-prefs.getInt("columns",4)*prefs.getInt("homeRows",2)):favorites.size()-1;target=Math.max(0,Math.min(favorites.size()-1,target));favorites.remove(old);favorites.add(target,app.key());saveFavorites();resetSlotOrder();}
            if(settings)showSettings();else if(drawer)renderResults(search.getText().toString());else showHome();
        }).setNegativeButton("Cancel",null).show();
    }
    private Drawable themedIcon(App app){
        if(app.folderKey!=null)return folders.icon(this,app.folderKey,key->{App item=find(key);return item==null?null:themedIcon(item);});
        String style=prefs.getString("iconStyle:"+app.key(),"default");
        if("custom".equals(style)){Drawable custom=iconStore(app.key()).get();if(custom!=null)return custom;}
        if("original".equals(style)||(!"amber".equals(style)&&!prefs.getBoolean("themed",true)))return originalIcon(app);
        if(app.component.getPackageName().equals("dev.capnolithyl.mikan.pocket"))return new MikanMark(MikanMark.PAW,PEACH);
        Drawable.ConstantState cached=monoCache.get(app.key());if(cached!=null)return cached.newDrawable(getResources());
        String pkg=app.component.getPackageName();Drawable original=originalIcon(app),result=null;
        if(!LauncherIcons.hasCustom(pkg)&&Build.VERSION.SDK_INT>=33&&original instanceof AdaptiveIconDrawable){
            Drawable mono=((AdaptiveIconDrawable)original).getMonochrome();
            if(mono!=null)result=LauncherIcons.normalizedMonochrome(this,mono,PEACH);
        }
        if(result==null)result=LauncherIcons.create(this,pkg,app.label,original);
        if(result.getConstantState()!=null)monoCache.put(app.key(),result.getConstantState());return result;
    }
    private boolean canPair(){return prefs.getBoolean("pairWidgets",true)&&getResources().getConfiguration().screenWidthDp>=350&&getResources().getConfiguration().fontScale<=1.2f;}
    private void addWidgetRow(LinearLayout body,View left,View right,boolean pair){
        if(left==null&&right==null)return;
        if(pair&&left!=null&&right!=null){LinearLayout row=horizontal();row.setGravity(Gravity.CENTER_VERTICAL);row.setBaselineAligned(false);boolean equal=music!=null&&left==music.view();int height=equal?-1:-2;row.addView(left,new LinearLayout.LayoutParams(0,height,1));LinearLayout.LayoutParams rp=new LinearLayout.LayoutParams(0,height,1);rp.leftMargin=dp(8);row.addView(right,rp);body.addView(row,new LinearLayout.LayoutParams(-1,-2));}
        else{if(left!=null)body.addView(left,new LinearLayout.LayoutParams(-1,-2));if(left!=null&&right!=null)gap(body,8);if(right!=null)body.addView(right,new LinearLayout.LayoutParams(-1,-2));}
    }
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(request==DashboardCards.CALENDAR_REQUEST&&dashboard!=null){dashboard.calendarPermissionChanged();if(settings)showSettings();}}
    private void chooseHousePage(){
        int count=Math.min(HomePageMap.CAPACITY,Math.max(1,pageCount()));String[] labels=new String[count];
        for(int i=0;i<count;i++)labels[i]=pageLabel(i)+(houseScenes().has(i)?" · artwork saved":" · Classic");
        new AlertDialog.Builder(this).setTitle("Choose room").setItems(labels,(d,i)->housePageOptions(i)).setNegativeButton("Cancel",null).show();
    }
    private void housePageOptions(int index){
        new AlertDialog.Builder(this).setTitle(pageLabel(index)).setItems(new String[]{"Import / replace room artwork","Remove room artwork"},(d,i)->{
            if(i==0)pickImage(HouseScenes.IMPORT_BASE+index);
            else new AlertDialog.Builder(this).setTitle("Remove room artwork?").setMessage("Only the locally imported room image will be removed.").setNegativeButton("Cancel",null).setPositiveButton("Remove",(dd,w)->{houseScenes().remove(index);showSettings();}).show();
        }).setNegativeButton("Cancel",null).show();
    }
    private void pickPortrait(){pickImage(73);}
    private void pickImage(int request){
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
        try{startActivityForResult(i,request);}catch(Exception e){Toast.makeText(this,"No image picker available.",Toast.LENGTH_SHORT).show();}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(HouseScenes.isImport(request)){
            if(result!=RESULT_OK||data==null||data.getData()==null||fileBusy)return;
            fileBusy=true;final int index=request-HouseScenes.IMPORT_BASE;final android.net.Uri roomUri=data.getData();final HouseScenes rooms=houseScenes();
            new Thread(()->{boolean ok=rooms.importArt(index,roomUri);runOnUiThread(()->{fileBusy=false;if(isFinishing()||isDestroyed())return;Toast.makeText(this,ok?"Room artwork saved locally ♡":"Could not read room artwork.",Toast.LENGTH_SHORT).show();if(settings)showSettings();else refreshScreen();});},"mikan-room-import").start();return;
        }
        if(nativeWidgets.result(request,result))return;
        if(contacts.result(request,result,data))return;
        if(request==75){if(result==RESULT_OK&&data!=null){ArrayList<String> words=data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS);if(words!=null&&!words.isEmpty())webSearchDialog(words.get(0));}return;}
        if(request==78||request==79){if(result==RESULT_OK&&data!=null&&data.getData()!=null)handleBackup(request==78,data.getData());return;}
        if((request!=73&&request!=74&&request!=76&&request!=77&&request!=80)||result!=RESULT_OK||data==null||data.getData()==null)return;
        if(fileBusy)return;
        final String iconKey=pendingIconKey;pendingIconKey=null;
        if(request==80&&iconKey==null)return;
        fileBusy=true;
        final android.net.Uri uri=data.getData();
        new Thread(()->{
            PortraitStore target=request==74?characterArt:request==76?wallpaperArt:request==77?lockArt:request==80?iconStore(iconKey):portraits;
            boolean ok=target.importImage(uri);
            runOnUiThread(()->{
                fileBusy=false;if(isFinishing()||isDestroyed())return;
                if(ok&&request==76)prefs.edit().putString("wallpaper","custom").apply();
                if(ok&&request==80)prefs.edit().putString("iconStyle:"+iconKey,"custom").apply();
                Toast.makeText(this,ok?"Image saved locally ♡":"Could not read this image.",Toast.LENGTH_SHORT).show();
                if(settings)showSettings();else if(drawer&&search!=null)renderResults(search.getText().toString());else showHome();
            });
        },"mikan-portrait-import").start();
    }
    private PortraitStore iconStore(String key){
        String filename=java.util.UUID.nameUUIDFromBytes(key.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        return new PortraitStore(this,"icon-"+filename+".png",new String[]{},256);
    }
    private void chooseIconApp(){
        if(apps.isEmpty())return;
        String[] names=new String[apps.size()];for(int i=0;i<names.length;i++)names[i]=apps.get(i).label;
        new AlertDialog.Builder(this).setTitle("Customize app icon").setItems(names,(d,i)->{if(i<apps.size())iconOptions(apps.get(i));}).show();
    }
    private void iconOptions(App app){
        new AlertDialog.Builder(this).setTitle(app.label+" icon").setItems(new String[]{"Follow global style","Amber","Original","Import custom image","Remove custom image"},(d,i)->{
            if(i==3){pendingIconKey=app.key();pickImage(80);return;}
            if(i==4)iconStore(app.key()).reset();
            prefs.edit().putString("iconStyle:"+app.key(),i==1?"amber":i==2?"original":"default").apply();refreshScreen();
        }).show();
    }
    private void dropOnFolder(App source,String id){
        new AlertDialog.Builder(this).setTitle(folders.name(id)).setItems(new String[]{"Add shortcut to folder","Move shortcut into folder","Reorder favorites"},(d,i)->{
            if(i==2){int old=favorites.indexOf(source.key()),target=favorites.indexOf(id);if(old>=0&&target>=0){favorites.remove(old);favorites.add(target,source.key());}}
            else{ArrayList<String> members=new ArrayList<>(folders.members(id));if(!members.contains(source.key()))members.add(source.key());folders.save(id,folders.name(id),members);if(i==1)favorites.remove(source.key());}
            saveFavorites();refreshScreen();
        }).show();
    }
    private void applyLockWallpaper(Drawable art){
        if(art==null||fileBusy)return;
        LockWallpaperCrop.show(this,art,(bitmap)->{
            if(fileBusy){bitmap.recycle();return;}
            fileBusy=true;
            new Thread(()->{
                boolean success=false;
                try{
                    android.app.WallpaperManager manager=android.app.WallpaperManager.getInstance(this);
                    if(!manager.isWallpaperSupported()||!manager.isSetWallpaperAllowed())throw new IllegalStateException();
                    success=manager.setBitmap(bitmap,new android.graphics.Rect(0,0,bitmap.getWidth(),bitmap.getHeight()),false,android.app.WallpaperManager.FLAG_LOCK)!=0;
                }catch(Exception ignored){}finally{bitmap.recycle();}
                final boolean ok=success;
                runOnUiThread(()->{fileBusy=false;if(!isDestroyed()&&!isFinishing())Toast.makeText(this,ok?"Lockscreen wallpaper applied":"Android could not set the wallpaper",Toast.LENGTH_LONG).show();});
            },"lock-wallpaper").start();
        });
    }
    private void showPerformance(){
        String report=perf.report();
        new AlertDialog.Builder(this).setTitle("Launcher performance").setMessage(report)
            .setNegativeButton("Close",null).setNeutralButton("Reset",(d,w)->perf.clear())
            .setPositiveButton("Copy",(d,w)->{android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);clipboard.setPrimaryClip(ClipData.newPlainText("Mikan performance",report));Toast.makeText(this,"Diagnostics copied",Toast.LENGTH_SHORT).show();}).show();
    }
    private void backupPicker(boolean export){
        if(fileBusy)return;
        Intent intent=new Intent(export?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE);
        if(export)intent.putExtra(Intent.EXTRA_TITLE,"mikan-launcher-settings.json");
        try{startActivityForResult(intent,export?78:79);}catch(Exception ex){Toast.makeText(this,"No file picker available.",Toast.LENGTH_SHORT).show();}
    }
    private void handleBackup(boolean export,android.net.Uri uri){
        if(fileBusy)return;fileBusy=true;
        new Thread(()->{
            try{
                if(export){LauncherBackup.write(this,prefs,uri);runOnUiThread(()->{fileBusy=false;if(!isDestroyed())Toast.makeText(this,"Settings exported",Toast.LENGTH_SHORT).show();});}
                else{Map<String,Object> restored=LauncherBackup.read(this,uri);runOnUiThread(()->{
                    fileBusy=false;if(isDestroyed()||isFinishing())return;
                    new AlertDialog.Builder(this).setTitle("Restore launcher settings?").setMessage("Replace saved layout, folders and supported appearance settings. Imported artwork, private connection settings and Android permissions are not changed.").setNegativeButton("Cancel",null).setPositiveButton("Restore",(d,w)->{
                        boolean saved=LauncherBackup.apply(prefs,restored);homeSlots=null;folders=new HomeFolders(prefs);restoreFavorites();monoCache.evictAll();homePage=0;refreshScreen();Toast.makeText(this,saved?"Settings restored":"Settings changed in memory, but disk save failed. Check available storage.",Toast.LENGTH_LONG).show();
                    }).show();
                });}
            }catch(Exception ex){runOnUiThread(()->{fileBusy=false;if(!isDestroyed())Toast.makeText(this,"Backup could not be "+(export?"saved":"read")+". Existing settings kept.",Toast.LENGTH_LONG).show();});}
        },"launcher-backup").start();
    }
    private void checkMikanWeb(){checkMikanWeb(true);}
    private void checkMikanWeb(boolean manual){
        String url=prefs.getString("mikanWebUrl","");
        if(url.isEmpty()){if(manual)editMikanUrl(false);return;}
        if(checkingWeb)return;
        if(!manual&&(!foreground||closed||mikanCard==null||!prefs.getBoolean("mikanWebHints",false)||!prefs.getBoolean("mikanRemarks",true)))return;
        long now=android.os.SystemClock.elapsedRealtime();
        if(!manual&&url.equals(webStartedUrl)&&webStartedAt>=0&&now-webStartedAt<5*60*1000L)return;
        webStartedAt=now;webStartedUrl=url;checkingWeb=true;
        if(manual)Toast.makeText(this,"Checking NAS health…",Toast.LENGTH_SHORT).show();
        new Thread(()->{
            final MikanHealth status=MikanHealthClient.check(url);
            runOnUiThread(()->{
                checkingWeb=false;if(isFinishing()||isDestroyed()||!url.equals(prefs.getString("mikanWebUrl","")))return;
                checkedWebUrl=url;webStatus=status;webCheckedAt=android.os.SystemClock.elapsedRealtime();
                if(manual){Toast.makeText(this,status.label+" · last check only",Toast.LENGTH_LONG).show();if(settings&&settingsSection==SettingsHub.Section.MIKAN_CONNECTION)showSettings();}
                // Foreground refresh consumes this snapshot only when opt-in is enabled.
            });
        },"mikan-web-check").start();
    }
    private boolean pocketAvailable(){
        for(App app:apps)if(app.component!=null&&POCKET_PACKAGE.equals(app.component.getPackageName()))return true;
        return false;
    }
    private void openMikan(){
        try{
            Intent intent=getPackageManager().getLaunchIntentForPackage(POCKET_PACKAGE);
            if(intent!=null){intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);startActivity(intent);rememberPackageLaunch(POCKET_PACKAGE);return;}
        }catch(RuntimeException ignored){}
        Toast.makeText(this,"Pocket Mikan unavailable. Opening web fallback.",Toast.LENGTH_SHORT).show();
        openMikanWeb();
    }
    private void openMikanWeb(){
        String url=prefs.getString("mikanWebUrl","");
        if(url.isEmpty()){editMikanUrl(true);return;}
        try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(Exception e){Toast.makeText(this,"No browser available to open Mikan.",Toast.LENGTH_LONG).show();}
    }
    private void editMikanUrl(boolean openAfter){
        EditText field=new EditText(this);field.setSingleLine(true);field.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);
        field.setHint("https://your-mikan-host/");field.setText(prefs.getString("mikanWebUrl",""));
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Mikan Web address")
            .setMessage("Enter the HTTPS address of your Mikan web interface. Saved on this phone only.")
            .setView(field).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String value=field.getText().toString().trim();
            try{
                java.net.URI uri=new java.net.URI(value);
                if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null)throw new IllegalArgumentException();
                prefs.edit().putString("mikanWebUrl",value).apply();checkedWebUrl="";webStatus=null;webCheckedAt=-1;webStartedAt=-1;dialog.dismiss();if(openAfter)openMikanWeb();else if(settings)showSettings();
            }catch(Exception e){field.setError("Enter a valid HTTPS web address.");}
        }));dialog.show();
    }

    private boolean combinedHere(){return prefs.getBoolean("cozyDashboard",false)&&widgetHere("mikanPage",1);}
    private boolean widgetHere(String key,int def){return prefs.getInt(key,def)==homePage+1;}
    private int widgetPage(String key){return prefs.getInt(key,("devicePage".equals(key)||"tasksPage".equals(key)||"briefingPage".equals(key)||"contactsPage".equals(key)||"feastPage".equals(key)||"cinemaPage".equals(key)||"beholderPage".equals(key)||"chatGptPage".equals(key)||"workPage".equals(key)||"runagaldrPage".equals(key))?0:1);}
    private int pageCount(){
        int count=0;for(String key:favorites)if(find(key)!=null)count++;
        int cap=prefs.getInt("columns",4)*prefs.getInt("homeRows",2),dock=prefs.getInt("dockCount",5);
        int pages=Math.max(prefs.getInt("minPages",1),(Math.max(0,count-dock)+cap-1)/cap);
        if(prefs.contains("homeSlotsV1")){ensureHomeSlots();pages=Math.max(pages,homeSlots.last()/cap+1);}
        for(String key:WIDGET_PAGES)pages=Math.max(pages,widgetPage(key));
        return Math.max(nativeWidgets.maxPage(),Math.max(1,pages));
    }
    private void enableMixedLayout(){
        ensureHomeSlots();persistSlots();prefs.edit().putBoolean("mixedHome",true).apply();
    }
    private void finishMixedEdit(){editingMixed=false;mixedScrollY=0;showHome();}
    private MixedLayout mixedLayout(){
        try{return MixedLayout.parse(prefs.getString("mixedGridV1",""));}catch(RuntimeException ex){return new MixedLayout();}
    }
    private String widgetGridKey(String key){return "widget:"+key;}
    private String mixedLabel(String key){
        NativeWidgets.Entry entry=nativeWidgets.find(key);if(entry!=null)return nativeWidgets.label(entry);
        for(int i=0;i<WIDGET_PAGES.length;i++)if(widgetGridKey(WIDGET_PAGES[i]).equals(key))return WIDGET_NAMES[i];
        App app=find(key);return app==null?"Unavailable shortcut":app.label;
    }
    private MixedLayout.Spec mixedWidgetSpec(String key,int columns){
        boolean large=getResources().getConfiguration().screenWidthDp<350||getResources().getConfiguration().fontScale>1.2f;int min=large?columns:2,h=2,w=min;
        if(key.equals("mikanPage")){min=combinedHere()?columns:columns>=5&&!large?3:columns;w=columns;h=combinedHere()?4:3;}
        else if(key.equals("clockPage")){h=1;w=large?columns:(canPair()&&prefs.getBoolean("pairTop",true)?2:columns);}
        else if(key.equals("weatherPage"))w=large?columns:(canPair()&&prefs.getBoolean("pairTop",true)?columns-2:columns);
        else if(key.equals("musicPage"))w=large?columns:(canPair()&&prefs.getBoolean("pairBottom",true)?2:columns);
        else if(key.equals("agendaPage"))w=large?columns:(widgetHere("musicPage",1)&&canPair()&&prefs.getBoolean("pairBottom",true)?columns-2:columns);
        else if(key.equals("devicePage"))w=columns;
        else if(key.equals("workPage")){min=columns;w=columns;h=3;}
        else if(key.equals("tasksPage")||key.equals("briefingPage")||key.equals("contactsPage")){w=columns;h=3;}
        else if(key.equals("feastPage")||key.equals("cinemaPage")||key.equals("beholderPage")||key.equals("chatGptPage")||key.equals("runagaldrPage")){min=columns;w=columns;h=5;}
        return new MixedLayout.Spec(widgetGridKey(key),min,key.equals("mikanPage")&&combinedHere()?4:WidgetSizing.adaptive(widgetGridKey(key))?3:key.equals("mikanPage")||key.equals("tasksPage")||key.equals("briefingPage")||key.equals("contactsPage")||key.equals("workPage")?2:1,w,h);
    }
    private void renderMixedHome(LinearLayout body){
        ensureHomeSlots();int columns=prefs.getInt("columns",4),cap=slotCapacity();List<MixedLayout.Spec> specs=new ArrayList<>();
        List<MixedLayout.Spec> top=new ArrayList<>(),middle=new ArrayList<>(),shortcuts=new ArrayList<>(),bottom=new ArrayList<>();
        if(combinedHere())top.add(mixedWidgetSpec("mikanPage",columns));
        else {
            if(widgetHere("clockPage",1))top.add(mixedWidgetSpec("clockPage",columns));
            if(widgetHere("weatherPage",1))top.add(mixedWidgetSpec("weatherPage",columns));
            if(widgetHere("mikanPage",1))middle.add(mixedWidgetSpec("mikanPage",columns));
        }
        for(int i=0;i<cap;i++){String key=homeSlots.at(homePage*cap+i);if(key!=null)shortcuts.add(new MixedLayout.Spec(key,1,1,1,1));}
        if(widgetHere("musicPage",1))bottom.add(mixedWidgetSpec("musicPage",columns));
        if(widgetHere("agendaPage",1))bottom.add(mixedWidgetSpec("agendaPage",columns));
        if(widgetHere("devicePage",0))bottom.add(mixedWidgetSpec("devicePage",columns));
        if(widgetHere("tasksPage",0))bottom.add(mixedWidgetSpec("tasksPage",columns));
        if(widgetHere("briefingPage",0))bottom.add(mixedWidgetSpec("briefingPage",columns));
        if(widgetHere("contactsPage",0))bottom.add(mixedWidgetSpec("contactsPage",columns));
        if(widgetHere("feastPage",0))bottom.add(mixedWidgetSpec("feastPage",columns));
        if(widgetHere("cinemaPage",0))bottom.add(mixedWidgetSpec("cinemaPage",columns));
        if(widgetHere("beholderPage",0))bottom.add(mixedWidgetSpec("beholderPage",columns));
        if(widgetHere("chatGptPage",0))bottom.add(mixedWidgetSpec("chatGptPage",columns));
        if(widgetHere("runagaldrPage",0))bottom.add(mixedWidgetSpec("runagaldrPage",columns));
        if(widgetHere("workPage",0))bottom.add(mixedWidgetSpec("workPage",columns));
        int order=prefs.getInt("sectionOrder",0);
        if(order==2)specs.addAll(shortcuts);specs.addAll(top);specs.addAll(middle);if(order==0)specs.addAll(shortcuts);specs.addAll(bottom);if(order==1)specs.addAll(shortcuts);
        MixedLayout model=mixedLayout();LinkedHashMap<String,MixedLayout.Rect> layout=model.resolve(specs,columns);
        if(layout==null){model=new MixedLayout();layout=model.resolve(specs,columns);}
        if(layout==null){body.addView(text("Grid could not fit this page. Manage pages or disable mixed grid in settings.",14,CREAM,false));for(NativeWidgets.Entry entry:nativeWidgets.onPage(homePage+1))appendNativeWidget(body,entry,true);return;}
        // Preserve existing resolved app/built-in positions before placing native
        // widgets; keep device-specific placements separate from portable backup.
        MixedLayout local;
        try{local=MixedLayout.parse(prefs.getString("nativeMixedGridV1",""));}catch(RuntimeException ex){local=new MixedLayout();}
        model=MixedLayout.combine(model,local);
        Set<String> keep=model.keys();keep.addAll(layout.keySet());model.remember(layout,keep);
        List<NativeWidgets.Entry> fallback=new ArrayList<>();
        int widthDp=Math.max(1,getResources().getConfiguration().screenWidthDp-32);
        for(NativeWidgets.Entry entry:nativeWidgets.onPage(homePage+1)){
            MixedLayout.Spec spec=nativeWidgets.spec(entry,columns,widthDp);
            specs.add(spec);LinkedHashMap<String,MixedLayout.Rect> trial=model.resolve(specs,columns);
            if(trial==null){specs.remove(specs.size()-1);fallback.add(entry);continue;}
            layout=trial;keep.addAll(layout.keySet());model.remember(layout,keep);
        }
        // One-time migration: preserve the effective full-page appearance of
        // formerly auto-filled dedicated workspaces by saving a real 8-row span.
        SharedPreferences.Editor migration=prefs.edit();boolean migrated=false;
        for(MixedLayout.Spec spec:specs)if(WidgetSizing.adaptive(spec.key)&&!prefs.getBoolean("fixedGridV2:"+spec.key,false)){
            migration.putBoolean("fixedGridV2:"+spec.key,true);migrated=true;
            MixedLayout.Rect old=layout.get(spec.key);
            if(specs.size()==1&&fallback.isEmpty()&&old!=null&&old.x==0&&old.y==0&&old.w==columns){
                MixedLayout.Rect full=new MixedLayout.Rect(0,0,columns,WidgetSizing.PAGE_ROWS);
                if(spec.accepts(full,columns))layout.put(spec.key,full);
            }
        }
        if(migrated){model.remember(layout,keep);migration.putString("mixedGridV1",model.encodePartition(false)).putString("nativeMixedGridV1",model.encodePartition(true)).apply();}
        final MixedLayout saved=model;final LinkedHashMap<String,MixedLayout.Rect> current=layout;final int pageAt=homePage;
        MixedHomeGrid grid=new MixedHomeGrid(this,columns,editingMixed,current,specs,new MixedHomeGrid.Callbacks(){
            public void changed(Map<String,MixedLayout.Rect> next){if(editingMixed&&homePage==pageAt)saveMixedChange(saved,next);}
            public void rejected(){Toast.makeText(HomeActivity.this,"That position overlaps another tile or is too small.",Toast.LENGTH_SHORT).show();}
            public void editItem(String key){if(editingMixed&&homePage==pageAt)editMixedItem(key,columns,saved,current,specs);}
            public void removeItem(String key){if(!editingMixed||homePage!=pageAt)return;NativeWidgets.Entry entry=nativeWidgets.find(key);if(entry!=null)confirmNativeRemoval(entry);else if(!key.startsWith("widget:"))removeHomeShortcut(key);}
        });
        grid.setOnLongClickListener(v->{if(!editingMixed)openHomeEditor();return true;});
        for(MixedLayout.Spec spec:specs){
            MixedLayout.Rect position=current.get(spec.key);View content;
            NativeWidgets.Entry entry=nativeWidgets.find(spec.key);
            if(entry!=null){
                content=nativeWidgets.view(entry);if(editingMixed)content.setContentDescription(nativeWidgets.label(entry));
             }else if(spec.key.startsWith("widget:")){
                String kind=spec.key.substring(7);content=buildMixedWidget(kind,position.w<columns);
                if(content!=null&&!WidgetSizing.adaptive(spec.key)&&!Arrays.asList("tasksPage","briefingPage","contactsPage","mikanPage","workPage","agendaPage").contains(kind))content=WidgetBody.contain(content);
            }
            else{App app=find(spec.key);content=app==null?text("Unavailable",11,MUTED,false):tile(app,true);}
            if(content!=null)grid.item(spec.key,content);
        }
        mixedGrid=grid;((MixedHomeGrid.Viewport)mixedScroll).bind(grid);
        body.addView(grid,new LinearLayout.LayoutParams(-1,-2));
        for(NativeWidgets.Entry entry:fallback)appendNativeWidget(body,entry,true);
    }
    private void appendNativeWidget(LinearLayout body,NativeWidgets.Entry entry,boolean fallback){
        if(fallback)body.addView(text(nativeWidgets.label(entry)+" · Outside grid (size or space limit)",12,MUTED,false));
        if(editingMixed)body.addView(action(nativeWidgets.label(entry)+" · Manage Android widget",()->nativeWidgetOptions(entry)));
        else body.addView(nativeWidgets.view(entry),new LinearLayout.LayoutParams(-1,dp(entry.height)));
        gap(body,10);
    }
    private void confirmNativeRemoval(NativeWidgets.Entry entry){
        new AlertDialog.Builder(this).setTitle("Remove Android widget?").setMessage("Removes this widget from Mikan Home, not the app.").setNegativeButton("Cancel",null).setPositiveButton("Remove",(dd,j)->{if(editingMixed&&mixedScroll!=null)mixedScrollY=mixedScroll.getScrollY();nativeWidgets.remove(entry.id);refreshScreen();}).show();
    }
    private View tasksWidget(){
        boolean workshop=homePage>0&&("Workshop".equalsIgnoreCase(pageLabel(homePage))||(prefs.getBoolean("houseArtworkWorkshop",false)&&widgetPage("agendaPage")==homePage+1));
        return workshop?workshopTasks.view(false):tasks.view();
    }
    private View buildMixedWidget(String key,boolean compact){
        switch(key){
            case "clockPage":
                compactClock=compact;LinearLayout clockBlock=vertical();clockBlock.setGravity(Gravity.CENTER_VERTICAL);LinearLayout timeRow=horizontal();
                clock=text("",compact?40:48,CREAM,false);clock.setTypeface(Typeface.create("sans-serif-light",Typeface.NORMAL));clock.setIncludeFontPadding(false);timeRow.addView(clock);clockBlock.addView(timeRow);
                if(compact){ampm=text("",11,PEACH,false);clockBlock.addView(ampm);}
                date=text("",15,MUTED,false);clockBlock.addView(date);widgetLink(clockBlock,"Open clock app",()->openWidgetApp("clock"));return clockBlock;
            case "weatherPage":return dashboard.weatherView();
            case "mikanPage":
                if(combinedHere())return cozyDashboard();
                mikanCard=createMikanCard();return mikanCard.view();
            case "musicPage":music=new MusicPanel(this,compact);widgetLink(music.view(),"Open music app",()->openWidgetApp("music"));return music.view();
            case "agendaPage":return dashboard.agendaView(true);
            case "devicePage":return deviceWidget();
            case "tasksPage":return tasksWidget();
            case "briefingPage":return briefing.view();
            case "contactsPage":return contacts.view(compact);
            case "feastPage":return feast.view();
            case "cinemaPage":return cinema.view();
            case "beholderPage":return beholder.view();
            case "chatGptPage":return chatGpt.view();
            case "runagaldrPage":return runagaldr.view();
            case "workPage":workDashboard=WorkReminders.widget(this);return workDashboard;
            default:return null;
        }
    }
    private void saveMixedChange(MixedLayout model,Map<String,MixedLayout.Rect> next){
        Set<String> keep=new HashSet<>(favorites);for(String key:WIDGET_PAGES)keep.add(widgetGridKey(key));
        for(NativeWidgets.Entry entry:nativeWidgets.entries())keep.add(NativeWidgets.key(entry));
        model.remember(next,keep);prefs.edit().putString("mixedGridV1",model.encodePartition(false)).putString("nativeMixedGridV1",model.encodePartition(true)).apply();mixedScrollY=mixedScroll==null?0:mixedScroll.getScrollY();showHome();
    }
    private void editMixedItem(String key,int columns,MixedLayout model,LinkedHashMap<String,MixedLayout.Rect> current,List<MixedLayout.Spec> specs){
        MixedLayout.Rect old=current.get(key);if(old==null)return;
        if(!key.startsWith("widget:")){
            new AlertDialog.Builder(this).setTitle(mixedLabel(key)).setItems(new String[]{"Remove from Home","Manage apps and folders"},(d,i)->{
                if(i==0)removeHomeShortcut(key);else openPageManager();
            }).setNegativeButton("Cancel",null).show();return;
        }
        MixedLayout.Spec spec=null;for(MixedLayout.Spec item:specs)if(item.key.equals(key))spec=item;
        if(spec==null)return;
        List<MixedLayout.Rect> sizes=new ArrayList<>();List<String> labels=new ArrayList<>();
        MixedLayout.Rect full=new MixedLayout.Rect(0,0,columns,WidgetSizing.PAGE_ROWS);
        if(spec.accepts(full,columns)&&MixedLayout.vacant(current,key,full,columns)){sizes.add(full);labels.add("Full page · "+columns+" × "+WidgetSizing.PAGE_ROWS+(old.x==0&&old.y==0&&old.w==columns&&old.h==WidgetSizing.PAGE_ROWS?" (current)":""));}
        for(int width=spec.minW;width<=Math.min(columns,spec.maxW);width++)for(int height=spec.minH;height<=Math.min(spec.maxH,12);height++){
            MixedLayout.Rect rect=new MixedLayout.Rect(old.x,old.y,width,height);
            if(spec.accepts(rect,columns)&&MixedLayout.vacant(current,key,rect,columns)){sizes.add(rect);labels.add(width+" × "+height+(width==old.w&&height==old.h?" (current)":""));}
        }
        new AlertDialog.Builder(this).setTitle("Resize "+mixedLabel(key)).setItems(labels.toArray(new String[0]),(d,i)->{current.put(key,sizes.get(i));saveMixedChange(model,current);}).setNegativeButton("Cancel",null).show();
    }
    private void chooseDockSlot(int slot){
        if(!editingMixed)return;
        if(slot>favorites.size()){Toast.makeText(this,"Fill the earlier dock slot first.",Toast.LENGTH_SHORT).show();return;}
        ArrayList<App> choices=new ArrayList<>(apps);for(String id:folders.keys()){App folder=find(id);if(folder!=null)choices.add(folder);}
        final String existing=slot<favorites.size()?favorites.get(slot):null;
        if(choices.isEmpty()&&existing==null)return;
        showAppPicker("Dock slot "+(slot+1),choices,choice->{
            if(!editingMixed||slot>favorites.size()||!Objects.equals(existing,slot<favorites.size()?favorites.get(slot):null))return;
            String key=choice.key();if(find(key)==null)return;int from=favorites.indexOf(key);
            if(from==slot)return;
            if(slot<favorites.size()&&from>=0)Collections.swap(favorites,from,slot);
            else if(slot<favorites.size()){String previous=favorites.set(slot,key);favorites.add(previous);}
            else if(from<0)favorites.add(key);
            saveFavorites();showHome();
        },existing==null?null:()->{if(editingMixed&&slot<favorites.size()&&existing.equals(favorites.get(slot)))removeHomeShortcut(existing);});
    }
    private void showAppPicker(String title,List<App> options,java.util.function.Consumer<App> select,Runnable remove){
        AppPickerDialog<App> picker=new AppPickerDialog<>(this,title,options,new AppPickerDialog.Source<App>(){
            public String label(App app){return app.label;}
            public String normalizedLabel(App app){return app.searchLabel;}
            public String normalizedPackage(App app){return app.searchPackage;}
            public Drawable icon(App app){return themedIcon(app);}
            public String detail(App app){return app.folderKey!=null?"Folder":favorites.contains(app.key())?"Already pinned":"";}
        },select,remove);
        picker.open();
    }
    private List<String> homeKeys(){
        ArrayList<String> ordered=new ArrayList<>(favorites);
        return new ArrayList<>(ordered.subList(Math.min(ordered.size(),prefs.getInt("dockCount",5)),ordered.size()));
    }
    private void ensureHomeSlots(){
        if(homeSlots==null){
            try{homeSlots=HomeSlots.parse(prefs.getString("homeSlotsV1",""));}
            catch(RuntimeException ex){homeSlots=new HomeSlots();}
        }
        homeSlots.reconcile(homeKeys());
    }
    private void persistSlots(){if(homeSlots!=null)prefs.edit().putString("homeSlotsV1",homeSlots.encode()).apply();}
    private void openHomeEditor(){
        entrance=false;closeQuickSearch();hideKeyboard();drawer=false;settings=false;
        if(prefs.getBoolean("mixedHome",false)){if(editingMixed)return;editingMixed=true;editingHome=false;mixedScrollY=mixedScroll==null?0:mixedScroll.getScrollY();showHome();return;}
        new AlertDialog.Builder(this).setTitle("Edit home screen").setItems(new String[]{"Move apps & widgets","Manage pages & apps"},(d,i)->{
            if(i==0){enableMixedLayout();editingHome=false;editingMixed=true;mixedScrollY=0;showHome();}
            else openPageManager();
        }).setMessage(null).setNegativeButton("Cancel",null).show();
    }
    private void openPageManager(){
        editingMixed=false;drawer=false;settings=false;
        if(!prefs.contains("homeSlotsV1"))homeSlots=null;
        ensureHomeSlots();editingHome=true;selectedSlot=-1;showHomeEditor();
    }
    private void finishHomeEdit(){editingHome=false;selectedSlot=-1;if(!prefs.contains("homeSlotsV1"))homeSlots=null;showHome();}
    private void addPositionedApps(LinearLayout parent,int columns,int capacity){
        int start=homePage*capacity,last=-1;
        for(int n=0;n<capacity;n++)if(homeSlots.at(start+n)!=null)last=n;
        if(last<0){TextView empty=text("Long-press to edit this page",13,MUTED,false);empty.setMinHeight(dp(52));empty.setGravity(Gravity.CENTER_VERTICAL);empty.setOnLongClickListener(v->{openHomeEditor();return true;});parent.addView(empty);return;}
        for(int row=0;row<=last/columns;row++){
            LinearLayout line=horizontal();line.setGravity(Gravity.TOP);
            for(int col=0;col<columns;col++){
                String key=homeSlots.at(start+row*columns+col);App app=key==null?null:find(key);
                View cell=app==null?new View(this):tile(app,true);
                if(app==null){cell.setMinimumHeight(dp(76));cell.setOnLongClickListener(v->{openHomeEditor();return true;});}
                line.addView(cell,new LinearLayout.LayoutParams(0,-2,1));
            }
            parent.addView(line);
        }
    }
    private void showHomeEditor(){
        ensureHomeSlots();homePage=Math.max(0,Math.min(homePage,editorPageCount()-1));createPage();
        LinearLayout bar=horizontal();bar.addView(action("Done",this::finishHomeEdit));TextView title=text("  Edit Home",21,CREAM,true);bar.addView(title,new LinearLayout.LayoutParams(0,-2,1));page.addView(bar);
        gap(page,8);page.addView(text("Drag or tap to move shortcuts. Tap − to remove. Changes save immediately.",13,MUTED,false));gap(page,10);
        page.addView(action(prefs.getBoolean("mixedHome",false)?"Back to live grid":"Move apps & widgets",()->{if(!prefs.getBoolean("mixedHome",false)){new AlertDialog.Builder(this).setTitle("Enable mixed grid?").setMessage("Apps and widgets share a scrollable grid. Your existing section layout remains available in Home settings.").setNegativeButton("Cancel",null).setPositiveButton("Enable",(d,i)->{enableMixedLayout();editingHome=false;editingMixed=true;mixedScrollY=0;showHome();}).show();}else{editingHome=false;editingMixed=true;mixedScrollY=0;showHome();}}));gap(page,6);
        LinearLayout nav=horizontal();nav.addView(action("‹",()->editorPage(-1)));TextView position=text(pageLabel(homePage)+" · "+(homePage+1)+"/"+editorPageCount(),15,CREAM,true);position.setMaxLines(2);position.setEllipsize(android.text.TextUtils.TruncateAt.END);position.setOnLongClickListener(v->{renameHomePage(homePage,this::showHomeEditor);return true;});position.setGravity(Gravity.CENTER);nav.addView(position,new LinearLayout.LayoutParams(0,-2,1));nav.addView(action("›",()->editorPage(1)));page.addView(nav);gap(page,8);
        page.addView(action("Rename page",()->renameHomePage(homePage,this::showHomeEditor)));gap(page,6);
        if(spatialPages()){page.addView(action("Arrange 2D page map",()->openSpatialMap(true)));gap(page,6);}
        if(selectedSlot>=0){String selected=homeSlots.at(selectedSlot);App app=selected==null?null:find(selected);page.addView(text(app==null?"Select a shortcut":"Moving "+app.label+" · tap a cell",13,PEACH,true));gap(page,6);}
        ScrollView scroll=new ScrollView(this);LinearLayout body=vertical();scroll.addView(body);page.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        int cols=prefs.getInt("columns",4),cap=slotCapacity(),start=homePage*cap;
        for(int row=0;row<cap/cols;row++){
            LinearLayout line=horizontal();
            for(int col=0;col<cols;col++){
                int slot=start+row*cols+col;String key=homeSlots.at(slot);App app=key==null?null:find(key);
                LinearLayout cell=vertical();cell.setGravity(Gravity.CENTER);cell.setPadding(dp(3),dp(6),dp(3),dp(6));cell.setBackground(shape(slot==selectedSlot?0xaa74513d:0x443c2a27,12,true));
                if(app!=null){
                    ImageView image=new ImageView(this);image.setImageDrawable(themedIcon(app));image.setScaleType(ImageView.ScaleType.FIT_CENTER);cell.addView(image,new LinearLayout.LayoutParams(dp(38),dp(38)));
                    TextView name=text(app.label,11,CREAM,false);name.setGravity(Gravity.CENTER);name.setMaxLines(2);name.setMinLines(2);name.setEllipsize(android.text.TextUtils.TruncateAt.END);cell.addView(name,new LinearLayout.LayoutParams(-1,-2));
                    cell.setContentDescription(app.label+", slot "+(slot-start+1));
                    cell.setOnLongClickListener(v->{ClipData data=ClipData.newPlainText("mikan-home-slot",String.valueOf(slot));return v.startDragAndDrop(data,new View.DragShadowBuilder(v),Integer.valueOf(slot),0);});
                }else{TextView plus=text(key==null?"+":"Unavailable",key==null?22:11,MUTED,false);plus.setGravity(Gravity.CENTER);cell.addView(plus,new LinearLayout.LayoutParams(-1,dp(62)));cell.setContentDescription((key==null?"Empty slot ":"Unavailable shortcut in slot ")+(slot-start+1));}
                cell.setFocusable(true);cell.setOnClickListener(v->selectHomeSlot(slot));
                cell.setOnDragListener((v,event)->{
                    if(event.getAction()==android.view.DragEvent.ACTION_DRAG_STARTED)return event.getLocalState() instanceof Integer;
                    if(event.getAction()==android.view.DragEvent.ACTION_DRAG_ENTERED)v.setAlpha(.6f);
                    if(event.getAction()==android.view.DragEvent.ACTION_DRAG_EXITED||event.getAction()==android.view.DragEvent.ACTION_DRAG_ENDED)v.setAlpha(1f);
                    if(event.getAction()==android.view.DragEvent.ACTION_DROP){int from=(Integer)event.getLocalState();handler.post(()->moveHomeSlot(from,slot));return true;}
                    return true;
                });
                // Keep the removal button separate from the drag surface.
                FrameLayout wrapper=new FrameLayout(this);wrapper.addView(cell,new FrameLayout.LayoutParams(-1,-2));
                if(key!=null){
                    TextView remove=removeShortcutButton(app==null?"unavailable shortcut":app.label,()->{if(editingHome&&key.equals(homeSlots.at(slot)))removeHomeShortcut(key);});
                    FrameLayout.LayoutParams rp=new FrameLayout.LayoutParams(dp(36),dp(36),Gravity.TOP|Gravity.RIGHT);
                    wrapper.addView(remove,rp);
                }
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,-2,1);lp.setMargins(dp(2),dp(3),dp(2),dp(3));line.addView(wrapper,lp);
            }body.addView(line);
        }
        gap(body,12);body.addView(text("WIDGETS ON THIS PAGE",12,MUTED,true));
        String[] names=WIDGET_NAMES;
        for(int k=0;k<WIDGET_PAGES.length;k++)if(widgetPage(WIDGET_PAGES[k])==homePage+1){final String widget=WIDGET_PAGES[k];final String name=names[k];body.addView(action(name+" · Move",()->moveEditorWidget(widget,name)));}
        for(NativeWidgets.Entry entry:nativeWidgets.onPage(homePage+1))body.addView(action(nativeWidgets.label(entry)+" · Manage",()->nativeWidgetOptions(entry)));
        body.addView(text("Use the live mixed grid to position and resize widgets on the page. This manager handles cross-page assignments and folder creation.",12,MUTED,false));gap(body,10);
        LinearLayout controls=horizontal();controls.addView(action("+ Page",this::addEditorPage),new LinearLayout.LayoutParams(0,-2,1));controls.addView(action("Remove",this::removeEditorPage),new LinearLayout.LayoutParams(0,-2,1));page.addView(controls);
        LinearLayout reorder=horizontal();reorder.addView(action("Move page ‹",()->swapEditorPage(-1)),new LinearLayout.LayoutParams(0,-2,1));reorder.addView(action("Move page ›",()->swapEditorPage(1)),new LinearLayout.LayoutParams(0,-2,1));page.addView(reorder);
    }
    private int editorPageCount(){
        int cap=slotCapacity(),count=Math.max(prefs.getInt("minPages",1),homeSlots.last()<0?1:homeSlots.last()/cap+1);
        for(String key:WIDGET_PAGES)count=Math.max(count,widgetPage(key));return Math.max(nativeWidgets.maxPage(),Math.max(1,count));
    }
    private void editorPage(int direction){homePage=Math.max(0,Math.min(editorPageCount()-1,homePage+direction));showHomeEditor();}
    private void selectHomeSlot(int slot){
        if(selectedSlot==slot){selectedSlot=-1;showHomeEditor();return;}
        if(selectedSlot>=0){moveHomeSlot(selectedSlot,slot);return;}
        if(homeSlots.at(slot)!=null){selectedSlot=slot;showHomeEditor();return;}
        ArrayList<App> options=new ArrayList<>();for(App app:apps)if(!favorites.contains(app.key()))options.add(app);
        if(options.isEmpty()){Toast.makeText(this,"All available apps are already pinned.",Toast.LENGTH_SHORT).show();return;}
        showAppPicker("Add app to this slot",options,choice->{
            App app=appIndex.get(choice.key());if(app==null||!editingHome||favorites.contains(app.key()))return;
            ensureHomeSlots();
            if(homeSlots.at(slot)!=null)return;
            // Legacy dock takes the first N pinned apps; do not silently replace it.
            if(favorites.size()<prefs.getInt("dockCount",5)){Toast.makeText(this,"Fill the dock first, or reduce its size in Home settings.",Toast.LENGTH_LONG).show();return;}
            favorites.add(app.key());saveFavorites();ensureHomeSlots();int from=homeSlots.locate(app.key());if(from>=0&&from!=slot)homeSlots.move(from,slot);persistSlots();showHomeEditor();
        },null);
    }
    private void moveHomeSlot(int from,int to){
        if(!editingHome)return;ensureHomeSlots();selectedSlot=-1;
        if(from==to){showHomeEditor();return;}
        String source=homeSlots.at(from),target=homeSlots.at(to);
        if(source==null){showHomeEditor();return;}
        if(target!=null&&!source.startsWith("folder:")&&!target.startsWith("folder:")){
            App first=find(source),second=find(target);
            if(first!=null&&second!=null){
                new AlertDialog.Builder(this).setTitle("Move "+first.label).setItems(new String[]{"Swap positions","Create folder"},(d,i)->{
                    if(!editingHome)return;
                    if(i==0){if(homeSlots.move(from,to))persistSlots();showHomeEditor();}
                    else createEditorFolder(from,to,source,target);
                }).setOnCancelListener(d->showHomeEditor()).show();return;
            }
        }
        if(homeSlots.move(from,to))persistSlots();showHomeEditor();
    }
    private void createEditorFolder(int from,int to,String source,String target){
        EditText name=new EditText(this);name.setSingleLine(true);name.setText("Folder");name.selectAll();
        new AlertDialog.Builder(this).setTitle("Name folder").setView(name).setNegativeButton("Cancel",(d,i)->showHomeEditor()).setPositiveButton("Create",(d,i)->{
            if(!editingHome||!source.equals(homeSlots.at(from))||!target.equals(homeSlots.at(to)))return;
            String label=name.getText().toString().trim();if(label.isEmpty())label="Folder";
            String folder=folders.save(null,label,Arrays.asList(target,source));
            favorites.remove(source);favorites.remove(target);favorites.add(folder);
            saveFavorites();ensureHomeSlots();int placed=homeSlots.locate(folder);if(placed>=0&&placed!=to)homeSlots.move(placed,to);persistSlots();showHomeEditor();
        }).setOnCancelListener(d->showHomeEditor()).show();
    }
    private void addEditorPage(){
        int count=editorPageCount();if(count>=HomePageMap.CAPACITY){Toast.makeText(this,"Page limit reached.",Toast.LENGTH_SHORT).show();return;}
        prefs.edit().putInt("minPages",count+1).apply();persistSlots();homePage=count;showHomeEditor();
    }
    private void removeEditorPage(){
        int count=editorPageCount();if(count<=1){Toast.makeText(this,"Keep at least one home page.",Toast.LENGTH_SHORT).show();return;}
        if(!homeSlots.emptyPage(homePage,slotCapacity())){Toast.makeText(this,"Move the apps off this page first.",Toast.LENGTH_SHORT).show();return;}
        for(String key:WIDGET_PAGES)if(widgetPage(key)==homePage+1){Toast.makeText(this,"Move the widgets off this page first.",Toast.LENGTH_SHORT).show();return;}
        if(!nativeWidgets.onPage(homePage+1).isEmpty()){Toast.makeText(this,"Move Android widgets off this page first.",Toast.LENGTH_SHORT).show();return;}
        nativeWidgets.removePage(homePage+1);
        houseScenes().removePage(homePage,count);
        homeSlots.removeEmptyPage(homePage,slotCapacity());SharedPreferences.Editor changes=prefs.edit().putInt("minPages",count-1);
        if(count<=HomePageMap.CAPACITY)changes.putString("spatialMapV1",HomePageMap.resolve(prefs.getString("spatialMapV1",""),count).without(homePage));
        HomePageMap.Names names=pageNames();names.remove(homePage);changes.putString("homePageNamesV1",names.encode());
        for(String key:WIDGET_PAGES){int value=widgetPage(key);if(value>homePage+1)changes.putInt(key,value-1);}
        changes.putString("homeSlotsV1",homeSlots.encode()).apply();selectedSlot=-1;homePage=Math.min(homePage,count-2);showHomeEditor();
    }
    private void swapEditorPage(int direction){
        int other=homePage+direction;if(other<0||other>=editorPageCount())return;
        nativeWidgets.swapPages(homePage+1,other+1);
        houseScenes().swap(homePage,other);
        homeSlots.swapPages(homePage,other,slotCapacity());SharedPreferences.Editor changes=prefs.edit().putInt("minPages",editorPageCount());
        HomePageMap.Names names=pageNames();names.swap(homePage,other);changes.putString("homePageNamesV1",names.encode());
        for(String key:WIDGET_PAGES){int value=widgetPage(key);if(value==homePage+1)changes.putInt(key,other+1);else if(value==other+1)changes.putInt(key,homePage+1);}
        changes.putString("homeSlotsV1",homeSlots.encode()).apply();selectedSlot=-1;homePage=other;showHomeEditor();
    }
    private void chooseNativeWidgetPage(){
        int count=Math.min(HomePageMap.CAPACITY,Math.max(1,pageCount()));String[] pages=new String[count];
        for(int i=0;i<count;i++)pages[i]=pageLabel(i);
        new AlertDialog.Builder(this).setTitle("Add Android widget to").setItems(pages,(d,i)->nativeWidgets.pick(i+1)).setNegativeButton("Cancel",null).show();
    }
    private void nativeWidgetOptions(NativeWidgets.Entry entry){
        new AlertDialog.Builder(this).setTitle(nativeWidgets.label(entry)).setItems(new String[]{"Move to page","Adjust height","Remove widget"},(d,i)->{
            if(i==0){int count=Math.min(HomePageMap.CAPACITY,Math.max(1,pageCount()));String[] pages=new String[count];for(int j=0;j<count;j++)pages[j]=pageLabel(j);
                new AlertDialog.Builder(this).setTitle("Move Android widget").setItems(pages,(dd,j)->{nativeWidgets.move(entry.id,j+1);refreshScreen();}).setNegativeButton("Cancel",null).show();
            }else if(i==1){
                int[] sizes={96,128,160,200,240,320,400,480,600};String[] labels=new String[sizes.length];
                for(int j=0;j<sizes.length;j++)labels[j]=sizes[j]+" dp"+(sizes[j]==entry.height?" (current)":"");
                new AlertDialog.Builder(this).setTitle("Widget height").setItems(labels,(dd,j)->{nativeWidgets.resize(entry.id,sizes[j]);refreshScreen();}).setNegativeButton("Cancel",null).show();
            }else confirmNativeRemoval(entry);
        }).setNegativeButton("Cancel",null).show();
    }
    private void moveEditorWidget(String key,String name){
        String[] choices=new String[editorPageCount()];for(int i=0;i<choices.length;i++)choices[i]=pageLabel(i);
        new AlertDialog.Builder(this).setTitle("Move "+name).setItems(choices,(d,i)->{prefs.edit().putInt(key,i+1).apply();showHomeEditor();}).setNegativeButton("Cancel",null).show();
    }
    private int slotCapacity(){return prefs.getInt("columns",4)*prefs.getInt("homeRows",2);}
    private boolean spatialPages(){return prefs.getBoolean("spatialHome",false)&&pageCount()<=HomePageMap.CAPACITY;}
    private HomePageMap.Names pageNames(){return HomePageMap.Names.parse(prefs.getString("homePageNamesV1",""));}
    private String pageLabel(int page){return pageNames().label(page);}
    private void renameHomePage(int target,Runnable onSaved){
        HomePageMap.Names names=pageNames();
        EditText input=new EditText(this);input.setSingleLine(true);input.setHint("Page "+(target+1));input.setText(names.custom(target));
        input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(HomePageMap.Names.MAX_LENGTH)});input.selectAll();
        LinearLayout content=vertical();content.setPadding(dp(18),dp(8),dp(18),dp(8));content.addView(input);content.addView(text("Leave blank to restore the page number.",12,MUTED,false));
        AlertDialog rename=new AlertDialog.Builder(this,R.style.MikanTaskDialog).setTitle("Rename page").setView(content).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        rename.setOnShowListener(d->{
            rename.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
                try{names.set(target,input.getText().toString());}
                catch(IllegalArgumentException ex){input.setError("Use a single line, up to 24 characters.");return;}
                prefs.edit().putString("homePageNamesV1",names.encode()).apply();rename.dismiss();onSaved.run();
            });
        });
        rename.show();
    }
    private HomePageMap spatialMap(){return HomePageMap.resolve(prefs.getString("spatialMapV1",""),pageCount());}
    private int pageNeighbor(int dx,int dy){
        boolean wrap=prefs.getBoolean("wrapHomePages",true);
        if(spatialPages())return spatialMap().neighbor(homePage,dx,dy,wrap);
        return dy==0?HomePageMap.linearNeighbor(homePage,pageCount(),dx,wrap):-1;
    }
    private boolean touchInside(View view,float x,float y){
        if(view==null||!view.isShown())return false;int[] p=new int[2];view.getLocationOnScreen(p);
        return x>=p[0]&&x<p[0]+view.getWidth()&&y>=p[1]&&y<p[1]+view.getHeight();
    }
    private View spatialNavigation(){
        LinearLayout row=horizontal();row.setGravity(Gravity.CENTER);
        LinearLayout pill=horizontal();pill.setGravity(Gravity.CENTER_VERTICAL);pill.setPadding(dp(8),0,dp(10),0);if(!houseSceneActive)pill.setBackground(panelShape(14));pill.setForeground(MikanTheme.ripple(this,14));
        HomeMapMiniature mini=new HomeMapMiniature(this,spatialMap().miniature(homePage));
        pill.addView(mini,new LinearLayout.LayoutParams(dp(30),dp(30)));
        int count=pageCount();HomePageMap.Names names=pageNames();
        TextView label=text(names.navigationLabel(homePage,count),13,PEACH,true);
        label.setSingleLine(true);label.setEllipsize(android.text.TextUtils.TruncateAt.END);label.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);
        int maxWidth=dp(Math.max(64,Math.min(220,getResources().getConfiguration().screenWidthDp-100)));
        int stableWidth=Math.min(maxWidth,names.navigationWidth(count,s->label.getPaint().measureText(s))+label.getCompoundPaddingLeft()+label.getCompoundPaddingRight()+dp(1));
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(stableWidth,-2);lp.leftMargin=dp(8);pill.addView(label,lp);
        pill.setContentDescription("Open page map, "+pageLabel(homePage)+", "+(homePage+1)+" of "+pageCount()+". Hold to arrange.");
        pill.setFocusable(true);pill.setOnClickListener(v->openSpatialMap(false));pill.setOnLongClickListener(v->{openSpatialMap(true);return true;});
        row.addView(pill,new LinearLayout.LayoutParams(-2,dp(38)));
        return row;
    }
    private void openSpatialMap(boolean arrange){
        int count=pageCount();
        if(count>HomePageMap.CAPACITY){Toast.makeText(this,"The 2D map supports up to 25 pages. Your horizontal layout remains available.",Toast.LENGTH_LONG).show();return;}
        HomePageMap map=spatialMap();int[] selection={-1};boolean[] editing={arrange},changed={false},jumping={false};
        LinearLayout body=vertical();body.setPadding(dp(14),dp(8),dp(14),dp(10));
        TextView description=text("",13,MUTED,false);body.addView(description);gap(body,8);
        LinearLayout grid=vertical();body.addView(grid);
        AlertDialog dialog=new AlertDialog.Builder(this,R.style.MikanTaskDialog).setTitle("Home page map ♡").setView(body).setNegativeButton("Close",null).setNeutralButton("Arrange",null).setPositiveButton("Enable 2D",null).create();
        Runnable[] redraw={null};
        redraw[0]=()->{
            HomePageMap.Names names=pageNames();
            boolean hasRoom=map.count()<HomePageMap.CAPACITY;
            String addHint=hasRoom?" Tap + to add a page.":" All 25 squares are occupied.";
            description.setText(editing[0]?(selection[0]<0?"Tap a page to move it; hold to rename."+addHint:"Moving "+names.label(selection[0])+" · choose its destination"):"Tap a page to jump there; hold to rename."+addHint+"\n"+map.count()+"/"+HomePageMap.CAPACITY+" pages"+(prefs.getBoolean("wrapHomePages",true)?" · Edges wrap":""));
            grid.removeAllViews();
            for(int y=0;y<HomePageMap.SIDE;y++){
                LinearLayout line=horizontal();
                for(int x=0;x<HomePageMap.SIDE;x++){
                    final int cell=y*HomePageMap.SIDE+x,p=map.at(cell);
                    boolean selected=p>=0&&p==selection[0],current=p>=0&&p==homePage;
                    String custom=p<0?"":names.custom(p);TextView tile=text(p<0?(selection[0]<0&&hasRoom?"+":"·"):custom.isEmpty()?(p==0?"⌂ ":"")+(p+1):custom,p<0&&selection[0]<0&&hasRoom?22:custom.isEmpty()?14:11,p<0?(selection[0]<0&&hasRoom?PEACH:MUTED):CREAM,true);tile.setMaxLines(2);tile.setEllipsize(android.text.TextUtils.TruncateAt.END);tile.setPadding(dp(2),0,dp(2),0);tile.setGravity(Gravity.CENTER);tile.setBackground(shape(selected?0xff8b563b:current?0xff674635:p<0?0x443c2a27:0xff49332f,12,p>=0));tile.setAlpha(p<0?.7f:1f);tile.setFocusable(true);
                    tile.setContentDescription(p<0?((selection[0]<0&&hasRoom?"Add page at ":"Empty square ")+(x+1)+", "+(y+1)):names.label(p)+(current?", current":"")+", hold to rename");
                    if(p>=0)tile.setOnLongClickListener(v->{renameHomePage(p,()->{selection[0]=-1;changed[0]=true;redraw[0].run();});return true;});
                    tile.setOnClickListener(v->{
                        if(p<0&&selection[0]<0&&hasRoom){
                            // Appending only changes the minimum count and map, not the existing app/widget placement.
                            if(map.append(cell)){
                                prefs.edit().putInt("minPages",map.count()).putString("spatialMapV1",map.encode()).putBoolean("spatialHome",true).apply();
                                changed[0]=true;
                                redraw[0].run();
                                renameHomePage(map.count()-1,()->redraw[0].run());
                            }
                            return;
                        }
                        if(!editing[0]){
                            if(p>=0){jumping[0]=true;dialog.dismiss();if(settings||editingHome){entrance=false;homePage=p;settings=false;editingHome=false;showHome();}else goToPage(p);}
                        }else if(selection[0]<0){if(p>=0){selection[0]=p;redraw[0].run();}}
                        else{if(map.move(selection[0],cell)){prefs.edit().putString("spatialMapV1",map.encode()).putBoolean("spatialHome",true).apply();changed[0]=true;}selection[0]=-1;redraw[0].run();}
                    });
                    LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(48),1);lp.setMargins(dp(3),dp(3),dp(3),dp(3));line.addView(tile,lp);
                }
                grid.addView(line);
            }
            if(dialog.isShowing()){
                dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setText(editing[0]?"Browse":"Arrange");
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setText(prefs.getBoolean("spatialHome",false)?"Done":"Enable 2D");
            }
        };
        dialog.setOnShowListener(d->{
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(v->{editing[0]=!editing[0];selection[0]=-1;redraw[0].run();});
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{prefs.edit().putBoolean("spatialHome",true).putString("spatialMapV1",map.encode()).apply();changed[0]=true;dialog.dismiss();});
            redraw[0].run();
        });
        dialog.setOnDismissListener(d->{if(!closed&&changed[0]&&!jumping[0])refreshScreen();});dialog.show();
    }
    private void goToPage(int target){goToPage(target,0,0);}
    private void goToPage(int target,int travelX,int travelY){
        int next=Math.max(0,Math.min(pageCount()-1,target));
        if(next==homePage){resetPageGesture();pageMotion.finish();return;}
        boolean animate=!editingMixed&&!editingHome&&!drawer&&!settings&&android.animation.ValueAnimator.areAnimatorsEnabled()&&motionContent!=null&&motionViewport!=null&&motionViewport.getWidth()>0;
        int direction=next>homePage?1:-1;boolean vertical=false;
        if(Math.abs(travelX)+Math.abs(travelY)==1){
            vertical=travelY!=0;direction=vertical?travelY:travelX;
        }else if(spatialPages()){
            HomePageMap map=spatialMap();int from=map.cell(homePage),to=map.cell(next);
            int dx=to%HomePageMap.SIDE-from%HomePageMap.SIDE,dy=to/HomePageMap.SIDE-from/HomePageMap.SIDE;
            vertical=Math.abs(dy)>Math.abs(dx);direction=(vertical?dy:dx)>0?1:-1;
        }
        HomePageMotion.Snapshot old=animate?pageMotion.capture(motionContent):null;
        homePage=next;mixedScrollY=0;showHome();
        if(animate&&motionContent!=null&&motionViewport!=null)pageMotion.slide(motionViewport,motionContent,old,direction,vertical,prefs.getBoolean("cubeHomeMotion",true));
        else if(old!=null)old.release();
    }
    private void resetPageGesture(){
        pageDragging=false;pageGestureBlocked=false;seekGesture=false;pageDragAxis=0;pageStartInViewport=false;pageStartCanScrollUp=false;pageStartCanScrollDown=false;pageStartWidgetScroll=false;
        HomePageMotion.reset(motionContent);
    }
    private void cancelPageTouch(MotionEvent event){
        MotionEvent cancel=MotionEvent.obtain(event);cancel.setAction(MotionEvent.ACTION_CANCEL);
        super.dispatchTouchEvent(cancel);cancel.recycle();
    }
    private void widgetSetting(LinearLayout body,String label,String key,int def){
        int p=prefs.getInt(key,def);setting(body,label+": "+(p==0?"Hidden":pageLabel(p-1)),()->{
            int count=Math.max(5,pageCount());String[] options=new String[count+1];options[0]="Hidden";for(int i=1;i<=count;i++)options[i]=pageLabel(i-1);
            new AlertDialog.Builder(this).setTitle(label+" placement").setItems(options,(d,i)->{prefs.edit().putInt(key,i).apply();showSettings();}).show();
        });
    }
    private void notificationAccess(){
        new AlertDialog.Builder(this).setTitle("Notification access").setMessage("Android grants broad notification access. Mikan Launcher uses app identifiers for dots and optional notification hints, and active media sessions for playback controls. Message bodies and sender names are not read for hints. The separate optional ChatGPT widget can keep local ChatGPT-only history, with previews off by default. No notification data is sent to Mikan Web. You can revoke access at any time.").setNegativeButton("Cancel",null).setPositiveButton("Open Android settings",(d,w)->{
            try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}catch(Exception e){Toast.makeText(this,"Open Android notification access settings.",Toast.LENGTH_LONG).show();}
        }).show();
    }
    /** One surface, with the original clock/weather/character actions and live data. */
    private View cozyDashboard(){
        LinearLayout card=vertical();if(!houseSceneActive){card.setBackground(MikanTheme.panel(this,25));card.setClipToOutline(true);}
        LinearLayout top=horizontal();if(houseSceneActive)top.setBackground(MikanTheme.houseSurface(this,22));top.setPadding(dp(16),dp(5),dp(12),dp(3));top.setBaselineAligned(false);
        card.addView(top,new LinearLayout.LayoutParams(-1,0,1.05f));
        LinearLayout time=vertical();time.setGravity(Gravity.CENTER_VERTICAL);time.setPadding(0,0,dp(5),0);top.addView(time,new LinearLayout.LayoutParams(0,-1,1));
        compactClock=true;LinearLayout clockLine=horizontal();
        clock=text("",38,CREAM,false);clock.setTypeface(Typeface.create("sans-serif-light",Typeface.NORMAL));clock.setIncludeFontPadding(false);clock.setSingleLine(true);clockLine.addView(clock);time.addView(clockLine);
        ampm=text("",11,PEACH,false);ampm.setIncludeFontPadding(false);time.addView(ampm);
        gap(time,3);date=text("",13,MUTED,false);date.setSingleLine(true);date.setEllipsize(android.text.TextUtils.TruncateAt.END);time.addView(date);
        widgetLink(time,"Open clock app",()->openWidgetApp("clock"));
        View divider=new View(this);divider.setBackgroundColor(0x447f5740);top.addView(divider,new LinearLayout.LayoutParams(dp(1),dp(58)));
        top.addView(dashboard.weatherView(true),new LinearLayout.LayoutParams(0,-1,1));
        View rule=new View(this);rule.setBackgroundColor(0x447f5740);LinearLayout.LayoutParams ruleParams=new LinearLayout.LayoutParams(-1,dp(1));ruleParams.leftMargin=dp(14);ruleParams.rightMargin=dp(14);if(!houseSceneActive)card.addView(rule,ruleParams);
        mikanCard=createMikanCard();mikanCard.embed();
        card.addView(mikanCard.view(),new LinearLayout.LayoutParams(-1,0,1.95f));
        return card;
    }
    private MikanCard createMikanCard(){
        boolean dynamic=prefs.getBoolean("mikanExpressions",true);
        Drawable cutout=dynamic?null:characterArt.get();
        MikanCard result=new MikanCard(this,houseSceneActive?null:cutout!=null?cutout:portraits.get(),houseSceneActive||cutout!=null,pocketAvailable()?"Open Pocket Mikan":"Open Mikan Web",this::openMikan,this::openRemark,houseSceneActive?null:dynamic?expressionArt::get:null);
        if(houseSceneActive)result.useScene();return result;
    }
    private void refreshMikanRemark(boolean notificationAccess){
        if(mikanCard==null||!foreground||closed)return;
        Set<String> packages=notificationAccess?LauncherNotifications.snapshot():Collections.emptySet();
        String agenda=prefs.getBoolean("mikanCalendarHints",true)?dashboard.upcomingHint():null;
        long now=android.os.SystemClock.elapsedRealtime();
        if(prefs.getBoolean("mikanBatteryHints",true)&&(batteryReadAt<0||now-batteryReadAt>=15000)){
            batteryReadAt=now;batteryRemark=null;
            try{
                Intent battery=registerReceiver(null,new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if(battery!=null){
                    int level=battery.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL,-1),scale=battery.getIntExtra(android.os.BatteryManager.EXTRA_SCALE,-1);
                    int status=battery.getIntExtra(android.os.BatteryManager.EXTRA_STATUS,android.os.BatteryManager.BATTERY_STATUS_UNKNOWN);
                    boolean plugged=battery.getIntExtra(android.os.BatteryManager.EXTRA_PLUGGED,0)!=0;
                    if(level>=0&&scale>0&&level<=scale)batteryRemark=MikanPersonality.battery(Math.round(level*100f/scale),status==android.os.BatteryManager.BATTERY_STATUS_CHARGING,status==android.os.BatteryManager.BATTERY_STATUS_FULL&&plugged,plugged);
                }
            }catch(RuntimeException ignored){}
        }
        checkMikanWeb(false);
        MikanHealth recentWeb=prefs.getBoolean("mikanWebHints",false)&&webStatus!=null&&checkedWebUrl.equals(prefs.getString("mikanWebUrl",""))&&webCheckedAt>=0&&now-webCheckedAt<10*60*1000L?webStatus:null;
        mikanCard.setRemark(remarks.choose(prefs,packages,agenda,Calendar.getInstance().get(Calendar.HOUR_OF_DAY),java.time.LocalDate.now(),batteryRemark,recentWeb,feast.hints(Calendar.getInstance().get(Calendar.HOUR_OF_DAY)),cinema.hints(Calendar.getInstance().get(Calendar.HOUR_OF_DAY)),beholder.hints()));
    }
    private void openRemark(MikanRemarks.Remark remark){
        if(!foreground||closed||drawer||settings||mikanCard==null||!prefs.getBoolean("mikanRemarks",true))return;
        boolean access=MikanRemarks.notificationHintsEnabled(prefs)&&LauncherNotifications.allowed(this);
        switch(remark.action){
            case NONE:
                remarks.advance();refreshMikanRemark(access);return;
            case APP:
                // Recheck notification presence and permission, never launch a different
                // package just because the same category has another active notification.
                if(!access||!LauncherNotifications.has(remark.packageName)){
                    Toast.makeText(this,"That notification is no longer available.",Toast.LENGTH_SHORT).show();
                    refreshMikanRemark(access);return;
                }
                try{
                    Intent intent=getPackageManager().getLaunchIntentForPackage(remark.packageName);
                    if(intent!=null){intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);startActivity(intent);rememberPackageLaunch(remark.packageName);return;}
                }catch(RuntimeException ignored){}
                Toast.makeText(this,remark.label+" is unavailable.",Toast.LENGTH_SHORT).show();invalidateCatalog();return;
            case WEATHER:
                if(prefs.getBoolean("mikanWeatherHints",true)&&MikanRemarks.weatherHint(prefs)!=null){openWidgetApp("weather");return;}
                break;
            case FEAST:
                if(feast.openRemark(remark,Calendar.getInstance().get(Calendar.HOUR_OF_DAY)))return;
                break;
            case BEHOLDER:
                if(beholder.openRemark(remark))return;
                break;
            case CINEMA:
                if(cinema.openRemark(remark,Calendar.getInstance().get(Calendar.HOUR_OF_DAY)))return;
                break;
            case CALENDAR:
                if(prefs.getBoolean("mikanCalendarHints",true)&&dashboard.upcomingHint()!=null){dashboard.openCalendar();return;}
                break;
        }
        Toast.makeText(this,"That update is no longer current.",Toast.LENGTH_SHORT).show();refreshMikanRemark(access);
    }
    private void refreshExtras(){
        if(!foreground||closed)return;
        if(entranceVisible){updateEntranceInfo();return;}
        long started=android.os.SystemClock.elapsedRealtime();
        if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed)feast.tick(widgetHere("feastPage",0)||(mikanCard!=null&&prefs.getBoolean("mikanRemarks",true)&&prefs.getBoolean("mikanFeastHints",false)));
        if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed)cinema.tick(widgetHere("cinemaPage",0)||(mikanCard!=null&&prefs.getBoolean("mikanRemarks",true)&&prefs.getBoolean("mikanCinemaHints",false)));
        if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed)beholder.tick(widgetHere("beholderPage",0)||(mikanCard!=null&&prefs.getBoolean("mikanRemarks",true)&&prefs.getBoolean("mikanBeholderHints",false)));
        if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed)workshopTasks.tick();
        boolean hints=mikanCard!=null&&MikanRemarks.notificationHintsEnabled(prefs);
        boolean access=(prefs.getBoolean("badges",false)||hints)&&LauncherNotifications.allowed(this);
        boolean enabled=prefs.getBoolean("badges",false)&&access;
        if(mikanCard!=null)refreshMikanRemark(access&&hints);
        briefing.refreshNotifications();
        if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed&&widgetHere("briefingPage",0))briefing.tick();
        chatGpt.tick();if(!drawer&&!settings&&!driveVisible&&!editingHome&&!editingMixed&&widgetHere("runagaldrPage",0))runagaldr.tick();if(workDashboard!=null&&!editingMixed)workDashboard.refresh();
        for(Map.Entry<TextView,String> e:badgeViews.entrySet()){
            boolean show=false;
            if(enabled){App a=find(e.getValue());if(a!=null){if(a.folderKey!=null){for(String k:folders.members(a.folderKey)){App child=find(k);if(child!=null&&child.component!=null&&LauncherNotifications.has(child.component.getPackageName())){show=true;break;}}}else show=LauncherNotifications.has(a.component.getPackageName());}}
            int visibility=show?View.VISIBLE:View.GONE;if(e.getKey().getVisibility()!=visibility)e.getKey().setVisibility(visibility);
        }
        if(drawer&&results!=null&&drawerAdapter!=null){
            drawerAdapter.badges=enabled;
            for(int i=0;i<results.getChildCount();i++){View child=results.getChildAt(i);if(child instanceof DrawerRow)((DrawerRow)child).updateBadges(enabled);}
        }
        if(music!=null)music.refresh();
        if(music!=null||enabled)perf.record("media/badge refresh",started);
    }
    private void createFolder(){
        EditText input=new EditText(this);input.setHint("e.g. Music");input.setSingleLine(true);
        new AlertDialog.Builder(this).setTitle("New folder").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Next",(d,w)->{
            String name=input.getText().toString().trim();if(name.isEmpty())return;
            chooseFolderMembers(null,name);
        }).show();
    }
    private void chooseFolderMembers(String key,String name){
        String[] names=new String[apps.size()];boolean[] selected=new boolean[apps.size()];List<String> existing=key==null?Collections.emptyList():folders.members(key);
        for(int i=0;i<apps.size();i++){names[i]=apps.get(i).label;selected[i]=existing.contains(apps.get(i).key());}
        new AlertDialog.Builder(this).setTitle(name+" · apps").setMultiChoiceItems(names,selected,(d,i,checked)->selected[i]=checked).setNegativeButton("Cancel",null).setPositiveButton("Save",(d,w)->{
            ArrayList<String> members=new ArrayList<>();for(int i=0;i<selected.length;i++)if(selected[i])members.add(apps.get(i).key());
            if(members.isEmpty()){Toast.makeText(this,"Choose at least one app.",Toast.LENGTH_SHORT).show();return;}
            String id=folders.save(key,name,members);
            // Keep dock and existing shortcuts intact; folders are additional shortcuts.
            if(!favorites.contains(id))favorites.add(id);
            saveFavorites();refreshScreen();
        }).show();
    }
    private void refreshScreen(){if(quickSearch!=null){catalogRenderPending=true;quickSearch.refresh();return;}if(settings)showSettings();else if(drawer&&search!=null)renderResults(search.getText().toString());else showHome();}
    private void manageFolders(){
        List<String> ids=folders.keys();if(ids.isEmpty()){createFolder();return;}
        String[] names=new String[ids.size()];for(int i=0;i<names.length;i++)names[i]=folders.name(ids.get(i));
        new AlertDialog.Builder(this).setTitle("Manage folders").setItems(names,(d,i)->folderOptions(ids.get(i))).setNeutralButton("New folder",(d,w)->createFolder()).show();
    }
    private void folderOptions(String id){
        new AlertDialog.Builder(this).setTitle(folders.name(id)).setItems(new String[]{"Open folder","Edit apps","Rename","Move to dock","Move earlier","Move later","Delete folder"},(d,i)->{
            if(i==0){openFolder(id);return;}if(i==1){chooseFolderMembers(id,folders.name(id));return;}
            if(i==2){EditText input=new EditText(this);input.setSingleLine(true);input.setText(folders.name(id));new AlertDialog.Builder(this).setTitle("Rename folder").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Save",(dd,w)->{String name=input.getText().toString().trim();if(!name.isEmpty()){folders.save(id,name,folders.members(id));refreshScreen();}}).show();return;}
            if(i==6){folders.remove(id);favorites.remove(id);}else{int old=favorites.indexOf(id);if(old<0)return;int pos=i==3?0:i==4?Math.max(0,old-1):Math.min(favorites.size()-1,old+1);favorites.remove(old);favorites.add(pos,id);}
            saveFavorites();refreshScreen();
        }).show();
    }
    private void openFolder(String id){
        ArrayList<App> members=new ArrayList<>();for(String k:folders.members(id)){App a=find(k);if(a!=null&&a.component!=null)members.add(a);}
        ScrollView scroll=new ScrollView(this);LinearLayout grid=vertical();grid.setPadding(dp(12),dp(8),dp(12),dp(8));scroll.addView(grid);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(folders.name(id)).setView(scroll).setNeutralButton("Edit",(d,w)->folderOptions(id)).setNegativeButton("Close",null).create();
        if(members.isEmpty())grid.addView(text("No available apps. Edit folder to add more.",14,CREAM,false));
        for(int n=0;n<members.size();n+=3){LinearLayout row=horizontal();row.setGravity(Gravity.TOP);for(int j=0;j<3;j++){
            if(n+j>=members.size()){row.addView(new View(this),new LinearLayout.LayoutParams(0,1,1));continue;}
            App app=members.get(n+j);LinearLayout tile=vertical();tile.setGravity(Gravity.CENTER);tile.setPadding(dp(4),dp(6),dp(4),dp(6));
            ImageView image=new ImageView(this);image.setImageDrawable(themedIcon(app));image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setPadding(dp(5),dp(5),dp(5),dp(5));image.setBackground(MikanTheme.tile(this));tile.addView(image,new LinearLayout.LayoutParams(dp(48),dp(48)));
            TextView label=text(app.label,12,CREAM,false);label.setGravity(Gravity.CENTER);label.setMaxLines(2);tile.addView(label);tile.setContentDescription(app.label);
            tile.setOnClickListener(v->{dialog.dismiss();launch(app);});tile.setOnLongClickListener(v->{new AlertDialog.Builder(this).setTitle(app.label).setItems(new String[]{"Remove from folder","Pin separately","Customize icon"},(d,i)->{
                if(i==0){ArrayList<String> keys=new ArrayList<>(folders.members(id));keys.remove(app.key());folders.save(id,folders.name(id),keys);dialog.dismiss();refreshScreen();openFolder(id);}
                else if(i==1){if(!favorites.contains(app.key())){favorites.add(app.key());saveFavorites();}dialog.dismiss();refreshScreen();}
                else{dialog.dismiss();iconOptions(app);}
            }).show();return true;});row.addView(tile,new LinearLayout.LayoutParams(0,-2,1));
        }grid.addView(row);}
        dialog.show();
    }
    private void addToFolder(App app){
        List<String> ids=folders.keys();if(ids.isEmpty()){createFolder();return;}
        String[] names=new String[ids.size()];for(int i=0;i<names.length;i++)names[i]=folders.name(ids.get(i));
        new AlertDialog.Builder(this).setTitle("Add "+app.label+" to folder").setItems(names,(d,i)->{String id=ids.get(i);ArrayList<String> members=new ArrayList<>(folders.members(id));if(!members.contains(app.key()))members.add(app.key());folders.save(id,folders.name(id),members);refreshScreen();}).show();
    }
    private void chooseHome(){
        try{
            if(Build.VERSION.SDK_INT>=29){RoleManager role=getSystemService(RoleManager.class);if(role!=null&&role.isRoleAvailable(RoleManager.ROLE_HOME)&&!role.isRoleHeld(RoleManager.ROLE_HOME)){startActivityForResult(role.createRequestRoleIntent(RoleManager.ROLE_HOME),1);return;}}
            startActivity(new Intent(Settings.ACTION_HOME_SETTINGS));
        }catch(Exception e){new AlertDialog.Builder(this).setMessage("Open Android Settings → Apps → Default apps → Home app.").setPositiveButton("OK",null).show();}
    }
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        if(driveVisible||quickSearch!=null||editingHome||editingMixed||drawer||settings)return super.dispatchTouchEvent(event);
        int action=event.getActionMasked();
        if(entranceVisible){
            if(action==MotionEvent.ACTION_DOWN){touchX=event.getX();touchY=event.getY();entranceSwipe=false;
                entranceSwipeBlocked=touchInside(entranceScroll,event.getRawX(),event.getRawY())&&entranceScroll.canScrollVertically(1);}
            if(action==MotionEvent.ACTION_POINTER_DOWN){entranceSwipeBlocked=true;}
            float dx=event.getX()-touchX,dy=event.getY()-touchY;
            if(action==MotionEvent.ACTION_MOVE&&!entranceSwipeBlocked&&!entranceSwipe&&HomePageRules.entranceUp(dx,dy,dp(20))){entranceSwipe=true;cancelPageTouch(event);}
            if(entranceSwipe){
                if(action==MotionEvent.ACTION_UP){boolean enter=!entranceSwipeBlocked&&HomePageRules.entranceUp(dx,dy,dp(70));entranceSwipe=false;if(enter)enterRooms();}
                else if(action==MotionEvent.ACTION_CANCEL)entranceSwipe=false;
                return true;
            }
            return super.dispatchTouchEvent(event);
        }
        if(action==MotionEvent.ACTION_DOWN){
            pageMotion.finish();resetPageGesture();touchX=event.getX();touchY=event.getY();
            pageStartInViewport=touchInside(homeViewport,event.getRawX(),event.getRawY())&&(!artworkHomeActive||event.getY()<root.getHeight()-dp(150));
            if(homeScroll!=null){
                pageStartCanScrollUp=homeScroll.canScrollVertically(-1);pageStartCanScrollDown=homeScroll.canScrollVertically(1);
                WidgetBody inner=WidgetBody.at(homeScroll,event.getRawX(),event.getRawY());
                pageStartWidgetScroll=(inner!=null&&inner.hasOverflow())||(tasks!=null&&tasks.ownsVerticalTouch(event.getRawX(),event.getRawY()));
            }
            if(artworkHomeActive&&homeScroll==null){WidgetBody inner=WidgetBody.at(root,event.getRawX(),event.getRawY());pageStartWidgetScroll=inner!=null&&inner.hasOverflow();}
            seekGesture=(music!=null&&music.isSeekTouch(event.getRawX(),event.getRawY()))||nativeWidgets.isTouch(event.getRawX(),event.getRawY())||(tasks!=null&&tasks.isFolderStripTouch(event.getRawX(),event.getRawY()));
        }
        if(action==MotionEvent.ACTION_POINTER_DOWN){
            boolean wasDragging=pageDragging;pageDragging=false;pageGestureBlocked=true;
            if(wasDragging){seekGesture=true;if(motionContent!=null)pageMotion.snapBack(motionContent);return true;}
        }
        float dx=event.getX()-touchX,dy=event.getY()-touchY;
        int slop=android.view.ViewConfiguration.get(this).getScaledTouchSlop();
        if(action==MotionEvent.ACTION_MOVE&&!seekGesture&&!pageGestureBlocked&&(homeScroll!=null||artworkHomeActive)){
            if(!pageDragging){
                if(spatialPages()){
                    int axis=HomePageMap.axis(dx,dy,slop);
                    if(axis==1&&pageCount()>1){pageDragAxis=1;pageDragging=true;cancelPageTouch(event);}
                    else if(axis==2){
                        int target=pageNeighbor(0,dy<0?1:-1);
                        if(target>=0&&HomePageMap.verticalAllowed(dy,pageStartInViewport,pageStartCanScrollUp,pageStartCanScrollDown,pageStartWidgetScroll)){pageDragAxis=2;pageDragging=true;cancelPageTouch(event);}
                        else pageGestureBlocked=true;
                    }else if(Math.abs(dy)>slop*2&&Math.abs(dy)>=Math.abs(dx))pageGestureBlocked=true;
                }else if(Math.abs(dy)>slop&&Math.abs(dy)>=Math.abs(dx))pageGestureBlocked=true;
                else if(pageCount()>1&&HomePageRules.horizontal(dx,dy,slop)){pageDragAxis=1;pageDragging=true;cancelPageTouch(event);}
            }
            if(pageDragging){
                if(motionContent!=null&&motionViewport!=null&&android.animation.ValueAnimator.areAnimatorsEnabled()){
                    boolean vertical=pageDragAxis==2;float delta=vertical?dy:dx;int step=delta<0?1:-1;
                    boolean available=pageNeighbor(vertical?0:step,vertical?step:0)>=0;
                    float offset=HomePageRules.dragOffset(delta,vertical?motionViewport.getHeight():motionViewport.getWidth(),available);
                    HomePageMotion.drag(motionContent,offset,vertical,prefs.getBoolean("cubeHomeMotion",true));
                }
                return true;
            }
        }
        if(pageDragging&&(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL)){
            pageDragging=false;pageGestureBlocked=false;
            boolean vertical=pageDragAxis==2;
            int size=homeViewport==null?0:vertical?homeViewport.getHeight():homeViewport.getWidth();
            int direction=HomePageRules.targetDirection(vertical?dy:dx,size,dp(48));
            int target=direction==0?-1:pageNeighbor(vertical?0:direction,vertical?direction:0);
            if(action==MotionEvent.ACTION_UP&&target>=0)goToPage(target,vertical?0:direction,vertical?direction:0);
            else if(motionContent!=null)pageMotion.snapBack(motionContent);
            pageDragAxis=0;
            return true;
        }
        if(action==MotionEvent.ACTION_UP&&!seekGesture&&!pageStartWidgetScroll&&(!spatialPages()||!pageStartInViewport)&&root!=null&&touchY>root.getHeight()-dp(180)&&touchY-event.getY()>dp(70)&&Math.abs(dx)<dp(90)){
            cancelPageTouch(event);showDrawer();return true;
        }
        if(action==MotionEvent.ACTION_CANCEL)resetPageGesture();
        return super.dispatchTouchEvent(event);
    }
}

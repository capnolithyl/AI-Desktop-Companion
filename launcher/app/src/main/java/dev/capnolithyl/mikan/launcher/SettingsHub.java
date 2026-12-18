package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

/** Settings navigation and reusable themed presentation; preferences stay in HomeActivity. */
final class SettingsHub {
    private static final int PEACH=0xffffbf88,CREAM=0xffffe9d5,MUTED=0xffe1bda9;
    enum Section {
        HUB("Settings","Make Mikan OS your own",MikanMark.GEAR),
        APPEARANCE("Appearance","App icons and visual style",MikanMark.PALETTE),
        ROOMS("Rooms & wallpaper","Artwork, room management and display style",MikanMark.PALETTE),
        ROOM_ADVANCED("Layout compatibility","Advanced artwork renderer options",MikanMark.GEAR),
        WALLPAPERS("Wallpaper","Choose or import your wallpaper",MikanMark.PALETTE),
        LOCK_DREAM("Lockscreen & Dream Mode","Lock screen artwork and charging dreams",MikanMark.SHIELD),
        INTEGRATIONS("Integrations","Connected services and accounts",MikanMark.CAT),
        LOCK("Lockscreen","Separate Android lockscreen wallpaper",MikanMark.SHIELD),
        DREAM("Dream Mode","Charging screensaver and time-aware artwork",MikanMark.SPARK),
        HOME("Home, dock & drawer","Grid, dock, pages and folders",MikanMark.GRID),
        WIDGETS("Widgets & dashboards","Placement and dashboard layout",MikanMark.WIDGET),
        WEATHER("Weather & calendar","Forecasts and upcoming events",MikanMark.WEATHER),
        MIKAN("Mikan","Character artwork and web connection",MikanMark.CAT),
        ACCESS("Permissions & privacy","Notifications, media and calendar",MikanMark.SHIELD),
        SYSTEM("System & updates","Default launcher and software updates",MikanMark.DOWNLOAD),
        HOME_PAGES("Pages & navigation","Page map, transitions and home editor",MikanMark.GRID),
        HOME_GRID("Grid & dock","Grid density, icons, dock and spacing",MikanMark.GRID),
        HOME_SHORTCUTS("Apps & folders","Favorites, custom icons and folders",MikanMark.GRID),
        DRIVE("Mikan Drive","Android Auto and parked preview",MikanMark.SPARK),
        W_CLOCK("Clock","Clock app shortcut",MikanMark.WIDGET),
        W_MIKAN("Mikan card","Character settings",MikanMark.CAT),
        W_MUSIC("Music","Player shortcut",MikanMark.WIDGET),
        W_WEATHER("Weather","City, units and shortcut",MikanMark.WEATHER),
        W_AGENDA("Upcoming events","Calendar permissions and privacy",MikanMark.WIDGET),
        W_DEVICE("Device information","Home page placement",MikanMark.WIDGET),
        W_TASKS("Tasks & reminders","Pagination and local tasks",MikanMark.WIDGET),
        W_BRIEFING("Mikan daily briefing","Notification summary",MikanMark.WIDGET),
        W_CONTACTS("Quick contacts","Favorite contacts",MikanMark.WIDGET),
        W_FEAST("Heroes' Feast","Cookbook connection and remarks",MikanMark.WIDGET),
        W_CINEMA("Mikan Cinema","Jellyfin and remarks",MikanMark.WIDGET),
        W_BEHOLDER("Beholder stats","NAS connection and remarks",MikanMark.WIDGET),
        W_CHATGPT("ChatGPT","Workspace pins and alerts",MikanMark.WIDGET),
        W_RUNAGALDR("Runagaldr","Editorial archive and inbox",MikanMark.WIDGET),
        W_WORK("Work reminders","Schedule and Paylocity",MikanMark.WIDGET),
        W_ANDROID("Android widgets","Add or manage installed app widgets",MikanMark.WIDGET),
        W_LAYOUT("Widget arrangement","Pairing, stacking and section order",MikanMark.GRID),
        MIKAN_ART("Character artwork","Portrait, cutout and expressions",MikanMark.CAT),
        MIKAN_REMARKS("Messages & reactions","Dynamic remarks, holidays and hints",MikanMark.CAT),
        MIKAN_CONNECTION("Companion connection","Pocket Mikan, web address and NAS health",MikanMark.CAT);
        final String title,description;final int icon;
        Section parent(){
            if(this==ROOM_ADVANCED||this==WALLPAPERS)return ROOMS;
            if(this==LOCK||this==DREAM)return LOCK_DREAM;
            if(this==WEATHER)return WIDGETS;
            if(name().startsWith("W_"))return WIDGETS;
            if(name().startsWith("HOME_")||this==DRIVE)return HOME;
            if(name().startsWith("MIKAN_"))return MIKAN;
            return HUB;
        }
        Section(String title,String description,int icon){this.title=title;this.description=description;this.icon=icon;}
    }
    private final Activity activity;
    private final java.util.Map<Integer,android.graphics.Bitmap> textures=new java.util.HashMap<>();
    private ScrollView lastScroll;
    private Section lastSection;
    SettingsHub(Activity activity){this.activity=activity;}
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout column(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private LinearLayout line(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.HORIZONTAL);l.setGravity(Gravity.CENTER_VERTICAL);return l;}
    private TextView text(String s,int size,int color,boolean medium){TextView t=new TextView(activity);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setIncludeFontPadding(false);t.setTypeface(Typeface.create(medium?"serif":"sans-serif",medium?Typeface.BOLD:Typeface.NORMAL));return t;}
    private void gap(LinearLayout l,int n){l.addView(new View(activity),new LinearLayout.LayoutParams(1,dp(n)));}
    private GradientDrawable shape(int color,int radius,int stroke){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(stroke!=0)d.setStroke(dp(1),stroke);return d;}
    private int artIcon(int kind){
        switch(kind){
            case MikanMark.CAT:return R.drawable.settings_icon_cat;
            case MikanMark.PAW:return R.drawable.settings_icon_paw;
            case MikanMark.SPARK:return R.drawable.settings_icon_spark;
            case MikanMark.SEARCH:return R.drawable.settings_icon_search;
            case MikanMark.CALENDAR:return R.drawable.settings_icon_clipboard;
            case MikanMark.GEAR:return R.drawable.settings_icon_gear;
            case MikanMark.PALETTE:return R.drawable.settings_icon_palette;
            case MikanMark.GRID:return R.drawable.settings_icon_grid;
            case MikanMark.WIDGET:return R.drawable.settings_icon_layers;
            case MikanMark.WEATHER:return R.drawable.settings_icon_moon;
            case MikanMark.SHIELD:return R.drawable.settings_icon_shield;
            case MikanMark.DOWNLOAD:return R.drawable.settings_icon_download;
            default:return R.drawable.settings_icon_gear;
        }
    }
    private int sectionIcon(Section section){
        switch(section){
            case ROOMS:case WALLPAPERS:return R.drawable.settings_icon_image;
            case LOCK:case LOCK_DREAM:return R.drawable.settings_icon_lock;
            case DREAM:return R.drawable.settings_icon_moon;
            case INTEGRATIONS:case MIKAN_CONNECTION:return R.drawable.settings_icon_connection;
            case HOME_PAGES:return R.drawable.settings_icon_house;
            case HOME_GRID:return R.drawable.settings_icon_dock;
            case W_FEAST:return R.drawable.settings_icon_kitchen;
            case W_CINEMA:return R.drawable.settings_icon_cinema;
            case W_CHATGPT:return R.drawable.settings_icon_spark;
            case W_RUNAGALDR:return R.drawable.settings_icon_rune;
            case W_TASKS:case W_WORK:case W_BRIEFING:return R.drawable.settings_icon_clipboard;
            default:return artIcon(section.icon);
        }
    }
    private ImageView artwork(int resource){
        ImageView i=new ImageView(activity);i.setImageResource(resource);i.setScaleType(ImageView.ScaleType.FIT_CENTER);i.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);return i;
    }
    private ImageView icon(int kind){return artwork(artIcon(kind));}
    private Drawable surface(int id,int horizontal,int vertical){
        android.graphics.Bitmap bitmap=textures.get(id);
        if(bitmap==null){bitmap=android.graphics.BitmapFactory.decodeResource(activity.getResources(),id);if(bitmap!=null)textures.put(id,bitmap);}
        if(bitmap==null)return shape(0xff38251e,18,0xff98633c);
        return new SettingsSurface(bitmap,dp(horizontal),dp(vertical));
    }
    private static final class SettingsSurface extends Drawable{
        private final android.graphics.Bitmap bitmap;
        private final int edgeX,edgeY;
        private final android.graphics.Paint paint=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG|android.graphics.Paint.FILTER_BITMAP_FLAG);
        SettingsSurface(android.graphics.Bitmap bitmap,int edgeX,int edgeY){this.bitmap=bitmap;this.edgeX=edgeX;this.edgeY=edgeY;}
        @Override public void draw(android.graphics.Canvas c){
            android.graphics.Rect b=getBounds();if(b.isEmpty())return;
            int w=bitmap.getWidth(),h=bitmap.getHeight(),sx=Math.min(w/3,h/2),sy=Math.max(1,h/3);
            int dx=Math.min(edgeX,b.width()/3),dy=Math.min(edgeY,b.height()/3);
            int[] x={0,sx,w-sx,w},y={0,sy,h-sy,h},xx={b.left,b.left+dx,b.right-dx,b.right},yy={b.top,b.top+dy,b.bottom-dy,b.bottom};
            for(int j=0;j<3;j++)for(int i=0;i<3;i++)c.drawBitmap(bitmap,new android.graphics.Rect(x[i],y[j],x[i+1],y[j+1]),new android.graphics.Rect(xx[i],yy[j],xx[i+1],yy[j+1]),paint);
        }
        @Override public void setAlpha(int a){paint.setAlpha(a);invalidateSelf();}
        @Override public void setColorFilter(android.graphics.ColorFilter f){paint.setColorFilter(f);invalidateSelf();}
        @Override public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
    }
    private void clickable(View view,Runnable action){view.setForeground(MikanTheme.ripple(activity,18));view.setFocusable(true);view.setOnClickListener(v->action.run());}
    private void addCard(LinearLayout body,View card){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.bottomMargin=dp(8);body.addView(card,lp);}
    private LinearLayout card(){LinearLayout l=line();l.setMinimumHeight(dp(58));l.setPadding(dp(14),dp(12),dp(14),dp(12));l.setBackground(surface(R.drawable.settings_panel,18,16));return l;}
    private LinearLayout copy(String title,String subtitle){LinearLayout l=column();l.addView(text(title,16,CREAM,true));if(!subtitle.isEmpty()){gap(l,4);l.addView(text(subtitle,12,MUTED,false));}return l;}
    LinearLayout render(LinearLayout page,Section section,Section parent,Runnable back,Consumer<Section> navigate){
        final int oldY=lastSection==section&&lastScroll!=null?lastScroll.getScrollY():0;
        LinearLayout header=line();header.setPadding(0,dp(3),0,dp(8));
        ImageView backButton=artwork(R.drawable.settings_icon_back);backButton.setPadding(dp(12),dp(12),dp(12),dp(12));backButton.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);backButton.setContentDescription(section==Section.HUB?"Back to home":"Back to "+parent.title);backButton.setBackground(surface(R.drawable.settings_icon_tile,14,14));clickable(backButton,back);header.addView(backButton,new LinearLayout.LayoutParams(dp(46),dp(46)));
        LinearLayout title=copy(section.title,section==Section.HUB?"MIKAN OS  ♡":parent.title);LinearLayout.LayoutParams tp=new LinearLayout.LayoutParams(0,-2,1);tp.leftMargin=dp(12);header.addView(title,tp);
        header.addView(artwork(sectionIcon(section)),new LinearLayout.LayoutParams(dp(26),dp(26)));page.addView(header);gap(page,8);
        ScrollView scroll=new ScrollView(activity);scroll.setFillViewport(false);scroll.setClipToPadding(false);
        LinearLayout body=column();body.setPadding(0,dp(4),0,dp(16));scroll.addView(body,new ScrollView.LayoutParams(-1,-2));page.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));lastSection=section;lastScroll=scroll;if(oldY>0)scroll.post(()->scroll.scrollTo(0,oldY));
        if(section==Section.HUB){
            // Measure the text column first, then paint the banner behind the entire row.
            // Weighted columns reserve the illustrated right side without a second layout pass.
            LinearLayout hero=line();
            hero.setBackgroundResource(R.drawable.settings_banner);
            Drawable heroBackground=hero.getBackground();
            if(heroBackground instanceof android.graphics.drawable.BitmapDrawable){
                ((android.graphics.drawable.BitmapDrawable)heroBackground).setGravity(Gravity.FILL);
            }
            hero.setPadding(0,0,0,0);
            hero.setMinimumHeight(dp(116));
            LinearLayout content=column();content.setGravity(Gravity.CENTER_VERTICAL);
            content.setPadding(dp(16),dp(14),dp(4),dp(14));
            ImageView paw=icon(MikanMark.PAW);content.addView(paw,new LinearLayout.LayoutParams(dp(26),dp(26)));
            gap(content,4);content.addView(text("Your cozy little corner",17,CREAM,true));
            gap(content,3);content.addView(text("Make Mikan OS your own.",12,MUTED,false));
            hero.addView(content,new LinearLayout.LayoutParams(0,-2,61f));
            View illustrationSpace=new View(activity);illustrationSpace.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            hero.addView(illustrationSpace,new LinearLayout.LayoutParams(0,1,39f));
            addCard(body,hero);
            hubGroup(body,"CUSTOMIZATION",new Section[]{Section.APPEARANCE,Section.ROOMS,Section.LOCK_DREAM},navigate);
            hubGroup(body,"LAUNCHER",new Section[]{Section.HOME,Section.WIDGETS,Section.INTEGRATIONS},navigate);
            hubGroup(body,"SYSTEM",new Section[]{Section.MIKAN,Section.ACCESS,Section.SYSTEM},navigate);
            ImageView divider=artwork(R.drawable.settings_divider);body.addView(divider,new LinearLayout.LayoutParams(-1,dp(18)));
            gap(body,8);TextView version=text("Mikan Launcher  ·  v"+version(),12,MUTED,false);version.setGravity(Gravity.CENTER);body.addView(version);
        }else note(body,section.description);
        return body;
    }
    private String version(){try{return activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionName;}catch(Exception e){return "unknown";}}
    private void hubGroup(LinearLayout body,String title,Section[] sections,Consumer<Section> navigate){
        heading(body,title);LinearLayout panel=column();panel.setBackground(surface(R.drawable.settings_panel,18,16));panel.setPadding(dp(5),dp(5),dp(5),dp(5));
        for(int i=0;i<sections.length;i++){Section dest=sections[i];if(i>0){View line=new View(activity);line.setBackgroundColor(0x557e563d);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(1));lp.setMargins(dp(12),0,dp(12),0);panel.addView(line,lp);}panel.addView(menuRow(dest,()->navigate.accept(dest),false));}addCard(body,panel);
    }
    void menu(LinearLayout body,Section section,Runnable action){addCard(body,menuRow(section,action,true));}
    private LinearLayout menuRow(Section section,Runnable action,boolean standalone){
        LinearLayout r=card();if(!standalone)r.setBackground(null);ImageView mark=artwork(sectionIcon(section));mark.setPadding(dp(8),dp(8),dp(8),dp(8));mark.setBackground(surface(R.drawable.settings_icon_tile,12,12));r.addView(mark,new LinearLayout.LayoutParams(dp(46),dp(46)));
        LinearLayout c=copy(section.title,section.description);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.leftMargin=dp(12);r.addView(c,p);
        ImageView arrow=artwork(R.drawable.settings_icon_forward);r.addView(arrow,new LinearLayout.LayoutParams(dp(16),dp(20)));clickable(r,action);return r;
    }
    void heading(LinearLayout body,String title){
        gap(body,12);LinearLayout ribbon=line();ribbon.setBackground(surface(R.drawable.settings_ribbon,20,12));ribbon.setPadding(dp(16),dp(7),dp(24),dp(7));
        TextView t=text(title,13,CREAM,true);t.setLetterSpacing(.05f);ribbon.addView(t);body.addView(ribbon,new LinearLayout.LayoutParams(-2,-2));gap(body,8);
    }
    void room(LinearLayout body,String title,String subtitle,int art,Runnable action){
        LinearLayout r=card();if(art!=0){ImageView pic=artwork(art);pic.setScaleType(ImageView.ScaleType.CENTER_CROP);pic.setBackground(shape(0xff38251e,8,0));pic.setClipToOutline(true);r.addView(pic,new LinearLayout.LayoutParams(dp(92),dp(44)));}
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.leftMargin=dp(art==0?0:10);r.addView(copy(title,subtitle),p);
        r.addView(artwork(R.drawable.settings_icon_forward),new LinearLayout.LayoutParams(dp(16),dp(20)));clickable(r,action);addCard(body,r);
    }
    void resetScroll(){lastSection=null;lastScroll=null;}

    void note(LinearLayout body,String value){TextView t=text(value,12,MUTED,false);t.setPadding(dp(4),dp(4),dp(4),dp(10));body.addView(t);}
    void row(LinearLayout body,String title,String subtitle,Runnable action){
        LinearLayout r=card();r.addView(copy(title,subtitle),new LinearLayout.LayoutParams(0,-2,1));r.addView(artwork(R.drawable.settings_icon_forward),new LinearLayout.LayoutParams(dp(16),dp(20)));clickable(r,action);addCard(body,r);
    }
    void toggle(LinearLayout body,String title,String subtitle,boolean checked,Consumer<Boolean> changed){
        LinearLayout r=card();r.addView(copy(title,subtitle),new LinearLayout.LayoutParams(0,-2,1));Switch sw=new Switch(activity);sw.setChecked(checked);sw.setContentDescription(title);
        int[][] states={{android.R.attr.state_checked},{}};
        sw.setThumbTintList(new ColorStateList(states,new int[]{PEACH,0xffb29b8b}));
        sw.setTrackTintList(new ColorStateList(states,new int[]{0xffa66c42,0xff67504a}));
        r.addView(sw);sw.setOnCheckedChangeListener((button,on)->changed.accept(on));clickable(r,()->sw.setChecked(!sw.isChecked()));addCard(body,r);
    }
    void choice(LinearLayout body,String title,String[] options,int selected,IntConsumer changed){
        LinearLayout panel=column();panel.setPadding(dp(12),dp(12),dp(12),dp(12));panel.setBackground(surface(R.drawable.settings_panel,18,16));panel.addView(text(title,15,CREAM,true));gap(panel,9);
        LinearLayout choices=line();choices.setBackground(shape(0xff2f2221,13,0));choices.setPadding(dp(3),dp(3),dp(3),dp(3));panel.addView(choices);
        for(int i=0;i<options.length;i++){final int n=i;TextView t=text(options[i],13,i==selected?0xff3a271e:CREAM,true);t.setGravity(Gravity.CENTER);t.setPadding(dp(4),dp(12),dp(4),dp(12));if(i==selected){t.setTextColor(CREAM);t.setBackground(surface(R.drawable.settings_button,12,12));}t.setSelected(i==selected);clickable(t,()->changed.accept(n));choices.addView(t,new LinearLayout.LayoutParams(0,-2,1));}
        addCard(body,panel);
    }
    void wallpapers(LinearLayout body,String selected,Drawable reading,Drawable study,Consumer<String> changed){
        heading(body,"WALLPAPER");LinearLayout row=line();row.setGravity(Gravity.TOP);
        wallpaper(row,"Reading nook","reading-nook.webp",reading,selected,changed);
        View spacer=new View(activity);row.addView(spacer,new LinearLayout.LayoutParams(dp(10),1));
        wallpaper(row,"Study nook","study-nook.webp",study,selected,changed);
        addCard(body,row);
    }
    private void wallpaper(LinearLayout row,String label,String name,Drawable image,String selected,Consumer<String> changed){
        boolean active=name.equals(selected);LinearLayout panel=column();panel.setBackground(shape(0xff45312b,18,active?PEACH:0x777e563d));panel.setPadding(dp(5),dp(5),dp(5),dp(9));
        ImageView pic=new ImageView(activity);pic.setImageDrawable(image);pic.setScaleType(ImageView.ScaleType.CENTER_CROP);pic.setBackground(shape(0xff2a2022,13,0));pic.setClipToOutline(true);panel.addView(pic,new LinearLayout.LayoutParams(-1,dp(156)));gap(panel,8);
        TextView t=text(label,13,CREAM,true);t.setGravity(Gravity.CENTER);panel.addView(t);gap(panel,4);TextView status=text(active?"Selected":"Tap to apply",11,active?PEACH:MUTED,false);status.setGravity(Gravity.CENTER);panel.addView(status);
        panel.setContentDescription(label+(active?", selected":""));panel.setSelected(active);clickable(panel,()->changed.accept(name));row.addView(panel,new LinearLayout.LayoutParams(0,-2,1));
    }
    void artPreview(LinearLayout body,Drawable artwork,String description){
        LinearLayout r=card();ImageView i=new ImageView(activity);i.setImageDrawable(artwork);i.setScaleType(ImageView.ScaleType.FIT_CENTER);i.setBackground(shape(0xff50332b,14,0));i.setClipToOutline(true);r.addView(i,new LinearLayout.LayoutParams(dp(86),dp(86)));
        LinearLayout c=copy(description,"Stored locally · works offline");LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.leftMargin=dp(14);r.addView(c,p);addCard(body,r);
    }
}

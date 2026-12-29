package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import java.util.Collections;
import java.util.List;

/** Quick local app search with explicit browser handoff for Google queries. */
final class QuickSearchDialog<T> extends Dialog {
    static final int LIMIT=5;
    private static final int CREAM=0xffffe9d5, PEACH=0xffffbf88, MUTED=0xffe1bda9;
    enum Filter { ALL, APPS, GOOGLE }
    interface Source<T> {
        List<T> matches(String query);
        String label(T item);
        Drawable icon(T item);
        void launch(T item);
        void searchGoogle(String query);
        void timing(String name,long start);
    }
    private final Activity activity;
    private final Source<T> source;
    private final EditText field;
    private final LinearLayout panel,results;
    private final ScrollView scroll;
    private final TextView heading;
    private final TextView[] filterButtons=new TextView[Filter.values().length];
    private Filter filter;
    private List<T> matches=Collections.emptyList();
    private boolean launching,closing;

    QuickSearchDialog(Activity activity,Source<T> source,Filter initialFilter){
        super(activity);this.activity=activity;this.source=source;this.filter=initialFilter;
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        setCancelable(true);setCanceledOnTouchOutside(true);
        panel=new LinearLayout(activity);panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(12),dp(12),dp(12),dp(12));panel.setBackground(MikanTheme.panel(activity,25));
        LinearLayout title=new LinearLayout(activity);title.setGravity(Gravity.CENTER_VERTICAL);
        heading=text("Quick access",12,MUTED,true);
        title.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        TextView close=text("×",23,PEACH,false);close.setGravity(Gravity.CENTER);close.setContentDescription("Close search");close.setBackground(MikanTheme.ripple(activity,16));close.setOnClickListener(v->close());
        title.addView(close,new LinearLayout.LayoutParams(dp(48),dp(40)));panel.addView(title);
        LinearLayout filters=new LinearLayout(activity);filters.setGravity(Gravity.CENTER_VERTICAL);
        String[] labels={"All","Apps","Google"};
        for(Filter option:Filter.values()){
            TextView choice=text(labels[option.ordinal()],14,CREAM,true);
            choice.setGravity(Gravity.CENTER);choice.setMinHeight(dp(44));choice.setFocusable(true);
            choice.setOnClickListener(v->{if(filter!=option){filter=option;refresh();}});
            filterButtons[option.ordinal()]=choice;
            LinearLayout.LayoutParams fp=new LinearLayout.LayoutParams(0,-2,1);fp.setMargins(dp(2),0,dp(2),dp(5));filters.addView(choice,fp);
        }
        panel.addView(filters);
        scroll=new ScrollView(activity);scroll.setFillViewport(false);scroll.setVerticalScrollBarEnabled(false);
        results=new LinearLayout(activity);results.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(results,new ScrollView.LayoutParams(-1,-2));
        // Wrap content, but allow the result area to shrink first if keyboard,
        // landscape or large font leaves limited height. The input stays visible.
        panel.addView(scroll,new LinearLayout.LayoutParams(-1,-2,1));
        field=new EditText(activity){
            @Override public boolean onKeyPreIme(int keyCode,KeyEvent event){
                if(keyCode==KeyEvent.KEYCODE_BACK){
                    if(event.getAction()==KeyEvent.ACTION_UP&&!event.isCanceled())QuickSearchDialog.this.close();
                    return true;
                }
                return super.onKeyPreIme(keyCode,event);
            }
        };
        field.setSingleLine(true);field.setTextSize(16);field.setTextColor(CREAM);field.setHintTextColor(MUTED);
        field.setHint("Search apps or Google…");field.setContentDescription("Search apps or Google");
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setImeOptions(EditorInfo.IME_ACTION_GO|EditorInfo.IME_FLAG_NO_EXTRACT_UI|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        field.setPadding(dp(16),dp(10),dp(16),dp(10));field.setSelectAllOnFocus(false);
        GradientDrawable background=new GradientDrawable();background.setColor(0xff241a1d);background.setCornerRadius(dp(19));background.setStroke(dp(1),0xff926244);field.setBackground(background);
        LinearLayout.LayoutParams fp=new LinearLayout.LayoutParams(-1,-2);fp.topMargin=dp(8);field.setMinHeight(dp(52));panel.addView(field,fp);
        field.addTextChangedListener(new TextWatcher(){
            @Override public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            @Override public void onTextChanged(CharSequence s,int start,int before,int count){refresh();}
            @Override public void afterTextChanged(Editable s){}
        });
        field.setOnEditorActionListener((v,id,event)->{
            boolean enter=event!=null&&(event.getKeyCode()==KeyEvent.KEYCODE_ENTER||event.getKeyCode()==KeyEvent.KEYCODE_NUMPAD_ENTER);
            if(enter){if(event.getAction()==KeyEvent.ACTION_DOWN&&event.getRepeatCount()==0)launchFirst();return true;}
            if(id==EditorInfo.IME_ACTION_GO||id==EditorInfo.IME_ACTION_DONE||id==EditorInfo.IME_ACTION_SEARCH){launchFirst();return true;}
            return false;
        });
        // Keep the rounded panel clear of the screen edges and IME.
        // The outer window still resizes with the keyboard; the weighted result
        // viewport gives up height before the query field.
        FrameLayout inset=new FrameLayout(activity);
        inset.setPadding(dp(12),dp(6),dp(12),dp(8));
        inset.setOnClickListener(v->close());
        panel.setClickable(true);
        inset.addView(panel,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        setContentView(inset);
    }

    void open(long started){
        Window window=getWindow();
        if(window!=null){
            window.setBackgroundDrawable(new ColorDrawable(android.graphics.Color.TRANSPARENT));
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);window.setDimAmount(.42f);
            window.clearFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM);
            window.setGravity(Gravity.BOTTOM);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE|WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        }
        refresh();field.requestFocus();show();
        if(window!=null)window.setLayout(-1,-2);
        panel.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                ViewTreeObserver observer=panel.getViewTreeObserver();if(observer.isAlive())observer.removeOnPreDrawListener(this);
                if(isShowing()&&!closing)source.timing("quick search open to pre-draw",started);
                return true;
            }
        });
        field.post(()->{
            if(!isShowing()||closing)return;
            field.requestFocus();
            InputMethodManager ime=activity.getSystemService(InputMethodManager.class);
            if(ime!=null)ime.showSoftInput(field,InputMethodManager.SHOW_IMPLICIT);
        });
    }
    void refresh(){
        if(closing)return;
        long started=SystemClock.elapsedRealtime();String query=field.getText().toString();
        String trimmed=query.trim();
        boolean showApps=filter!=Filter.GOOGLE,showGoogle=filter!=Filter.APPS;
        matches=showApps?source.matches(query):Collections.emptyList();results.removeAllViews();
        for(Filter option:Filter.values()){
            TextView choice=filterButtons[option.ordinal()];boolean selected=filter==option;
            GradientDrawable bg=new GradientDrawable();bg.setColor(selected?0xff654433:0xff241a1d);bg.setCornerRadius(dp(12));if(selected)bg.setStroke(dp(1),PEACH);
            choice.setBackground(bg);choice.setTextColor(selected?CREAM:MUTED);choice.setSelected(selected);
        }
        heading.setText(filter==Filter.GOOGLE?"Google search":trimmed.isEmpty()?"Recent & pinned":filter==Filter.ALL?"Search results":"Matching apps");
        String hint=filter==Filter.GOOGLE?"Search Google…":filter==Filter.APPS?"Find an app…":"Search apps or Google…";
        field.setHint(hint);field.setContentDescription(hint);
        if(showApps&&matches.isEmpty()){
            TextView empty=text(query.trim().isEmpty()?"Type an app name to get started.":"No matching apps.",13,MUTED,false);
            empty.setPadding(dp(8),dp(12),dp(8),dp(12));results.addView(empty);
        }else if(showApps){
            for(int i=0;i<matches.size();i++){
                final T item=matches.get(i);LinearLayout row=new LinearLayout(activity);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(8),dp(5),dp(8),dp(5));row.setMinimumHeight(dp(48));
                if(i==0){GradientDrawable selected=new GradientDrawable();selected.setColor(0x885d4034);selected.setCornerRadius(dp(14));row.setBackground(selected);}
                row.setForeground(MikanTheme.ripple(activity,14));row.setFocusable(true);
                ImageView icon=new ImageView(activity);icon.setImageDrawable(source.icon(item));icon.setScaleType(ImageView.ScaleType.FIT_CENTER);icon.setPadding(dp(4),dp(4),dp(4),dp(4));icon.setBackground(MikanTheme.tile(activity));icon.setClipToOutline(true);
                row.addView(icon,new LinearLayout.LayoutParams(dp(36),dp(36)));
                TextView name=text(source.label(item),15,CREAM,i==0);name.setMaxLines(2);name.setEllipsize(TextUtils.TruncateAt.END);name.setPadding(dp(10),0,dp(6),0);row.addView(name,new LinearLayout.LayoutParams(0,-2,1));
                TextView arrow=text(i==0?"↵":"↗",15,PEACH,false);row.addView(arrow);
                row.setContentDescription("Open "+source.label(item));row.setOnClickListener(v->launch(item));results.addView(row,new LinearLayout.LayoutParams(-1,-2));
            }
        }
        if(showGoogle){
            if(!trimmed.isEmpty()){
                LinearLayout row=new LinearLayout(activity);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(dp(8),dp(6),dp(8),dp(6));row.setMinimumHeight(dp(56));
                row.setFocusable(true);row.setForeground(MikanTheme.ripple(activity,14));
                if(matches.isEmpty()){GradientDrawable selected=new GradientDrawable();selected.setColor(0x885d4034);selected.setCornerRadius(dp(14));row.setBackground(selected);}
                ImageView icon=new ImageView(activity);icon.setImageDrawable(new MikanMark(MikanMark.GLOBE,PEACH));icon.setPadding(dp(5),dp(5),dp(5),dp(5));row.addView(icon,new LinearLayout.LayoutParams(dp(36),dp(36)));
                LinearLayout copy=new LinearLayout(activity);copy.setOrientation(LinearLayout.VERTICAL);copy.setPadding(dp(10),0,dp(6),0);
                TextView label=text("Search Google for "+trimmed,15,CREAM,true);label.setMaxLines(2);label.setEllipsize(TextUtils.TruncateAt.END);copy.addView(label);
                TextView detail=text("Open results in your browser",12,MUTED,false);copy.addView(detail);row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
                row.addView(text(matches.isEmpty()?"↵":"↗",15,PEACH,false));row.setContentDescription("Search Google for "+trimmed+" in your browser");row.setOnClickListener(v->launchGoogle(trimmed));results.addView(row,new LinearLayout.LayoutParams(-1,-2));
            }else if(!showApps){
                TextView empty=text("Type a query to search Google in your browser.",13,MUTED,false);empty.setPadding(dp(8),dp(12),dp(8),dp(12));results.addView(empty);
            }
        }
        scroll.scrollTo(0,0);source.timing("quick search rank/render",started);
    }
    private void launchFirst(){
        if(filter!=Filter.GOOGLE&&!matches.isEmpty())launch(matches.get(0));
        else if(filter!=Filter.APPS)launchGoogle(field.getText().toString().trim());
    }
    private void launchGoogle(String query){
        if(closing||launching||!isShowing()||filter==Filter.APPS||query.isEmpty())return;
        launching=true;source.searchGoogle(query);if(isShowing()&&!closing){launching=false;refresh();}
    }
    private void launch(T item){if(closing||launching||!isShowing())return;launching=true;source.launch(item);if(isShowing()&&!closing){launching=false;refresh();}}
    void close(){
        if(closing)return;closing=true;
        InputMethodManager ime=activity.getSystemService(InputMethodManager.class);
        if(ime!=null&&field.getWindowToken()!=null)ime.hideSoftInputFromWindow(field.getWindowToken(),0);
        dismiss();
    }
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private TextView text(String value,int size,int color,boolean bold){
        TextView v=new TextView(activity);v.setText(value);v.setTextSize(size);v.setTextColor(color);v.setIncludeFontPadding(false);if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;
    }
}

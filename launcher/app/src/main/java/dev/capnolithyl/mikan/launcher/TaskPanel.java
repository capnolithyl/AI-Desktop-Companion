package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.view.ContextThemeWrapper;
import android.view.Window;
import android.view.HapticFeedbackConstants;
import android.text.Editable;
import android.text.TextWatcher;
import android.content.Context;
import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import android.text.InputFilter;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.*;

/** Local project manager and compact Home preview. No background service or network access. */
final class TaskPanel {
    private static final int CREAM=0xffffe9d5,PEACH=0xffffbf88,MUTED=0xffe1bda9,URGENT=0xffff9c86;
    private static final String[] PRIORITIES={"P0 · Urgent","P1 · High","P2 · Normal","P3 · Later"};
    private final Activity activity;
    private final Context ui;
    private final SharedPreferences prefs;
    private final LocalTasks model;
    private Runnable onChanged=()->{};
    private LinearLayout card,managerBody;
    private Dialog manager;
    private ScrollView managerScroll;
    private HorizontalScrollView folderStrip;
    private EditText searchInput;
    private LinearLayout filterBar;
    private int taskPage;
    private String stripFolder="";
    private LocalDate renderedDate;
    private String folder="",homeFolder="",query="";
    private boolean allFolders,artworkCard,stylingCard;
    private int filter;
    TaskPanel(Activity activity,SharedPreferences prefs){
        this.activity=activity;this.ui=new ContextThemeWrapper(activity,R.style.MikanTaskDialog);this.prefs=prefs;model=LocalTasks.parse(prefs.getString("localTasksV1",""));
        if(model.seedMikan())prefs.edit().putString("localTasksV1",model.encode()).apply();
        homeFolder=prefs.getString("taskHomeFolder","");if(!model.hasFolder(homeFolder))homeFolder="";
    }
    void setOnChanged(Runnable callback){onChanged=callback;}
    BriefingRules.TaskSummary summary(LocalDate today){return BriefingRules.tasks(model.ordered(),today);}
    void detach(){card=null;folderStrip=null;renderedDate=null;artworkCard=false;stylingCard=false;}
    boolean isFolderStripTouch(float x,float y){
        return WidgetBody.hit(folderStrip,x,y);
    }
    boolean ownsVerticalTouch(float x,float y){
        WidgetBody body=WidgetBody.bodyOf(card);
        return body!=null&&body.hasOverflow()&&WidgetBody.hit(body,x,y);
    }
    boolean paginated(){return prefs.getBoolean("taskWidgetPagination",false);}
    void setPaginated(boolean enabled){
        prefs.edit().putBoolean("taskWidgetPagination",enabled).apply();
        taskPage=0;WidgetBody.reset(card);renderCard();
    }
    private void widgetOptions(View anchor){
        PopupMenu menu=new PopupMenu(ui,anchor);
        menu.getMenu().add("Manage projects and tasks").setOnMenuItemClickListener(item->{manage();return true;});
        menu.getMenu().add(paginated()?"Use scrolling":"Use pagination").setOnMenuItemClickListener(item->{setPaginated(!paginated());return true;});
        menu.show();
    }
    void refreshDate(){if(card!=null&&!LocalDate.now().equals(renderedDate))renderCard();}
    View view(){artworkCard=false;card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));card.setBackground(MikanTheme.panel(activity,20));renderCard();return card;}
    View artworkView(){artworkCard=true;card=vertical();card.setPadding(dp(2),0,dp(2),0);renderCard();return card;}
    private int cardSize(int normal,int compact){return stylingCard?compact:normal;}
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout v=new LinearLayout(ui);v.setOrientation(LinearLayout.VERTICAL);return v;}
    private LinearLayout horizontal(){LinearLayout v=new LinearLayout(ui);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    private TextView text(String label,int size,int color,boolean bold){
        TextView v=new TextView(ui);v.setText(label);v.setTextSize(size);v.setTextColor(color);v.setIncludeFontPadding(false);
        if(stylingCard)v.setTypeface(Typeface.create("serif",bold?Typeface.BOLD:Typeface.NORMAL));else if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;
    }
    private TextView action(String label,String description,Runnable run){
        TextView v=text(label,14,PEACH,true);v.setGravity(Gravity.CENTER);v.setPadding(dp(cardSize(8,3)),dp(cardSize(6,2)),dp(cardSize(8,3)),dp(cardSize(6,2)));v.setMinHeight(dp(cardSize(44,32)));
        v.setBackground(stylingCard?coloredSurface(0x554e2b19,0x669d683b,7):MikanTheme.ripple(activity,12));v.setContentDescription(description);v.setFocusable(true);v.setOnClickListener(w->run.run());return v;
    }
    private GradientDrawable surface(int color,int border,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));if(border!=0)d.setStroke(dp(1),border);return d;}
    private RippleDrawable coloredSurface(int color,int border,int radius){return new RippleDrawable(ColorStateList.valueOf(0x33ffbf88),surface(color,border,radius),null);}
    private TextView chip(String label,String description,boolean selected,Runnable run){
        TextView v=action(label,description,run);v.setTextSize(stylingCard?11:12);v.setBackground(stylingCard?coloredSurface(selected?0xb8884c24:0x805b351e,selected?0xffe5ab70:0x998e5d32,8):coloredSurface(selected?0xff805037:0xff39282a,selected?0xffdc9c6a:0x887e563d,12));return v;
    }
    private void space(LinearLayout parent,int amount){parent.addView(new View(ui),new LinearLayout.LayoutParams(1,dp(amount)));}
    private void half(LinearLayout parent,View view){parent.addView(view,new LinearLayout.LayoutParams(0,-2,1));}
    private String dateLabel(LocalDate date){return date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM));}
    private String dueLabel(LocalTasks.Task task,LocalDate today){
        if(task.due==null)return "";
        int urgency=LocalTasks.urgency(task,today);
        return urgency==2?"Overdue · "+dateLabel(task.due):urgency==1?"Due today":"Due "+dateLabel(task.due);
    }
    private void changed(){prefs.edit().putString("localTasksV1",model.encode()).putString("taskHomeFolder",homeFolder).apply();renderCard();renderManager();onChanged.run();}
    private void browseHome(String next){
        if(!model.hasFolder(next))return;
        WidgetBody.reset(card);homeFolder=next;taskPage=0;prefs.edit().putString("taskHomeFolder",homeFolder).apply();renderCard();
    }
    private void renderCard(){
        if(card==null)return;
        stylingCard=artworkCard;
        try{
        int scrollY=WidgetBody.position(card);
        int oldScroll=folderStrip!=null&&stripFolder.equals(homeFolder)?folderStrip.getScrollX():0;
        folderStrip=null;stripFolder=homeFolder;
        renderedDate=LocalDate.now();card.removeAllViews();
        LinearLayout header=horizontal();
        if(!homeFolder.isEmpty())header.addView(action("‹","Parent folder",()->browseHome(LocalTasks.parent(homeFolder))),new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,32))));
        LinearLayout heading=vertical();
        TextView title=text(homeFolder.isEmpty()?(artworkCard?"Workshop ♡":"Projects ♡"):LocalTasks.leaf(homeFolder),cardSize(17,14),CREAM,true);title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);heading.addView(title);
        int pending=model.pendingIn(homeFolder);
        TextView path=text(homeFolder.isEmpty()?pending+" open across projects":(artworkCard?pending+" open":homeFolder.replace("/"," › ")+" · "+pending+" open"),cardSize(11,9),MUTED,false);
        path.setMaxLines(1);path.setEllipsize(TextUtils.TruncateAt.END);heading.addView(path);
        heading.setMinimumHeight(dp(cardSize(44,32)));heading.setGravity(Gravity.CENTER_VERTICAL);
        if(!homeFolder.isEmpty()){heading.setFocusable(true);heading.setContentDescription("Go to all project folders");heading.setOnClickListener(v->browseHome(""));}
        header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        header.addView(action("+","New task in this folder",()->edit(null,homeFolder)),new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,32))));
        TextView options=action("⋯","Task widget options",()->{});
        options.setOnClickListener(v->widgetOptions(v));
        header.addView(options,new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,32))));card.addView(header);
        List<String> children=model.children(homeFolder);
        if(!children.isEmpty()){
            space(card,3);
            folderStrip=new HorizontalScrollView(ui);folderStrip.setHorizontalScrollBarEnabled(false);folderStrip.setFillViewport(false);
            LinearLayout strip=horizontal();
            for(String child:children){
                LinearLayout tile=vertical();tile.setGravity(Gravity.CENTER_VERTICAL);tile.setPadding(dp(cardSize(12,6)),dp(cardSize(6,3)),dp(cardSize(12,6)),dp(cardSize(6,3)));tile.setMinimumHeight(dp(cardSize(54,39)));tile.setBackground(artworkCard?coloredSurface(0x805b351e,0xffa87954,8):coloredSurface(0xff50352c,0xffa87954,14));
                TextView name=text("📁  "+LocalTasks.leaf(child)+"  ›",cardSize(13,11),CREAM,true);name.setSingleLine(true);name.setMaxWidth(dp(cardSize(180,115)));name.setEllipsize(TextUtils.TruncateAt.END);tile.addView(name);
                tile.addView(text(model.pendingIn(child)+" open",cardSize(11,9),PEACH,false));
                tile.setFocusable(true);tile.setContentDescription("Open "+LocalTasks.leaf(child)+", "+model.pendingIn(child)+" open tasks");tile.setOnClickListener(v->{v.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);browseHome(child);});
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);lp.rightMargin=dp(cardSize(6,3));strip.addView(tile,lp);
            }
            folderStrip.addView(strip,new HorizontalScrollView.LayoutParams(-2,-2));card.addView(folderStrip,new LinearLayout.LayoutParams(-1,-2));
            HorizontalScrollView scroll=folderStrip;if(oldScroll>0)scroll.post(()->scroll.scrollTo(oldScroll,0));
            space(card,4);
        }
        List<LocalTasks.Task> direct=model.directOpen(homeFolder);
        boolean paged=paginated();int per=children.isEmpty()?3:2;
        int pages=LocalTasks.pageCount(direct.size(),per);
        taskPage=paged?LocalTasks.clampPage(taskPage,pages):0;
        if(!direct.isEmpty()){
            int from=paged?taskPage*per:0,end=paged?Math.min(direct.size(),from+per):direct.size();
            for(int i=from;i<end;i++)card.addView(row(direct.get(i),false));
        }else{
            TextView empty=text(children.isEmpty()?"All caught up ♡":"Pick a folder to see its tasks ♡",cardSize(13,11),MUTED,false);
            empty.setPadding(dp(5),dp(cardSize(12,6)),dp(5),dp(cardSize(12,6)));card.addView(empty);
        }
        LinearLayout footer=horizontal();
        if(paged&&pages>1){
            TextView prev=action("‹","Previous tasks",()->{WidgetBody.reset(card);taskPage--;renderCard();});prev.setEnabled(taskPage>0);prev.setAlpha(taskPage>0?1f:.35f);footer.addView(prev,new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,32))));
            footer.addView(text((taskPage+1)+"/"+pages,12,MUTED,true));
            TextView next=action("›","Next tasks",()->{WidgetBody.reset(card);taskPage++;renderCard();});next.setEnabled(taskPage+1<pages);next.setAlpha(taskPage+1<pages?1f:.35f);footer.addView(next,new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,32))));
        }
        half(footer,chip(artworkCard?"Manage projects":"Manage", "Manage projects and tasks",false,this::manage));card.addView(footer);
        WidgetBody.wrap(card,1,1,scrollY,false);
        }finally{stylingCard=false;}
    }
    private View row(LocalTasks.Task task,boolean full){
        LinearLayout row=horizontal();row.setPadding(0,dp(cardSize(3,1)),dp(2),dp(cardSize(3,1)));
        row.setBackground(stylingCard?surface(0x224b2c19,0x336e462c,5):surface(full?0xff302226:0x55302226,0x447e563d,13));
        LinearLayout.LayoutParams rowParams=new LinearLayout.LayoutParams(-1,-2);rowParams.bottomMargin=dp(cardSize(4,2));row.setLayoutParams(rowParams);
        CheckBox check=new CheckBox(ui);check.setChecked(task.done);
        check.setButtonTintList(android.content.res.ColorStateList.valueOf(PEACH));
        check.setContentDescription((task.done?"Reopen ":"Complete ")+task.title);
        row.addView(check,new LinearLayout.LayoutParams(dp(cardSize(44,30)),dp(cardSize(44,36))));
        check.setOnCheckedChangeListener((button,value)->{LocalTasks.Task current=model.get(task.id);if(current!=null&&current.done!=value){button.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);model.toggle(task.id);changed();}});
        LinearLayout copy=vertical();copy.setPadding(dp(2),dp(cardSize(4,2)),dp(2),dp(cardSize(4,2)));
        TextView title=text(task.title,cardSize(14,12),task.done?MUTED:CREAM,false);
        if(!full){title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);}
        if(task.done)title.setPaintFlags(title.getPaintFlags()|Paint.STRIKE_THRU_TEXT_FLAG);
        copy.addView(title);
        String due=dueLabel(task,LocalDate.now());
        LinearLayout meta=horizontal();meta.setPadding(0,dp(3),0,0);
        int color=task.priority==0?URGENT:task.priority==1?PEACH:task.priority==2?CREAM:0xffc8b1cf;
        int fill=task.priority==0?0xff613336:task.priority==1?0xff624229:task.priority==2?0xff514139:0xff443449;
        TextView priority=text(full?PRIORITIES[task.priority]:"P"+task.priority,10,color,true);priority.setPadding(dp(6),dp(3),dp(6),dp(3));priority.setBackground(surface(fill,0,9));meta.addView(priority);
        String detail=due.isEmpty()?(full&&(allFolders||!query.isEmpty())&&!task.folder.isEmpty()?LocalTasks.leaf(task.folder):""):due;
        if(!detail.isEmpty()){TextView sub=text(detail,11,LocalTasks.urgency(task,LocalDate.now())>0?URGENT:MUTED,false);sub.setMaxLines(1);sub.setEllipsize(TextUtils.TruncateAt.END);sub.setPadding(dp(6),0,0,0);meta.addView(sub,new LinearLayout.LayoutParams(0,-2,1));}
        copy.addView(meta);
        if(full&&!task.note.isEmpty()){TextView note=text(task.note,12,MUTED,false);note.setMaxLines(2);note.setEllipsize(TextUtils.TruncateAt.END);copy.addView(note);}
        copy.setMinimumHeight(dp(cardSize(44,36)));copy.setGravity(Gravity.CENTER_VERTICAL);copy.setFocusable(true);copy.setContentDescription("Edit "+task.title);
        copy.setOnClickListener(v->edit(task.id,task.folder));copy.setOnLongClickListener(v->{edit(task.id,task.folder);return true;});
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        if(!task.link.isEmpty())row.addView(action("↗","Open link for "+task.title,()->openLink(task.link)),new LinearLayout.LayoutParams(dp(cardSize(44,28)),dp(cardSize(44,36))));
        return row;
    }
    private void openLink(String url){
        if(!LocalTasks.validLink(url)||url.isEmpty())return;
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    private void switchFolder(String value){
        folder=value;allFolders=false;query="";
        if(searchInput!=null&&!searchInput.getText().toString().isEmpty())searchInput.setText("");
        renderManager();if(managerScroll!=null)managerScroll.scrollTo(0,0);
    }
    private void renderFilters(){
        if(filterBar==null)return;filterBar.removeAllViews();
        String[] labels={"Open","All","Done","Urgent","Today"};
        for(int i=0;i<labels.length;i++){final int f=i;TextView v=chip(labels[i],"Filter "+labels[i],filter==i,()->{filter=f;renderFilters();renderManager();if(managerScroll!=null)managerScroll.scrollTo(0,0);});v.setPadding(dp(3),dp(5),dp(3),dp(5));LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-2,1);p.rightMargin=dp(i==labels.length-1?0:4);filterBar.addView(v,p);}
    }
    void manage(){
        if(manager!=null&&manager.isShowing())return;
        folder=homeFolder;allFolders=false;filter=0;query="";
        LinearLayout panel=vertical();panel.setPadding(dp(16),dp(10),dp(16),dp(14));
        GradientDrawable background=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xff50342d,0xff2c2025,0xff21191e});
        background.setCornerRadii(new float[]{dp(28),dp(28),dp(28),dp(28),0,0,0,0});background.setStroke(dp(1),0xff8c644d);panel.setBackground(background);
        View handle=new View(ui);handle.setBackground(surface(0xffa87964,0,4));LinearLayout.LayoutParams hp=new LinearLayout.LayoutParams(dp(38),dp(4));hp.gravity=Gravity.CENTER_HORIZONTAL;panel.addView(handle,hp);
        LinearLayout header=horizontal();LinearLayout heading=vertical();heading.addView(text("Projects & tasks ✦",21,CREAM,true));heading.addView(text("Little steps, big adventures ♡",12,MUTED,false));header.addView(heading,new LinearLayout.LayoutParams(0,-2,1));header.addView(action("×","Close project manager",()->{if(manager!=null)manager.dismiss();}),new LinearLayout.LayoutParams(dp(44),dp(44)));panel.addView(header);
        searchInput=new EditText(ui);searchInput.setSingleLine(true);searchInput.setTextSize(14);searchInput.setTextColor(CREAM);searchInput.setHintTextColor(MUTED);searchInput.setHint("⌕  Find a task in any project");searchInput.setPadding(dp(14),dp(10),dp(14),dp(10));searchInput.setBackground(surface(0xff251c20,0x997e563d,16));panel.addView(searchInput,new LinearLayout.LayoutParams(-1,dp(48)));
        searchInput.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int start,int count,int after){}public void onTextChanged(CharSequence s,int start,int before,int count){query=s.toString().trim().toLowerCase(Locale.ROOT);renderManager();if(managerScroll!=null)managerScroll.scrollTo(0,0);}public void afterTextChanged(Editable e){}});
        space(panel,8);filterBar=horizontal();panel.addView(filterBar);renderFilters();space(panel,6);
        managerScroll=new ScrollView(ui){
            @Override protected void onMeasure(int w,int h){int max=(int)(activity.getResources().getDisplayMetrics().heightPixels*.50f);int mode=View.MeasureSpec.getMode(h);int size=mode==View.MeasureSpec.UNSPECIFIED?max:Math.min(max,View.MeasureSpec.getSize(h));super.onMeasure(w,View.MeasureSpec.makeMeasureSpec(size,View.MeasureSpec.AT_MOST));}
        };
        managerScroll.setFillViewport(false);managerBody=vertical();managerScroll.addView(managerBody);panel.addView(managerScroll,new LinearLayout.LayoutParams(-1,-2));
        space(panel,8);LinearLayout controls=horizontal();TextView add=chip("+ Task","Add task",true,()->edit(null,allFolders?"":folder));TextView addFolder=chip("+ Folder","Create folder",false,()->{if(allFolders||!query.isEmpty())switchFolder("");folderDialog(false);});LinearLayout.LayoutParams left=new LinearLayout.LayoutParams(0,-2,1);left.rightMargin=dp(8);controls.addView(add,left);half(controls,addFolder);panel.addView(controls);
        manager=new Dialog(ui);manager.requestWindowFeature(Window.FEATURE_NO_TITLE);manager.setContentView(panel);
        manager.setOnDismissListener(d->{manager=null;managerBody=null;managerScroll=null;searchInput=null;filterBar=null;});
        renderManager();panel.setFocusableInTouchMode(true);panel.requestFocus();manager.show();
        Window window=manager.getWindow();if(window!=null){window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));window.setLayout(-1,-2);window.setGravity(Gravity.BOTTOM);window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);window.setDimAmount(.45f);window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);}
    }
    private Spinner spinner(String[] labels,int selection){
        Spinner spinner=new Spinner(ui);
        ArrayAdapter<String> adapter=new ArrayAdapter<>(ui,android.R.layout.simple_spinner_item,labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);spinner.setAdapter(adapter);spinner.setSelection(selection);return spinner;
    }
    private void renderManager(){
        if(managerBody==null)return;
        managerBody.removeAllViews();
        boolean searching=!query.isEmpty(),global=allFolders||searching;
        LinearLayout nav=horizontal();
        if(!folder.isEmpty()||global)nav.addView(action("‹","Back to parent folder",()->switchFolder(global?"":LocalTasks.parent(folder))),new LinearLayout.LayoutParams(dp(44),dp(44)));
        TextView heading=text(searching?"Search results":allFolders?"All projects":folder.isEmpty()?"Projects · Inbox":folder.replace("/"," › "),16,CREAM,true);
        heading.setPadding(dp(4),dp(8),dp(4),dp(8));nav.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        if(!global&&!folder.isEmpty())nav.addView(action("⋯","Folder options",this::folderOptions));
        managerBody.addView(nav);
        if(!searching){
            LinearLayout quick=horizontal();
            half(quick,chip(allFolders?"Browse folders":"All tasks","Toggle all tasks",allFolders,()->{if(allFolders)switchFolder("");else{allFolders=true;renderManager();}}));
            spaceHorizontal(quick,6);
            half(quick,chip(homeFolder.equals(allFolders?"":folder)?"✓ On Home":"Show on Home","Set Home task folder",homeFolder.equals(allFolders?"":folder),()->{homeFolder=allFolders?"":folder;taskPage=0;changed();}));
            managerBody.addView(quick);space(managerBody,8);
        }
        List<String> children=global?Collections.emptyList():model.children(folder);
        for(String child:children){
            LinearLayout item=horizontal();item.setPadding(dp(12),dp(6),dp(10),dp(6));item.setBackground(coloredSurface(0xff50352c,0xffa87954,16));
            LinearLayout name=vertical();name.addView(text("📁  "+LocalTasks.leaf(child),15,CREAM,true));int open=model.pendingIn(child),total=0;for(LocalTasks.Task t:model.ordered())if(LocalTasks.in(t.folder,child))total++;
            name.addView(text((total-open)+" of "+total+" done",11,MUTED,false));item.addView(name,new LinearLayout.LayoutParams(0,-2,1));
            TextView count=text(open+" open  ›",12,PEACH,true);count.setPadding(dp(8),dp(6),dp(8),dp(6));count.setBackground(surface(0xff35262a,0,12));item.addView(count);
            item.setMinimumHeight(dp(52));item.setFocusable(true);item.setContentDescription(LocalTasks.leaf(child)+", "+open+" open tasks");item.setOnClickListener(v->switchFolder(child));
            LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(6);managerBody.addView(item,p);
        }
        int shown=0;LocalDate today=LocalDate.now();
        for(LocalTasks.Task task:model.ordered()){
            if(!global&&!task.folder.equals(folder))continue;
            if(filter==0&&task.done||filter==2&&!task.done||filter==3&&(task.done||task.priority!=0)||filter==4&&(task.done||LocalTasks.urgency(task,today)==0))continue;
            if(searching&&!(task.title+" "+task.note+" "+task.folder).toLowerCase(Locale.ROOT).contains(query))continue;
            managerBody.addView(row(task,true));shown++;
        }
        String status=shown>0?shown+(shown==1?" task shown":" tasks shown"):!children.isEmpty()?"Choose a folder to see more ♡":filter==0&&!searching?"All caught up ♡":"No matching tasks";
        TextView count=text(status,12,MUTED,false);count.setPadding(dp(4),dp(6),dp(4),dp(6));managerBody.addView(count);
    }
    private void spaceHorizontal(LinearLayout parent,int amount){parent.addView(new View(ui),new LinearLayout.LayoutParams(dp(amount),1));}
    private void folderOptions(){
        AlertDialog options=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle(LocalTasks.leaf(folder)).setItems(new String[]{"Rename folder","Delete empty folder","Cancel"},(d,which)->{
            if(which==0)folderDialog(true);
            if(which==1){String old=folder;if(!model.removeFolder(old)){Toast.makeText(activity,"Move or delete the folder's tasks and subfolders first.",Toast.LENGTH_LONG).show();return;}folder=LocalTasks.parent(old);if(homeFolder.equals(old)){homeFolder=LocalTasks.parent(old);taskPage=0;}changed();}
        }).show();styleAlert(options);
    }
    private void folderDialog(boolean rename){
        String current=folder;
        EditText input=new EditText(ui);input.setSingleLine(true);input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(48)});input.setHint("Folder name");if(rename)input.setText(LocalTasks.leaf(current));
        AlertDialog dialog=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle(rename?"Rename folder":"New folder").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String name=input.getText().toString().trim(),base=rename?LocalTasks.parent(current):current,next=base.isEmpty()?name:base+"/"+name;
            if(name.isEmpty()||name.contains("/")||(!rename&&model.hasFolder(next))||!(rename?model.renameFolder(current,name):model.addFolder(next))){input.setError("Use a unique folder name, up to 48 characters.");return;}
            if(rename&&LocalTasks.in(homeFolder,current))homeFolder=next+homeFolder.substring(current.length());
            folder=next;allFolders=false;query="";if(searchInput!=null)searchInput.setText("");taskPage=0;changed();dialog.dismiss();
        }));dialog.show();styleAlert(dialog);
    }
    private void edit(String id,String initialFolder){
        LocalTasks.Task existing=id==null?null:model.get(id);
        if(id!=null&&existing==null)return;
        if(existing==null&&model.size()>=LocalTasks.LIMIT){Toast.makeText(activity,"Task list full. Delete an old task first.",Toast.LENGTH_LONG).show();return;}
        LinearLayout panel=vertical();panel.setPadding(dp(20),dp(8),dp(20),dp(4));
        EditText title=new EditText(ui);title.setHint("What needs doing?");title.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        title.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.TITLE_LIMIT)});title.setText(existing==null?"":existing.title);title.setSelection(title.length());panel.addView(title);
        ArrayList<String> paths=new ArrayList<>();paths.add("");paths.addAll(model.folders());
        ArrayList<String> labels=new ArrayList<>();for(String p:paths)labels.add(p.isEmpty()?"Inbox":p.replace("/"," › "));
        panel.addView(text("Project folder",12,MUTED,true));Spinner project=spinner(labels.toArray(new String[0]),Math.max(0,paths.indexOf(existing==null?initialFolder:existing.folder)));panel.addView(project);
        panel.addView(text("Priority",12,MUTED,true));Spinner priority=spinner(PRIORITIES,existing==null?LocalTasks.NORMAL:existing.priority);panel.addView(priority);
        EditText link=new EditText(ui);link.setHint("Link (optional)");link.setSingleLine(true);link.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);link.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.LINK_LIMIT)});link.setText(existing==null?"":existing.link);panel.addView(link);
        EditText notes=new EditText(ui);notes.setHint("Notes (optional)");notes.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);notes.setMaxLines(3);notes.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.NOTE_LIMIT)});notes.setText(existing==null?"":existing.note);panel.addView(notes);
        final LocalDate[] due={existing==null?null:existing.due};
        TextView pick=action(due[0]==null?"Set due date":dateLabel(due[0]),"Choose due date",()->{});
        pick.setOnClickListener(v->{LocalDate date=due[0]==null?LocalDate.now():due[0];new DatePickerDialog(ui,(picker,y,m,d)->{due[0]=LocalDate.of(y,m+1,d);pick.setText(dateLabel(due[0]));},date.getYear(),date.getMonthValue()-1,date.getDayOfMonth()).show();});
        LinearLayout dates=horizontal();half(dates,pick);half(dates,action("Clear date","Remove due date",()->{due[0]=null;pick.setText("Set due date");}));panel.addView(dates);
        panel.addView(text("Dates are local. No alarm notifications.",12,MUTED,false));
        ScrollView scroll=new ScrollView(ui);scroll.addView(panel);
        AlertDialog.Builder builder=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle(existing==null?"New task":"Edit task").setView(scroll).setNegativeButton("Cancel",null).setPositiveButton("Save",null);
        if(existing!=null)builder.setNeutralButton("Delete",(d,w)->confirmDelete(id));
        AlertDialog dialog=builder.create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            if(!LocalTasks.validLink(link.getText().toString().trim())){link.setError("Use an HTTP or HTTPS web address.");return;}
            if(!model.put(id,title.getText().toString(),due[0],paths.get(project.getSelectedItemPosition()),priority.getSelectedItemPosition(),notes.getText().toString(),link.getText().toString())){title.setError("Enter a task title (up to 200 characters).");return;}
            changed();dialog.dismiss();
        }));
        dialog.show();styleAlert(dialog);title.requestFocus();if(dialog.getWindow()!=null)dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }
    private void styleAlert(AlertDialog dialog){
        if(dialog.getWindow()!=null)dialog.getWindow().setBackgroundDrawable(MikanTheme.panel(ui,22));
        for(int button:new int[]{AlertDialog.BUTTON_POSITIVE,AlertDialog.BUTTON_NEGATIVE,AlertDialog.BUTTON_NEUTRAL})if(dialog.getButton(button)!=null)dialog.getButton(button).setTextColor(PEACH);
    }
    private void confirmDelete(String id){
        LocalTasks.Task task=model.get(id);if(task==null)return;
        AlertDialog confirmation=new AlertDialog.Builder(activity,R.style.MikanTaskDialog).setTitle("Delete task?").setMessage(task.title).setNegativeButton("Cancel",null).setPositiveButton("Delete",(d,w)->{model.remove(id);changed();}).show();styleAlert(confirmation);
    }
}

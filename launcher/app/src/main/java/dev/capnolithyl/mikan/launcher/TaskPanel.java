package dev.capnolithyl.mikan.launcher;

import android.app.Activity;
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
    private final SharedPreferences prefs;
    private final LocalTasks model;
    private Runnable onChanged=()->{};
    private LinearLayout card,managerBody;
    private AlertDialog manager;
    private LocalDate renderedDate;
    private String folder="",homeFolder="",query="";
    private boolean allFolders;
    private int filter;
    TaskPanel(Activity activity,SharedPreferences prefs){
        this.activity=activity;this.prefs=prefs;model=LocalTasks.parse(prefs.getString("localTasksV1",""));
        if(model.seedMikan())prefs.edit().putString("localTasksV1",model.encode()).apply();
        homeFolder=prefs.getString("taskHomeFolder","");if(!model.hasFolder(homeFolder))homeFolder="";
    }
    void setOnChanged(Runnable callback){onChanged=callback;}
    BriefingRules.TaskSummary summary(LocalDate today){return BriefingRules.tasks(model.ordered(),today);}
    void detach(){card=null;renderedDate=null;}
    void refreshDate(){if(card!=null&&!LocalDate.now().equals(renderedDate))renderCard();}
    View view(){card=vertical();card.setPadding(dp(12),dp(10),dp(12),dp(10));card.setBackground(MikanTheme.panel(activity,20));renderCard();return card;}
    private int dp(float n){return Math.round(n*activity.getResources().getDisplayMetrics().density);}
    private LinearLayout vertical(){LinearLayout v=new LinearLayout(activity);v.setOrientation(LinearLayout.VERTICAL);return v;}
    private LinearLayout horizontal(){LinearLayout v=new LinearLayout(activity);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    private TextView text(String label,int size,int color,boolean bold){
        TextView v=new TextView(activity);v.setText(label);v.setTextSize(size);v.setTextColor(color);v.setIncludeFontPadding(false);
        if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;
    }
    private TextView action(String label,String description,Runnable run){
        TextView v=text(label,14,PEACH,true);v.setGravity(Gravity.CENTER);v.setPadding(dp(8),dp(6),dp(8),dp(6));v.setMinHeight(dp(44));
        v.setBackground(MikanTheme.ripple(activity,12));v.setContentDescription(description);v.setFocusable(true);v.setOnClickListener(w->run.run());return v;
    }
    private void half(LinearLayout parent,View view){parent.addView(view,new LinearLayout.LayoutParams(0,-2,1));}
    private String dateLabel(LocalDate date){return date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM));}
    private String dueLabel(LocalTasks.Task task,LocalDate today){
        if(task.due==null)return "";
        int urgency=LocalTasks.urgency(task,today);
        return urgency==2?"Overdue · "+dateLabel(task.due):urgency==1?"Due today":"Due "+dateLabel(task.due);
    }
    private void changed(){prefs.edit().putString("localTasksV1",model.encode()).putString("taskHomeFolder",homeFolder).apply();renderCard();renderManager();onChanged.run();}
    private void renderCard(){
        if(card==null)return;
        renderedDate=LocalDate.now();card.removeAllViews();
        LinearLayout header=horizontal();
        TextView title=text(homeFolder.isEmpty()?"Tasks":LocalTasks.leaf(homeFolder),15,CREAM,true);
        title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);
        header.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        header.addView(action("+","Add task",()->edit(null,homeFolder)),new LinearLayout.LayoutParams(dp(44),dp(44)));card.addView(header);
        int pending=model.pendingIn(homeFolder),shown=0;
        card.addView(text(pending==0?"All caught up ♡":pending+" open",12,MUTED,false));
        for(LocalTasks.Task task:model.ordered()){
            if(task.done||shown>=3||!LocalTasks.in(task.folder,homeFolder))continue;card.addView(row(task,false));shown++;
        }
        card.addView(new View(activity),new LinearLayout.LayoutParams(1,0,1));
        card.addView(action(pending>shown?"View all · "+pending:"Manage tasks","Manage projects and tasks",this::manage));
    }
    private View row(LocalTasks.Task task,boolean full){
        LinearLayout row=horizontal();row.setPadding(0,dp(4),0,dp(4));
        CheckBox check=new CheckBox(activity);check.setChecked(task.done);
        check.setButtonTintList(android.content.res.ColorStateList.valueOf(PEACH));
        check.setContentDescription((task.done?"Reopen ":"Complete ")+task.title);
        row.addView(check,new LinearLayout.LayoutParams(dp(44),dp(44)));
        check.setOnCheckedChangeListener((button,value)->{LocalTasks.Task current=model.get(task.id);if(current!=null&&current.done!=value){model.toggle(task.id);changed();}});
        LinearLayout copy=vertical();copy.setPadding(dp(2),dp(4),dp(2),dp(4));
        TextView title=text(task.title,14,task.done?MUTED:CREAM,false);
        if(!full){title.setMaxLines(2);title.setEllipsize(TextUtils.TruncateAt.END);}
        if(task.done)title.setPaintFlags(title.getPaintFlags()|Paint.STRIKE_THRU_TEXT_FLAG);
        copy.addView(title);
        String due=dueLabel(task,LocalDate.now());
        String meta="P"+task.priority+(task.folder.isEmpty()?"":" · "+LocalTasks.leaf(task.folder))+(due.isEmpty()?"":" · "+due);
        TextView sub=text(meta,11,task.priority==0||LocalTasks.urgency(task,LocalDate.now())>0?URGENT:task.priority==1?PEACH:MUTED,false);
        sub.setMaxLines(full?2:1);sub.setEllipsize(TextUtils.TruncateAt.END);sub.setPadding(0,dp(3),0,0);copy.addView(sub);
        if(full&&!task.note.isEmpty()){TextView note=text(task.note,12,MUTED,false);note.setMaxLines(2);note.setEllipsize(TextUtils.TruncateAt.END);copy.addView(note);}
        copy.setMinimumHeight(dp(44));copy.setGravity(Gravity.CENTER_VERTICAL);copy.setFocusable(true);copy.setContentDescription("Edit "+task.title);
        copy.setOnClickListener(v->edit(task.id,task.folder));
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        if(full&&!task.link.isEmpty())row.addView(action("↗","Open link for "+task.title,()->openLink(task.link)),new LinearLayout.LayoutParams(dp(44),dp(44)));
        return row;
    }
    private void openLink(String url){
        if(!LocalTasks.validLink(url)||url.isEmpty())return;
        try{activity.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE));}
        catch(RuntimeException e){Toast.makeText(activity,"No browser available.",Toast.LENGTH_SHORT).show();}
    }
    private void switchFolder(String value){folder=value;allFolders=false;query="";renderManager();}
    void manage(){
        if(manager!=null&&manager.isShowing())return;
        folder=homeFolder;allFolders=false;filter=0;query="";
        LinearLayout panel=vertical();panel.setPadding(dp(12),dp(6),dp(12),dp(6));
        LinearLayout controls=horizontal();
        half(controls,action("+ Task","Add task",()->edit(null,allFolders?"":folder)));
        half(controls,action("+ Folder","Create folder",()->{if(allFolders)switchFolder("");folderDialog(false);}));
        panel.addView(controls);
        LinearLayout filters=horizontal();
        Spinner status=spinner(new String[]{"Open","All statuses","Completed"},0);
        status.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            public void onItemSelected(AdapterView<?> p,View v,int pos,long id){filter=pos;renderManager();}
            public void onNothingSelected(AdapterView<?> p){}
        });
        half(filters,status);half(filters,action("Search","Search tasks",this::search));panel.addView(filters);
        ScrollView scroll=new ScrollView(activity);managerBody=vertical();scroll.addView(managerBody);
        panel.addView(scroll,new LinearLayout.LayoutParams(-1,Math.min(dp(560),(int)(activity.getResources().getDisplayMetrics().heightPixels*.51f))));
        manager=new AlertDialog.Builder(activity).setTitle("Projects & tasks").setView(panel).setPositiveButton("Done",null).create();
        manager.setOnDismissListener(d->{manager=null;managerBody=null;});
        renderManager();manager.show();
    }
    private Spinner spinner(String[] labels,int selection){
        Spinner spinner=new Spinner(activity);
        ArrayAdapter<String> adapter=new ArrayAdapter<>(activity,android.R.layout.simple_spinner_item,labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);spinner.setAdapter(adapter);spinner.setSelection(selection);return spinner;
    }
    private void search(){
        EditText input=new EditText(activity);input.setSingleLine(true);input.setHint("Search title, notes or folder");input.setText(query);
        new AlertDialog.Builder(activity).setTitle("Find tasks").setView(input).setNegativeButton("Cancel",null)
            .setNeutralButton("Clear",(d,w)->{query="";renderManager();})
            .setPositiveButton("Search",(d,w)->{query=input.getText().toString().trim().toLowerCase(Locale.ROOT);allFolders=true;renderManager();}).show();
    }
    private void renderManager(){
        if(managerBody==null)return;
        managerBody.removeAllViews();
        LinearLayout nav=horizontal();
        if(!folder.isEmpty()||allFolders)nav.addView(action("‹","Back to parent folder",()->switchFolder(allFolders?"":LocalTasks.parent(folder))));
        TextView heading=text(allFolders?"All projects":folder.isEmpty()?"Projects · Inbox":folder.replace("/"," › "),16,CREAM,true);
        heading.setPadding(dp(4),dp(8),dp(4),dp(8));nav.addView(heading,new LinearLayout.LayoutParams(0,-2,1));
        if(!allFolders&&!folder.isEmpty())nav.addView(action("⋯","Folder options",this::folderOptions));
        managerBody.addView(nav);
        LinearLayout quick=horizontal();
        half(quick,action(allFolders?"Browse folders":"All tasks","Toggle all tasks",()->{if(allFolders)switchFolder("");else{allFolders=true;query="";renderManager();}}));
        half(quick,action(homeFolder.equals(allFolders?"":folder)?"On Home":"Show on Home","Set Home task folder",()->{homeFolder=allFolders?"":folder;changed();}));
        managerBody.addView(quick);
        if(!query.isEmpty())managerBody.addView(action("Search: "+query+"  ×","Clear search",()->{query="";renderManager();}));
        if(!allFolders){
            for(String child:model.children(folder)){
                LinearLayout item=horizontal();item.setPadding(dp(8),dp(4),dp(6),dp(4));item.setBackground(MikanTheme.panel(activity,14));
                TextView label=text("📁  "+LocalTasks.leaf(child),15,CREAM,true);label.setPadding(0,dp(9),0,dp(9));item.addView(label,new LinearLayout.LayoutParams(0,-2,1));
                item.addView(text(model.pendingIn(child)+" open  ›",12,PEACH,false));
                item.setMinimumHeight(dp(44));item.setFocusable(true);item.setContentDescription(LocalTasks.leaf(child)+", "+model.pendingIn(child)+" open tasks");item.setOnClickListener(v->switchFolder(child));
                LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=dp(5);managerBody.addView(item,p);
            }
        }
        int shown=0;
        for(LocalTasks.Task task:model.ordered()){
            if((!allFolders&&!task.folder.equals(folder))||(filter==0&&task.done)||(filter==2&&!task.done))continue;
            if(!query.isEmpty()&&!(task.title+" "+task.note+" "+task.folder).toLowerCase(Locale.ROOT).contains(query))continue;
            managerBody.addView(row(task,true));shown++;
        }
        TextView count=text(shown==0?"No matching tasks ♡":shown+" tasks shown · "+model.pendingIn(allFolders?"":folder)+" open in this project",12,MUTED,false);
        count.setPadding(dp(4),dp(8),dp(4),dp(8));managerBody.addView(count);
    }
    private void folderOptions(){
        new AlertDialog.Builder(activity).setTitle(LocalTasks.leaf(folder)).setItems(new String[]{"Rename folder","Delete empty folder","Cancel"},(d,which)->{
            if(which==0)folderDialog(true);
            if(which==1){String old=folder;if(!model.removeFolder(old)){Toast.makeText(activity,"Move or delete the folder's tasks and subfolders first.",Toast.LENGTH_LONG).show();return;}folder=LocalTasks.parent(old);if(homeFolder.equals(old))homeFolder="";changed();}
        }).show();
    }
    private void folderDialog(boolean rename){
        String current=folder;
        EditText input=new EditText(activity);input.setSingleLine(true);input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(48)});input.setHint("Folder name");if(rename)input.setText(LocalTasks.leaf(current));
        AlertDialog dialog=new AlertDialog.Builder(activity).setTitle(rename?"Rename folder":"New folder").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Save",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String name=input.getText().toString().trim(),base=rename?LocalTasks.parent(current):current,next=base.isEmpty()?name:base+"/"+name;
            if(name.isEmpty()||name.contains("/")||(!rename&&model.hasFolder(next))||!(rename?model.renameFolder(current,name):model.addFolder(next))){input.setError("Use a unique folder name, up to 48 characters.");return;}
            if(rename&&LocalTasks.in(homeFolder,current))homeFolder=next+homeFolder.substring(current.length());
            folder=next;allFolders=false;query="";changed();dialog.dismiss();
        }));dialog.show();
    }
    private void edit(String id,String initialFolder){
        LocalTasks.Task existing=id==null?null:model.get(id);
        if(id!=null&&existing==null)return;
        if(existing==null&&model.size()>=LocalTasks.LIMIT){Toast.makeText(activity,"Task list full. Delete an old task first.",Toast.LENGTH_LONG).show();return;}
        LinearLayout panel=vertical();panel.setPadding(dp(20),dp(8),dp(20),dp(4));
        EditText title=new EditText(activity);title.setHint("What needs doing?");title.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        title.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.TITLE_LIMIT)});title.setText(existing==null?"":existing.title);title.setSelection(title.length());panel.addView(title);
        ArrayList<String> paths=new ArrayList<>();paths.add("");paths.addAll(model.folders());
        ArrayList<String> labels=new ArrayList<>();for(String p:paths)labels.add(p.isEmpty()?"Inbox":p.replace("/"," › "));
        panel.addView(text("Project folder",12,MUTED,true));Spinner project=spinner(labels.toArray(new String[0]),Math.max(0,paths.indexOf(existing==null?initialFolder:existing.folder)));panel.addView(project);
        panel.addView(text("Priority",12,MUTED,true));Spinner priority=spinner(PRIORITIES,existing==null?LocalTasks.NORMAL:existing.priority);panel.addView(priority);
        EditText link=new EditText(activity);link.setHint("Link (optional)");link.setSingleLine(true);link.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_URI);link.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.LINK_LIMIT)});link.setText(existing==null?"":existing.link);panel.addView(link);
        EditText notes=new EditText(activity);notes.setHint("Notes (optional)");notes.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE);notes.setMaxLines(3);notes.setFilters(new InputFilter[]{new InputFilter.LengthFilter(LocalTasks.NOTE_LIMIT)});notes.setText(existing==null?"":existing.note);panel.addView(notes);
        final LocalDate[] due={existing==null?null:existing.due};
        TextView pick=action(due[0]==null?"Set due date":dateLabel(due[0]),"Choose due date",()->{});
        pick.setOnClickListener(v->{LocalDate date=due[0]==null?LocalDate.now():due[0];new DatePickerDialog(activity,(picker,y,m,d)->{due[0]=LocalDate.of(y,m+1,d);pick.setText(dateLabel(due[0]));},date.getYear(),date.getMonthValue()-1,date.getDayOfMonth()).show();});
        LinearLayout dates=horizontal();half(dates,pick);half(dates,action("Clear date","Remove due date",()->{due[0]=null;pick.setText("Set due date");}));panel.addView(dates);
        panel.addView(text("Dates are local. No alarm notifications.",12,MUTED,false));
        ScrollView scroll=new ScrollView(activity);scroll.addView(panel);
        AlertDialog.Builder builder=new AlertDialog.Builder(activity).setTitle(existing==null?"New task":"Edit task").setView(scroll).setNegativeButton("Cancel",null).setPositiveButton("Save",null);
        if(existing!=null)builder.setNeutralButton("Delete",(d,w)->confirmDelete(id));
        AlertDialog dialog=builder.create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            if(!LocalTasks.validLink(link.getText().toString().trim())){link.setError("Use an HTTP or HTTPS web address.");return;}
            if(!model.put(id,title.getText().toString(),due[0],paths.get(project.getSelectedItemPosition()),priority.getSelectedItemPosition(),notes.getText().toString(),link.getText().toString())){title.setError("Enter a task title (up to 200 characters).");return;}
            changed();dialog.dismiss();
        }));
        dialog.show();title.requestFocus();if(dialog.getWindow()!=null)dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }
    private void confirmDelete(String id){
        LocalTasks.Task task=model.get(id);if(task==null)return;
        new AlertDialog.Builder(activity).setTitle("Delete task?").setMessage(task.title).setNegativeButton("Cancel",null).setPositiveButton("Delete",(d,w)->{model.remove(id);changed();}).show();
    }
}

package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;
import java.util.ArrayList;
import java.util.List;

/** Asymmetric room composition: clock on the left, live content on the right.
 * Not a mixed-grid layout; each control is measured to its own natural height.
 * The parent scrolls when content exceeds the screen. */
final class HouseComposition extends ViewGroup {
    private View clock,weather,remark,music;
    private final List<View> shortcuts=new ArrayList<>();
    private final List<Placement> placements=new ArrayList<>();
    private static final class Placement {
        final View view;final int x,y;
        Placement(View view,int x,int y){this.view=view;this.x=x;this.y=y;}
    }
    HouseComposition(Context c){super(c);setClipChildren(false);}
    void clock(View v){clock=v;attach(v);}
    void weather(View v){weather=v;attach(v);}
    void remark(View v){remark=v;attach(v);}
    void shortcut(View v){shortcuts.add(v);attach(v);}
    void music(View v){music=v;attach(v);}
    private void attach(View v){addView(v,new ViewGroup.LayoutParams(LayoutParams.WRAP_CONTENT,LayoutParams.WRAP_CONTENT));}
    private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private int place(View v,int x,int y,int width){
        if(v==null)return y;
        v.measure(MeasureSpec.makeMeasureSpec(Math.max(1,width),MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
        placements.add(new Placement(v,x,y));return y+v.getMeasuredHeight();
    }
    @Override protected void onMeasure(int widthSpec,int heightSpec){
        placements.clear();int w=MeasureSpec.getSize(widthSpec),gap=dp(5);
        int right=Math.round(w*.47f),rw=Math.max(1,w-right);
        int top=dp(3);
        int leftEnd=place(clock,0,top,Math.max(1,right-gap));
        int y=place(weather,right,top,rw);
        if(weather!=null)y+=gap;
        y=place(remark,right,y,rw)+gap;
        // Local shelf of shortcuts, independent of Classic's grid columns/spans.
        for(int i=0;i<shortcuts.size();i+=2){
            int leftWidth=(rw-gap)/2;
            int end=place(shortcuts.get(i),right,y,leftWidth);
            if(i+1<shortcuts.size())end=Math.max(end,place(shortcuts.get(i+1),right+leftWidth+gap,y,rw-leftWidth-gap));
            y=end+dp(2);
        }
        if(music!=null)y=place(music,right,y+gap,rw);
        setMeasuredDimension(resolveSize(w,widthSpec),resolveSize(Math.max(leftEnd,y)+dp(5),heightSpec));
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        for(Placement p:placements)p.view.layout(p.x,p.y,p.x+p.view.getMeasuredWidth(),p.y+p.view.getMeasuredHeight());
    }
}

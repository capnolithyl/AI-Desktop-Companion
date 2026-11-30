package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.view.*;
import android.widget.*;
import java.util.*;

/** Shared fixed-chrome / flexible scroll body for multi-view native panels. */
final class WidgetBody extends ScrollView {
    private WidgetBody(Context c){super(c);setFillViewport(true);setVerticalScrollBarEnabled(true);setNestedScrollingEnabled(false);}
    private float startX,startY;
    @Override public boolean dispatchTouchEvent(android.view.MotionEvent event){
        int action=event.getActionMasked();
        if(action==android.view.MotionEvent.ACTION_DOWN){
            startX=event.getX();startY=event.getY();
            if(canScrollVertically(-1)||canScrollVertically(1))requestDisallowInterceptTouchEvent(true);
        }else if(action==android.view.MotionEvent.ACTION_MOVE){
            float dx=event.getX()-startX,dy=event.getY()-startY;
            if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>android.view.ViewConfiguration.get(getContext()).getScaledTouchSlop()){
                requestDisallowInterceptTouchEvent(canScrollVertically(dy<0?1:-1));
            }
        }else if(action==android.view.MotionEvent.ACTION_UP||action==android.view.MotionEvent.ACTION_CANCEL){
            requestDisallowInterceptTouchEvent(false);
        }
        return super.dispatchTouchEvent(event);
    }
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    @Override protected void onMeasure(int w,int h){
        // Section layouts and the grid's natural pass must never expand to the full list.
        if(MeasureSpec.getMode(h)==MeasureSpec.UNSPECIFIED)h=MeasureSpec.makeMeasureSpec(dp(300),MeasureSpec.AT_MOST);
        super.onMeasure(w,h);
    }
    /** For simpler built-ins, keep the complete content reachable inside a fixed tile. */
    static View contain(View content){
        WidgetBody scroll=new WidgetBody(content.getContext());
        scroll.addView(content,new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.WRAP_CONTENT));
        return scroll;
    }
    static int position(LinearLayout card){
        for(int i=0;i<card.getChildCount();i++)if(card.getChildAt(i) instanceof WidgetBody)return card.getChildAt(i).getScrollY();
        return 0;
    }
    static void reset(LinearLayout card){if(card!=null)for(int i=0;i<card.getChildCount();i++)if(card.getChildAt(i) instanceof WidgetBody)card.getChildAt(i).scrollTo(0,0);}
    static void wrap(LinearLayout card,int headerCount,int footerCount,int scrollY,boolean stretchRows){
        int end=card.getChildCount()-footerCount;
        List<View> children=new ArrayList<>();
        for(int i=headerCount;i<end;i++)children.add(card.getChildAt(i));
        if(!children.isEmpty())card.removeViews(headerCount,children.size());
        WidgetBody scroll=new WidgetBody(card.getContext());
        LinearLayout body=new LinearLayout(card.getContext());body.setOrientation(LinearLayout.VERTICAL);
        for(View child:children){
            LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)child.getLayoutParams();
            if(child.getClass()==View.class&&lp.weight>0)continue;
            if(stretchRows&&child instanceof LinearLayout){lp.height=LayoutParams.WRAP_CONTENT;lp.weight=1;((LinearLayout)child).setGravity(Gravity.CENTER_VERTICAL);}
            body.addView(child,lp);
        }
        scroll.addView(body,new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT,LayoutParams.WRAP_CONTENT));
        card.addView(scroll,headerCount,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,0,1));
        if(scrollY>0)scroll.post(()->scroll.scrollTo(0,scrollY));
    }
    /** Only vertical gestures starting over a scrollable body take priority over page swipes. */
    static WidgetBody at(View view,float x,float y){
        if(view==null||!view.isShown())return null;
        android.graphics.Rect bounds=new android.graphics.Rect();
        if(!view.getGlobalVisibleRect(bounds)||!bounds.contains((int)x,(int)y))return null;
        if(view instanceof WidgetBody)return (WidgetBody)view;
        if(view instanceof ViewGroup){ViewGroup g=(ViewGroup)view;for(int i=g.getChildCount()-1;i>=0;i--){WidgetBody found=at(g.getChildAt(i),x,y);if(found!=null)return found;}}
        return null;
    }
}

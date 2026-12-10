package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.view.*;
import android.widget.*;
import java.util.*;

/** Shared fixed-chrome / flexible scroll body for multi-view native panels. */
final class WidgetBody extends ScrollView {
    private boolean artwork;
    private WidgetBody(Context c){super(c);setFillViewport(true);setVerticalScrollBarEnabled(true);setNestedScrollingEnabled(false);}
    private void reserveParent(boolean reserve){
        // Only reserve ancestors; this ScrollView must still intercept row swipes.
        ViewParent parent=getParent();
        if(parent!=null)parent.requestDisallowInterceptTouchEvent(reserve);
    }
    boolean hasOverflow(){return canScrollVertically(-1)||canScrollVertically(1);}
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        int action=event.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN&&hasOverflow())reserveParent(true);
        // A touch in an overflowing body owns the entire vertical gesture, even
        // at the top/bottom edge. No mid-gesture handoff to the outer viewport.
        try{return super.dispatchTouchEvent(event);}
        finally{if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL)reserveParent(false);}
    }
    @Override public boolean onInterceptTouchEvent(MotionEvent event){
        if(artwork&&!hasOverflow())return false;
        return super.onInterceptTouchEvent(event);
    }
    @Override public boolean onTouchEvent(MotionEvent event){
        if(artwork&&!hasOverflow())return false;
        return super.onTouchEvent(event);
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
    static View containArtwork(View content){
        WidgetBody scroll=(WidgetBody)contain(content);scroll.artwork=true;
        scroll.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        return scroll;
    }
    static WidgetBody bodyOf(LinearLayout card){
        if(card!=null)for(int i=0;i<card.getChildCount();i++)if(card.getChildAt(i) instanceof WidgetBody)return (WidgetBody)card.getChildAt(i);
        return null;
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
    static boolean hit(View view,float x,float y){
        if(view==null||!view.isShown())return false;
        // Global bounds are clipped in root-view coordinates; raw MotionEvent
        // positions are screen coordinates. Do not use local visible bounds
        // (they include a ScrollView's content scroll offset).
        android.graphics.Rect visible=new android.graphics.Rect();
        if(!view.getGlobalVisibleRect(visible))return false;
        int[] origin=new int[2];view.getRootView().getLocationOnScreen(origin);
        return visible.contains((int)Math.floor(x-origin[0]),(int)Math.floor(y-origin[1]));
    }
    static WidgetBody at(View view,float x,float y){
        if(!hit(view,x,y))return null;
        if(view instanceof WidgetBody)return (WidgetBody)view;
        if(view instanceof ViewGroup){ViewGroup g=(ViewGroup)view;for(int i=g.getChildCount()-1;i>=0;i--){WidgetBody found=at(g.getChildAt(i),x,y);if(found!=null)return found;}}
        return null;
    }
}

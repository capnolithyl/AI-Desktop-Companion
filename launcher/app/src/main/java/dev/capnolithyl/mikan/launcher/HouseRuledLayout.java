package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.view.View;
import android.widget.LinearLayout;

/** Art-relative vertical bands, with natural height as a lower bound. The
 * enclosing WidgetBody scrolls if text or accessibility sizing needs more room.
 * No equal-weight distribution across engraved or printed rules. */
final class HouseRuledLayout extends LinearLayout {
    private final int referenceWidth;
    private final int[] bands;
    HouseRuledLayout(Context context,int referenceWidth,int... bands){
        super(context);this.referenceWidth=referenceWidth;this.bands=bands.clone();
        setOrientation(VERTICAL);
    }
    @Override protected void onMeasure(int w,int h){
        int width=MeasureSpec.getSize(w);
        if(MeasureSpec.getMode(w)!=MeasureSpec.UNSPECIFIED&&width>0){
            float scale=width/(float)referenceWidth;
            int inner=Math.max(0,width-getPaddingLeft()-getPaddingRight());
            int limit=Math.min(getChildCount(),bands.length);
            for(int i=0;i<limit;i++){
                View child=getChildAt(i);if(child.getVisibility()==GONE)continue;
                LayoutParams lp=(LayoutParams)child.getLayoutParams();
                int childW=Math.max(0,inner-lp.leftMargin-lp.rightMargin);
                child.measure(MeasureSpec.makeMeasureSpec(childW,MeasureSpec.EXACTLY),
                    MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
                lp.weight=0;
                lp.height=Math.max(Math.round(bands[i]*scale),child.getMeasuredHeight());
            }
        }
        super.onMeasure(w,h);
    }
}

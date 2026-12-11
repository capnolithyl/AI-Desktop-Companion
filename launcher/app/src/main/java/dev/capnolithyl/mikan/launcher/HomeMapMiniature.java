package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/** Decorative miniature of the same full spatial map, with one accessible parent action. */
final class HomeMapMiniature extends View {
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final byte[] cells;
    HomeMapMiniature(Context c,byte[] cells){
        super(c);
        this.cells=cells.clone();
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }
    @Override protected void onDraw(Canvas c){
        super.onDraw(c);
        float side=Math.min(getWidth(),getHeight());
        if(side<=0)return;
        float left=(getWidth()-side)/2f,top=(getHeight()-side)/2f;
        float unit=side/HomePageMap.SIDE,gap=unit*.25f,corner=unit*.19f;
        for(int y=0;y<HomePageMap.SIDE;y++)for(int x=0;x<HomePageMap.SIDE;x++){
            int state=cells[y*HomePageMap.SIDE+x];
            float l=left+x*unit+gap/2,t=top+y*unit+gap/2,r=l+unit-gap,b=t+unit-gap;
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(state==2?0xffffd5a5:state==1?0xffb77f57:0xff48332b);
            c.drawRoundRect(l,t,r,b,corner,corner,paint);
            if(state==0){
                paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(Math.max(.65f,unit*.09f));paint.setColor(0x997c5845);
                c.drawRoundRect(l,t,r,b,corner,corner,paint);
            }else if(state==2){
                paint.setColor(0xff6d452f);
                c.drawCircle((l+r)/2,(t+b)/2,unit*.13f,paint);
            }
        }
        paint.setStyle(Paint.Style.FILL);
    }
}

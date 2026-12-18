package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.View;
import android.view.ViewGroup;

/** One reusable bottom chrome for illustrated rooms. Coordinates belong to
 * the viewport footer, never to the room bitmap. Native children retain all
 * launcher actions and notification updates. */
final class HouseFooter extends ViewGroup {
    static final int WIDTH=630,HEIGHT=220;
    private final View nav,search;
    private final View[] tiles;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect=new RectF();
    private static final int[] CENTERS={105,214,319,424,530};
    private final Shader base=new LinearGradient(0,44,0,220,new int[]{0xf04c2b1a,0xf02b1a13,0xf04c2b1a},null,Shader.TileMode.CLAMP);
    private final Shader inset=new LinearGradient(0,0,0,44,new int[]{0xff684329,0xf2322017,0xff57341f},null,Shader.TileMode.CLAMP);
    private final Shader socket=new LinearGradient(0,53,0,127,new int[]{0xff775032,0xff40261a,0xff694025},null,Shader.TileMode.CLAMP);
    private final Shader searchFill=new LinearGradient(0,139,0,210,new int[]{0xff613c25,0xf2332119,0xff4b2b1a},null,Shader.TileMode.CLAMP);
    HouseFooter(Context c,View nav,View[] tiles,View search){
        super(c);this.nav=nav;this.tiles=tiles;this.search=search;
        setWillNotDraw(false);setClipChildren(false);setClipToPadding(false);
        addView(nav,new LayoutParams(-2,-2));
        for(View tile:tiles)if(tile!=null)addView(tile,new LayoutParams(-2,-2));
        addView(search,new LayoutParams(-2,-2));
    }
    private int x(int n){return Math.round(n*getMeasuredWidth()/(float)WIDTH);}
    private int y(int n){return Math.round(n*getMeasuredHeight()/(float)HEIGHT);}
    private int center(int index){
        if(tiles.length==5)return CENTERS[index];
        return Math.round(105+(530-105)*index/(float)Math.max(1,tiles.length-1));
    }
    private void measureChildAt(View v,int l,int t,int r,int b){
        v.measure(MeasureSpec.makeMeasureSpec(Math.max(0,x(r)-x(l)),MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(Math.max(0,y(b)-y(t)),MeasureSpec.EXACTLY));
    }
    private void layoutAt(View v,int l,int t,int r,int b){v.layout(x(l),y(t),x(r),y(b));}
    @Override protected void onMeasure(int ws,int hs){
        setMeasuredDimension(MeasureSpec.getSize(ws),MeasureSpec.getSize(hs));
        measureChildAt(nav,190,0,440,44);
        for(int i=0;i<tiles.length;i++)if(tiles[i]!=null)measureChildAt(tiles[i],center(i)-39,53,center(i)+39,127);
        measureChildAt(search,12,139,618,210);
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        layoutAt(nav,190,0,440,44);
        for(int i=0;i<tiles.length;i++)if(tiles[i]!=null)layoutAt(tiles[i],center(i)-39,53,center(i)+39,127);
        layoutAt(search,12,139,618,210);
    }
    private void surface(Canvas c,float l,float t,float r,float b,float radius,Shader shader,int rim){
        rect.set(l,t,r,b);paint.setStyle(Paint.Style.FILL);paint.setShader(null);
        paint.setColor(0x88241108);c.drawRoundRect(rect.left,rect.top+2,rect.right,rect.bottom+4,radius,radius,paint);
        paint.setShader(shader);paint.setColor(0xffffffff);c.drawRoundRect(rect,radius,radius,paint);paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1.6f);paint.setColor(rim);c.drawRoundRect(rect,radius,radius,paint);
        rect.inset(2.5f,2.5f);paint.setStrokeWidth(1f);paint.setColor(0x40ffca81);c.drawRoundRect(rect,Math.max(1,radius-2),Math.max(1,radius-2),paint);
        paint.setStyle(Paint.Style.FILL);
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        if(getWidth()<=0||getHeight()<=0)return;
        canvas.save();canvas.scale(getWidth()/(float)WIDTH,getHeight()/(float)HEIGHT);
        surface(canvas,0,44,630,218,42,base,0xffad6e3b);
        surface(canvas,190,1,440,43,21,inset,0xffcf9557);
        for(int i=0;i<tiles.length;i++)surface(canvas,center(i)-38,53,center(i)+38,127,20,socket,0xffb57944);
        surface(canvas,12,139,618,210,35,searchFill,0xffd29557);
        canvas.restore();
    }
}
